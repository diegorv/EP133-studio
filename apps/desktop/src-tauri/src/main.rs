// koko.133studio: the Studio in a Tauri window. WKWebView has no Web MIDI, so the TypeScript
// polyfill in apps/desktop/src/ (built to a bundle the window embeds) implements the subset the
// Studio uses on top of these midir commands.

mod midi_notifications;

use bridge_core::{
    summary_line, take_vanished, MonoClock, OutMessage, Scheduler, SendReceipt, Sink, SinkError,
    StatsSnapshot,
};
use midir::{Ignore, MidiInput, MidiInputConnection, MidiOutput, MidiOutputConnection};
use serde::Serialize;
use std::collections::HashMap;
use std::ffi::OsStr;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tauri::{Manager, State, WebviewUrl, WebviewWindowBuilder};

const CLIENT: &str = "koko.133studio";
const MAIN_WINDOW: &str = "main";
/// Cap per log file. Rotation renames a full file instead of deleting it, so hardware-run evidence
/// survives.
const LOG_MAX_BYTES: u128 = 5_000_000;
/// The POC's stats window, so lateness figures compare with its 5 s windows.
const STATS_MS: u64 = 5_000;

static CLIENTS_CREATED: AtomicU64 = AtomicU64::new(0);

/// Counts a successful CoreMIDI client creation.
fn count_client(purpose: &str) {
    let total = CLIENTS_CREATED.fetch_add(1, Ordering::Relaxed) + 1;
    log::info!("CoreMIDI client created: {purpose} (total {total})");
}

/// midir#78: a client without notifications created first in the process can lose notifications, so
/// these two factories check that the notification client started before they create a midir client.
fn check_notification_client_first() {
    if !midi_notifications::started() {
        log::error!("midir client created before the CoreMIDI notification client (midir#78)");
        debug_assert!(false, "midir client created before the CoreMIDI notification client");
    }
}

fn new_input(purpose: &str) -> Result<MidiInput, midir::InitError> {
    check_notification_client_first();
    let input = MidiInput::new(CLIENT)?;
    count_client(purpose);
    Ok(input)
}

fn new_output(purpose: &str) -> Result<MidiOutput, midir::InitError> {
    check_notification_client_first();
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
    fn send(&mut self, id: &str, bytes: &[u8]) -> Result<(), SinkError> {
        match self.0.get_mut(id) {
            Some(connection) => connection
                .send(bytes)
                .map_err(|error| SinkError::Send(error.to_string())),
            None => Err(SinkError::NotOpen),
        }
    }
}

type SharedOutputs = Arc<(Mutex<Outputs>, Condvar)>;

struct Bridge {
    /// The anchor of the monotonic clock the page's offsets are measured from.
    clock: MonoClock,
    outputs: SharedOutputs,
    inputs: Mutex<HashMap<String, MidiInputConnection<()>>>,
    enumerator: Mutex<Option<(MidiInput, MidiOutput)>>,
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
    let ports = {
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
        Ports { inputs, outputs }
    };
    // After the enumerator lock is released, so the two never overlap. A failed listing returns
    // above and cleans up nothing: the ports are unknown, not gone.
    close_vanished(bridge, &ports);
    Ok(ports)
}

/// Closes every open connection whose id is missing from `ports` and drops its queued sends, so the
/// bridge holds nothing for a port that is gone. Sources and destinations have different unique
/// ids, so each list is compared only with its own. One lock at a time, none held while closing.
fn close_vanished(bridge: &Bridge, ports: &Ports) {
    let listed: Vec<&str> = ports.outputs.iter().map(|port| port.id.as_str()).collect();
    let vanished = {
        let mut outputs = bridge.outputs.0.lock().unwrap();
        let Outputs { open, scheduler } = &mut *outputs;
        scheduler.drop_vanished(open, &listed)
    };
    for (id, connection) in vanished {
        connection.close();
        log::info!("closed vanished output id={id}, queued sends dropped");
    }

    let listed: Vec<&str> = ports.inputs.iter().map(|port| port.id.as_str()).collect();
    let vanished = {
        let mut inputs = bridge.inputs.lock().unwrap();
        take_vanished(&mut inputs, &listed)
    };
    for (id, connection) in vanished {
        connection.close();
        log::info!("closed vanished input id={id}");
    }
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
    let mut outputs = bridge.outputs.0.lock().unwrap();
    // Cleared with the insert, under the lock, so no drain can record a failure for the old
    // connection between the two steps.
    outputs.scheduler.forget_failures(&id);
    outputs.open.insert(id, connection);
    Ok(())
}

