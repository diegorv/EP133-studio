//! EP-133 file messages and read-side session state. The host drives I/O and deadlines.

use serde_json::{Map, Value, json};
use std::fmt;
use std::time::Duration;

pub mod describe;
pub mod pads;
mod read;
mod upload;

pub use read::FileRead;

pub use upload::{SoundUpload, UploadDelay, UploadRequest, UploadUpdate, pcm_upload};

const MANUFACTURER: [u8; 3] = [0x00, 0x20, 0x76];
pub const SOUNDS_NODE: u16 = 1000;
pub const PROJECTS_NODE: u16 = 2000;
pub const DEVICE_RATE: u32 = 46_875;
pub const TIMEOUT: Duration = Duration::from_secs(3);
pub const INIT_REQUEST: [u8; 6] = [0x01, 0x01, 0x00, 0x40, 0x00, 0x00];

#[derive(Debug, Clone, Eq, PartialEq)]
pub struct DeviceError(pub String);

impl fmt::Display for DeviceError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for DeviceError {}

pub(crate) fn error(message: impl Into<String>) -> DeviceError {
    DeviceError(message.into())
}

#[derive(Debug, Clone, Eq, PartialEq)]
pub struct Node {
    pub id: u16,
    pub name: String,
    pub bytes: u32,
    pub flags: u8,
}

#[derive(Debug, Clone)]
pub struct Sound {
    pub slot: u16,
    pub name: String,
    pub bytes: u32,
    pub metadata: Value,
}

impl Sound {
    pub fn from_node(node: Node, metadata: Value) -> Self {
        let name = metadata["name"]
            .as_str()
            .filter(|name| !name.is_empty())
            .map_or(node.name, str::to_owned);
        Self {
            slot: node.id,
            name,
            bytes: node.bytes,
            metadata,
        }
    }

    pub fn channels(&self) -> u16 {
        integer(&self.metadata["channels"])
            .and_then(|value| u16::try_from(value).ok())
            .filter(|n| *n != 0)
            .unwrap_or(1)
    }

    pub fn sample_rate(&self) -> u32 {
        integer(&self.metadata["samplerate"])
            .filter(|rate| *rate != 0)
            .unwrap_or(DEVICE_RATE)
    }

    pub fn seconds(&self) -> f64 {
        f64::from(self.bytes) / (2.0 * f64::from(self.channels())) / f64::from(self.sample_rate())
    }

    pub fn crc(&self) -> Option<u32> {
        integer(&self.metadata["crc"])
    }

    pub fn verify(&self, pcm: &[u8]) -> Result<(), DeviceError> {
        if self
            .crc()
            .is_some_and(|expected| crc32fast::hash(pcm) != expected)
        {
            return Err(error(format!(
                "slot {} arrived damaged (checksum mismatch); try again",
                self.slot
            )));
        }
        Ok(())
    }

    /// The sound as a WAV file, once the PCM read from the device matches its size and CRC-32.
    pub fn wav(&self, pcm: &[u8]) -> Result<Vec<u8>, DeviceError> {
        if pcm.len() != self.bytes as usize {
            return Err(error(format!(
                "slot {} arrived incomplete; try again",
                self.slot
            )));
        }
        self.verify(pcm)?;
        crate::wav::pcm_to_wav(pcm, self.sample_rate(), self.channels())
    }
}

fn integer(value: &Value) -> Option<u32> {
    match value {
        Value::Number(number) => number.as_u64().and_then(|n| u32::try_from(n).ok()),
        Value::String(text) => text.trim().parse().ok(),
        _ => None,
    }
}

pub(crate) fn pack7(bytes: &[u8]) -> Vec<u8> {
    let mut result = Vec::with_capacity(bytes.len() + bytes.len().div_ceil(7));
    for chunk in bytes.chunks(7) {
        let flags = chunk
            .iter()
            .enumerate()
            .fold(0, |bits, (i, byte)| bits | ((byte >> 7) << i));
        result.push(flags);
        result.extend(chunk.iter().map(|byte| byte & 0x7f));
    }
    result
}

