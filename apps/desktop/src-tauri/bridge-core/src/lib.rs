//! The scheduled-send queue and clock mapping behind the MIDI bridge, with no Tauri or midir
//! dependency so they can be unit-tested without ports.

use serde::{Deserialize, Serialize};
use std::cmp::{Ordering, Reverse};
use std::collections::BinaryHeap;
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

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Lateness {
    count: u64,
    total_us: u64,
    max_us: u64,
}

impl Lateness {
    pub fn add(&mut self, late_us: u64) {
        self.count = self.count.saturating_add(1);
        self.total_us = self.total_us.saturating_add(late_us);
        self.max_us = self.max_us.max(late_us);
    }
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    /// Scheduler thread: deadline to actual send.
    pub scheduled: Lateness,
    /// Page to Rust, one way: batch sentMs to command start.
    pub ipc: Lateness,
}

/// A destination for immediate and scheduled sends.
pub trait Sink {
    fn send(&mut self, id: &str, bytes: &[u8]) -> Result<(), String>;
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

    /// Sends every queued message whose deadline is at or before `now`, in order. Sink errors are
    /// ignored here; the scheduler thread keeps running so one failed port does not stall others.
    pub fn drain_due(&mut self, now: Instant, sink: &mut dyn Sink) {
        while let Some(Reverse(entry)) = self.queue.peek() {
            if entry.deadline > now {
                break;
            }
            let Reverse(entry) = self.queue.pop().unwrap();
            let _ = sink.send(&entry.id, &entry.bytes);
            self.stats
                .scheduled
                .add(now.duration_since(entry.deadline).as_micros() as u64);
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
        sink: &mut dyn Sink,
    ) -> Result<(), String> {
        // A due entry must go out before anything in this batch, or a new note-on can overtake the
        // note-off it was meant to follow.
        self.drain_due(now, &mut *sink);
        let mut failure: Option<String> = None;
        for message in messages {
            if message.clear {
                self.clear(&message.id);
            } else if message.at_ms.map_or(true, |at_ms| at_ms <= now_ms) {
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
        self.stats.ipc.add(late_us);
    }

    /// Returns and resets the timing counters.
    pub fn take_stats(&mut self) -> Stats {
        std::mem::take(&mut self.stats)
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
            .send_batch(batch, base, NOW_MS, &mut sink)
            .unwrap();
        assert!(sink.sent.is_empty());

        scheduler.drain_due(base + Duration::from_millis(30), &mut sink);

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
            .send_batch(batch, base, NOW_MS, &mut sink)
            .unwrap();

        scheduler
            .send_batch(vec![clear_msg("a")], base, NOW_MS, &mut sink)
            .unwrap();
        scheduler.drain_due(base + Duration::from_millis(100), &mut sink);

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
            .send_batch(batch, base, NOW_MS, &mut sink)
            .unwrap();
        assert!(sink.sent.is_empty());

        let batch = vec![msg("a", 0xAA, None)];
        scheduler
            .send_batch(
                batch,
                base + Duration::from_millis(20),
                NOW_MS + 20.0,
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
            .send_batch(batch, base, NOW_MS, &mut sink)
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
            .send_batch(vec![msg("a", 0x05, None)], base, NOW_MS, &mut sink)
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
    fn lateness_saturates_instead_of_overflowing() {
        let mut lateness = Lateness::default();
        lateness.add(u64::MAX);
        lateness.add(1);
        assert_eq!(lateness.count, 2);
        assert_eq!(lateness.total_us, u64::MAX);
        assert_eq!(lateness.max_us, u64::MAX);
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
            .send_batch(batch, base, NOW_MS, &mut sink)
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
}
