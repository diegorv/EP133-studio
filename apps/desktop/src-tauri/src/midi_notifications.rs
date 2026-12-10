//! Logs CoreMIDI notifications before the one-second poll is removed. Nothing reaches the page.
//!
//! The client is created before any midir client (midir#78): a client without notifications created
//! first in the process can make the system drop notifications. The callback only timestamps the
//! notification and hands it to a channel; all formatting and port listing happens on the
//! `coremidi-notify` thread.

use coremidi::{AnyObject, Client, Destinations, Notification, NotifyCallback, Object, Sources};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::time::{Duration, Instant};
use tauri::Manager;

use crate::CLIENT;

static STARTED: AtomicBool = AtomicBool::new(false);

/// Keeps the notification client alive for the app's lifetime and lets later tickets find it.
pub struct NotificationClient(#[allow(dead_code)] pub Client);

/// A CoreMIDI object as the log shows it. Readable properties are absent once an object is gone.
#[derive(Debug, PartialEq, Eq)]
pub struct ObjectDesc {
    pub kind: &'static str,
    pub id: Option<u32>,
    pub name: Option<String>,
}

/// A notification with its CoreMIDI objects resolved, so line formatting needs no CoreMIDI.
#[derive(Debug, PartialEq, Eq)]
pub enum Event {
    SetupChanged,
    ObjectAdded { parent: ObjectDesc, child: ObjectDesc },
    ObjectRemoved { parent: ObjectDesc, child: ObjectDesc },
    PropertyChanged { object: ObjectDesc, property: String },
    ThruConnectionsChanged,
    SerialPortOwnerChanged,
    IoError { device: ObjectDesc, code: i32 },
}

fn object_desc(kind: &'static str, object: &Object) -> ObjectDesc {
    ObjectDesc { kind, id: object.unique_id(), name: object.display_name() }
}

fn any_object_desc(object: &AnyObject) -> ObjectDesc {
    let kind = match object {
        AnyObject::Other(_) => "other",
        AnyObject::Device(_) => "device",
        AnyObject::Entity(_) => "entity",
        AnyObject::Source(_) => "source",
        AnyObject::Destination(_) => "destination",
        AnyObject::ExternalDevice(_) => "external-device",
        AnyObject::ExternalEntity(_) => "external-entity",
        AnyObject::ExternalSource(_) => "external-source",
        AnyObject::ExternalDestination(_) => "external-destination",
    };
    object_desc(kind, object.as_ref())
}

/// Resolves the notification's objects. A removed object may already be unreadable, giving `None`.
pub fn describe(notification: &Notification) -> Event {
    match notification {
        Notification::SetupChanged => Event::SetupChanged,
        Notification::ObjectAdded(info) => Event::ObjectAdded {
            parent: any_object_desc(&info.parent),
            child: any_object_desc(&info.child),
        },
        Notification::ObjectRemoved(info) => Event::ObjectRemoved {
            parent: any_object_desc(&info.parent),
            child: any_object_desc(&info.child),
        },
        Notification::PropertyChanged(info) => Event::PropertyChanged {
            object: any_object_desc(&info.object),
            property: info.property_name.clone(),
        },
        Notification::ThruConnectionsChanged => Event::ThruConnectionsChanged,
        Notification::SerialPortOwnerChanged => Event::SerialPortOwnerChanged,
        Notification::IoError(info) => {
            Event::IoError { device: object_desc("device", info.driver_device.as_ref()), code: info.error_code }
        }
    }
}

/// Reads the system lists the way midir's CoreMIDI backend does, so ids and names match
/// `midi_ports` without creating a client.
pub fn current_ports() -> (Vec<(u32, String)>, Vec<(u32, String)>) {
    let inputs = Sources
        .into_iter()
        .map(|source| (source.unique_id().unwrap_or(0), source.display_name().unwrap_or_default()))
        .collect();
    let outputs = Destinations
        .into_iter()
        .map(|destination| {
            (destination.unique_id().unwrap_or(0), destination.display_name().unwrap_or_default())
        })
        .collect();
    (inputs, outputs)
}

fn millis(duration: Duration) -> f64 {
    duration.as_secs_f64() * 1000.0
}

fn object_text(object: &ObjectDesc) -> String {
    let id = object.id.map_or_else(|| "?".to_string(), |id| id.to_string());
    let name = object.name.as_ref().map_or_else(|| "?".to_string(), |name| format!("{name:?}"));
    format!("{} id={id} name={name}", object.kind)
}

pub fn event_line(seq: u64, t: Duration, dt: Option<Duration>, event: &Event) -> String {
    let mut line = format!("coremidi #{seq} t={:.1}ms", millis(t));
    match dt {
        Some(dt) => line.push_str(&format!(" dt={:.1}ms", millis(dt))),
        None => line.push_str(" dt=-"),
    }
    match event {
        Event::SetupChanged => line.push_str(" setup-changed"),
        Event::ObjectAdded { parent, child } => {
            line.push_str(&format!(
                " object-added child={} parent={}",
                object_text(child),
                object_text(parent)
            ));
        }
        Event::ObjectRemoved { parent, child } => {
            line.push_str(&format!(
                " object-removed child={} parent={}",
                object_text(child),
                object_text(parent)
            ));
        }
        Event::PropertyChanged { object, property } => {
            line.push_str(&format!(" property-changed object={} property={property}", object_text(object)));
        }
        Event::ThruConnectionsChanged => line.push_str(" thru-connections-changed"),
        Event::SerialPortOwnerChanged => line.push_str(" serial-port-owner-changed"),
        Event::IoError { device, code } => {
            line.push_str(&format!(" io-error device={} code={code}", object_text(device)));
        }
    }
    line
}

fn port_list(ports: &[(u32, String)]) -> String {
    ports.iter().map(|(id, name)| format!("{id} {name:?}")).collect::<Vec<_>>().join(", ")
}

pub fn ports_line(seq: u64, inputs: &[(u32, String)], outputs: &[(u32, String)]) -> String {
    format!(
        "coremidi #{seq} ports inputs=[{}] outputs=[{}]",
        port_list(inputs),
        port_list(outputs)
    )
}

/// Creates the notification client and starts its logger thread. A failed creation leaves the app
/// on the poll, and the channel closes as soon as the failed client drops its callback.
pub fn start(app: &tauri::App) {
    let (sender, receiver) = mpsc::channel();
    let start = Instant::now();
    match Client::new_with_notifications(
        CLIENT,
        NotifyCallback::by_ownership(move |notification: Notification| {
            let _ = sender.send((Instant::now(), notification));
        }),
    ) {
        Ok(client) => {
            app.manage(NotificationClient(client));
            log::info!("coremidi notification client created");
        }
        Err(status) => {
            log::error!("coremidi notification client failed: OSStatus {status}");
        }
    }
    STARTED.store(true, Ordering::SeqCst);

    std::thread::Builder::new()
        .name("coremidi-notify".into())
        .spawn(move || {
            let mut seq = 0;
            let mut previous: Option<Instant> = None;
            for (received_at, notification) in receiver {
                let event = describe(&notification);
                seq += 1;
                let t = received_at.saturating_duration_since(start);
                let dt = previous.map(|at| received_at.saturating_duration_since(at));
                log::info!("{}", event_line(seq, t, dt, &event));
                let (inputs, outputs) = current_ports();
                log::info!("{}", ports_line(seq, &inputs, &outputs));
                previous = Some(received_at);
            }
        })
        .expect("start the coremidi-notify thread");
}

/// Whether [`start`] has run, read by main.rs's midir client helpers (midir#78).
pub fn started() -> bool {
    STARTED.load(Ordering::SeqCst)
}

#[cfg(test)]
mod tests {
    use super::{event_line, ports_line, Event, ObjectDesc};
    use std::time::Duration;

    fn desc(kind: &'static str, id: Option<u32>, name: Option<&str>) -> ObjectDesc {
        ObjectDesc { kind, id, name: name.map(str::to_string) }
    }

    #[test]
    fn a_first_setup_change_prints_no_gap() {
        let line = event_line(1, Duration::from_micros(1_520_400), None, &Event::SetupChanged);
        assert_eq!(line, "coremidi #1 t=1520.4ms dt=- setup-changed");
    }

    #[test]
    fn an_object_removed_may_carry_no_readable_id_or_name() {
        let line = event_line(
            2,
            Duration::from_micros(1_600_000),
            Some(Duration::from_micros(79_600)),
            &Event::ObjectRemoved {
                parent: desc("entity", None, None),
                child: desc("source", None, None),
            },
        );
        assert_eq!(
            line,
            "coremidi #2 t=1600.0ms dt=79.6ms object-removed child=source id=? name=? parent=entity id=? name=?"
        );
    }

    #[test]
    fn a_property_change_names_the_object_and_property() {
        let line = event_line(
            3,
            Duration::from_micros(1_700_000),
            Some(Duration::from_micros(100_000)),
            &Event::PropertyChanged {
                object: desc("device", Some(42), Some("EP-133")),
                property: "name".to_string(),
            },
        );
        assert_eq!(
            line,
            "coremidi #3 t=1700.0ms dt=100.0ms property-changed object=device id=42 name=\"EP-133\" property=name"
        );
    }

    #[test]
    fn an_io_error_carries_the_device_and_os_status() {
        let line = event_line(
            4,
            Duration::from_micros(1_800_000),
            Some(Duration::from_micros(100_000)),
            &Event::IoError { device: desc("device", Some(7), Some("EP-133")), code: -1098 },
        );
        assert_eq!(
            line,
            "coremidi #4 t=1800.0ms dt=100.0ms io-error device=device id=7 name=\"EP-133\" code=-1098"
        );
    }

    #[test]
    fn ports_prints_one_input_and_no_outputs() {
        let inputs = [(12345, "EP-133".to_string())];
        let line = ports_line(3, &inputs, &[]);
        assert_eq!(line, "coremidi #3 ports inputs=[12345 \"EP-133\"] outputs=[]");
    }
}
