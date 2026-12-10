use super::{
    DEVICE_RATE, DeviceError, INIT_REQUEST, MetadataRead, SOUNDS_NODE, Sound, TIMEOUT, chunk_size,
    clean_sample_name, error, metadata_write, parse_stat, stat_request, validate_upload, word,
};
use serde_json::{Map, Value, json};
use std::time::Duration;

const WRITE_TIMEOUT: Duration = Duration::from_secs(15);

/// Which physical delay the host applies before sending a write request.
#[derive(Clone, Copy)]
pub enum UploadDelay {
    None,
    Page,
    Commit,
}

impl UploadDelay {
    /// Delays used by both EP-133 hardware transports.
    pub const fn duration(self) -> Duration {
        match self {
            Self::None => Duration::ZERO,
            Self::Page => Duration::from_millis(6),
            Self::Commit => Duration::from_millis(50),
        }
    }
}

pub struct UploadRequest {
    pub payload: Vec<u8>,
    pub timeout: Duration,
    pub delay: UploadDelay,
}

pub enum UploadUpdate {
    Continue,
    Opened,
    Writing { done: usize, total: usize },
    Complete(Sound),
}

enum Phase {
    Init,
    Open {
        chunk: usize,
    },
    Write {
        chunk: usize,
        offset: usize,
        page: u16,
    },
    End(u16),
    Reinitialize,
    SetMetadata,
    ReadMetadata(MetadataRead),
    Stat(Value),
    Done,
}

/// Shared PCM upload. The host controls port I/O, preflight, authorization, and slot ownership.
pub struct SoundUpload<P> {
    slot: u16,
    pcm: P,
    name: String,
    metadata: Vec<u8>,
    phase: Phase,
}

impl<P: AsRef<[u8]>> SoundUpload<P> {
    pub fn new(
        slot: u16,
        pcm: P,
        name: &str,
        channels: u16,
        settings: &Map<String, Value>,
    ) -> Result<Self, DeviceError> {
        validate_upload(slot, pcm.as_ref(), channels, settings)?;
        let name = clean_sample_name(name);
        let mut settings = settings.clone();
        settings.insert("samplerate".to_owned(), json!(DEVICE_RATE));
        settings.insert("channels".to_owned(), json!(channels));
        settings.insert("format".to_owned(), json!("s16"));
        settings.insert("name".to_owned(), json!(name));
        let metadata = metadata_write(slot, &settings)?;
        Ok(Self {
            slot,
            pcm,
            name,
            metadata,
            phase: Phase::Init,
        })
    }

    /// The host sends the request after its delay and hands the successful reply to `receive`.
    pub fn request(&self) -> Result<UploadRequest, DeviceError> {
        let mut delay = UploadDelay::None;
        let mut timeout = TIMEOUT;
        let payload = match &self.phase {
            Phase::Init => INIT_REQUEST.to_vec(),
            Phase::Open { .. } => {
                timeout = WRITE_TIMEOUT;
                let bytes = u32::try_from(self.pcm.as_ref().len())
                    .map_err(|_| error("the sound is too large"))?;
                let mut request = vec![0x02, 0x00, 5];
                request.extend(self.slot.to_be_bytes());
                request.extend(SOUNDS_NODE.to_be_bytes());
                request.extend(bytes.to_be_bytes());
                request.extend(format!("{:03}.pcm", self.slot).bytes());
                request.push(0);
                request
            }
            Phase::Write {
                chunk,
                offset,
                page,
            } => {
                timeout = WRITE_TIMEOUT;
                if *page != 0 {
                    delay = UploadDelay::Page;
                }
                let mut request = page_request(*page).to_vec();
                let pcm = self.pcm.as_ref();
                request.extend_from_slice(&pcm[*offset..(*offset + chunk).min(pcm.len())]);
                request
            }
            Phase::End(page) => {
                timeout = WRITE_TIMEOUT;
                if *page != 0 {
                    delay = UploadDelay::Page;
                }
                page_request(*page).to_vec()
            }
            Phase::Reinitialize => {
                delay = UploadDelay::Commit;
                INIT_REQUEST.to_vec()
            }
            Phase::SetMetadata => self.metadata.clone(),
            Phase::ReadMetadata(read) => read.request().to_vec(),
            Phase::Stat(_) => stat_request(self.slot).to_vec(),
            Phase::Done => return Err(error("the upload has already ended")),
        };
        Ok(UploadRequest {
            payload,
            timeout,
            delay,
        })
    }

