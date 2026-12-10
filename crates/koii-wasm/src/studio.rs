//! Browser WASM bindings for notation, library persistence, arrangement, and sound design.

use crate::js_error;
use koii_device::{DEVICE_RATE, decode_wav, pcm_to_wav};
use koii_notation::{
    Section, build_score, layer, midi_file, note_name, note_pad, parse_target, render_pattern,
    timeline,
};
use koii_studio::{
    Entry, LibraryData, LibraryError, design, kit, synth, tempo_override, variation,
};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::Arc;
use wasm_bindgen::prelude::*;

const PROJECT_1_SOUNDS: [&str; 36] = [
    "MICRO KICK",
    "NT ALT KICK",
    "NT CLAP",
    "NT SNARE",
    "NT SNARE ALT",
    "NT RIMSHOT",
    "NT TAMBO",
    "NT HH CLOSED",
    "NT HH OPEN",
    "NT PERC",
    "NT RIDE",
    "NT RIDE C",
    "NT BASS",
    "MP3K SUB",
    "CAT ENVELOPE",
    "PRODIGY SUB",
    "OB SUB",
    "SYNTH 4TH HIT",
    "P.SIX SIMPLE",
    "TUBRO BASS",
    "BASIC",
    "UPRIGHT SUB",
    "E BASS PICK",
    "S95X ROUND",
    "BLUE",
    "ULTRA",
    "SKYLINE STRING",
    "EPIANO 360",
    "EPIANO 360 BASS",
    "SYNTH MICRO FUNK",
    "CELLO 360",
    "NT PERC",
    "SKY LEAD",
    "PLING CHORD",
    "LOOK ORGAN",
    "NT CHORDY",
];

fn lib_error(error: LibraryError) -> JsValue {
    match error {
        LibraryError::Notation(err) => {
            js_error(json!({"error": err.to_string(), "issues": err.0}).to_string())
        }
        other => js_error(other),
    }
}

fn looks_like_pattern(text: &str) -> bool {
    text.contains(':') || text.trim().starts_with('@')
}

fn total_seconds(sections: &[Arc<Section>]) -> f64 {
    sections.iter().map(|section| section.seconds()).sum()
}

fn playback_info(sections: &[Arc<Section>]) -> Value {
    let mut unique = Vec::new();
    let mut index = HashMap::new();
    let mut order = Vec::new();
    for section in sections {
        let position = *index.entry(Arc::as_ptr(section)).or_insert_with(|| {
            let position = unique.len();
            let patterns: Vec<_> = section
                .patterns
                .iter()
                .map(|(name, pattern)| {
                    let mut data = pattern.to_json();
                    data["name"] = json!(name);
                    data
                })
                .collect();
            unique.push(json!({
                "label": section.label,
                "bpm": section.bpm(),
                "beats": section.length_beats().as_f64(),
                "seconds": section.seconds(),
                "patterns": patterns,
            }));
            position
        });
        order.push(position);
    }
    json!({"sections": unique, "order": order, "seconds": total_seconds(sections)})
}

fn describe_sections(sections: &[Arc<Section>]) -> String {
    let mut lines = Vec::new();
    for run in sections.chunk_by(Arc::ptr_eq) {
        let section = &run[0];
        let repeat = if run.len() > 1 {
            format!(" ×{}", run.len())
        } else {
            String::new()
        };
        lines.push(format!(
            "  {}{repeat}  ({} beats @ {} BPM)",
            section.label,
            section.length_beats(),
            section.bpm()
        ));
    }
    lines.push(format!("total {:.1}s", total_seconds(sections)));
    lines.join("\n")
}

fn encode_base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = u32::from(chunk[0]);
        let b1 = chunk.get(1).copied().map_or(0, u32::from);
        let b2 = chunk.get(2).copied().map_or(0, u32::from);
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3f) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3f) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((triple >> 6) & 0x3f) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(triple & 0x3f) as usize] as char
        } else {
            '='
        });
    }
    out
}

fn parse_optional_json(raw: Option<String>) -> Result<Option<Value>, JsValue> {
    match raw {
        None => Ok(None),
        Some(text) if text.trim().is_empty() || text.trim() == "null" => Ok(None),
        Some(text) => serde_json::from_str(&text).map(Some).map_err(js_error),
    }
}

