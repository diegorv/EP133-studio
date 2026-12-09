use crate::js_error;
use koii_device::protocol::describe::{describe_reply, describe_request};
use koii_device::protocol::pads::{
    active_project, open_project_writes, pad_node, sample_assignment,
};
use koii_device::protocol::{
    Directory, FileRead, INIT_REQUEST, MetadataRead, Node, PROJECTS_NODE, PendingRequest, Protocol,
    SOUNDS_NODE, Sound, SoundUpload, TIMEOUT, UploadUpdate, WRITE_PREFLIGHT, check_preflight,
    chunk_size, clean_sample_name, delete_request, metadata_write, pcm_upload, play_request,
    rename_request, response_payload,
};
use koii_device::wav_for_device;
use serde_json::{Map, Value, json};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
#[derive(Default)]
pub struct FileProtocol {
    protocol: Protocol,
    pending: Option<PendingRequest>,
}

#[wasm_bindgen]
impl FileProtocol {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self::default()
    }

    pub fn start(&mut self, payload: &[u8]) -> Result<Vec<u8>, JsValue> {
        if self.pending.is_some() {
            return Err(js_error("an EP-133 file request is already in flight"));
        }
        let (pending, frame) = self.protocol.request(payload);
        self.pending = Some(pending);
        Ok(frame)
    }

    pub fn receive(&mut self, frame: &[u8]) -> Result<Option<Vec<u8>>, JsValue> {
        let Some(request) = &self.pending else {
            return Ok(None);
        };
        match request.receive(frame) {
            Ok(None) => Ok(None),
            Ok(Some((status, data))) => {
                self.cancel();
                response_payload(status, data).map(Some).map_err(js_error)
            }
            Err(error) => {
                self.cancel();
                Err(js_error(error))
            }
        }
    }

    pub fn timeout(&mut self) -> Result<u32, JsValue> {
        let pending = self
            .pending
            .as_mut()
            .ok_or_else(|| js_error("no pending file request"))?;
        match pending.on_timeout() {
            Ok(delay) => Ok(delay.as_millis() as u32),
            Err(error) => {
                self.cancel();
                Err(js_error(error))
            }
        }
    }

    pub fn cancel(&mut self) {
        self.pending = None;
    }
}

#[wasm_bindgen]
pub fn file_init_payload() -> Vec<u8> {
    INIT_REQUEST.to_vec()
}

#[wasm_bindgen]
pub fn file_chunk_size(reply: &[u8]) -> u32 {
    chunk_size(reply) as u32
}

#[wasm_bindgen]
pub fn file_timeout_ms() -> u32 {
    TIMEOUT.as_millis() as u32
}

#[wasm_bindgen]
pub fn file_write_preflight_ms() -> u32 {
    WRITE_PREFLIGHT.as_millis() as u32
}

#[wasm_bindgen]
pub fn file_preflight_frame(frame: &[u8]) -> Result<(), JsValue> {
    check_preflight(frame).map_err(js_error)
}

#[wasm_bindgen]
pub fn file_projects_node() -> u16 {
    PROJECTS_NODE
}

#[wasm_bindgen]
pub fn file_active_project(metadata: &str) -> Result<u16, JsValue> {
    let stored: Value = serde_json::from_str(metadata).map_err(js_error)?;
    active_project(&stored).map_err(js_error)
}

#[wasm_bindgen]
pub fn file_pad_node(project: u16, label: &str) -> Result<u16, JsValue> {
    pad_node(project, label).map_err(js_error)
}

#[wasm_bindgen]
pub fn file_assign_pad(node: u16, slot: u16, frames: u32) -> Result<Vec<u8>, JsValue> {
    if !(1..=999).contains(&slot) || frames == 0 {
        return Err(js_error("Choose a populated sample slot from 1 to 999"));
    }
    metadata_write(node, &sample_assignment(slot, frames)).map_err(js_error)
}

/// One of the three metadata writes that open `project` (`step` 0, 1, 2), in send order.
#[wasm_bindgen]
pub fn file_open_project(project: u16, step: usize) -> Result<Vec<u8>, JsValue> {
    let mut writes = open_project_writes(project).map_err(js_error)?;
    writes
        .get_mut(step)
        .map(std::mem::take)
        .ok_or_else(|| js_error("Opening a project takes three writes"))
}

#[wasm_bindgen]
pub fn file_play_sample(slot: u16) -> Result<Vec<u8>, JsValue> {
    play_request(slot).map(Vec::from).map_err(js_error)
}

#[wasm_bindgen]
pub fn file_rename_sample(slot: u16, name: &str) -> Result<Vec<u8>, JsValue> {
    rename_request(slot, name).map_err(js_error)
}

#[wasm_bindgen]
pub fn file_clean_sample_name(name: &str) -> String {
    clean_sample_name(name)
}

#[wasm_bindgen]
pub fn file_delete_sample(slot: u16) -> Result<Vec<u8>, JsValue> {
    delete_request(slot).map(Vec::from).map_err(js_error)
}

/// A sample slot as WAV, given the node size from the listing and the slot's metadata JSON.
#[wasm_bindgen]
pub fn file_sample_wav(
    slot: u16,
    bytes: u32,
    metadata: &str,
    pcm: &[u8],
) -> Result<Vec<u8>, JsValue> {
    let metadata: Value = serde_json::from_str(metadata).map_err(js_error)?;
    let sound = Sound {
        slot,
        name: String::new(),
        bytes,
        metadata,
    };
    sound.wav(pcm).map_err(js_error)
}

