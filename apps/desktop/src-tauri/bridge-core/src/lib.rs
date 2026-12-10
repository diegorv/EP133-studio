//! The scheduled-send queue and clock mapping behind the MIDI bridge, with no Tauri or midir
//! dependency so they can be unit-tested without ports.

use serde::{Deserialize, Serialize};
use std::cmp::{Ordering, Reverse};
use std::collections::{BinaryHeap, HashMap};
use std::time::{Duration, Instant};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutMessage {
    pub id: String,
    #[serde(default)]
    pub bytes: Vec<u8>,
    /// When to send, in Unix epoch milliseconds (page: performance.timeOrigin + timestamp).
    /// Absolute, so IPC latency does not shift the note.
    #[serde(default)]
    pub at_ms: Option<f64>,
    /// Drop this output's scheduled messages, like MIDIOutput.clear().
    #[serde(default)]
    pub clear: bool,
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
    /// Page to Rust, one way: batch sentMs to command start.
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
    fn send(&mut self, id: &str, bytes: &[u8]) -> Result<(), String>;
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

/// Maps an absolute epoch-millisecond timestamp onto the local monotonic clock. A timestamp at or
/// before `now_ms` means "send now". A value that cannot be represented returns an error instead
/// of panicking.
pub fn deadline(at_ms: f64, now_ms: f64, now: Instant) -> Result<Instant, String> {
    let delay_ms = at_ms - now_ms;
    if delay_ms <= 0.0 {
        return Ok(now);
    }
    let delay = Duration::try_from_secs_f64(delay_ms / 1000.0)
        .map_err(|_| "invalid scheduled time".to_string())?;
    now.checked_add(delay)
        .ok_or_else(|| "invalid scheduled time".to_string())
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
}

impl Scheduler {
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

    /// Sends every queued message whose deadline is at or before `now`, in order. Sink errors are
    /// ignored here; the scheduler thread keeps running so one failed port does not stall others.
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
            let _ = sink.send(&entry.id, &entry.bytes);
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

    /// Applies one batch in order: clear, immediate send, or queue. Keeps going after an error and
    /// returns the first one.
    pub fn send_batch(
        &mut self,
        messages: Vec<OutMessage>,
        now: Instant,
        now_ms: f64,
        clock: &mut dyn FnMut() -> Instant,
        sink: &mut dyn Sink,
    ) -> Result<(), String> {
        // A due entry must go out before anything in this batch, or a new note-on can overtake the
        // note-off it was meant to follow. Its samples land in `wake` and `send`, like any drain.
        self.drain_due(now, &mut *clock, &mut *sink);
        let mut failure: Option<String> = None;
        for message in messages {
            if message.clear {
                self.clear(&message.id);
            } else if message.at_ms.map_or(true, |at_ms| at_ms <= now_ms) {
                // Only a scheduled message that arrived late is a lateness sample: untimed pad
                // previews, file-protocol sends and queued messages would all land near 0 ms.
                if let Some(at_ms) = message.at_ms {
                    self.stats
                        .add_late_on_arrival(((now_ms - at_ms) * 1000.0) as u64);
                }
                if let Err(error) = sink.send(&message.id, &message.bytes) {
                    failure.get_or_insert(error);
                }
            } else {
                match deadline(message.at_ms.unwrap_or(now_ms), now_ms, now) {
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
        }
        failure.map_or(Ok(()), Err)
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

    const NOW_MS: f64 = 1_000.0;

    #[derive(Default)]
    struct FakeSink {
        sent: Vec<(String, Vec<u8>)>,
    }

    impl Sink for FakeSink {
        fn send(&mut self, id: &str, bytes: &[u8]) -> Result<(), String> {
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
        fn send(&mut self, id: &str, bytes: &[u8]) -> Result<(), String> {
            if self.fail_ids.contains(&id) {
                return Err(format!("output {id} is not open"));
            }
            self.sent.push((id.to_string(), bytes.to_vec()));
            Ok(())
        }
    }

    fn msg(id: &str, byte: u8, at_ms: Option<f64>) -> OutMessage {
        OutMessage {
            id: id.to_string(),
            bytes: vec![byte],
            at_ms,
            clear: false,
        }
    }

    fn clear_msg(id: &str) -> OutMessage {
        OutMessage {
            id: id.to_string(),
            bytes: Vec::new(),
            at_ms: None,
            clear: true,
        }
    }

    #[test]
    fn drains_by_deadline_then_sequence() {
        let base = Instant::now();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        let batch = vec![
            msg("b", 0x02, Some(NOW_MS + 20.0)),
            msg("a", 0x01, Some(NOW_MS + 10.0)),
            msg("c", 0x03, Some(NOW_MS + 10.0)),
        ];
        scheduler
            .send_batch(batch, base, NOW_MS, &mut Instant::now, &mut sink)
            .unwrap();
        assert!(sink.sent.is_empty());

        scheduler.drain_due(
            base + Duration::from_millis(30),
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
        let base = Instant::now();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        let batch = vec![
            msg("a", 0x01, Some(NOW_MS + 10.0)),
            msg("a", 0x02, Some(NOW_MS + 20.0)),
            msg("b", 0x03, Some(NOW_MS + 10.0)),
        ];
        scheduler
            .send_batch(batch, base, NOW_MS, &mut Instant::now, &mut sink)
            .unwrap();

        scheduler
            .send_batch(
                vec![clear_msg("a")],
                base,
                NOW_MS,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();
        scheduler.drain_due(
            base + Duration::from_millis(100),
            &mut Instant::now,
            &mut sink,
        );

        assert_eq!(sink.sent, vec![("b".to_string(), vec![0x03])]);
    }

    #[test]
    fn due_entries_are_sent_before_a_new_batch() {
        let base = Instant::now();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        let batch = vec![
            msg("a", 0x01, Some(NOW_MS + 10.0)),
            msg("a", 0x02, Some(NOW_MS + 100.0)),
        ];
        scheduler
            .send_batch(batch, base, NOW_MS, &mut Instant::now, &mut sink)
            .unwrap();
        assert!(sink.sent.is_empty());

        let batch = vec![msg("a", 0xAA, None)];
        scheduler
            .send_batch(
                batch,
                base + Duration::from_millis(20),
                NOW_MS + 20.0,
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
            Some(base + Duration::from_millis(100))
        );
    }

    #[test]
    fn deadline_rejects_values_it_cannot_represent() {
        let base = Instant::now();
        for at_ms in [1e308, NOW_MS + 1e22, f64::NAN, f64::INFINITY] {
            assert!(deadline(at_ms, NOW_MS, base).is_err(), "at_ms = {at_ms}");
        }
    }

    #[test]
    fn a_bad_timestamp_skips_only_its_own_message() {
        let base = Instant::now();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        let batch = vec![
            msg("a", 0x01, None),
            msg("b", 0x02, Some(1e308)),
            msg("c", 0x03, None),
            msg("d", 0x04, Some(NOW_MS + 50.0)),
        ];

        let error = scheduler
            .send_batch(batch, base, NOW_MS, &mut Instant::now, &mut sink)
            .unwrap_err();
        assert!(!error.is_empty());
        assert_eq!(
            sink.sent,
            vec![("a".to_string(), vec![0x01]), ("c".to_string(), vec![0x03])]
        );
        assert_eq!(
            scheduler.next_deadline(),
            Some(base + Duration::from_millis(50))
        );

        scheduler
            .send_batch(
                vec![msg("a", 0x05, None)],
                base,
                NOW_MS,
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
        let base = Instant::now();
        let mut scheduler = Scheduler::default();
        let mut sink = FailingSink {
            sent: Vec::new(),
            fail_ids: vec!["missing"],
        };
        let batch = vec![
            msg("missing", 0x01, Some(NOW_MS + 10.0)),
            msg("open", 0x02, Some(NOW_MS + 20.0)),
        ];
        scheduler
            .send_batch(batch, base, NOW_MS, &mut Instant::now, &mut sink)
            .unwrap();

        scheduler.drain_due(
            base + Duration::from_millis(100),
            &mut Instant::now,
            &mut sink,
        );

        assert_eq!(sink.sent, vec![("open".to_string(), vec![0x02])]);
        assert_eq!(scheduler.next_deadline(), None);
    }

    #[test]
    fn an_entry_due_exactly_now_is_sent() {
        let base = Instant::now();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        scheduler
            .send_batch(
                vec![msg("a", 0x01, Some(NOW_MS + 10.0))],
                base,
                NOW_MS,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();

        scheduler.drain_due(
            base + Duration::from_millis(10),
            &mut Instant::now,
            &mut sink,
        );

        assert_eq!(sink.sent, vec![("a".to_string(), vec![0x01])]);
    }

    #[test]
    fn equal_deadlines_keep_send_order() {
        let base = Instant::now();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        let batch = vec![
            msg("a", 0x01, Some(NOW_MS + 10.0)),
            msg("b", 0x02, Some(NOW_MS + 10.0)),
            msg("c", 0x03, Some(NOW_MS + 10.0)),
        ];
        scheduler
            .send_batch(batch, base, NOW_MS, &mut Instant::now, &mut sink)
            .unwrap();

        scheduler.drain_due(
            base + Duration::from_millis(10),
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
    fn an_immediate_send_error_does_not_stop_the_batch() {
        let base = Instant::now();
        let mut scheduler = Scheduler::default();
        let mut sink = FailingSink {
            sent: Vec::new(),
            fail_ids: vec!["b"],
        };

        let error = scheduler
            .send_batch(
                vec![
                    msg("a", 0x01, None),
                    msg("b", 0x02, None),
                    msg("c", 0x03, None),
                ],
                base,
                NOW_MS,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap_err();

        assert!(!error.is_empty());
        assert_eq!(
            sink.sent,
            vec![("a".to_string(), vec![0x01]), ("c".to_string(), vec![0x03])]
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
    fn deadline_maps_epoch_milliseconds_onto_the_monotonic_clock() {
        let base = Instant::now();
        assert_eq!(
            deadline(NOW_MS + 500.0, NOW_MS, base).unwrap(),
            base + Duration::from_millis(500)
        );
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
        let base = Instant::now();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        scheduler.add_ipc(4_000);
        scheduler.add_ipc(6_000);
        scheduler
            .send_batch(
                vec![msg("a", 0x01, Some(NOW_MS - 1.0))],
                base,
                NOW_MS,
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
        let base = Instant::now();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        let batch = vec![
            msg("a", 0x01, Some(NOW_MS - 2.5)),
            msg("b", 0x02, None),
            clear_msg("a"),
            msg("c", 0x03, Some(NOW_MS + 100.0)),
        ];

        scheduler
            .send_batch(batch, base, NOW_MS, &mut Instant::now, &mut sink)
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
    fn wake_uses_the_drain_now_and_send_a_fresh_clock_read_per_entry() {
        let base = Instant::now();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        let batch = vec![
            msg("a", 0x01, Some(NOW_MS + 10.0)),
            msg("b", 0x02, Some(NOW_MS + 10.0)),
        ];
        scheduler
            .send_batch(batch, base, NOW_MS, &mut Instant::now, &mut sink)
            .unwrap();

        let now = base + Duration::from_millis(13);
        let mut times = vec![now, base + Duration::from_micros(13_500)];
        let mut clock = || times.remove(0);
        scheduler.drain_due(now, &mut clock, &mut sink);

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
        let base = Instant::now();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        scheduler
            .send_batch(
                vec![msg("a", 0x01, Some(NOW_MS + 10.0))],
                base,
                NOW_MS,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();

        let now = base + Duration::from_millis(12);
        let mut times = vec![base + Duration::from_micros(12_500)];
        let mut clock = || times.remove(0);
        scheduler
            .send_batch(
                vec![msg("b", 0x02, None)],
                now,
                NOW_MS + 12.0,
                &mut clock,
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
        let base = Instant::now();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        let batch = vec![
            msg("a", 0x01, Some(NOW_MS)),
            msg("b", 0x02, Some(NOW_MS - 500.0)),
            msg("c", 0x03, None),
        ];

        scheduler
            .send_batch(batch, base, NOW_MS, &mut Instant::now, &mut sink)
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
        let base = Instant::now();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        scheduler
            .send_batch(
                vec![
                    msg("a", 0x01, Some(NOW_MS + 10.0)),
                    msg("a", 0x02, Some(NOW_MS + 20.0)),
                    msg("b", 0x03, Some(NOW_MS + 10.0)),
                ],
                base,
                NOW_MS,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();
        let mut open = HashMap::from([("a".to_string(), 1), ("b".to_string(), 2)]);

        let vanished = scheduler.drop_vanished(&mut open, &["b"]);

        assert_eq!(vanished, vec![("a".to_string(), 1)]);
        assert_eq!(open, HashMap::from([("b".to_string(), 2)]));
        scheduler.drain_due(
            base + Duration::from_millis(100),
            &mut Instant::now,
            &mut sink,
        );
        assert_eq!(sink.sent, vec![("b".to_string(), vec![0x03])]);
    }

    #[test]
    fn drop_vanished_keeps_every_queued_send_when_nothing_vanished() {
        let base = Instant::now();
        let mut scheduler = Scheduler::default();
        let mut sink = FakeSink::default();
        scheduler
            .send_batch(
                vec![
                    msg("a", 0x01, Some(NOW_MS + 10.0)),
                    msg("b", 0x03, Some(NOW_MS + 10.0)),
                    msg("a", 0x02, Some(NOW_MS + 20.0)),
                ],
                base,
                NOW_MS,
                &mut Instant::now,
                &mut sink,
            )
            .unwrap();
        let mut open = HashMap::from([("a".to_string(), 1), ("b".to_string(), 2)]);

        assert!(scheduler.drop_vanished(&mut open, &["a", "b"]).is_empty());
        assert_eq!(
            scheduler.next_deadline(),
            Some(base + Duration::from_millis(10))
        );

        scheduler.drain_due(
            base + Duration::from_millis(100),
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