fn round3(value: f64) -> f64 {
    (value * 1000.0).round_ties_even() / 1000.0
}

fn clean_source_name(name: &str, fallback: &str) -> String {
    let trimmed = name.trim();
    let chosen = if trimmed.is_empty() { fallback } else { trimmed };
    chosen.chars().take(40).collect()
}

fn parse_edits(edits_json: Option<String>) -> Result<Vec<Value>, JsValue> {
    match parse_optional_json(edits_json)? {
        None => Ok(Vec::new()),
        Some(Value::Array(items)) => Ok(items),
        Some(_) => Err(js_error("edits must be a JSON array")),
    }
}

fn render_preview_json(
    input: &Value,
    load: impl Fn(&str) -> Result<synth::SourceAudio, LibraryError>,
) -> Result<String, LibraryError> {
    let rendered = synth::preview(input, load)?;
    let wav = pcm_to_wav(&rendered.pcm, DEVICE_RATE, rendered.channels)
        .map_err(|error| LibraryError::Internal(error.to_string()))?;
    Ok(json!({
        "design": rendered.design,
        "wav": encode_base64(&wav),
        "analysis": rendered.analysis,
        "device": rendered.device,
        "similar": [],
        "fingerprints": {},
    })
    .to_string())
}

struct BrowserSource {
    info: Value,
    audio: synth::SourceAudio,
}

/// In-memory audio source store used by the browser WASM studio.
#[derive(Default)]
struct SourceStore {
    next_id: u64,
    order: Vec<String>,
    items: HashMap<String, BrowserSource>,
}

impl SourceStore {
    fn decode_audio(wav_bytes: &[u8]) -> Result<Vec<Vec<f32>>, LibraryError> {
        let mut wave = decode_wav(wav_bytes).map_err(|error| LibraryError::Input(error.to_string()))?;
        if wave.channels.len() > 2 {
            wave.channels = vec![synth::downmix(&wave.channels)];
        }
        let audio = synth::resample_source(wave.channels, wave.sample_rate)?;
        if audio.first().is_none_or(Vec::is_empty) {
            return Err(LibraryError::Input("WAV contains no audio".to_owned()));
        }
        Ok(audio)
    }

    fn store_audio(
        &mut self,
        audio: Vec<Vec<f32>>,
        name: &str,
        origin: &str,
        created: &str,
        extra: Value,
    ) -> Result<Value, LibraryError> {
        if !(1..=2).contains(&audio.len()) || audio[0].len() < 32 {
            return Err(LibraryError::Input(
                "a source must be mono or stereo and not empty".to_owned(),
            ));
        }
        self.next_id += 1;
        let id = format!("src-{}", self.next_id);
        let channels = audio.len();
        let seconds = round3(audio[0].len() as f64 / f64::from(DEVICE_RATE));
        let mut info = json!({
            "id": id,
            "name": clean_source_name(name, "source"),
            "origin": if origin.trim().is_empty() { "file" } else { origin.trim() },
            "seconds": seconds,
            "channels": channels,
            "created": created,
        });
        if let Some(map) = extra.as_object() {
            for (key, value) in map {
                info[key] = value.clone();
            }
        }
        self.order.push(id.clone());
        self.items.insert(
            id,
            BrowserSource {
                info: info.clone(),
                audio: synth::SourceAudio::from(audio),
            },
        );
        Ok(info)
    }

    fn get(&self, id: &str) -> Result<&BrowserSource, LibraryError> {
        self.items
            .get(id)
            .ok_or_else(|| LibraryError::Input(format!("no audio source '{id}'")))
    }

    fn list(&self) -> Vec<Value> {
        self.order
            .iter()
            .rev()
            .filter_map(|id| self.items.get(id).map(|entry| entry.info.clone()))
            .collect()
    }

    fn load(&self, id: &str) -> Result<synth::SourceAudio, LibraryError> {
        Ok(self.get(id)?.audio.clone())
    }