fn unpack7(bytes: &[u8]) -> Vec<u8> {
    bytes
        .chunks(8)
        .flat_map(|chunk| {
            chunk[1..]
                .iter()
                .enumerate()
                .map(|(offset, byte)| byte | (((chunk[0] >> offset) & 1) << 7))
        })
        .collect()
}

/// Decode a spontaneous EP-133 metadata notification, excluding command replies.
pub fn metadata_event(frame: &[u8]) -> Option<(u16, Value)> {
    let packed = frame
        .strip_prefix(&[0xf0, 0, 0x20, 0x76, 0x33, 0x40, 0x40, 0, 0x05])?
        .strip_suffix(&[0xf7])?;
    let raw = unpack7(packed);
    let [0x03, high, low, metadata @ ..] = raw.as_slice() else {
        return None;
    };
    let metadata = text(metadata);
    Some((
        u16::from_be_bytes([*high, *low]),
        serde_json::from_str(&metadata).ok()?,
    ))
}

pub(crate) fn build_request(id: u16, payload: &[u8]) -> Vec<u8> {
    let mut frame = vec![
        0xf0,
        0x00,
        0x20,
        0x76,
        0x33,
        0x40,
        0x60 | ((id >> 7) as u8 & 0x1f),
        id as u8 & 0x7f,
        0x05,
    ];
    frame.extend(pack7(payload));
    frame.push(0xf7);
    frame
}

pub(crate) fn match_response(frame: &[u8], id: u16) -> Result<Option<(u8, Vec<u8>)>, DeviceError> {
    let Some(data) = frame
        .strip_prefix(&[0xf0])
        .and_then(|data| data.strip_suffix(&[0xf7]))
    else {
        return Ok(None);
    };
    if !data.starts_with(&MANUFACTURER) {
        return Ok(None);
    }
    if data.get(4) == Some(&0x33) {
        let text = String::from_utf8_lossy(&data[5..]);
        return Err(error(format!(
            "the EP-133 reported an internal error ({}). Stop, switch it off and on again, \
             and close any other tool talking to it (such as TE's EP Sample Tool) before retrying",
            text.trim(),
        )));
    }
    if data.len() < 9
        || data[4..8] != [0x40, 0x20 | ((id >> 7) as u8 & 0x1f), id as u8 & 0x7f, 0x05]
    {
        return Ok(None);
    }
    Ok(Some((data[8], unpack7(&data[9..]))))
}

/// A session's request ID allocator. Only one file request may be in flight.
pub struct Protocol {
    next: u16,
}

impl Default for Protocol {
    fn default() -> Self {
        Self { next: 0x300 }
    }
}

impl Protocol {
    /// Allocate a request ID and encode the frame to send.
    pub fn request(&mut self, payload: &[u8]) -> (PendingRequest, Vec<u8>) {
        let id = self.next & 0xfff;
        self.next = self.next.wrapping_add(1);
        (
            PendingRequest { id, grace: false },
            build_request(id, payload),
        )
    }
}

/// A host-driven reply matcher with a second deadline for delayed device errors.
pub struct PendingRequest {
    id: u16,
    grace: bool,
}

impl PendingRequest {
    /// Ignore unrelated frames and late replies, and surface device debug errors in both phases.
    pub fn receive(&self, frame: &[u8]) -> Result<Option<(u8, Vec<u8>)>, DeviceError> {
        let response = match_response(frame, self.id)?;
        Ok(if self.grace { None } else { response })
    }

    /// After the normal deadline, wait briefly for a diagnostic. A second expiry ends the request.
    pub fn on_timeout(&mut self) -> Result<Duration, DeviceError> {
        if self.grace {
            return Err(error(
                "the EP-133 didn't answer. Is TE's EP Sample Tool open? If so, close it; otherwise switch the device off and on again",
            ));
        }
        self.grace = true;
        Ok(Duration::from_millis(2500))
    }
}

/// Extract the file transfer chunk size from a successful handshake.
pub fn chunk_size(reply: &[u8]) -> usize {
    if reply.len() >= 5 {
        size_at(reply, 1) as usize
    } else {
        512
    }
}

/// Accumulate a directory's pages in wire order.
pub struct Directory {
    node: u16,
    page: u16,
    entries: Vec<Node>,
}

impl Directory {
    pub fn new(node: u16) -> Self {
        Self {
            node,
            page: 0,
            entries: Vec::new(),
        }
    }