#[tauri::command]
fn midi_close_output(bridge: State<Bridge>, id: String) {
    let mut outputs = bridge.outputs.0.lock().unwrap();
    outputs.scheduler.clear(&id);
    outputs.scheduler.forget_failures(&id);
    if let Some(connection) = outputs.open.remove(&id) {
        connection.close();
    }
}

/// The anchor-relative reading of the monotonic clock, for the page's offset estimate.
#[tauri::command]
fn midi_clock(bridge: State<Bridge>) -> u64 {
    bridge.clock.micros(Instant::now())
}

/// Sends a batch in order. Messages with a delay go to the scheduler thread. `sent_us` is the
/// page's reading of this clock when it built the batch. Port failures come back in the receipt:
/// they are reports, not a command error, and scheduler-thread failures reach the page with the
/// next successful send.
#[tauri::command]
fn midi_send(
    bridge: State<Bridge>,
    messages: Vec<OutMessage>,
    sent_us: f64,
) -> Result<SendReceipt, String> {
    let (lock, wake) = &*bridge.outputs;
    let mut outputs = lock.lock().unwrap();
    let now = Instant::now();
    outputs.scheduler.add_ipc(bridge.clock.one_way_us(now, sent_us));
    let result = {
        let Outputs { open, scheduler } = &mut *outputs;
        let mut sink = Connections(open);
        scheduler.send_batch(messages, now, &bridge.clock, &mut Instant::now, &mut sink)
    };
    wake.notify_one();
    result.map(|failures| SendReceipt {
        now_us: bridge.clock.micros(now),
        failures,
    })
}

/// A non-destructive snapshot of the window and session timing, for devtools reads.
#[tauri::command]
fn midi_stats(bridge: State<Bridge>) -> StatsSnapshot {
    bridge.outputs.0.lock().unwrap().scheduler.snapshot()
}

/// Logs page lines, one record per entry, in call order. A sync command, like the `midi_*` ones, so
/// calls are handled in the order they arrive; each entry is one line with no trailing newline.
#[tauri::command]
fn log_lines(lines: Vec<String>) {
    for line in lines {
        log::info!(target: "page", "{line}");
    }
}

/// No `log` macro here: the plugin writes on the calling thread, and this function holds the outputs
/// mutex for its whole loop, so a log call would be file I/O under the lock. The stats thread rolls
/// the lateness histograms out of the same mutex instead.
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
                let mut clock = Instant::now;
                scheduler.drain_due(now, &mut clock, &mut sink);
            }
            Some(at) => outputs = wake.wait_timeout(outputs, at - now).unwrap().0,
        }
    }
}

/// The scheduler thread's QoS as it started, reported to `.setup()` because the thread starts before
/// the log plugin installs its logger.
#[derive(Debug, PartialEq, Eq)]
enum SchedulerQos {
    UserInteractive,
    Skipped,
    Failed(i32),
}

impl std::fmt::Display for SchedulerQos {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            SchedulerQos::UserInteractive => f.write_str("user-interactive"),
            SchedulerQos::Skipped => f.write_str("skipped by EP133_SKIP_QOS"),
            SchedulerQos::Failed(code) => write!(f, "failed: {code}"),
        }
    }
}

/// Raises the calling thread to `QOS_CLASS_USER_INTERACTIVE` and returns the call's result.
#[cfg(target_os = "macos")]
fn set_user_interactive_qos() -> i32 {
    // SAFETY: changes only the calling thread's QoS and passes no pointers.
    unsafe {
        libc::pthread_set_qos_class_self_np(libc::qos_class_t::QOS_CLASS_USER_INTERACTIVE, 0)
    }
}

/// Takes the skip value rather than reading the environment, so the tests never touch it.
fn scheduler_qos(skip: Option<&OsStr>, set_qos: impl FnOnce() -> i32) -> SchedulerQos {
    if skip == Some(OsStr::new("1")) {
        return SchedulerQos::Skipped;
    }
    match set_qos() {
        0 => SchedulerQos::UserInteractive,
        code => SchedulerQos::Failed(code),
    }
}