    fn add_wav(
        &mut self,
        wav_bytes: &[u8],
        name: &str,
        origin: &str,
        created: &str,
    ) -> Result<Value, LibraryError> {
        let audio = Self::decode_audio(wav_bytes)?;
        self.store_audio(audio, name, origin, created, json!({}))
    }

    fn preview(&self, id: &str, edits: &[Value]) -> Result<Value, LibraryError> {
        let entry = self.get(id)?;
        let preview = synth::preview_source(&entry.audio, edits)?;
        let wav = pcm_to_wav(&preview.pcm, DEVICE_RATE, preview.channels)
            .map_err(|error| LibraryError::Internal(error.to_string()))?;
        Ok(json!({
            "info": entry.info,
            "wav": encode_base64(&wav),
            "analysis": preview.analysis,
            "onsets": preview.onsets,
            "fits_device": preview.fits_device,
        }))
    }

    fn save_edit(
        &mut self,
        id: &str,
        edits: &[Value],
        name: Option<&str>,
        created: &str,
    ) -> Result<Value, LibraryError> {
        let entry = self.get(id)?;
        let base_name = entry.info["name"].as_str().unwrap_or("source").to_owned();
        let edited = synth::edited_source(&entry.audio, edits)?.into_owned();
        let default_name = format!("{base_name} edit");
        let chosen = name
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .unwrap_or(&default_name);
        self.store_audio(
            edited,
            chosen,
            "edit",
            created,
            json!({"from": id, "edits": edits}),
        )
    }

    fn chop(
        &mut self,
        id: &str,
        edits: &[Value],
        starts: Option<&[f64]>,
        slices: Option<i64>,
        sensitivity: f64,
        created: &str,
    ) -> Result<Vec<Value>, LibraryError> {
        let entry = self.get(id)?;
        let base_name = entry.info["name"].as_str().unwrap_or("slice").to_owned();
        let audio = synth::edited_source(&entry.audio, edits)?;
        let pieces = synth::chop_source(&audio, starts, slices, sensitivity)?;
        pieces
            .into_iter()
            .enumerate()
            .map(|(index, piece)| {
                self.store_audio(
                    piece,
                    &format!("{base_name} {}", index + 1),
                    "slice",
                    created,
                    json!({"from": id}),
                )
            })
            .collect()
    }

    fn rename(&mut self, id: &str, name: &str) -> Result<Value, LibraryError> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err(LibraryError::Input("source name cannot be empty".to_owned()));
        }
        let entry = self
            .items
            .get_mut(id)
            .ok_or_else(|| LibraryError::Input(format!("no audio source '{id}'")))?;
        entry.info["name"] = json!(clean_source_name(trimmed, "source"));
        Ok(entry.info.clone())
    }

    fn delete(&mut self, id: &str) -> Result<(), LibraryError> {
        if self.items.remove(id).is_none() {
            return Err(LibraryError::Input(format!("no audio source '{id}'")));
        }
        self.order.retain(|existing| existing != id);
        Ok(())
    }

    fn sample_design(
        &self,
        id: &str,
        name: Option<&str>,
        playmode: &str,
        root: &Value,
        loop_mode: &str,
        tempo: Option<(f64, f64)>,
    ) -> Result<Value, LibraryError> {
        let info = &self.get(id)?.info;
        let design_name = name
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| info["name"].as_str().unwrap_or("sample"));
        let mut instrument = json!({"playmode": playmode, "root": root, "loop": loop_mode});
        if let Some((bpm, bars)) = tempo {
            instrument["tempo"] = json!("bpm");
            instrument["bpm"] = json!(bpm);
            instrument["bars"] = json!(bars);
        }
        design::validate(&json!({
            "name": design_name,
            "length": info["seconds"].as_f64().unwrap_or_default().clamp(0.02, 20.0),
            "stereo": info["channels"] == 2,
            "instrument": instrument,
            "layers": [{
                "engine": "sample",
                "pitch": 261.63,
                "params": {"source": id},
                "amp": {"attack": 0, "hold": 0, "decay": 1000, "sustain": 1, "release": 2, "curve": 0.5},
            }],
        }))
    }

    fn prepare_upload(
        &self,
        id: &str,
        playmode: &str,
        root: &Value,
        loop_mode: &str,
        tempo: Option<(f64, f64)>,
    ) -> Result<Value, LibraryError> {
        let entry = self.get(id)?;
        let design = self.sample_design(id, None, playmode, root, loop_mode, tempo)?;
        let prepared = synth::prepare_source_audio(&entry.audio, &design)?;
        let wav = pcm_to_wav(&prepared.pcm, DEVICE_RATE, prepared.channels)
            .map_err(|error| LibraryError::Internal(error.to_string()))?;
        Ok(json!({
            "wav": encode_base64(&wav),
            "name": design["name"],
            "settings": prepared.settings,
            "notes": prepared.notes,
        }))
    }

    fn save_bounce(
        &mut self,
        wav_bytes: &[u8],
        name: &str,
        bars: f64,
        bpm: f64,
        latency: f64,
        created: &str,
    ) -> Result<Value, LibraryError> {
        let audio = Self::decode_audio(wav_bytes)?;
        let trimmed = synth::trim_bounce(&audio, bars, bpm, latency)?;
        self.store_audio(
            trimmed,
            name,
            "bounce",
            created,
            json!({"bpm": bpm, "bars": bars}),
        )
    }

    fn prepare_bounce(&self, id: &str) -> Result<Value, LibraryError> {
        let info = &self.get(id)?.info;
        let (Some(bpm), Some(bars)) = (info["bpm"].as_f64(), info["bars"].as_f64()) else {
            return Err(LibraryError::Input(format!(
                "source '{id}' isn't a bounce (it has no tempo)"
            )));
        };
        let tempo = synth::device_bounce_tempo(bpm, bars)?;
        self.prepare_upload(id, "oneshot", &json!("none"), "off", Some(tempo))
    }
}