    /// The request payload for the next page.
    pub fn request(&self) -> [u8; 5] {
        let [p1, p0] = self.page.to_be_bytes();
        let [n1, n0] = self.node.to_be_bytes();
        [0x04, p1, p0, n1, n0]
    }

    /// Consume a successful page. The terminal reply returns the collected entries.
    pub fn receive_page(&mut self, reply: &[u8]) -> Result<Option<Vec<Node>>, DeviceError> {
        if reply.len() <= 2 {
            return Ok(Some(std::mem::take(&mut self.entries)));
        }
        let actual = word(reply);
        if actual != self.page {
            return Err(error(format!(
                "listing came back out of order (page {actual}, wanted {})",
                self.page
            )));
        }
        self.page = self
            .page
            .checked_add(1)
            .ok_or_else(|| error("the EP-133 returned too many directory pages"))?;

        let mut rest = &reply[2..];
        while rest.len() >= 7 {
            let end = rest[7..]
                .iter()
                .position(|byte| *byte == 0)
                .map_or(rest.len(), |n| n + 7);
            self.entries.push(Node {
                id: word(rest),
                flags: rest[2],
                bytes: size_at(rest, 3),
                name: text(&rest[7..end]),
            });
            rest = rest.get(end + 1..).unwrap_or_default();
        }
        Ok(None)
    }
}

/// Time to listen for device diagnostics before the first write.
pub const WRITE_PREFLIGHT: Duration = Duration::from_millis(1200);

/// Accept a frame received during preflight, when no request is outstanding.
pub fn check_preflight(frame: &[u8]) -> Result<(), DeviceError> {
    match_response(frame, 0)
        .map(|_| ())
        .map_err(|error| DeviceError(format!("{} (before writing)", error.0)))
}

/// Accumulate a node's paginated JSON metadata.
pub struct MetadataRead {
    node: u16,
    page: u16,
    raw: Vec<u8>,
}

impl MetadataRead {
    pub fn new(node: u16) -> Self {
        Self {
            node,
            page: 0,
            raw: Vec::new(),
        }
    }

    pub fn request(&self) -> [u8; 6] {
        let [n1, n0] = self.node.to_be_bytes();
        let [p1, p0] = self.page.to_be_bytes();
        [0x07, 0x02, n1, n0, p1, p0]
    }

    pub fn receive_page(&mut self, reply: &[u8]) -> Result<Option<Value>, DeviceError> {
        if reply.len() > 2 {
            if word(reply) != self.page {
                return Err(error("metadata came back out of order"));
            }
            self.raw.extend_from_slice(
                reply[2..]
                    .split(|byte| *byte == 0)
                    .next()
                    .unwrap_or_default(),
            );
            if reply.last() != Some(&0) {
                self.page = self
                    .page
                    .checked_add(1)
                    .ok_or_else(|| error("the EP-133 returned too many metadata pages"))?;
                return Ok(None);
            }
        }
        let raw = std::mem::take(&mut self.raw);
        Ok(Some(if raw.is_empty() {
            json!({})
        } else {
            serde_json::from_slice(&raw)
                .unwrap_or_else(|_| json!({"_raw": String::from_utf8_lossy(&raw)}))
        }))
    }
}

pub fn metadata_write(node: u16, values: &Map<String, Value>) -> Result<Vec<u8>, DeviceError> {
    validate_metadata(values)?;
    let [hi, lo] = node.to_be_bytes();
    let mut request = vec![0x07, 0x01, hi, lo];
    request.extend(serde_json::to_vec(values).map_err(|source| error(source.to_string()))?);
    request.push(0);
    Ok(request)
}

pub fn stat_request(node: u16) -> [u8; 3] {
    let [hi, lo] = node.to_be_bytes();
    [0x0b, hi, lo]
}

/// Play a sample slot's raw audio on the EP-133, ignoring any pad's trim and envelope.
pub fn play_request(slot: u16) -> Result<[u8; 4], DeviceError> {
    check_slot(slot)?;
    let [hi, lo] = slot.to_be_bytes();
    Ok([0x05, 0x01, hi, lo])
}

