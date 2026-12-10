// EP-133 Studio in a Tauri window. WKWebView has no Web MIDI, so polyfill.js implements the subset
// the Studio uses on top of these midir commands.

use bridge_core::{OutMessage, Scheduler, Sink, Stats};
use midir::{Ignore, MidiInput, MidiInputConnection, MidiOutput, MidiOutputConnection};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::Instant;
use tauri::ipc::Channel;
use tauri::{Manager, State, WebviewUrl, WebviewWindowBuilder};

const CLIENT: &str = "koko.133studio";
const MAIN_WINDOW: &str = "main";

static CLIENTS_CREATED: AtomicU64 = AtomicU64::new(0);

/// Counts a successful CoreMIDI client creation; nothing installs a logger yet.
fn count_client(purpose: &str) {
    let total = CLIENTS_CREATED.fetch_add(1, Ordering::Relaxed) + 1;
    log::info!("CoreMIDI client created: {purpose} (total {total})");
}

fn new_input(purpose: &str) -> Result<MidiInput, midir::InitError> {
    let input = MidiInput::new(CLIENT)?;
    count_client(purpose);
    Ok(input)
}

fn new_output(purpose: &str) -> Result<MidiOutput, midir::InitError> {
    let output = MidiOutput::new(CLIENT)?;
    count_client(purpose);
    Ok(output)
}

#[derive(Serialize)]
struct PortInfo {
    id: String,
    name: String,
}

#[derive(Serialize)]
struct Ports {
    inputs: Vec<PortInfo>,
    outputs: Vec<PortInfo>,
}

#[derive(Default)]
struct Outputs {
    open: HashMap<String, MidiOutputConnection>,
    scheduler: Scheduler,
}

/// The open-connection map as a [`Sink`]; the orphan rule forbids implementing it on `HashMap`.
struct Connections<'a>(&'a mut HashMap<String, MidiOutputConnection>);

impl Sink for Connections<'_> {
    fn send(&mut self, id: &str, bytes: &[u8]) -> Result<(), String> {
        match self.0.get_mut(id) {
            Some(connection) => connection.send(bytes).map_err(err),
            None => Err("MIDI output is not open".to_string()),
        }
    }
}

type SharedOutputs = Arc<(Mutex<Outputs>, Condvar)>;

struct Bridge {
    outputs: SharedOutputs,
    inputs: Mutex<HashMap<String, MidiInputConnection<()>>>,
    enumerator: Mutex<Option<(MidiInput, MidiOutput)>>,
}

fn epoch_ms() -> f64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0.0, |elapsed| elapsed.as_secs_f64() * 1000.0)
}

fn err(error: impl std::fmt::Display) -> String {
    error.to_string()
}

/// Returns the value stored in `slot`, creating it with `create` when the slot is empty. A failed
/// creation is returned as the error and leaves the slot empty, so the next call retries.
fn get_or_create<'a, T, E>(
    slot: &'a mut Option<T>,
    create: impl FnOnce() -> Result<T, E>,
) -> Result<&'a T, E> {
    if slot.is_none() {
        *slot = Some(create()?);
    }
    Ok(slot.as_ref().expect("filled above"))
}

fn list_ports(bridge: &Bridge) -> Result<Ports, String> {
    let mut enumerator = bridge.enumerator.lock().unwrap();
    let created = enumerator.is_none();
    let (input, output) = get_or_create(&mut enumerator, || {
        let input = new_input("enumerator").map_err(err)?;
        let output = new_output("enumerator").map_err(err)?;
        Ok::<(MidiInput, MidiOutput), String>((input, output))
    })?;
    if created {
        log::info!("CoreMIDI port enumerator created");
    }
    let inputs = input
        .ports()
        .iter()
        .map(|port| PortInfo { id: port.id(), name: input.port_name(port).unwrap_or_default() })
        .collect();
    let outputs = output
        .ports()
        .iter()
        .map(|port| PortInfo { id: port.id(), name: output.port_name(port).unwrap_or_default() })
        .collect();
    Ok(Ports { inputs, outputs })
}

#[tauri::command]
fn midi_ports(bridge: State<Bridge>) -> Result<Ports, String> {
    list_ports(&bridge)
}

#[tauri::command]
fn midi_open_input(bridge: State<Bridge>, id: String, on_message: Channel<Vec<u8>>) -> Result<(), String> {
    let mut input = new_input(&format!("open input {id}")).map_err(err)?;
    // midir drops SysEx, clock and active sensing by default; Web MIDI with sysex passes all of them.
    input.ignore(Ignore::None);
    let port = input.find_port_by_id(&id).ok_or("MIDI input not found")?;
    let connection = input
        .connect(
            &port,
            "ep133-in",
            move |_, bytes, _| {
                let _ = on_message.send(bytes.to_vec());
            },
            (),
        )
        .map_err(err)?;
    bridge.inputs.lock().unwrap().insert(id, connection);
    Ok(())
}