#[wasm_bindgen]
pub struct WasmStudio {
    library: LibraryData,
    sources: SourceStore,
}

#[wasm_bindgen]
impl WasmStudio {
    #[wasm_bindgen(constructor)]
    pub fn new(snapshot_json: Option<String>) -> Result<Self, JsValue> {
        let library = match snapshot_json {
            Some(text) if !text.trim().is_empty() => {
                LibraryData::from_json(text.as_bytes()).map_err(lib_error)?
            }
            _ => LibraryData::default(),
        };
        Ok(Self {
            library,
            sources: SourceStore::default(),
        })
    }

    pub fn snapshot_json(&self) -> Result<String, JsValue> {
        let bytes = self.library.to_json().map_err(lib_error)?;
        String::from_utf8(bytes).map_err(js_error)
    }

    pub fn library_json(&self) -> String {
        let mut patterns = Vec::new();
        let mut songs = Vec::new();
        for name in self.library.names() {
            if let Some(saved) = self.library.patterns().get(name) {
                let mut item = json!({"name": name, "text": saved.text});
                match self.library.get_pattern(name) {
                    Ok(Some(pattern)) => {
                        item["bpm"] = json!(pattern.bpm());
                        item["length"] = json!(pattern.step_count());
                        item["beats"] = json!(pattern.length_beats().as_f64());
                        item["tracks"] = json!(pattern.track_names().collect::<Vec<_>>());
                    }
                    Ok(None) => (),
                    Err(error) => item["error"] = json!(error.to_string()),
                }
                patterns.push(item);
            }
            if let Some(song) = self.library.songs().get(name) {
                songs.push(json!({"name": name, "arrangement": song.arrangement, "bpm": song.bpm}));
            }
        }
        json!({"patterns": patterns, "songs": songs}).to_string()
    }

    pub fn kit_json(&self) -> String {
        let aliases = self.library.effective_aliases();
        let pads: Vec<_> = (36..=83)
            .filter_map(|note| {
                let pad = note_pad(note)?;
                let names: Vec<_> = aliases
                    .iter()
                    .filter(|(_, target)| **target == pad)
                    .map(|(name, _)| name)
                    .collect();
                Some(json!({
                    "pad": pad,
                    "note": note,
                    "project_1_sound": PROJECT_1_SOUNDS.get((note - 36) as usize),
                    "aliases": names,
                }))
            })
            .collect();
        json!({"aliases": aliases, "custom": self.library.aliases(), "pads": pads}).to_string()
    }