/// Rename a sample slot: a metadata write of the name the device will keep (see `clean_sample_name`).
pub fn rename_request(slot: u16, name: &str) -> Result<Vec<u8>, DeviceError> {
    check_slot(slot)?;
    let values = Map::from_iter([("name".to_owned(), json!(clean_sample_name(name)))]);
    metadata_write(slot, &values)
}

/// Delete a sample slot's file node. The device confirms nothing useful; list the sounds afterwards.
pub fn delete_request(slot: u16) -> Result<[u8; 3], DeviceError> {
    check_slot(slot)?;
    let [hi, lo] = slot.to_be_bytes();
    Ok([0x06, hi, lo])
}

pub fn parse_stat(node: u16, reply: &[u8]) -> Result<Node, DeviceError> {
    if reply.len() < 9 || word(reply) != node {
        return Err(error(format!("unexpected answer about node {node}")));
    }
    Ok(Node {
        id: node,
        flags: reply[4],
        bytes: size_at(reply, 5),
        name: text(&reply[9..]),
    })
}

pub fn response_payload(status: u8, data: Vec<u8>) -> Result<Vec<u8>, DeviceError> {
    if status == 0 {
        Ok(data)
    } else {
        Err(rejected(status, &data))
    }
}

fn rejected(status: u8, data: &[u8]) -> DeviceError {
    let reason = String::from_utf8_lossy(data);
    let reason = reason.trim_matches(['\0', ' ']);
    if reason.is_empty() {
        error(format!("the EP-133 refused the request: status {status}"))
    } else {
        error(format!("the EP-133 refused the request: {reason}"))
    }
}

pub(crate) fn validate_metadata(values: &Map<String, Value>) -> Result<(), DeviceError> {
    for key in ["sound.playmode", "time.mode"] {
        if values.get(key).is_some_and(|value| !value.is_string()) {
            return Err(error(format!("{key} must be written as a string")));
        }
    }
    if values.contains_key("sound.playmode") && !values.contains_key("envelope.release") {
        return Err(error(
            "sound.playmode must be written together with envelope.release",
        ));
    }
    Ok(())
}

pub fn validate_upload(
    slot: u16,
    pcm: &[u8],
    channels: u16,
    settings: &Map<String, Value>,
) -> Result<(), DeviceError> {
    check_slot(slot)?;
    if !matches!(channels, 1 | 2) || !pcm.len().is_multiple_of(usize::from(channels) * 2) {
        return Err(error("audio must be whole 16-bit frames, mono or stereo"));
    }
    validate_metadata(settings)
}

pub fn clean_sample_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|character| {
            if character == ' ' || character.is_ascii_graphic() {
                character
            } else {
                '_'
            }
        })
        .collect();
    let cleaned = cleaned.trim();
    if cleaned.is_empty() {
        "koii sound".to_owned()
    } else {
        cleaned.chars().take(16).collect()
    }
}

pub(crate) fn word(bytes: &[u8]) -> u16 {
    u16::from_be_bytes([bytes[0], bytes[1]])
}

pub(crate) fn size_at(bytes: &[u8], start: usize) -> u32 {
    u32::from_be_bytes([
        bytes[start],
        bytes[start + 1],
        bytes[start + 2],
        bytes[start + 3],
    ])
}

pub(crate) fn text(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes.split(|byte| *byte == 0).next().unwrap_or_default()).into_owned()
}

