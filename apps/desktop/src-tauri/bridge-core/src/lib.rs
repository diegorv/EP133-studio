//! The scheduled-send queue and clock mapping behind the MIDI bridge, with no Tauri or midir
//! dependency so they can be unit-tested without ports.

use serde::{Deserialize, Serialize};
use std::cmp::{Ordering, Reverse};
use std::collections::{BinaryHeap, HashMap};
use std::time::{Duration, Instant};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OutMessage {
    pub id: String,
    #[serde(default)]
    pub bytes: Vec<u8>,
    /// When to send, in microseconds since the clock anchor. Absolute on the monotonic clock,
    /// so IPC latency does not shift the note. An unknown key fails to deserialize on purpose:
    /// a stale page that still sends the old `atMs` must not be sent at once.
    #[serde(default)]
    pub deadline_us: Option<f64>,
    /// Drop this output's scheduled messages, like MIDIOutput.clear().
    #[serde(default)]
    pub clear: bool,
}

/// What `midi_send` returns: Rust's clock reading when it handled the batch, in microseconds since
/// the anchor. The page uses it as one free clock-offset sample per resolved send. Failures are
/// reports about ports, not errors of the command, so the receipt carries them.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SendReceipt {
    pub now_us: u64,
    pub failures: Vec<PortFailure>,
}

/// Why a sink refused a send: no connection for the id, or the connection's own error.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum SinkError {
    NotOpen,
    Send(String),
}

impl SinkError {
    fn kind(&self) -> FailureKind {
        match self {
            SinkError::NotOpen => FailureKind::NotOpen,
            SinkError::Send(_) => FailureKind::Send,
        }
    }

    fn message(&self) -> &str {
        match self {
            // The POC's text for a missing id, kept so the page's log reads the same as before.
            SinkError::NotOpen => "MIDI output is not open",
            SinkError::Send(message) => message,
        }
    }
}

/// The two failure kinds as the page reads them.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum FailureKind {
    Send,
    NotOpen,
}

/// One port's collected failure: the first error text, its kind, and a saturating count.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PortFailure {
    pub id: String,
    pub kind: FailureKind,
    pub error: String,
    pub count: u64,
}

/// Upper-inclusive bucket edges in microseconds; a value in `(previous, edge]` lands in `edge`'s
/// bucket, and a final overflow bucket holds anything above the last edge.
const BUCKET_EDGES_US: [u64; 8] = [250, 500, 1_000, 2_000, 3_000, 5_000, 10_000, 20_000];
const BUCKET_COUNT: usize = BUCKET_EDGES_US.len() + 1;

/// Lateness samples in microseconds. Upper-inclusive edges make `p99 = 3 ms` mean that 99% of the
/// samples were at most 3 ms.
#[derive(Default)]
pub struct Histogram {
    count: u64,
    total_us: u64,
    max_us: u64,
    /// One count per edge in [`BUCKET_EDGES_US`], then the overflow bucket.
    buckets: [u64; BUCKET_COUNT],
}

impl Histogram {
    pub fn add(&mut self, value_us: u64) {
        self.count = self.count.saturating_add(1);
        self.total_us = self.total_us.saturating_add(value_us);
        self.max_us = self.max_us.max(value_us);
        let bucket = BUCKET_EDGES_US
            .iter()
            .position(|&edge| value_us <= edge)
            .unwrap_or(BUCKET_EDGES_US.len());
        self.buckets[bucket] = self.buckets[bucket].saturating_add(1);
    }

    /// The smallest upper edge whose cumulative count reaches `ceil(q * count)`, capped at the max.
    /// `None` when nothing was sampled.
    pub fn percentile(&self, q: f64) -> Option<u64> {
        if self.count == 0 {
            return None;
        }
        let rank = ((q * self.count as f64).ceil() as u64).max(1);
        let mut cumulative = 0;
        for (bucket, &edge) in BUCKET_EDGES_US.iter().enumerate() {
            cumulative += self.buckets[bucket];
            if cumulative >= rank {
                return Some(edge.min(self.max_us));
            }
        }
        Some(self.max_us)
    }

    pub fn snapshot(&self) -> HistogramSnapshot {
        HistogramSnapshot {
            count: self.count,
            total_us: self.total_us,
            max_us: self.max_us,
            p50_us: self.percentile(0.5),
            p99_us: self.percentile(0.99),
            buckets: self.buckets,
        }
    }
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistogramSnapshot {
    count: u64,
    total_us: u64,
    max_us: u64,
    /// `None` when the histogram is empty.
    p50_us: Option<u64>,
    /// `None` when the histogram is empty.
    p99_us: Option<u64>,
    /// One count per bucket, overflow last.
    buckets: [u64; BUCKET_COUNT],
}

/// One series' window and cumulative histograms. Every sample goes into both; only `roll` clears
/// the window.
#[derive(Default)]
struct Series {
    window: Histogram,
    session: Histogram,
}

impl Series {
    fn add(&mut self, value_us: u64) {
        self.window.add(value_us);
        self.session.add(value_us);
    }

    fn roll(&mut self) -> HistogramSnapshot {
        std::mem::take(&mut self.window).snapshot()
    }
}

/// The four lateness series, as a snapshot. Names are stable: 52, 55, 56 and HC-33 read them.
#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeriesSet {
    /// Deadline to the `now` `drain_due` received.
    wake: HistogramSnapshot,
    /// Deadline to just before each sink send, on a fresh clock read per entry.
    send: HistogramSnapshot,
    /// Scheduled time already passed when a batch arrived, measured in Rust.
    late_on_arrival: HistogramSnapshot,
    /// Page to Rust, one way: batch sentUs to command start.
    ipc: HistogramSnapshot,
}