    pub fn check(&self, text: &str) -> Result<String, JsValue> {
        let pattern = self
            .library
            .parse(text)
            .map_err(|err| lib_error(LibraryError::Notation(err)))?;
        let mut result = pattern.to_json();
        result["score"] = build_score(&pattern).to_json();
        Ok(result.to_string())
    }

    pub fn arrangement(&self, text: &str, bpm_json: Option<String>) -> Result<String, JsValue> {
        let bpm_value = parse_optional_json(bpm_json)?;
        let bpm = tempo_override(bpm_value.as_ref())
            .map_err(|err| lib_error(LibraryError::Notation(err)))?;
        let sections = self
            .library
            .expand(text, bpm)
            .map_err(|err| lib_error(LibraryError::Notation(err)))?;
        Ok(playback_info(&sections).to_string())
    }

    pub fn compile_play(
        &self,
        what: &str,
        repeat: u16,
        bpm_json: Option<String>,
        channel: u8,
    ) -> Result<String, JsValue> {
        if !(1..=999).contains(&repeat) {
            return Err(js_error("repeat must be 1-999"));
        }
        let bpm_value = parse_optional_json(bpm_json)?;
        let (sections, label, summary) = self.sections(what, bpm_value.as_ref())?;
        let played: Vec<_> = (0..repeat).flat_map(|_| sections.iter().cloned()).collect();
        let (events, duration) = timeline(&played, channel)
            .map_err(|err| lib_error(LibraryError::Notation(err)))?;
        let message = [summary, describe_sections(&played)]
            .into_iter()
            .filter(|line| !line.is_empty())
            .collect::<Vec<_>>()
            .join("\n");
        Ok(json!({
            "label": label,
            "info": playback_info(&played),
            "events": events,
            "duration": duration,
            "message": message,
        })
        .to_string())
    }

    pub fn audition(
        &self,
        sound: &str,
        velocity: u8,
        note_name_arg: Option<String>,
        default_channel: u8,
    ) -> Result<String, JsValue> {
        if !(1..=127).contains(&velocity) {
            return Err(js_error("velocity must be 1-127"));
        }
        let aliases = self.library.effective_aliases();
        let resolved = aliases
            .get(&sound.to_lowercase())
            .map_or(sound, String::as_str);
        let pitched = parse_target(resolved).is_some_and(|target| target.channel().is_some());
        let pitch = note_name_arg.as_deref().filter(|name| !name.is_empty());
        let steps = if pitch.is_some() || pitched {
            format!("{sound}: x\n{sound} notes: {}\n", pitch.unwrap_or("C1"))
        } else {
            format!("{sound}: x\n")
        };
        let pattern = self
            .library
            .parse(&steps)
            .map_err(|err| lib_error(LibraryError::Notation(err)))?;
        let track = &pattern.tracks()[0];
        let target = track.target();
        let label = target.label();
        if let Some(channel) = target.channel() {
            let chord = &track.chords()[0];
            let notes: Vec<_> = chord
                .iter()
                .map(|&note| json!({"channel": channel, "note": note, "velocity": velocity}))
                .collect();
            Ok(json!({
                "notes": notes,
                "message": format!("played {sound} → {label} at {}", note_name(chord[0])),
            })
            .to_string())
        } else {
            let note = target
                .note()
                .ok_or_else(|| js_error(format!("nothing saved as '{sound}'")))?;
            Ok(json!({
                "notes": [{"channel": default_channel, "note": note, "velocity": velocity}],
                "message": format!("played {sound} → {label} (note {note})"),
            })
            .to_string())
        }
    }

    pub fn save_pattern(
        &mut self,
        name: &str,
        text: &str,
        saved_at: &str,
    ) -> Result<String, JsValue> {
        let (pattern, updated) = self
            .library
            .save_pattern(name, text, saved_at)
            .map_err(lib_error)?;
        let operation = if updated { "updated" } else { "saved" };
        Ok(format!("{operation} pattern '{name}'\n{}", render_pattern(&pattern)))
    }