/// Logs the lateness window and session every [`STATS_MS`]. The outputs lock covers only the roll
/// and the session copy; formatting and the `log` calls run with it released, so the logger's file
/// I/O cannot hold up the scheduler.
fn run_stats(shared: SharedOutputs) {
    let (lock, _) = &*shared;
    loop {
        std::thread::sleep(Duration::from_millis(STATS_MS));
        let (window, session) = {
            let mut outputs = lock.lock().unwrap();
            (outputs.scheduler.roll(), outputs.scheduler.session_snapshot())
        };
        if window.is_empty() {
            continue;
        }
        log::info!(target: "timing", "{}", summary_line("window", &window));
        log::info!(target: "timing", "{}", summary_line("session", &session));
    }
}

fn main() {
    // Captured before the builder runs, so it predates the page's time origin and every reading
    // the page sends back is after it.
    let clock = MonoClock::new(Instant::now());
    let outputs = SharedOutputs::default();
    let scheduler = outputs.clone();
    // `sync_channel(1)` fits the one result, so the send never blocks the scheduler thread.
    let (qos_tx, qos_rx) = std::sync::mpsc::sync_channel(1);
    std::thread::Builder::new()
        .name("midi-scheduler".into())
        .spawn(move || {
            let skip = std::env::var_os("EP133_SKIP_QOS");
            let _ = qos_tx.send(scheduler_qos(skip.as_deref(), set_user_interactive_qos));
            run_scheduler(scheduler);
        })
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
        // Same targets as the defaults (Stdout and the LogDir file under ~/Library/Logs/<identifier>/),
        // with the file name set. The plugin builds the active path with `Path::with_extension("log")`,
        // so the default name `koko.133studio` would collapse to `koko.log`; with the `.log` suffix
        // included the file stays `koko.133studio.log`. KeepSome renames a full file to
        // koko.133studio.log_<date>.log instead of deleting it, so a hardware run keeps its evidence.
        .plugin(
            tauri_plugin_log::Builder::new()
                .targets([
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Stdout),
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::LogDir {
                        file_name: Some("koko.133studio.log".into()),
                    }),
                ])
                .level(log::LevelFilter::Info)
                .max_file_size(LOG_MAX_BYTES)
                .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepSome(5))
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(Bridge {
            clock,
            outputs,
            inputs: Mutex::default(),
            enumerator: Mutex::default(),
        })
        .invoke_handler(tauri::generate_handler![
            midi_ports,
            midi_open_input,
            midi_close_input,
            midi_open_output,
            midi_close_output,
            midi_clock,
            midi_send,
            midi_stats,
            log_lines,
        ])
        .setup(move |app| {
            let log_dir = app.path().app_log_dir().map_or_else(
                |error| format!("unavailable: {error}"),
                |dir| dir.display().to_string(),
            );
            log::info!(
                "{} {} starting, log folder {log_dir}",
                app.package_info().name,
                app.package_info().version
            );
            // Logged here, not on the scheduler thread: that thread starts before the log plugin
            // installs its logger, so a log call there at start can be dropped.
            match qos_rx.recv() {
                Ok(SchedulerQos::Failed(code)) => log::warn!("scheduler QoS: failed: {code}"),
                Ok(qos) => log::info!("scheduler QoS: {qos}"),
                Err(_) => log::warn!("scheduler QoS: the scheduler thread stopped before reporting"),
            }
            // midir#78 and the main run loop: the notification client must exist before any midir
            // client, and the run loop is already running here.
            midi_notifications::start(app);
            let stats = app.state::<Bridge>().outputs.clone();
            std::thread::Builder::new()
                .name("midi-stats".into())
                .spawn(move || run_stats(stats))
                .expect("start MIDI stats thread");
            WebviewWindowBuilder::new(app, MAIN_WINDOW, WebviewUrl::App("index.html".into()))
                .title("koko.133studio")
                .inner_size(1440.0, 900.0)
                .initialization_script(include_str!(env!("EP133_POLYFILL_PATH")))
                .disable_drag_drop_handler()
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("run Tauri app");
}

#[cfg(test)]
mod tests {
    use super::{get_or_create, log_lines, scheduler_qos, Connections, SchedulerQos};
    #[cfg(target_os = "macos")]
    use super::set_user_interactive_qos;
    use bridge_core::{Sink, SinkError};
    use std::cell::Cell;
    use std::collections::HashMap;
    use std::ffi::OsStr;
    use std::sync::Mutex;

    /// The page must learn about a closed or unknown output through the receipt, so the newtype
    /// maps a missing id to `NotOpen` without touching CoreMIDI: an empty map creates no client.
    #[test]
    fn the_connection_sink_reports_a_missing_id_as_not_open() {
        let mut open = HashMap::new();
        let mut sink = Connections(&mut open);

        assert_eq!(sink.send("any-id", &[0x90, 60, 100]), Err(SinkError::NotOpen));
        assert!(open.is_empty());
    }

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

    /// The page records `log_lines` forwards, as `(level, message)`. `log` allows one logger per
    /// process, so this module installs its own and no other test may.
    static PAGE_RECORDS: Mutex<Vec<(String, String)>> = Mutex::new(Vec::new());

    struct PageCapture;

    impl log::Log for PageCapture {
        fn enabled(&self, metadata: &log::Metadata) -> bool {
            metadata.target() == "page"
        }

        fn log(&self, record: &log::Record) {
            if record.target() == "page" {
                PAGE_RECORDS
                    .lock()
                    .unwrap()
                    .push((record.level().to_string(), record.args().to_string()));
            }
        }

        fn flush(&self) {}
    }

    static PAGE_CAPTURE: PageCapture = PageCapture;

    #[test]
    fn log_lines_forwards_each_entry_as_one_page_record_in_order() {
        static INSTALL: std::sync::Once = std::sync::Once::new();
        INSTALL.call_once(|| {
            log::set_logger(&PAGE_CAPTURE).expect("install the capturing logger");
            log::set_max_level(log::LevelFilter::Info);
        });
        PAGE_RECORDS.lock().unwrap().clear();

        log_lines(vec!["first page line".into(), "second page line".into()]);

        assert_eq!(
            *PAGE_RECORDS.lock().unwrap(),
            [
                ("INFO".to_string(), "first page line".to_string()),
                ("INFO".to_string(), "second page line".to_string()),
            ]
        );
    }

    #[test]
    fn the_skip_toggle_skips_the_qos_call() {
        let qos = scheduler_qos(Some(OsStr::new("1")), || panic!("must not be called"));
        assert_eq!(qos, SchedulerQos::Skipped);
        assert_eq!(qos.to_string(), "skipped by EP133_SKIP_QOS");
    }

    #[test]
    fn no_skip_value_or_a_value_other_than_one_applies_qos() {
        assert_eq!(scheduler_qos(None, || 0), SchedulerQos::UserInteractive);
        assert_eq!(scheduler_qos(Some(OsStr::new("0")), || 0), SchedulerQos::UserInteractive);
        assert_eq!(SchedulerQos::UserInteractive.to_string(), "user-interactive");
    }

    #[test]
    fn a_failed_qos_call_reports_its_code() {
        let qos = scheduler_qos(None, || 22);
        assert_eq!(qos, SchedulerQos::Failed(22));
        assert_eq!(qos.to_string(), "failed: 22");
    }

    /// Checks the real call on a spawned thread: the call changes the calling thread only, so asking
    /// from the test's own thread would set the wrong one.
    #[cfg(target_os = "macos")]
    #[test]
    fn the_qos_call_sets_user_interactive_on_the_calling_thread() {
        let class = std::thread::spawn(|| {
            assert_eq!(set_user_interactive_qos(), 0);
            let mut class = libc::qos_class_t::QOS_CLASS_UNSPECIFIED;
            let mut priority = 0;
            // SAFETY: both out-parameters point at initialized locals, and the call reads only the
            // current thread.
            let result = unsafe {
                libc::pthread_get_qos_class_np(libc::pthread_self(), &mut class, &mut priority)
            };
            assert_eq!(result, 0);
            class
        })
        .join()
        .expect("the QOS thread");
        assert_eq!(class as u32, libc::qos_class_t::QOS_CLASS_USER_INTERACTIVE as u32);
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