#[tauri::command]
fn midi_close_input(bridge: State<Bridge>, id: String) {
    if let Some(connection) = bridge.inputs.lock().unwrap().remove(&id) {
        connection.close();
    }
}

#[tauri::command]
fn midi_open_output(bridge: State<Bridge>, id: String) -> Result<(), String> {
    let output = new_output(&format!("open output {id}")).map_err(err)?;
    let port = output.find_port_by_id(&id).ok_or("MIDI output not found")?;
    let connection = output.connect(&port, "ep133-out").map_err(err)?;
    bridge.outputs.0.lock().unwrap().open.insert(id, connection);
    Ok(())
}

#[tauri::command]
fn midi_close_output(bridge: State<Bridge>, id: String) {
    let mut outputs = bridge.outputs.0.lock().unwrap();
    outputs.scheduler.clear(&id);
    if let Some(connection) = outputs.open.remove(&id) {
        connection.close();
    }
}

/// Sends a batch in order. Messages with a delay go to the scheduler thread.
#[tauri::command]
fn midi_send(bridge: State<Bridge>, messages: Vec<OutMessage>, sent_ms: f64) -> Result<(), String> {
    let (lock, wake) = &*bridge.outputs;
    let mut outputs = lock.lock().unwrap();
    let now = Instant::now();
    let now_ms = epoch_ms();
    outputs
        .scheduler
        .add_ipc(((now_ms - sent_ms).max(0.0) * 1000.0) as u64);
    let result = {
        let Outputs { open, scheduler } = &mut *outputs;
        let mut sink = Connections(open);
        scheduler.send_batch(messages, now, now_ms, &mut sink)
    };
    wake.notify_one();
    result
}

/// Returns and resets the scheduler and IPC timing counters.
#[tauri::command]
fn midi_stats(bridge: State<Bridge>) -> Stats {
    bridge.outputs.0.lock().unwrap().scheduler.take_stats()
}

fn run_scheduler(shared: SharedOutputs) {
    let (lock, wake) = &*shared;
    let mut outputs = lock.lock().unwrap();
    loop {
        let now = Instant::now();
        match outputs.scheduler.next_deadline() {
            None => outputs = wake.wait(outputs).unwrap(),
            Some(at) if at <= now => {
                let Outputs { open, scheduler } = &mut *outputs;
                let mut sink = Connections(open);
                scheduler.drain_due(now, &mut sink);
            }
            Some(at) => outputs = wake.wait_timeout(outputs, at - now).unwrap().0,
        }
    }
}

fn main() {
    let outputs = SharedOutputs::default();
    let scheduler = outputs.clone();
    std::thread::Builder::new()
        .name("midi-scheduler".into())
        .spawn(move || run_scheduler(scheduler))
        .expect("start MIDI scheduler");

    tauri::Builder::default()
        // Must be first: a second copy exits inside this plugin's init, so earlier plugins would run there.
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .manage(Bridge { outputs, inputs: Mutex::default(), enumerator: Mutex::default() })
        .invoke_handler(tauri::generate_handler![
            midi_ports,
            midi_open_input,
            midi_close_input,
            midi_open_output,
            midi_close_output,
            midi_send,
            midi_stats,
        ])
        .setup(|app| {
            WebviewWindowBuilder::new(app, MAIN_WINDOW, WebviewUrl::App("index.html".into()))
                .title("koko.133studio")
                .inner_size(1440.0, 900.0)
                .initialization_script(include_str!("../polyfill.js"))
                .disable_drag_drop_handler()
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("run Tauri app");
}

#[cfg(test)]
mod tests {
    use super::get_or_create;
    use std::cell::Cell;

    #[test]
    fn a_second_call_reuses_the_created_enumerator() {
        let mut slot: Option<u32> = None;
        let calls = Cell::new(0);
        let create = || {
            calls.set(calls.get() + 1);
            Ok::<u32, ()>(7)
        };
        assert_eq!(*get_or_create(&mut slot, || create()).unwrap(), 7);
        assert_eq!(*get_or_create(&mut slot, || create()).unwrap(), 7);
        assert_eq!(calls.get(), 1);
        assert_eq!(slot, Some(7));
    }

    #[test]
    fn a_failed_creation_is_not_cached() {
        let mut slot: Option<u32> = None;
        let calls = Cell::new(0);
        let create = || -> Result<u32, &str> {
            calls.set(calls.get() + 1);
            if calls.get() == 1 {
                Err("CoreMIDI unavailable")
            } else {
                Ok(7)
            }
        };
        assert_eq!(get_or_create(&mut slot, || create()), Err("CoreMIDI unavailable"));
        assert_eq!(slot, None);
        assert_eq!(*get_or_create(&mut slot, || create()).unwrap(), 7);
        assert_eq!(calls.get(), 2);
    }
}