    pub fn save_song(
        &mut self,
        name: &str,
        arrangement: &str,
        bpm_json: Option<String>,
        saved_at: &str,
    ) -> Result<String, JsValue> {
        let bpm = parse_optional_json(bpm_json)?;
        let sections = self
            .library
            .save_checked_song(name, arrangement, bpm, saved_at)
            .map_err(lib_error)?;
        Ok(format!("saved song '{name}'\n{}", describe_sections(&sections)))
    }

    pub fn delete_entry(&mut self, name: &str) -> Result<String, JsValue> {
        self.library.delete(name).map_err(lib_error)
    }

    pub fn set_alias(&mut self, name: &str, target: &str) -> Result<String, JsValue> {
        let resolved = self.library.set_alias(name, target).map_err(lib_error)?;
        Ok(format!("'{}' now plays {resolved}", name.to_lowercase()))
    }

    pub fn remove_alias(&mut self, name: &str) -> Result<String, JsValue> {
        self.library.remove_alias(name).map_err(lib_error)
    }

    pub fn export_midi_for(
        &self,
        what: &str,
        bpm_json: Option<String>,
        channel: u8,
    ) -> Result<Vec<u8>, JsValue> {
        let bpm = parse_optional_json(bpm_json)?;
        let (sections, _, _) = self.sections(what, bpm.as_ref())?;
        midi_file(&sections, channel, 480).map_err(|err| lib_error(LibraryError::Notation(err)))
    }

    pub fn export_musicxml_for(&self, what: &str) -> Result<String, JsValue> {
        if looks_like_pattern(what) {
            let pattern = self
                .library
                .parse(what)
                .map_err(|err| lib_error(LibraryError::Notation(err)))?;
            return Ok(build_score(&pattern).musicxml("koko.133studio pattern"));
        }
        let name = what.trim();
        let pattern = self
            .library
            .get_pattern(name)
            .map_err(|err| lib_error(LibraryError::Notation(err)))?
            .ok_or_else(|| {
                js_error(format!(
                    "no pattern named '{name}'. Sheet music works for one pattern at a time"
                ))
            })?;
        let Some(Entry::Pattern(stored)) = self.library.lookup(name) else {
            return Err(js_error(format!("nothing saved as '{name}'")));
        };
        Ok(build_score(&pattern).musicxml(stored))
    }

    pub fn source_list_json(&self) -> String {
        Value::Array(self.sources.list()).to_string()
    }

    pub fn source_add(
        &mut self,
        wav_bytes: &[u8],
        name: &str,
        origin: &str,
        created: &str,
    ) -> Result<String, JsValue> {
        let info = self
            .sources
            .add_wav(wav_bytes, name, origin, created)
            .map_err(lib_error)?;
        Ok(info.to_string())
    }

    pub fn source_get(&self, id: &str, edits_json: Option<String>) -> Result<String, JsValue> {
        let edits = parse_edits(edits_json)?;
        let result = self.sources.preview(id, &edits).map_err(lib_error)?;
        Ok(result.to_string())
    }

    pub fn source_save_edit(
        &mut self,
        id: &str,
        edits_json: &str,
        name: Option<String>,
        created: &str,
    ) -> Result<String, JsValue> {
        let edits = parse_edits(Some(edits_json.to_owned()))?;
        let info = self
            .sources
            .save_edit(id, &edits, name.as_deref(), created)
            .map_err(lib_error)?;
        Ok(info.to_string())
    }

    pub fn source_chop(
        &mut self,
        id: &str,
        edits_json: Option<String>,
        starts_json: Option<String>,
        slices: Option<i64>,
        sensitivity: f64,
        created: &str,
    ) -> Result<String, JsValue> {
        let edits = parse_edits(edits_json)?;
        let starts: Option<Vec<f64>> = match parse_optional_json(starts_json)? {
            None => None,
            Some(value) => Some(serde_json::from_value(value).map_err(js_error)?),
        };
        let pieces = self
            .sources
            .chop(id, &edits, starts.as_deref(), slices, sensitivity, created)
            .map_err(lib_error)?;
        Ok(Value::Array(pieces).to_string())
    }

    pub fn source_rename(&mut self, id: &str, name: &str) -> Result<String, JsValue> {
        let info = self.sources.rename(id, name).map_err(lib_error)?;
        Ok(info.to_string())
    }