impl SeriesSet {
    pub fn is_empty(&self) -> bool {
        self.wake.count == 0
            && self.send.count == 0
            && self.late_on_arrival.count == 0
            && self.ipc.count == 0
    }
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatsSnapshot {
    window: SeriesSet,
    session: SeriesSet,
}

#[derive(Default)]
pub struct Stats {
    wake: Series,
    send: Series,
    late_on_arrival: Series,
    ipc: Series,
}

impl Stats {
    fn add_wake(&mut self, value_us: u64) {
        self.wake.add(value_us);
    }

    fn add_send(&mut self, value_us: u64) {
        self.send.add(value_us);
    }

    fn add_late_on_arrival(&mut self, value_us: u64) {
        self.late_on_arrival.add(value_us);
    }

    fn add_ipc(&mut self, value_us: u64) {
        self.ipc.add(value_us);
    }

    fn roll(&mut self) -> SeriesSet {
        SeriesSet {
            wake: self.wake.roll(),
            send: self.send.roll(),
            late_on_arrival: self.late_on_arrival.roll(),
            ipc: self.ipc.roll(),
        }
    }

    fn snapshot(&self) -> StatsSnapshot {
        StatsSnapshot {
            window: SeriesSet {
                wake: self.wake.window.snapshot(),
                send: self.send.window.snapshot(),
                late_on_arrival: self.late_on_arrival.window.snapshot(),
                ipc: self.ipc.window.snapshot(),
            },
            session: self.session(),
        }
    }

    fn session(&self) -> SeriesSet {
        SeriesSet {
            wake: self.wake.session.snapshot(),
            send: self.send.session.snapshot(),
            late_on_arrival: self.late_on_arrival.session.snapshot(),
            ipc: self.ipc.session.snapshot(),
        }
    }
}

/// One `lateness <scope> ...` line naming all four series. Empty series print as `<name> n=0`, and
/// milliseconds keep the POC's two decimals.
pub fn summary_line(scope: &str, series: &SeriesSet) -> String {
    let parts = [
        ("wake", &series.wake),
        ("send", &series.send),
        ("late_on_arrival", &series.late_on_arrival),
        ("ipc", &series.ipc),
    ]
    .map(|(name, histogram)| format_histogram(name, histogram));
    format!("lateness {scope} {}", parts.join(" | "))
}

fn format_histogram(name: &str, histogram: &HistogramSnapshot) -> String {
    if histogram.count == 0 {
        return format!("{name} n=0");
    }
    format!(
        "{name} n={} mean={:.2} p50={:.2} p99={:.2} max={:.2}",
        histogram.count,
        histogram.total_us as f64 / histogram.count as f64 / 1000.0,
        histogram.p50_us.unwrap_or(0) as f64 / 1000.0,
        histogram.p99_us.unwrap_or(0) as f64 / 1000.0,
        histogram.max_us as f64 / 1000.0,
    )
}

/// A destination for immediate and scheduled sends.
pub trait Sink {
    fn send(&mut self, id: &str, bytes: &[u8]) -> Result<(), SinkError>;
}

/// Removes and returns every open connection in `open` whose id is not in `listed`, sorted by id.
/// Ids are compared only, so a port renamed under the same id is kept. Fires nothing: the caller
/// closes the returned connections and reports them.
pub fn take_vanished<C>(open: &mut HashMap<String, C>, listed: &[&str]) -> Vec<(String, C)> {
    let mut vanished: Vec<String> = open
        .keys()
        .filter(|id| !listed.contains(&id.as_str()))
        .cloned()
        .collect();
    vanished.sort();
    vanished
        .into_iter()
        .filter_map(|id| open.remove(&id).map(|connection| (id, connection)))
        .collect()
}

/// The process's monotonic clock, as an anchor the page's clock offset is measured from. Both
/// halves count `mach_absolute_time` ticks on macOS and neither advances during sleep, so the
/// offset between them is constant for the life of the page.
pub struct MonoClock {
    anchor: Instant,
}

impl MonoClock {
    /// The anchor must predate the page's time origin, so every page reading is after it.
    pub fn new(anchor: Instant) -> Self {
        Self { anchor }
    }

    /// Microseconds since the anchor, saturating to 0 for an `Instant` before it.
    pub fn micros(&self, now: Instant) -> u64 {
        u64::try_from(now.saturating_duration_since(self.anchor).as_micros()).unwrap_or(u64::MAX)
    }

    /// Maps a deadline in microseconds since the anchor onto an `Instant`. A deadline at or below 0
    /// is the anchor, which is always due. A value that cannot be represented returns an error
    /// instead of panicking.
    pub fn deadline(&self, deadline_us: f64) -> Result<Instant, String> {
        if !deadline_us.is_finite() {
            return Err("invalid deadline".to_string());
        }
        if deadline_us <= 0.0 {
            return Ok(self.anchor);
        }
        let delay = Duration::try_from_secs_f64(deadline_us / 1_000_000.0)
            .map_err(|_| "invalid deadline".to_string())?;
        self.anchor
            .checked_add(delay)
            .ok_or_else(|| "invalid deadline".to_string())
    }