    /// Update the transaction after an acknowledged request. An error ends the upload.
    pub fn receive(&mut self, reply: &[u8]) -> Result<UploadUpdate, DeviceError> {
        let total = self.pcm.as_ref().len();
        let (next, update) = match std::mem::replace(&mut self.phase, Phase::Done) {
            Phase::Init => {
                let chunk = put_payload_bytes(chunk_size(reply));
                if total.div_ceil(chunk) > usize::from(u16::MAX) {
                    return Err(error("the file exceeds the EP-133 write page limit"));
                }
                (Phase::Open { chunk }, UploadUpdate::Continue)
            }
            Phase::Open { chunk } => {
                if reply.len() >= 2 && word(reply) != self.slot {
                    return Err(error(format!(
                        "the device opened node {}, not {}; stopped",
                        word(reply),
                        self.slot
                    )));
                }
                let next = if total == 0 {
                    Phase::End(0)
                } else {
                    Phase::Write {
                        chunk,
                        offset: 0,
                        page: 0,
                    }
                };
                (next, UploadUpdate::Opened)
            }
            Phase::Write {
                chunk,
                offset,
                page,
            } => {
                let done = (offset + chunk).min(total);
                let page = page + 1;
                let next = if done == total {
                    Phase::End(page)
                } else {
                    Phase::Write {
                        chunk,
                        offset: done,
                        page,
                    }
                };
                (next, UploadUpdate::Writing { done, total })
            }
            Phase::End(_) => (Phase::Reinitialize, UploadUpdate::Continue),
            Phase::Reinitialize => (Phase::SetMetadata, UploadUpdate::Continue),
            Phase::SetMetadata => (
                Phase::ReadMetadata(MetadataRead::new(self.slot)),
                UploadUpdate::Continue,
            ),
            Phase::ReadMetadata(mut read) => {
                let next = match read.receive_page(reply)? {
                    Some(metadata) => Phase::Stat(metadata),
                    None => Phase::ReadMetadata(read),
                };
                (next, UploadUpdate::Continue)
            }
            Phase::Stat(metadata) => {
                let mut info = parse_stat(self.slot, reply)?;
                info.name.clone_from(&self.name);
                let sound = Sound::from_node(info, metadata);
                let crc_matches = sound.crc() == Some(crc32fast::hash(self.pcm.as_ref()));
                if sound.bytes as usize != total || !crc_matches {
                    return Err(error(format!(
                        "slot {} didn't store the sound intact (size {} of {}, checksum {})",
                        self.slot,
                        sound.bytes,
                        total,
                        if crc_matches { "matches" } else { "differs" }
                    )));
                }
                (Phase::Done, UploadUpdate::Complete(sound))
            }
            Phase::Done => return Err(error("the upload has already ended")),
        };
        self.phase = next;
        Ok(update)
    }
}

/// An upload of 16-bit device-rate PCM, with Studio's limits: some audio, and at most 20 seconds.
pub fn pcm_upload(
    slot: u16,
    pcm: Vec<u8>,
    name: &str,
    channels: u16,
    settings: &Map<String, Value>,
) -> Result<SoundUpload<Vec<u8>>, DeviceError> {
    let bytes = pcm.len();
    let upload = SoundUpload::new(slot, pcm, name, channels, settings)?;
    if bytes == 0 {
        return Err(error("there's no audio to upload"));
    }
    let seconds = bytes as f64 / (2.0 * f64::from(channels) * f64::from(DEVICE_RATE));
    if seconds > 20.0 {
        return Err(error(format!(
            "that's {seconds:.1}s; koko.133studio uploads at most 20s per sound"
        )));
    }
    Ok(upload)
}

fn page_request(page: u16) -> [u8; 4] {
    let [hi, lo] = page.to_be_bytes();
    [0x02, 0x01, hi, lo]
}

fn put_payload_bytes(chunk: usize) -> usize {
    let budget = chunk.saturating_sub(6);
    if budget <= 11 {
        433
    } else {
        let available = budget - 12;
        (available - available / 8).max(1)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn metadata_request(mut upload: SoundUpload<Vec<u8>>) -> Vec<u8> {
        let budget = [0, 0, 0, 2, 0];
        for reply in [&budget[..], &[2, 89], &[], &[], &budget] {
            upload.request().unwrap();
            upload.receive(reply).unwrap();
        }
        upload.request().unwrap().payload
    }

    // Same frame the removed server's samples.rs upload wrote: settings merged into the
    // device's own fields, as one metadata write to the new slot.
    #[test]
    fn raw_pcm_upload_writes_its_settings_with_the_sound_metadata() {
        let settings = Map::from_iter([
            ("sound.playmode".to_owned(), json!("key")),
            ("envelope.release".to_owned(), json!(255)),
        ]);
        let upload = pcm_upload(601, vec![1, 2, 3, 4], "kick", 2, &settings).unwrap();
        let mut expected = vec![0x07, 0x01, 0x02, 0x59];
        expected.extend(
            br#"{"channels":2,"envelope.release":255,"format":"s16","name":"kick","samplerate":46875,"sound.playmode":"key"}"#,
        );
        expected.push(0);
        assert_eq!(metadata_request(upload), expected);
    }

    #[test]
    fn raw_pcm_upload_refuses_silence_long_sounds_and_partial_frames() {
        let none = Map::new();
        let error = |pcm: Vec<u8>, channels| pcm_upload(601, pcm, "kick", channels, &none).err();
        assert_eq!(error(vec![], 1).unwrap().0, "there's no audio to upload");
        let seconds = 20 * DEVICE_RATE as usize;
        assert!(error(vec![0; seconds * 2], 1).is_none());
        assert!(
            error(vec![0; seconds * 2 + 2], 1)
                .unwrap()
                .0
                .contains("at most 20s")
        );
        assert!(
            error(vec![0; 6], 2)
                .unwrap()
                .0
                .contains("whole 16-bit frames")
        );
        assert!(pcm_upload(0, vec![0; 2], "kick", 1, &none).is_err());
    }
}
