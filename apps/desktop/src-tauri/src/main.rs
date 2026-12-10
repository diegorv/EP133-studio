// EP-133 Studio in a Tauri window. WKWebView has no Web MIDI, so polyfill.js implements the subset
// the Studio uses on top of these midir commands.

use midir::{Ignore, MidiInput, MidiInputConnection, MidiOutput, MidiOutputConnection};
use serde::{Deserialize, Serialize};
use std::cmp::Reverse;
use std::collections::{BinaryHeap, HashMap};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tauri::{State, WebviewUrl, WebviewWindowBuilder};

const CLIENT: &str = "EP-133 Studio POC";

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

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct OutMessage {
    id: String,
    #[serde(default)]
    bytes: Vec<u8>,
    /// When to send, in Unix epoch milliseconds (page: performance.timeOrigin + timestamp).
    /// Absolute, so IPC latency does not shift the note.
    #[serde(default)]
    at_ms: Option<f64>,
    /// Drop this output's scheduled messages, like MIDIOutput.clear().
    #[serde(default)]
    clear: bool,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct Lateness {
    count: u64,
    total_us: u64,
    max_us: u64,
}

impl Lateness {
    fn add(&mut self, late_us: u64) {
        self.count += 1;
        self.total_us += late_us;
        self.max_us = self.max_us.max(late_us);
    }
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct Stats {
    /// Scheduler thread: deadline to actual send.
    scheduled: Lateness,
    /// Page to Rust, one way: batch sentMs to command start.
    ipc: Lateness,
}

#[derive(Default)]
struct Outputs {
    open: HashMap<String, MidiOutputConnection>,
    /// (deadline, sequence, port id, bytes); the sequence keeps equal deadlines in send order.
    queue: BinaryHeap<Reverse<(Instant, u64, String, Vec<u8>)>>,
    next: u64,
    stats: Stats,
}

type SharedOutputs = Arc<(Mutex<Outputs>, Condvar)>;

struct Bridge {
    outputs: SharedOutputs,
    inputs: Mutex<HashMap<String, MidiInputConnection<()>>>,
}

fn epoch_ms() -> f64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0.0, |elapsed| elapsed.as_secs_f64() * 1000.0)
}

fn err(error: impl std::fmt::Display) -> String {
    error.to_string()
}

#[tauri::command]
fn midi_ports() -> Result<Ports, String> {
    let input = MidiInput::new(CLIENT).map_err(err)?;
    let output = MidiOutput::new(CLIENT).map_err(err)?;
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
fn midi_open_input(bridge: State<Bridge>, id: String, on_message: Channel<Vec<u8>>) -> Result<(), String> {
    let mut input = MidiInput::new(CLIENT).map_err(err)?;
    // midir drops SysEx, clock and active sensing by default; Web MIDI with sysex passes all of them.
    input.ignore(Ignore::None);
    let port = input.find_port_by_id(&id).ok_or("MIDI input not found")?;
    let connection = input
        .connect(
            &port,
            "ep133-poc-in",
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
    let output = MidiOutput::new(CLIENT).map_err(err)?;
    let port = output.find_port_by_id(&id).ok_or("MIDI output not found")?;
    let connection = output.connect(&port, "ep133-poc-out").map_err(err)?;
    bridge.outputs.0.lock().unwrap().open.insert(id, connection);
    Ok(())
}

#[tauri::command]
fn midi_close_output(bridge: State<Bridge>, id: String) {
    let mut outputs = bridge.outputs.0.lock().unwrap();
    outputs.queue.retain(|Reverse(entry)| entry.2 != id);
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
    outputs.stats.ipc.add(((now_ms - sent_ms).max(0.0) * 1000.0) as u64);
    let mut failure = None;
    for message in messages {
        if message.clear {
            outputs.queue.retain(|Reverse(entry)| entry.2 != message.id);
        } else if message.at_ms.map_or(true, |at_ms| at_ms <= now_ms) {
            let sent = match outputs.open.get_mut(&message.id) {
                Some(connection) => connection.send(&message.bytes).map_err(err),
                None => Err("MIDI output is not open".to_string()),
            };
            if let Err(error) = sent {
                failure.get_or_insert(error);
            }
        } else {
            let delay_ms = message.at_ms.unwrap_or(now_ms) - now_ms;
            let at = now + Duration::from_secs_f64(delay_ms / 1000.0);
            let sequence = outputs.next;
            outputs.next += 1;
            outputs.queue.push(Reverse((at, sequence, message.id, message.bytes)));
        }
    }
    wake.notify_one();
    failure.map_or(Ok(()), Err)
}

/// Returns and resets the scheduler and IPC timing counters.
#[tauri::command]
fn midi_stats(bridge: State<Bridge>) -> Stats {
    std::mem::take(&mut bridge.outputs.0.lock().unwrap().stats)
}

fn run_scheduler(shared: SharedOutputs) {
    let (lock, wake) = &*shared;
    let mut outputs = lock.lock().unwrap();
    loop {
        let now = Instant::now();
        match outputs.queue.peek().map(|Reverse(entry)| entry.0) {
            None => outputs = wake.wait(outputs).unwrap(),
            Some(at) if at <= now => {
                let Reverse((at, _, id, bytes)) = outputs.queue.pop().unwrap();
                if let Some(connection) = outputs.open.get_mut(&id) {
                    let _ = connection.send(&bytes);
                }
                outputs.stats.scheduled.add(now.duration_since(at).as_micros() as u64);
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
        .manage(Bridge { outputs, inputs: Mutex::default() })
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
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("EP-133 Studio (Tauri POC)")
                .inner_size(1440.0, 900.0)
                .initialization_script(include_str!("../polyfill.js"))
                .disable_drag_drop_handler()
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("run Tauri app");
}