    pub fn source_delete(&mut self, id: &str) -> Result<(), JsValue> {
        self.sources.delete(id).map_err(lib_error)
    }

    pub fn source_design(&self, id: &str, name: Option<String>) -> Result<String, JsValue> {
        let design = self
            .sources
            .sample_design(id, name.as_deref(), "oneshot", &json!("auto"), "off", None)
            .map_err(lib_error)?;
        Ok(design.to_string())
    }

    pub fn source_prepare_upload(
        &self,
        id: &str,
        playmode: &str,
        root_json: &str,
        loop_mode: &str,
    ) -> Result<String, JsValue> {
        let root: Value = serde_json::from_str(root_json).map_err(js_error)?;
        let prepared = self
            .sources
            .prepare_upload(id, playmode, &root, loop_mode, None)
            .map_err(lib_error)?;
        Ok(prepared.to_string())
    }

    pub fn bounce_plan(&self, what: &str) -> Result<String, JsValue> {
        let (sections, label, _) = self.sections(what, None)?;
        let bpm = sections
            .first()
            .map(|section| section.bpm())
            .ok_or_else(|| lib_error(LibraryError::Input(format!("'{label}' has nothing to record"))))?;
        if sections.iter().any(|section| section.bpm() != bpm) {
            return Err(lib_error(LibraryError::Input(format!(
                "'{label}' changes tempo, so it can't be one tempo-synced loop"
            ))));
        }
        let bars = sections
            .iter()
            .map(|section| section.length_beats().as_f64())
            .sum::<f64>()
            / 4.0;
        let mut plan = synth::bounce_plan(bars, f64::from(bpm)).map_err(lib_error)?;
        plan["what"] = json!(what);
        Ok(plan.to_string())
    }

    pub fn bounce_save(
        &mut self,
        wav_bytes: &[u8],
        name: &str,
        bars: f64,
        bpm: f64,
        latency: f64,
        created: &str,
    ) -> Result<String, JsValue> {
        let info = self
            .sources
            .save_bounce(wav_bytes, name, bars, bpm, latency, created)
            .map_err(lib_error)?;
        Ok(info.to_string())
    }

    pub fn bounce_prepare_upload(&self, id: &str) -> Result<String, JsValue> {
        let prepared = self.sources.prepare_bounce(id).map_err(lib_error)?;
        Ok(prepared.to_string())
    }

    pub fn preview_design(&self, design_json: &str) -> Result<String, JsValue> {
        let input: Value = serde_json::from_str(design_json).map_err(js_error)?;
        render_preview_json(&input, |id| self.sources.load(id)).map_err(lib_error)
    }

    fn sections(
        &self,
        what: &str,
        bpm: Option<&Value>,
    ) -> Result<(Vec<Arc<Section>>, String, String), JsValue> {
        if looks_like_pattern(what) {
            let mut pattern = self
                .library
                .parse(what)
                .map_err(|err| lib_error(LibraryError::Notation(err)))?;
            if let Some(bpm) = tempo_override(bpm).map_err(|err| lib_error(LibraryError::Notation(err)))? {
                pattern
                    .set_bpm(bpm)
                    .map_err(|err| lib_error(LibraryError::Notation(err)))?;
            }
            let summary = render_pattern(&pattern);
            let section = layer(vec![("pattern".to_owned(), Arc::new(pattern))], None)
                .map_err(|err| lib_error(LibraryError::Notation(err)))?;
            Ok((vec![Arc::new(section)], "pattern".to_owned(), summary))
        } else {
            let tempo = tempo_override(bpm).map_err(|err| lib_error(LibraryError::Notation(err)))?;
            let sections = self
                .library
                .expand(what, tempo)
                .map_err(|err| lib_error(LibraryError::Notation(err)))?;
            Ok((sections, what.trim().to_owned(), String::new()))
        }
    }
}

#[wasm_bindgen]
pub fn design_schema() -> String {
    design::SCHEMA_JSON.trim().to_owned()
}

#[wasm_bindgen]
pub fn design_new() -> Result<String, JsValue> {
    Ok(design::default_design().map_err(lib_error)?.to_string())
}