    /// The page-to-Rust one-way sample: the page's reading of this clock at send time against
    /// Rust's reading now. The page's 1 ms coarsening can make a real sample negative.
    pub fn one_way_us(&self, now: Instant, sent_us: f64) -> u64 {
        if !sent_us.is_finite() {
            return 0;
        }
        let now_us = self.micros(now) as f64;
        if sent_us >= now_us {
            return 0;
        }
        (now_us - sent_us) as u64
    }
}

struct Entry {
    deadline: Instant,
    sequence: u64,
    id: String,
    bytes: Vec<u8>,
}

impl PartialEq for Entry {
    fn eq(&self, other: &Self) -> bool {
        self.deadline == other.deadline && self.sequence == other.sequence
    }
}

impl Eq for Entry {}

impl Ord for Entry {
    fn cmp(&self, other: &Self) -> Ordering {
        self.deadline
            .cmp(&other.deadline)
            .then(self.sequence.cmp(&other.sequence))
    }
}

impl PartialOrd for Entry {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

#[derive(Default)]
pub struct Scheduler {
    /// Ordered by deadline, then by sequence so equal deadlines keep send order.
    queue: BinaryHeap<Reverse<Entry>>,
    next: u64,
    stats: Stats,
    /// First-seen order, one record per (id, kind), emptied by `send_batch`'s `Ok`.
    failures: Vec<PortFailure>,
}

impl Scheduler {
    /// Records one sink error under the same lock as the queue. The kind is part of the key, so an
    /// id holds at most two records however many sends fail.
    fn record_failure(&mut self, id: &str, error: SinkError) {
        let kind = error.kind();
        if let Some(record) = self
            .failures
            .iter_mut()
            .find(|record| record.id == id && record.kind == kind)
        {
            record.count = record.count.saturating_add(1);
            return;
        }
        self.failures.push(PortFailure {
            id: id.to_string(),
            kind,
            error: error.message().to_string(),
            count: 1,
        });
    }

    /// Drops an id's records. The open and close commands call it, so a record from an old
    /// connection cannot mark a reopened or closed port.
    pub fn forget_failures(&mut self, id: &str) {
        self.failures.retain(|record| record.id != id);
    }

    /// Drops the queued messages for one output, leaving the others.
    pub fn clear(&mut self, id: &str) {
        self.queue.retain(|Reverse(entry)| entry.id != id);
    }

    /// Removes every open connection whose id is not in `listed` and drops its queued sends.
    pub fn drop_vanished<C>(
        &mut self,
        open: &mut HashMap<String, C>,
        listed: &[&str],
    ) -> Vec<(String, C)> {
        let vanished = take_vanished(open, listed);
        for (id, _) in &vanished {
            self.clear(id);
        }
        vanished
    }

    /// Sends every queued message whose deadline is at or before `now`, in order. A sink error is
    /// recorded for the caller; the scheduler thread keeps running so one failed port does not
    /// stall others.
    pub fn drain_due(
        &mut self,
        now: Instant,
        clock: &mut dyn FnMut() -> Instant,
        sink: &mut dyn Sink,
    ) {
        while let Some(Reverse(entry)) = self.queue.peek() {
            if entry.deadline > now {
                break;
            }
            let Reverse(entry) = self.queue.pop().unwrap();
            // `wake` uses the single `now` of this drain; `send` reads the clock per entry so a
            // burst (a chord) shows each send's own lateness instead of under-reporting it.
            let send_at = clock();
            if let Err(error) = sink.send(&entry.id, &entry.bytes) {
                self.record_failure(&entry.id, error);
            }
            self.stats
                .add_wake(now.saturating_duration_since(entry.deadline).as_micros() as u64);
            self.stats.add_send(
                send_at
                    .saturating_duration_since(entry.deadline)
                    .as_micros() as u64,
            );
        }
    }

    /// The earliest deadline among queued messages, for the scheduler thread's wait.
    pub fn next_deadline(&self) -> Option<Instant> {
        self.queue.peek().map(|Reverse(entry)| entry.deadline)
    }

    /// Applies one batch in order: clear, immediate send, or queue. Keeps going after a port
    /// failure, which it collects; the `Err` is only for an error that is not about a port, and it
    /// leaves the collected records for the next batch.
    pub fn send_batch(
        &mut self,
        messages: Vec<OutMessage>,
        now: Instant,
        mono: &MonoClock,
        clock: &mut dyn FnMut() -> Instant,
        sink: &mut dyn Sink,
    ) -> Result<Vec<PortFailure>, String> {
        // A due entry must go out before anything in this batch, or a new note-on can overtake the
        // note-off it was meant to follow. Its samples land in `wake` and `send`, like any drain.
        self.drain_due(now, &mut *clock, &mut *sink);
        let mut failure: Option<String> = None;
        for message in messages {
            if message.clear {
                self.clear(&message.id);
                continue;
            }
            let Some(deadline_us) = message.deadline_us else {
                // Untimed: pad previews, file-protocol sends, an explicit clear. Never a lateness
                // sample, since they are meant to go out at once.
                if let Err(error) = sink.send(&message.id, &message.bytes) {
                    self.record_failure(&message.id, error);
                }
                continue;
            };
            match mono.deadline(deadline_us) {
                Ok(at) if at <= now => {
                    // Only a scheduled message that arrived late is a lateness sample.
                    self.stats.add_late_on_arrival(
                        now.saturating_duration_since(at).as_micros() as u64,
                    );
                    if let Err(error) = sink.send(&message.id, &message.bytes) {
                        self.record_failure(&message.id, error);
                    }
                }
                Ok(at) => {
                    let sequence = self.next;
                    self.next += 1;
                    self.queue.push(Reverse(Entry {
                        deadline: at,
                        sequence,
                        id: message.id,
                        bytes: message.bytes,
                    }));
                }
                Err(error) => {
                    failure.get_or_insert(error);
                }
            }
        }
        match failure {
            Some(error) => Err(error),
            None => Ok(std::mem::take(&mut self.failures)),
        }
    }

    pub fn add_ipc(&mut self, late_us: u64) {
        self.stats.add_ipc(late_us);
    }

    /// Returns the window histograms and resets them; the session histograms keep accumulating.
    pub fn roll(&mut self) -> SeriesSet {
        self.stats.roll()
    }

    /// A non-destructive snapshot of the window and session histograms.
    pub fn snapshot(&self) -> StatsSnapshot {
        self.stats.snapshot()
    }