pub(crate) fn check_slot(slot: u16) -> Result<(), DeviceError> {
    if (1..=999).contains(&slot) {
        Ok(())
    } else {
        Err(error(format!("sample slots are 1–999, not {slot}")))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn sysex_packing_preserves_all_byte_values_and_rejects_debug_frames() {
        let bytes: Vec<_> = (0..=255).collect();
        assert_eq!(unpack7(&pack7(&bytes)), bytes);
        assert_eq!(
            build_request(0x300, &[0x80, 0xff]),
            [
                0xf0, 0, 0x20, 0x76, 0x33, 0x40, 0x66, 0, 5, 3, 0, 0x7f, 0xf7
            ]
        );
        assert!(
            match_response(&[0xf0, 0, 0x20, 0x76, 0x33, 0x33, b'!', 0xf7], 0x300)
                .unwrap_err()
                .0
                .contains("internal error")
        );
    }

    #[test]
    fn sound_downloads_as_wav_only_when_its_pcm_matches_size_and_crc() {
        let pcm = [1, 2, 3, 4];
        let sound = Sound {
            slot: 146,
            name: "VOX".into(),
            bytes: 4,
            metadata: json!({"channels": 2, "samplerate": 46875, "crc": crc32fast::hash(&pcm)}),
        };
        let mut expected = b"RIFF".to_vec();
        expected.extend(40u32.to_le_bytes());
        expected.extend(b"WAVEfmt ");
        expected.extend(16u32.to_le_bytes());
        expected.extend([1, 0, 2, 0]);
        expected.extend(46_875u32.to_le_bytes());
        expected.extend(187_500u32.to_le_bytes());
        expected.extend([4, 0, 16, 0]);
        expected.extend(b"data");
        expected.extend(4u32.to_le_bytes());
        expected.extend(pcm);
        assert_eq!(sound.wav(&pcm).unwrap(), expected);
        assert!(
            sound
                .wav(&[1, 2, 3, 5])
                .unwrap_err()
                .0
                .contains("checksum mismatch")
        );
        assert!(
            sound
                .wav(&[1, 2])
                .unwrap_err()
                .0
                .contains("arrived incomplete")
        );
    }

    #[test]
    fn rename_request_writes_the_cleaned_name_as_slot_metadata() {
        let mut expected = vec![0x07, 0x01, 0x00, 0x92];
        expected.extend(br#"{"name":"Vox chord_ wet C"}"#);
        expected.push(0);
        assert_eq!(
            rename_request(146, "  Vox chord\u{e9} wet Cmin6 ").unwrap(),
            expected
        );
        assert!(rename_request(0, "kick").is_err());
    }

    #[test]
    fn delete_request_names_the_slot_node() {
        assert_eq!(delete_request(146).unwrap(), [0x06, 0x00, 0x92]);
        assert_eq!(delete_request(999).unwrap(), [0x06, 0x03, 0xe7]);
        assert!(delete_request(0).is_err());
        assert!(delete_request(1000).is_err());
    }

    #[test]
    fn play_request_auditions_a_sample_slot() {
        assert_eq!(play_request(706).unwrap(), [0x05, 0x01, 0x02, 0xc2]);
        assert!(play_request(0).is_err());
        assert!(play_request(1000).is_err());
    }

    #[test]
    fn decodes_live_pad_selection_and_ignores_file_replies() {
        let event = [
            0xf0, 0, 0x20, 0x76, 0x33, 0x40, 0x40, 0, 5, 0, 3, 0x20, 8, 0x7b, 0x22, 0x61, 0x63, 0,
            0x74, 0x69, 0x76, 0x65, 0x22, 0x3a, 0x38, 0, 0x32, 0x30, 0x37, 0x7d, 0xf7,
        ];
        assert_eq!(
            metadata_event(&event),
            Some((8200, json!({"active": 8207})))
        );
        let mut reply = event;
        reply[6] = 0x26;
        assert_eq!(metadata_event(&reply), None);
    }

    #[test]
    fn timed_out_request_ignores_late_replies_but_surfaces_device_errors() {
        let (mut request, _) = Protocol::default().request(&INIT_REQUEST);
        let reply = [0xf0, 0, 0x20, 0x76, 0x33, 0x40, 0x26, 0, 5, 0, 0xf7];
        let unrelated = [0xf0, 0, 0x20, 0x76, 0x33, 0x40, 0x26, 1, 5, 0, 0xf7];
        let debug = [0xf0, 0, 0x20, 0x76, 0x33, 0x33, b'!', 0xf7];
        assert_eq!(request.receive(&unrelated).unwrap(), None);
        assert_eq!(request.receive(&reply).unwrap(), Some((0, Vec::new())));
        assert_eq!(request.on_timeout().unwrap(), Duration::from_millis(2500));
        assert_eq!(request.receive(&reply).unwrap(), None);
        assert!(
            request
                .receive(&debug)
                .unwrap_err()
                .0
                .contains("internal error")
        );
        assert!(
            request
                .on_timeout()
                .unwrap_err()
                .0
                .contains("didn't answer")
        );
    }
}