#[wasm_bindgen]
pub fn design_preview(design_json: &str) -> Result<String, JsValue> {
    let input: Value = serde_json::from_str(design_json).map_err(js_error)?;
    render_preview_json(&input, |id| {
        Err(LibraryError::Input(format!(
            "source audio '{id}' is not loaded in browser design mode yet"
        )))
    })
    .map_err(lib_error)
}

#[wasm_bindgen]
pub fn design_vary(
    design_json: &str,
    amount: f64,
    locks_json: &str,
    count: i64,
    seed: Option<i64>,
    entropy_bytes: &[u8],
) -> Result<String, JsValue> {
    let input: Value = serde_json::from_str(design_json).map_err(js_error)?;
    let locks: Vec<String> = serde_json::from_str(locks_json).map_err(js_error)?;
    let result = variation::vary_with_entropy(&input, amount, &locks, count, seed, || {
        entropy_bytes
            .try_into()
            .map_err(|_| LibraryError::Input("vary entropy must be 32 bytes".to_owned()))
    })
    .map_err(lib_error)?;
    Ok(Value::Array(result).to_string())
}

#[wasm_bindgen]
pub fn design_morph(a_json: &str, b_json: &str, t: f64) -> Result<String, JsValue> {
    let a: Value = serde_json::from_str(a_json).map_err(js_error)?;
    let b: Value = serde_json::from_str(b_json).map_err(js_error)?;
    Ok(variation::morph(&a, &b, t).map_err(lib_error)?.to_string())
}

#[wasm_bindgen]
pub fn make_kit(style: &str) -> Result<String, JsValue> {
    Ok(Value::Array(kit::kit(style).map_err(lib_error)?).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f64::consts::PI;

    fn sine_wav(hz: f64, seconds: f64) -> Vec<u8> {
        let frames = (seconds * f64::from(DEVICE_RATE)) as usize;
        let mut pcm = Vec::with_capacity(frames * 2);
        for i in 0..frames {
            let amp = (2.0 * PI * hz * i as f64 / f64::from(DEVICE_RATE)).sin() * 0.5;
            let sample = (amp * 32767.0).round() as i16;
            pcm.extend_from_slice(&sample.to_le_bytes());
        }
        pcm_to_wav(&pcm, DEVICE_RATE, 1).expect("encode test wav")
    }

    #[test]
    fn source_store_roundtrip_edit_chop_design_and_upload() {
        let mut store = SourceStore::default();
        let wav = sine_wav(220.0, 0.4);
        let added = store
            .add_wav(&wav, "test tone", "file", "2026-11-29T00:00:00Z")
            .expect("add wav");
        let id = added["id"].as_str().expect("id");
        assert_eq!(added["name"], "test tone");
        assert_eq!(store.list().len(), 1);

        let preview = store.preview(id, &[]).expect("preview");
        assert_eq!(preview["fits_device"], true);
        assert!(preview["wav"].as_str().is_some_and(|w| !w.is_empty()));

        let edited = store
            .save_edit(id, &[json!({"op": "reverse"})], Some("rev tone"), "2026-11-29T00:00:01Z")
            .expect("save edit");
        assert_eq!(edited["name"], "rev tone");
        assert_eq!(edited["origin"], "edit");

        let slices = store
            .chop(id, &[], None, Some(2), 0.5, "2026-11-29T00:00:02Z")
            .expect("chop");
        assert_eq!(slices.len(), 2);

        let renamed = store.rename(id, "warm sine").expect("rename");
        assert_eq!(renamed["name"], "warm sine");

        let design = store
            .sample_design(id, None, "oneshot", &json!("auto"), "off", None)
            .expect("sample design");
        let rendered = render_preview_json(&design, |src_id| store.load(src_id)).expect("render sample layer");
        assert!(rendered.contains("\"wav\""));

        let prepared = store
            .prepare_upload(id, "oneshot", &json!("auto"), "off", None)
            .expect("prepare upload");
        assert!(prepared["wav"].as_str().is_some_and(|w| !w.is_empty()));

        store.delete(id).expect("delete");
        assert!(store.get(id).is_err());
    }
}