    /// Only the cumulative session histograms, for the stats thread's second line.
    pub fn session_snapshot(&self) -> SeriesSet {
        self.stats.session()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW_US: f64 = 1_000_000.0;

    /// One anchor and one `now` [`NOW_US`] after it, which every deadline in a test is relative to.
    fn fixture() -> (MonoClock, Instant) {
        let base = Instant::now();
        (MonoClock::new(base), base + Duration::from_micros(NOW_US as u64))
    }

    #[derive(Default)]
    struct FakeSink {
        sent: Vec<(String, Vec<u8>)>,
    }

    impl Sink for FakeSink {
        fn send(&mut self, id: &str, bytes: &[u8]) -> Result<(), SinkError> {
            self.sent.push((id.to_string(), bytes.to_vec()));
            Ok(())
        }
    }

    /// Fails for the ids in `fail_ids`, which models a closed or unknown output.
    struct FailingSink {
        sent: Vec<(String, Vec<u8>)>,
        fail_ids: Vec<&'static str>,
    }

    impl Sink for FailingSink {
        fn send(&mut self, id: &str, bytes: &[u8]) -> Result<(), SinkError> {
            if self.fail_ids.contains(&id) {
                return Err(SinkError::NotOpen);
            }
            self.sent.push((id.to_string(), bytes.to_vec()));
            Ok(())
        }
    }

    /// Records the sends it accepts and fails the ids in `plan` with the next error in their list,
    /// repeating the last one. One plan per failing id, so a batch can fail the same id twice with
    /// different texts.
    struct ScriptedSink {
        sent: Vec<(String, Vec<u8>)>,
        plan: Vec<(&'static str, Vec<SinkError>)>,
        served: Vec<usize>,
    }

    impl ScriptedSink {
        fn new(plan: Vec<(&'static str, Vec<SinkError>)>) -> Self {
            let served = vec![0; plan.len()];
            Self {
                sent: Vec::new(),
                plan,
                served,
            }
        }
    }

    impl Sink for ScriptedSink {
        fn send(&mut self, id: &str, bytes: &[u8]) -> Result<(), SinkError> {
            for (index, (planned_id, errors)) in self.plan.iter().enumerate() {
                if *planned_id != id {
                    continue;
                }
                let served = self.served[index];
                self.served[index] += 1;
                let error = errors
                    .get(served)
                    .or_else(|| errors.last())
                    .expect("a scripted error")
                    .clone();
                return Err(error);
            }
            self.sent.push((id.to_string(), bytes.to_vec()));
            Ok(())
        }
    }

    fn msg(id: &str, byte: u8, deadline_us: Option<f64>) -> OutMessage {
        OutMessage {
            id: id.to_string(),
            bytes: vec![byte],
            deadline_us,
            clear: false,
        }
    }

    fn clear_msg(id: &str) -> OutMessage {
        OutMessage {
            id: id.to_string(),
            bytes: Vec::new(),
            deadline_us: None,
            clear: true,
        }
    }

    #[test]
    fn deadline_rejects_values_it_cannot_represent() {
        let (clock, _) = fixture();
        for value in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY, 1e308, 1e25] {
            assert!(clock.deadline(value).is_err(), "deadline_us = {value}");
        }
    }

    #[test]
    fn deadline_maps_microseconds_onto_the_anchor() {
        let base = Instant::now();
        let clock = MonoClock::new(base);
        assert_eq!(clock.deadline(0.0).unwrap(), base);
        assert_eq!(clock.deadline(-5.0).unwrap(), base);
        assert_eq!(
            clock.deadline(1500.0).unwrap(),
            base + Duration::from_micros(1500)
        );
    }

    #[test]
    fn micros_counts_from_the_anchor_and_saturates_before_it() {
        let base = Instant::now();
        let clock = MonoClock::new(base);
        assert_eq!(clock.micros(base + Duration::from_micros(2500)), 2500);
        let before = base.checked_sub(Duration::from_micros(1)).unwrap();
        assert_eq!(clock.micros(before), 0);
    }

    #[test]
    fn one_way_us_measures_the_page_to_rust_lag() {
        let base = Instant::now();
        let clock = MonoClock::new(base);
        let now = base + Duration::from_micros(10_000);
        assert_eq!(clock.one_way_us(now, 8_500.0), 1500);
        assert_eq!(clock.one_way_us(now, 10_500.0), 0);
        assert_eq!(clock.one_way_us(now, f64::NAN), 0);
    }

    #[test]
    fn out_message_reads_deadline_us_and_rejects_at_ms() {
        let accepted: OutMessage =
            serde_json::from_str(r#"{"id":"a","bytes":[1],"deadlineUs":5}"#).unwrap();
        assert_eq!(accepted.id, "a");
        assert_eq!(accepted.bytes, vec![1]);
        assert_eq!(accepted.deadline_us, Some(5.0));

        assert!(serde_json::from_str::<OutMessage>(r#"{"id":"a","bytes":[1],"atMs":5}"#).is_err());
    }

    #[test]
    fn send_batch_sends_due_deadlines_at_once_and_queues_a_later_one() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        scheduler
            .send_batch(
                vec![
                    msg("due", 0x01, Some(NOW_US)),
                    msg("late", 0x02, Some(NOW_US - 3_000.0)),
                    msg("later", 0x03, Some(NOW_US + 1_500.0)),
                    msg("untimed", 0x04, None),
                ],
                now,
                &clock,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();

        assert_eq!(
            sink.sent,
            vec![
                ("due".to_string(), vec![0x01]),
                ("late".to_string(), vec![0x02]),
                ("untimed".to_string(), vec![0x04]),
            ]
        );
        assert_eq!(
            scheduler.next_deadline(),
            Some(now + Duration::from_micros(1_500))
        );
    }

    #[test]
    fn drains_by_deadline_then_sequence() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        let batch = vec![
            msg("b", 0x02, Some(NOW_US + 20_000.0)),
            msg("a", 0x01, Some(NOW_US + 10_000.0)),
            msg("c", 0x03, Some(NOW_US + 10_000.0)),
        ];
        scheduler
            .send_batch(batch, now, &clock, &mut Instant::now, &mut sink)
            .unwrap();
        assert!(sink.sent.is_empty());

        scheduler.drain_due(
            now + Duration::from_millis(30),
            &mut Instant::now,
            &mut sink,
        );

        assert_eq!(
            sink.sent,
            vec![
                ("a".to_string(), vec![0x01]),
                ("c".to_string(), vec![0x03]),
                ("b".to_string(), vec![0x02]),
            ]
        );
    }

    #[test]
    fn clear_drops_only_that_output() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        let batch = vec![
            msg("a", 0x01, Some(NOW_US + 10_000.0)),
            msg("a", 0x02, Some(NOW_US + 20_000.0)),
            msg("b", 0x03, Some(NOW_US + 10_000.0)),
        ];
        scheduler
            .send_batch(batch, now, &clock, &mut Instant::now, &mut sink)
            .unwrap();

        scheduler
            .send_batch(
                vec![clear_msg("a")],
                now,
                &clock,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();
        scheduler.drain_due(
            now + Duration::from_millis(100),
            &mut Instant::now,
            &mut sink,
        );

        assert_eq!(sink.sent, vec![("b".to_string(), vec![0x03])]);
    }

    #[test]
    fn due_entries_are_sent_before_a_new_batch() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        let batch = vec![
            msg("a", 0x01, Some(NOW_US + 10_000.0)),
            msg("a", 0x02, Some(NOW_US + 100_000.0)),
        ];
        scheduler
            .send_batch(batch, now, &clock, &mut Instant::now, &mut sink)
            .unwrap();
        assert!(sink.sent.is_empty());

        let batch = vec![msg("a", 0xAA, None)];
        scheduler
            .send_batch(
                batch,
                now + Duration::from_millis(20),
                &clock,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();

        assert_eq!(
            sink.sent,
            vec![("a".to_string(), vec![0x01]), ("a".to_string(), vec![0xAA])]
        );
        assert_eq!(
            scheduler.next_deadline(),
            Some(now + Duration::from_millis(100))
        );
    }

    #[test]
    fn a_bad_timestamp_skips_only_its_own_message() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        let batch = vec![
            msg("a", 0x01, None),
            msg("b", 0x02, Some(1e308)),
            msg("c", 0x03, None),
            msg("d", 0x04, Some(NOW_US + 50_000.0)),
        ];

        let error = scheduler
            .send_batch(batch, now, &clock, &mut Instant::now, &mut sink)
            .unwrap_err();
        assert!(!error.is_empty());
        assert_eq!(
            sink.sent,
            vec![("a".to_string(), vec![0x01]), ("c".to_string(), vec![0x03])]
        );
        assert_eq!(
            scheduler.next_deadline(),
            Some(now + Duration::from_millis(50))
        );

        scheduler
            .send_batch(
                vec![msg("a", 0x05, None)],
                now,
                &clock,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();
        assert_eq!(
            sink.sent,
            vec![
                ("a".to_string(), vec![0x01]),
                ("c".to_string(), vec![0x03]),
                ("a".to_string(), vec![0x05]),
            ]
        );
    }

    #[test]
    fn drain_continues_past_a_failing_output() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FailingSink {
            sent: Vec::new(),
            fail_ids: vec!["missing"],
        };
        let batch = vec![
            msg("missing", 0x01, Some(NOW_US + 10_000.0)),
            msg("open", 0x02, Some(NOW_US + 20_000.0)),
        ];
        scheduler
            .send_batch(batch, now, &clock, &mut Instant::now, &mut sink)
            .unwrap();

        scheduler.drain_due(
            now + Duration::from_millis(100),
            &mut Instant::now,
            &mut sink,
        );

        assert_eq!(sink.sent, vec![("open".to_string(), vec![0x02])]);
        assert_eq!(scheduler.next_deadline(), None);
        // The failure is reported now; 33's rule that the drain keeps going past it stands.
        assert_eq!(
            scheduler
                .send_batch(vec![], now, &clock, &mut Instant::now, &mut sink)
                .unwrap(),
            vec![PortFailure {
                id: "missing".to_string(),
                kind: FailureKind::NotOpen,
                error: "MIDI output is not open".to_string(),
                count: 1,
            }]
        );
    }

    #[test]
    fn an_entry_due_exactly_now_is_sent() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        scheduler
            .send_batch(
                vec![msg("a", 0x01, Some(NOW_US + 10_000.0))],
                now,
                &clock,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();

        scheduler.drain_due(
            now + Duration::from_millis(10),
            &mut Instant::now,
            &mut sink,
        );

        assert_eq!(sink.sent, vec![("a".to_string(), vec![0x01])]);
    }

    #[test]
    fn equal_deadlines_keep_send_order() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        let batch = vec![
            msg("a", 0x01, Some(NOW_US + 10_000.0)),
            msg("b", 0x02, Some(NOW_US + 10_000.0)),
            msg("c", 0x03, Some(NOW_US + 10_000.0)),
        ];
        scheduler
            .send_batch(batch, now, &clock, &mut Instant::now, &mut sink)
            .unwrap();

        scheduler.drain_due(
            now + Duration::from_millis(10),
            &mut Instant::now,
            &mut sink,
        );

        assert_eq!(
            sink.sent,
            vec![
                ("a".to_string(), vec![0x01]),
                ("b".to_string(), vec![0x02]),
                ("c".to_string(), vec![0x03]),
            ]
        );
    }

    #[test]
    fn an_immediate_send_error_does_not_stop_the_batch_and_is_reported() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FailingSink {
            sent: Vec::new(),
            fail_ids: vec!["b"],
        };

        let failures = scheduler
            .send_batch(
                vec![
                    msg("a", 0x01, None),
                    msg("b", 0x02, None),
                    msg("c", 0x03, None),
                ],
                now,
                &clock,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();

        assert_eq!(
            failures,
            vec![PortFailure {
                id: "b".to_string(),
                kind: FailureKind::NotOpen,
                error: "MIDI output is not open".to_string(),
                count: 1,
            }]
        );
        assert_eq!(
            sink.sent,
            vec![("a".to_string(), vec![0x01]), ("c".to_string(), vec![0x03])]
        );
    }

    #[test]
    fn failures_are_grouped_by_id_and_kind_in_first_seen_order() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = ScriptedSink::new(vec![
            (
                "b",
                vec![
                    SinkError::Send("first".to_string()),
                    SinkError::Send("second".to_string()),
                ],
            ),
            ("c", vec![SinkError::NotOpen]),
        ]);

        let failures = scheduler
            .send_batch(
                vec![
                    msg("b", 0x01, None),
                    msg("b", 0x02, None),
                    msg("c", 0x03, None),
                ],
                now,
                &clock,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();

        assert_eq!(
            failures,
            vec![
                PortFailure {
                    id: "b".to_string(),
                    kind: FailureKind::Send,
                    error: "first".to_string(),
                    count: 2,
                },
                PortFailure {
                    id: "c".to_string(),
                    kind: FailureKind::NotOpen,
                    error: "MIDI output is not open".to_string(),
                    count: 1,
                },
            ]
        );
    }

    #[test]
    fn a_drained_failure_reaches_the_next_batch_and_empties_the_collector() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FailingSink {
            sent: Vec::new(),
            fail_ids: vec!["b"],
        };
        scheduler
            .send_batch(
                vec![msg("b", 0x01, Some(NOW_US + 10_000.0))],
                now,
                &clock,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();

        // `drain_due` returns nothing to its caller: the failure waits in the scheduler.
        scheduler.drain_due(
            now + Duration::from_millis(100),
            &mut Instant::now,
            &mut sink,
        );

        assert_eq!(
            scheduler
                .send_batch(vec![], now, &clock, &mut Instant::now, &mut sink)
                .unwrap(),
            vec![PortFailure {
                id: "b".to_string(),
                kind: FailureKind::NotOpen,
                error: "MIDI output is not open".to_string(),
                count: 1,
            }]
        );
        assert_eq!(
            scheduler
                .send_batch(vec![], now, &clock, &mut Instant::now, &mut sink)
                .unwrap(),
            vec![]
        );
    }

    #[test]
    fn forget_failures_drops_only_that_ids_records() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FailingSink {
            sent: Vec::new(),
            fail_ids: vec!["b", "c"],
        };
        scheduler
            .send_batch(
                vec![msg("b", 0x01, Some(NOW_US + 10_000.0))],
                now,
                &clock,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();
        scheduler
            .send_batch(
                vec![msg("c", 0x02, Some(NOW_US + 10_000.0))],
                now,
                &clock,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();
        scheduler.drain_due(
            now + Duration::from_millis(100),
            &mut Instant::now,
            &mut sink,
        );

        scheduler.forget_failures("b");

        assert_eq!(
            scheduler
                .send_batch(vec![], now, &clock, &mut Instant::now, &mut sink)
                .unwrap(),
            vec![PortFailure {
                id: "c".to_string(),
                kind: FailureKind::NotOpen,
                error: "MIDI output is not open".to_string(),
                count: 1,
            }]
        );
    }

    #[test]
    fn a_bad_deadline_keeps_the_failures_for_the_next_batch() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FailingSink {
            sent: Vec::new(),
            fail_ids: vec!["b"],
        };

        let error = scheduler
            .send_batch(
                vec![msg("b", 0x01, None), msg("late", 0x02, Some(1e308))],
                now,
                &clock,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap_err();
        assert!(!error.is_empty());

        assert_eq!(
            scheduler
                .send_batch(vec![], now, &clock, &mut Instant::now, &mut sink)
                .unwrap(),
            vec![PortFailure {
                id: "b".to_string(),
                kind: FailureKind::NotOpen,
                error: "MIDI output is not open".to_string(),
                count: 1,
            }]
        );
    }

    #[test]
    fn a_failure_count_saturates_instead_of_overflowing() {
        let mut scheduler = Scheduler::default();

        scheduler.record_failure("b", SinkError::Send("x".to_string()));
        scheduler.failures[0].count = u64::MAX;
        scheduler.record_failure("b", SinkError::Send("y".to_string()));

        assert_eq!(scheduler.failures.len(), 1);
        assert_eq!(scheduler.failures[0].count, u64::MAX);
        assert_eq!(scheduler.failures[0].error, "x");
    }

    #[test]
    fn immediate_failures_are_reported_per_port_and_the_rest_still_sends() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = ScriptedSink::new(vec![("b", vec![SinkError::Send("x".to_string())])]);

        let failures = scheduler
            .send_batch(
                vec![msg("a", 0x01, None), msg("b", 0x02, None), msg("a", 0x03, None)],
                now,
                &clock,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();

        assert_eq!(
            sink.sent,
            vec![("a".to_string(), vec![0x01]), ("a".to_string(), vec![0x03])]
        );
        assert_eq!(
            failures,
            vec![PortFailure {
                id: "b".to_string(),
                kind: FailureKind::Send,
                error: "x".to_string(),
                count: 1,
            }]
        );
    }

    #[test]
    fn histogram_saturates_instead_of_overflowing() {
        let mut histogram = Histogram::default();
        histogram.add(u64::MAX);
        histogram.add(1);
        assert_eq!(histogram.count, 2);
        assert_eq!(histogram.total_us, u64::MAX);
        assert_eq!(histogram.max_us, u64::MAX);
    }

    #[test]
    fn histogram_places_values_at_the_bucket_edges() {
        let mut histogram = Histogram::default();
        for value in [0, 250, 251, 3_000, 3_001, 20_000, 20_001, u64::MAX] {
            histogram.add(value);
        }

        assert_eq!(histogram.count, 8);
        assert_eq!(histogram.max_us, u64::MAX);
        // first bucket holds 0 and 250; overflow holds 20_001 and u64::MAX.
        assert_eq!(histogram.buckets, [2, 1, 0, 0, 1, 1, 0, 1, 2]);
    }

    #[test]
    fn percentiles_use_upper_edges_and_cap_at_the_max() {
        let mut histogram = Histogram::default();
        for _ in 0..99 {
            histogram.add(800);
        }
        histogram.add(25_000);
        assert_eq!(histogram.percentile(0.5), Some(1_000));
        assert_eq!(histogram.percentile(0.99), Some(1_000));
        assert_eq!(histogram.max_us, 25_000);

        let mut histogram = Histogram::default();
        for _ in 0..98 {
            histogram.add(800);
        }
        histogram.add(25_000);
        histogram.add(25_000);
        assert_eq!(histogram.percentile(0.5), Some(1_000));
        assert_eq!(histogram.percentile(0.99), Some(25_000));

        let mut histogram = Histogram::default();
        histogram.add(10);
        assert_eq!(histogram.percentile(0.5), Some(10));
        assert_eq!(histogram.percentile(0.99), Some(10));

        assert_eq!(Histogram::default().percentile(0.5), None);
        assert_eq!(Histogram::default().percentile(0.99), None);
    }

    #[test]
    fn roll_returns_and_clears_only_the_window() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        scheduler.add_ipc(4_000);
        scheduler.add_ipc(6_000);
        scheduler
            .send_batch(
                vec![msg("a", 0x01, Some(NOW_US - 1_000.0))],
                now,
                &clock,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();

        let rolled = scheduler.roll();

        assert_eq!(rolled.ipc.count, 2);
        assert_eq!(rolled.ipc.total_us, 10_000);
        assert_eq!(rolled.ipc.max_us, 6_000);
        assert_eq!(rolled.late_on_arrival.count, 1);
        assert_eq!(rolled.late_on_arrival.total_us, 1_000);
        let snapshot = scheduler.snapshot();
        assert_eq!(snapshot.window.ipc.count, 0);
        assert_eq!(snapshot.window.late_on_arrival.count, 0);
        assert_eq!(snapshot.session.ipc.count, 2);
        assert_eq!(snapshot.session.ipc.total_us, 10_000);
        assert_eq!(snapshot.session.ipc.max_us, 6_000);
        assert_eq!(snapshot.session.late_on_arrival.count, 1);

        scheduler.add_ipc(1_000);
        let snapshot = scheduler.snapshot();
        assert_eq!(snapshot.window.ipc.count, 1);
        assert_eq!(snapshot.session.ipc.count, 3);
    }

    #[test]
    fn late_on_arrival_records_only_past_timed_messages() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        let batch = vec![
            msg("a", 0x01, Some(NOW_US - 2_500.0)),
            msg("b", 0x02, None),
            clear_msg("a"),
            msg("c", 0x03, Some(NOW_US + 100_000.0)),
        ];

        scheduler
            .send_batch(batch, now, &clock, &mut Instant::now, &mut sink)
            .unwrap();

        let snapshot = scheduler.snapshot();
        assert_eq!(snapshot.window.late_on_arrival.count, 1);
        assert_eq!(snapshot.window.late_on_arrival.max_us, 2_500);
        assert_eq!(snapshot.window.wake.count, 0);
        assert_eq!(snapshot.window.send.count, 0);
        assert_eq!(
            sink.sent,
            vec![("a".to_string(), vec![0x01]), ("b".to_string(), vec![0x02])]
        );
    }

    #[test]
    fn late_on_arrival_uses_the_two_instants() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();

        scheduler
            .send_batch(
                vec![msg("a", 0x01, Some(NOW_US - 1_250.0))],
                now,
                &clock,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();

        assert_eq!(scheduler.snapshot().window.late_on_arrival.max_us, 1_250);
    }

    #[test]
    fn wake_uses_the_drain_now_and_send_a_fresh_clock_read_per_entry() {
        let (clock, sent_now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        let batch = vec![
            msg("a", 0x01, Some(NOW_US + 10_000.0)),
            msg("b", 0x02, Some(NOW_US + 10_000.0)),
        ];
        scheduler
            .send_batch(batch, sent_now, &clock, &mut Instant::now, &mut sink)
            .unwrap();

        let now = sent_now + Duration::from_millis(13);
        let mut times = vec![now, sent_now + Duration::from_micros(13_500)];
        let mut clock_read = || times.remove(0);
        scheduler.drain_due(now, &mut clock_read, &mut sink);

        let snapshot = scheduler.snapshot();
        assert_eq!(snapshot.window.wake.count, 2);
        assert_eq!(snapshot.window.wake.total_us, 6_000);
        assert_eq!(snapshot.window.wake.max_us, 3_000);
        assert_eq!(snapshot.window.send.count, 2);
        assert_eq!(snapshot.window.send.total_us, 6_500);
        assert_eq!(snapshot.window.send.max_us, 3_500);
        assert_eq!(
            sink.sent,
            vec![("a".to_string(), vec![0x01]), ("b".to_string(), vec![0x02])]
        );
    }

    #[test]
    fn a_batch_leading_drain_records_wake_and_send() {
        let (clock, sent_now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        scheduler
            .send_batch(
                vec![msg("a", 0x01, Some(NOW_US + 10_000.0))],
                sent_now,
                &clock,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();

        let now = sent_now + Duration::from_millis(12);
        let mut times = vec![sent_now + Duration::from_micros(12_500)];
        let mut clock_read = || times.remove(0);
        scheduler
            .send_batch(
                vec![msg("b", 0x02, None)],
                now,
                &clock,
                &mut clock_read,
                &mut sink,
            )
            .unwrap();

        let snapshot = scheduler.snapshot();
        assert_eq!(snapshot.window.wake.count, 1);
        assert_eq!(snapshot.window.wake.max_us, 2_000);
        assert_eq!(snapshot.window.send.count, 1);
        assert_eq!(snapshot.window.send.max_us, 2_500);
        assert_eq!(snapshot.window.late_on_arrival.count, 0);
        assert_eq!(
            sink.sent,
            vec![("a".to_string(), vec![0x01]), ("b".to_string(), vec![0x02])]
        );
    }

    #[test]
    fn summary_line_formats_each_series_and_an_empty_one() {
        let mut wake = Histogram::default();
        wake.add(800);
        wake.add(800);
        let mut late_on_arrival = Histogram::default();
        late_on_arrival.add(2_500);
        let series = SeriesSet {
            wake: wake.snapshot(),
            send: HistogramSnapshot::default(),
            late_on_arrival: late_on_arrival.snapshot(),
            ipc: HistogramSnapshot::default(),
        };

        assert_eq!(
            summary_line("window", &series),
            "lateness window wake n=2 mean=0.80 p50=0.80 p99=0.80 max=0.80 | send n=0 | \
             late_on_arrival n=1 mean=2.50 p50=2.50 p99=2.50 max=2.50 | ipc n=0"
        );
    }

    #[test]
    fn a_timestamp_at_or_before_now_sends_at_once() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        let batch = vec![
            msg("a", 0x01, Some(NOW_US)),
            msg("b", 0x02, Some(NOW_US - 500_000.0)),
            msg("c", 0x03, None),
        ];

        scheduler
            .send_batch(batch, now, &clock, &mut Instant::now, &mut sink)
            .unwrap();

        assert_eq!(
            sink.sent,
            vec![
                ("a".to_string(), vec![0x01]),
                ("b".to_string(), vec![0x02]),
                ("c".to_string(), vec![0x03]),
            ]
        );
        assert_eq!(scheduler.next_deadline(), None);
    }

    #[test]
    fn take_vanished_removes_only_the_ids_that_are_not_listed() {
        let mut open = HashMap::from([
            ("a".to_string(), 1),
            ("b".to_string(), 2),
            ("c".to_string(), 3),
        ]);

        let vanished = take_vanished(&mut open, &["b", "d"]);

        assert_eq!(vanished, vec![("a".to_string(), 1), ("c".to_string(), 3)]);
        assert_eq!(open, HashMap::from([("b".to_string(), 2)]));
    }

    #[test]
    fn an_empty_listing_takes_every_open_connection() {
        let mut open = HashMap::from([("a".to_string(), 1), ("b".to_string(), 2)]);

        let vanished = take_vanished(&mut open, &[]);

        assert_eq!(vanished, vec![("a".to_string(), 1), ("b".to_string(), 2)]);
        assert!(open.is_empty());
    }

    #[test]
    fn a_listing_of_every_open_id_takes_nothing() {
        let mut open = HashMap::from([("a".to_string(), 1), ("b".to_string(), 2)]);

        assert!(take_vanished(&mut open, &["b", "a", "c"]).is_empty());
        assert_eq!(
            open,
            HashMap::from([("a".to_string(), 1), ("b".to_string(), 2)])
        );
    }

    #[test]
    fn drop_vanished_also_drops_the_queued_sends_of_a_removed_output() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        scheduler
            .send_batch(
                vec![
                    msg("a", 0x01, Some(NOW_US + 10_000.0)),
                    msg("a", 0x02, Some(NOW_US + 20_000.0)),
                    msg("b", 0x03, Some(NOW_US + 10_000.0)),
                ],
                now,
                &clock,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();
        let mut open = HashMap::from([("a".to_string(), 1), ("b".to_string(), 2)]);

        let vanished = scheduler.drop_vanished(&mut open, &["b"]);

        assert_eq!(vanished, vec![("a".to_string(), 1)]);
        assert_eq!(open, HashMap::from([("b".to_string(), 2)]));
        scheduler.drain_due(
            now + Duration::from_millis(100),
            &mut Instant::now,
            &mut sink,
        );
        assert_eq!(sink.sent, vec![("b".to_string(), vec![0x03])]);
    }

    #[test]
    fn drop_vanished_keeps_every_queued_send_when_nothing_vanished() {
        let (clock, now) = fixture();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        scheduler
            .send_batch(
                vec![
                    msg("a", 0x01, Some(NOW_US + 10_000.0)),
                    msg("b", 0x03, Some(NOW_US + 10_000.0)),
                    msg("a", 0x02, Some(NOW_US + 20_000.0)),
                ],
                now,
                &clock,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();
        let mut open = HashMap::from([("a".to_string(), 1), ("b".to_string(), 2)]);

        assert!(scheduler.drop_vanished(&mut open, &["a", "b"]).is_empty());
        assert_eq!(
            scheduler.next_deadline(),
            Some(now + Duration::from_millis(10))
        );

        scheduler.drain_due(
            now + Duration::from_millis(100),
            &mut Instant::now,
            &mut sink,
        );
        assert_eq!(
            sink.sent,
            vec![
                ("a".to_string(), vec![0x01]),
                ("b".to_string(), vec![0x03]),
                ("a".to_string(), vec![0x02]),
            ]
        );
    }
}