#[wasm_bindgen]
pub fn file_describe_request(payload: &[u8]) -> String {
    describe_request(payload)
}

#[wasm_bindgen]
pub fn file_describe_reply(reply: &[u8]) -> String {
    describe_reply(reply)
}

fn node_data(node: Node) -> Value {
    json!({"id": node.id, "name": node.name, "bytes": node.bytes, "flags": node.flags})
}

fn sound_data(sound: Sound) -> Value {
    json!({"slot": sound.slot, "name": sound.name, "bytes": sound.bytes, "crc": sound.crc(), "metadata": sound.metadata})
}

#[wasm_bindgen]
pub struct DirectoryReader(Directory);

#[wasm_bindgen]
impl DirectoryReader {
    #[wasm_bindgen(constructor)]
    pub fn new(projects: bool) -> Self {
        Self(Directory::new(if projects {
            PROJECTS_NODE
        } else {
            SOUNDS_NODE
        }))
    }

    pub fn request(&self) -> Vec<u8> {
        self.0.request().to_vec()
    }

    pub fn receive_page(&mut self, reply: &[u8]) -> Result<Option<String>, JsValue> {
        Ok(self
            .0
            .receive_page(reply)
            .map_err(js_error)?
            .map(|nodes| Value::Array(nodes.into_iter().map(node_data).collect()).to_string()))
    }
}

#[wasm_bindgen]
pub struct MetadataReader(MetadataRead);

#[wasm_bindgen]
impl MetadataReader {
    #[wasm_bindgen(constructor)]
    pub fn new(node: u16) -> Self {
        Self(MetadataRead::new(node))
    }

    pub fn request(&self) -> Vec<u8> {
        self.0.request().to_vec()
    }

    pub fn receive_page(&mut self, reply: &[u8]) -> Result<Option<String>, JsValue> {
        Ok(self
            .0
            .receive_page(reply)
            .map_err(js_error)?
            .map(|data| data.to_string()))
    }
}

#[wasm_bindgen]
pub struct UploadStep {
    payload: Vec<u8>,
    pub delay_ms: u32,
    pub timeout_ms: u32,
}

#[wasm_bindgen]
impl UploadStep {
    pub fn take_payload(self) -> Vec<u8> {
        self.payload
    }
}

#[wasm_bindgen]
pub struct SampleUpload(SoundUpload<Vec<u8>>);

#[wasm_bindgen]
impl SampleUpload {
    #[wasm_bindgen(constructor)]
    pub fn new(slot: u16, wav: &[u8], name: &str, keep_stereo: bool) -> Result<Self, JsValue> {
        let pcm = wav_for_device(wav, keep_stereo).map_err(js_error)?;
        if pcm.bytes.is_empty() || pcm.seconds() > 20.0 {
            return Err(js_error("select a WAV with audio up to 20 seconds"));
        }
        Ok(Self(
            SoundUpload::new(slot, pcm.bytes, name, pcm.channels, &Map::new()).map_err(js_error)?,
        ))
    }

    /// Raw 16-bit PCM at the device rate, with `settings` (a JSON object) added to its metadata.
    pub fn from_pcm(
        slot: u16,
        pcm: Vec<u8>,
        name: &str,
        channels: u16,
        settings: &str,
    ) -> Result<SampleUpload, JsValue> {
        let settings: Map<String, Value> = serde_json::from_str(settings).map_err(js_error)?;
        pcm_upload(slot, pcm, name, channels, &settings)
            .map(Self)
            .map_err(js_error)
    }

    pub fn request(&self) -> Result<UploadStep, JsValue> {
        let request = self.0.request().map_err(js_error)?;
        Ok(UploadStep {
            payload: request.payload,
            delay_ms: request.delay.duration().as_millis() as u32,
            timeout_ms: request.timeout.as_millis() as u32,
        })
    }

    pub fn receive(&mut self, bytes: &[u8]) -> Result<Option<String>, JsValue> {
        Ok(match self.0.receive(bytes).map_err(js_error)? {
            UploadUpdate::Continue => None,
            UploadUpdate::Opened => Some(json!({"stage": "opened"}).to_string()),
            UploadUpdate::Writing { done, total } => {
                Some(json!({"stage": "writing", "done": done, "total": total}).to_string())
            }
            UploadUpdate::Complete(sound) => {
                Some(json!({"stage": "complete", "sound": sound_data(sound)}).to_string())
            }
        })
    }
}

#[wasm_bindgen]
pub struct FileReader(FileRead);

#[wasm_bindgen]
impl FileReader {
    #[wasm_bindgen(constructor)]
    pub fn new(node: u16, limit: u32) -> Self {
        Self(FileRead::new(node, limit as usize))
    }

    pub fn resume(node: u16, size: u32, prefix: &[u8]) -> Result<Self, JsValue> {
        FileRead::resume(node, size, prefix.to_vec())
            .map(Self)
            .map_err(js_error)
    }

    pub fn checkpoint_pcm(&self) -> Option<Vec<u8>> {
        self.0.checkpoint().map(|bytes| bytes.to_vec())
    }

    pub fn request(&self) -> Result<Vec<u8>, JsValue> {
        self.0.request().map_err(js_error)
    }

    pub fn receive(&mut self, reply: &[u8]) -> Result<Option<Vec<u8>>, JsValue> {
        Ok(self
            .0
            .receive(reply)
            .map_err(js_error)?
            .map(|(bytes, _)| bytes))
    }
}
