#!/usr/bin/env python3
"""
Build the koko.133studio built-in CC0-1.0 + MIT Synth browser sample library.

Sources:
  - sfzinstruments/virtuosity_drums (CC0-1.0)
  - sgossner/VCSL (CC0-1.0)
  - sfzinstruments/karoryfer.meatbass (CC0-1.0)
  - Local koii-studio 46.875 kHz Rust synth presets (MIT)
"""

from __future__ import annotations

import base64
import concurrent.futures
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[3]
OUT_DIR = REPO_ROOT / "apps" / "studio" / "public" / "samples" / "cc0"
PRESETS_PATH = REPO_ROOT / "crates" / "koii-studio" / "assets" / "sound-presets.json"
WORK_DIR = Path("/tmp/ep133-cc0-build")
BACKEND_URL = os.environ.get("KOII_BACKEND_URL", "http://127.0.0.1:8133")

ALL_PADS = [
    f"{group}{key}"
    for group in ("A", "B", "C", "D")
    for key in (".", "0", "Enter", "1", "2", "3", "4", "5", "6", "7", "8", "9")
]

NOTE_SEMITONES = {
    "C": 0,
    "C#": 1,
    "Db": 1,
    "D": 2,
    "D#": 3,
    "Eb": 3,
    "E": 4,
    "F": 5,
    "F#": 6,
    "Gb": 6,
    "G": 7,
    "G#": 8,
    "Ab": 8,
    "A": 9,
    "A#": 10,
    "Bb": 10,
    "B": 11,
}


def note_to_midi(note_str: str) -> int | None:
    m = re.match(r"^([A-Ga-g])([#b]?)(-?\d)$", note_str.strip())
    if not m:
        return None
    letter = m.group(1).upper() + m.group(2)
    octave = int(m.group(3))
    semi = NOTE_SEMITONES.get(letter)
    if semi is None:
        return None
    return (octave + 1) * 12 + semi


def fetch_json(url: str) -> Any:
    req = urllib.request.Request(url, headers={"User-Agent": "ep133-studio-sample-builder"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.load(resp)


def fetch_tree(repo: str) -> list[str]:
    data = fetch_json(f"https://api.github.com/repos/{repo}/git/trees/master?recursive=1")
    return [
        x["path"]
        for x in data.get("tree", [])
        if x.get("type") == "blob" and x["path"].lower().endswith((".wav", ".flac"))
    ]


def raw_url(repo: str, path: str) -> str:
    quoted = "/".join(urllib.parse.quote(seg) for seg in path.split("/"))
    return f"https://raw.githubusercontent.com/{repo}/master/{quoted}"


def pick_first(paths: list[str], pattern: str) -> str | None:
    rx = re.compile(pattern, re.IGNORECASE)
    for p in sorted(paths):
        if rx.search(p):
            return p
    return None


def make_entry(
    sample_id: str,
    name: str,
    category: str,
    source: str,
    license_id: str,
    origin: dict[str, Any],
    *,
    channels: int = 1,
    max_dur: float = 0.8,
    fade_dur: float = 0.1,
    gain: float = 0.9,
    root_note: int | None = None,
    decay: float | None = None,
    choke_group: str | None = None,
    tags: list[str] | None = None,
) -> dict[str, Any]:
    return {
        "id": sample_id,
        "name": name,
        "category": category,
        "file": f"{category}/{sample_id}.mp3",
        "source": source,
        "license": license_id,
        "origin": origin,
        "channels": channels,
        "max_dur": max_dur,
        "fade_dur": fade_dur,
        "gain": gain,
        "rootNote": root_note,
        "decay": decay,
        "chokeGroup": choke_group,
        "tags": tags or [],
    }


def collect_virtuosity_drums(vd_paths: list[str]) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []

    def add_vd(
        sid: str,
        name: str,
        cat: str,
        pattern: str,
        *,
        ch: int = 1,
        dur: float = 0.8,
        fade: float = 0.1,
        gain: float = 0.9,
        choke: str | None = None,
        tags: list[str] | None = None,
    ) -> None:
        path = pick_first(vd_paths, pattern)
        if not path:
            print(f"  [warn] vd miss: {sid} ({pattern})", file=sys.stderr)
            return
        entries.append(
            make_entry(
                sid,
                name,
                cat,
                "Virtuosity Drums",
                "CC0-1.0",
                {"kind": "url", "url": raw_url("sfzinstruments/virtuosity_drums", path)},
                channels=ch,
                max_dur=dur,
                fade_dur=fade,
                gain=gain,
                choke_group=choke,
                tags=tags or [],
            )
        )

    # Kicks (10)
    add_vd("vd-kick-snon-hard", "Acoustic Kick Punch", "kicks", r"Samples/kickmic/kick/kickmic_kick_snon_vl4_rr1\.flac$", dur=0.75, gain=0.96, tags=["acoustic", "punch"])
    add_vd("vd-kick-snon-med", "Acoustic Kick Med", "kicks", r"Samples/kickmic/kick/kickmic_kick_snon_vl2_rr1\.flac$", dur=0.75, gain=0.94, tags=["acoustic"])
    add_vd("vd-kick-snoff-hard", "Dry Kick Tight", "kicks", r"Samples/kickmic/kick/kickmic_kick_snoff_vl4_rr1\.flac$", dur=0.7, gain=0.96, tags=["dry", "tight"])
    add_vd("vd-kick-snoff-soft", "Dry Kick Soft", "kicks", r"Samples/kickmic/kick/kickmic_kick_snoff_vl1_rr1\.flac$", dur=0.7, gain=0.92, tags=["dry", "soft"])
    add_vd("vd-kick-lofi-hard", "Lo-Fi Kick Crunch", "kicks", r"Samples/lofi/kick/lofi_kick_snon_vl4_rr1\.flac$", dur=0.75, gain=0.95, tags=["lofi", "boom-bap"])
    add_vd("vd-kick-lofi-snoff", "Lo-Fi Kick Dry", "kicks", r"Samples/lofi/kick/lofi_kick_snoff_vl4_rr1\.flac$", dur=0.75, gain=0.95, tags=["lofi", "dry"])
    add_vd("vd-kick-oh-jazz", "Jazz Overhead Kick", "kicks", r"Samples/oh/kick/oh_kick_snon_vl3_rr1\.flac$", ch=2, dur=0.8, gain=0.9, tags=["jazz", "oh"])
    add_vd("vd-kick-mid", "Mid Mic Kick", "kicks", r"Samples/mid/kick/mid_kick_snon_vl4_rr1\.flac$", ch=2, dur=0.8, gain=0.92, tags=["mid"])
    add_vd("vd-kick-room", "Room Boom Kick", "kicks", r"Samples/room/kick/room_kick_snon_vl4_rr1\.flac$", ch=2, dur=0.9, gain=0.9, tags=["room", "big"])
    add_vd("vd-kick-room-snoff", "Room Dry Kick", "kicks", r"Samples/room/kick/room_kick_snoff_vl3_rr1\.flac$", ch=2, dur=0.85, gain=0.9, tags=["room"])

    # Snares & Rims (18)
    add_vd("vd-snare-center-hard", "Acoustic Snare Crack", "snares", r"Samples/snaremic/snare/snaremic_snare_center_vl20\.flac$", dur=0.7, gain=0.95, tags=["acoustic"])
    add_vd("vd-snare-center-med", "Acoustic Snare Med", "snares", r"Samples/snaremic/snare/snaremic_snare_center_vl12\.flac$", dur=0.7, gain=0.92, tags=["acoustic"])
    add_vd("vd-snare-center-ghost", "Snare Ghost Tap", "snares", r"Samples/snaremic/snare/snaremic_snare_center_vl4\.flac$", dur=0.5, gain=0.88, tags=["ghost", "jazz"])
    add_vd("vd-snare-rimshot", "Snare Rimshot Hard", "snares", r"Samples/snaremic/snare/snaremic_snare_rimshot_vl12\.flac$", dur=0.7, gain=0.95, tags=["rimshot"])
    add_vd("vd-snare-rimshot-med", "Snare Rimshot Med", "snares", r"Samples/snaremic/snare/snaremic_snare_rimshot_vl6\.flac$", dur=0.65, gain=0.92, tags=["rimshot"])
    add_vd("vd-snare-crossstick", "Cross-Stick Rim", "snares", r"Samples/snaremic/snare/snaremic_snare_crossstick_vl15\.flac$", dur=0.4, fade=0.05, gain=0.88, tags=["rim", "crossstick"])
    add_vd("vd-snare-crossstick-soft", "Cross-Stick Soft", "snares", r"Samples/snaremic/snare/snaremic_snare_crossstick_vl6\.flac$", dur=0.4, fade=0.05, gain=0.85, tags=["rim", "soft"])
    add_vd("vd-snare-offcenter", "Snare Off-Center", "snares", r"Samples/snaremic/snare/snaremic_snare_offcenter_vl15\.flac$", dur=0.7, gain=0.92, tags=["acoustic"])
    add_vd("vd-snare-muted", "Muted Fat Snare", "snares", r"Samples/snaremic/snare/snaremic_snare_muted_vl15\.flac$", dur=0.5, gain=0.94, tags=["muted", "boom-bap"])
    add_vd("vd-snare-buzz", "Snare Buzz Roll", "snares", r"Samples/snaremic/snare/snaremic_snare_buzz_vl10\.flac$", dur=0.65, gain=0.88, tags=["buzz"])
    add_vd("vd-snare-off-tom", "Snare-Off Wood", "snares", r"Samples/snaremic/snareoff/snaremic_snareoff_center_vl12\.flac$", dur=0.6, gain=0.9, tags=["snareoff"])
    add_vd("vd-snare-lofi-center", "Lo-Fi Snare Crunch", "snares", r"Samples/lofi/snare/lofi_snare_center_vl18\.flac$", dur=0.7, gain=0.95, tags=["lofi", "boom-bap"])
    add_vd("vd-snare-lofi-rimshot", "Lo-Fi Rimshot", "snares", r"Samples/lofi/snare/lofi_snare_rimshot_vl12\.flac$", dur=0.7, gain=0.95, tags=["lofi", "rimshot"])
    add_vd("vd-snare-lofi-muted", "Lo-Fi Muted Snare", "snares", r"Samples/lofi/snare/lofi_snare_muted_vl15\.flac$", dur=0.55, gain=0.95, tags=["lofi", "muted"])
    add_vd("vd-snare-lofi-cross", "Lo-Fi Cross-Stick", "snares", r"Samples/lofi/snare/lofi_snare_crossstick_vl12\.flac$", dur=0.45, fade=0.06, gain=0.88, tags=["lofi", "rim"])
    add_vd("vd-snare-oh", "Overhead Snare", "snares", r"Samples/oh/snare/oh_snare_center_vl18\.flac$", ch=2, dur=0.75, gain=0.9, tags=["jazz", "oh"])
    add_vd("vd-snare-room", "Room Snare Big", "snares", r"Samples/room/snare/room_snare_center_vl20\.flac$", ch=2, dur=0.85, gain=0.9, tags=["room"])
    add_vd("vd-snare-room-rim", "Room Rimshot", "snares", r"Samples/room/snare/room_snare_rimshot_vl12\.flac$", ch=2, dur=0.85, gain=0.9, tags=["room"])

    # Hats & Cymbals (20)
    add_vd("vd-hh-closed-tight", "Closed Hi-Hat Tight", "hats", r"Samples/oh/hh/oh_hh_closed_vl4_rr1\.flac$", ch=2, dur=0.4, fade=0.05, gain=0.75, choke="hat", tags=["hat", "closed"])
    add_vd("vd-hh-closed-soft", "Closed Hi-Hat Soft", "hats", r"Samples/oh/hh/oh_hh_closed_vl2_rr1\.flac$", ch=2, dur=0.35, fade=0.05, gain=0.72, choke="hat", tags=["hat", "soft"])
    add_vd("vd-hh-pedal", "Hi-Hat Pedal Chick", "hats", r"Samples/oh/hh/oh_hh_pedal_vl2_rr1\.flac$|Samples/oh/hh/oh_hh_pedal_.*\.flac$", ch=2, dur=0.4, fade=0.06, gain=0.75, choke="hat", tags=["hat", "pedal"])
    add_vd("vd-hh-half", "Half-Open Hi-Hat", "hats", r"Samples/oh/hh/oh_hh_half_vl3_rr1\.flac$", ch=2, dur=0.85, fade=0.12, gain=0.74, choke="openhat", tags=["hat", "half"])
    add_vd("vd-hh-34", "3/4 Open Hi-Hat", "hats", r"Samples/oh/hh/oh_hh_34_vl3_rr1\.flac$", ch=2, dur=1.1, fade=0.15, gain=0.74, choke="openhat", tags=["hat"])
    add_vd("vd-hh-open", "Open Hi-Hat", "hats", r"Samples/oh/hh/oh_hh_open_vl4_rr1\.flac$", ch=2, dur=1.4, fade=0.22, gain=0.72, choke="openhat", tags=["openhat"])
    add_vd("vd-hh-splash", "Hi-Hat Foot Splash", "hats", r"Samples/oh/hh/oh_hh_splash_vl2_rr1\.flac$|Samples/oh/hh/oh_hh_splash_.*\.flac$", ch=2, dur=1.1, fade=0.18, gain=0.72, choke="openhat", tags=["hat", "splash"])
    add_vd("vd-hh-lofi-closed", "Lo-Fi Closed Hat", "hats", r"Samples/lofi/hh/lofi_hh_closed_vl4_rr1\.flac$", ch=2, dur=0.4, fade=0.05, gain=0.75, choke="hat", tags=["lofi", "hat"])
    add_vd("vd-hh-lofi-half", "Lo-Fi Half Hat", "hats", r"Samples/lofi/hh/lofi_hh_half_vl3_rr1\.flac$", ch=2, dur=0.85, fade=0.12, gain=0.74, choke="openhat", tags=["lofi"])
    add_vd("vd-hh-lofi-open", "Lo-Fi Open Hat", "hats", r"Samples/lofi/hh/lofi_hh_open_vl4_rr1\.flac$", ch=2, dur=1.35, fade=0.2, gain=0.72, choke="openhat", tags=["lofi", "openhat"])
    add_vd("vd-hh-lofi-pedal", "Lo-Fi Pedal Hat", "hats", r"Samples/lofi/hh/lofi_hh_pedal_vl2_rr1\.flac$|Samples/lofi/hh/lofi_hh_pedal_.*\.flac$", ch=2, dur=0.4, fade=0.06, gain=0.75, choke="hat", tags=["lofi", "hat"])
    add_vd("vd-ride-tip", "Ride Cymbal Tip", "hats", r"Samples/oh/ride/oh_ride_ride_vl3_rr1\.flac$", ch=2, dur=1.9, fade=0.35, gain=0.68, tags=["ride", "jazz"])
    add_vd("vd-ride-bell", "Ride Cymbal Bell", "hats", r"Samples/oh/ride/oh_ride_bell_vl3_rr1\.flac$", ch=2, dur=1.8, fade=0.3, gain=0.72, tags=["ride", "bell"])
    add_vd("vd-ride-flat", "Flat Ride Jazz", "hats", r"Samples/oh/flatride/oh_flatride_ride_vl3_rr1\.flac$", ch=2, dur=1.9, fade=0.35, gain=0.68, tags=["ride", "jazz"])
    add_vd("vd-ride-lofi", "Lo-Fi Ride", "hats", r"Samples/lofi/ride/lofi_ride_ride_vl3_rr1\.flac$", ch=2, dur=1.8, fade=0.3, gain=0.7, tags=["lofi", "ride"])
    add_vd("vd-crash-bright", "Crash Cymbal", "hats", r"Samples/oh/crash/oh_crash_crash_vl3_rr1\.flac$", ch=2, dur=2.1, fade=0.45, gain=0.7, tags=["crash"])
    add_vd("vd-crash-sizzle", "Sizzle Crash", "hats", r"Samples/oh/crash/oh_crash_sizzle_vl3_rr1\.flac$", ch=2, dur=2.1, fade=0.45, gain=0.68, tags=["crash", "jazz"])
    add_vd("vd-crash-flat", "Flatride Crash", "hats", r"Samples/oh/flatride/oh_flatride_crash_vl4\.flac$", ch=2, dur=2.0, fade=0.4, gain=0.68, tags=["crash"])
    add_vd("vd-crash-lofi", "Lo-Fi Crash", "hats", r"Samples/lofi/crash/lofi_crash_crash_vl3_rr1\.flac$", ch=2, dur=2.0, fade=0.4, gain=0.7, tags=["lofi", "crash"])
    add_vd("vd-crash-room", "Room Wash Crash", "hats", r"Samples/room/crash/room_crash_crash_vl3_rr1\.flac$", ch=2, dur=2.2, fade=0.45, gain=0.68, tags=["room", "crash"])

    # Toms (8)
    add_vd("vd-tom-hi-hard", "High Tom Center", "toms", r"Samples/oh/htom/oh_htom_center_vl16\.flac$", dur=0.85, gain=0.9, tags=["tom"])
    add_vd("vd-tom-hi-med", "High Tom Med", "toms", r"Samples/oh/htom/oh_htom_center_vl8\.flac$", dur=0.8, gain=0.88, tags=["tom"])
    add_vd("vd-tom-hi-rim", "High Tom Off-Center", "toms", r"Samples/oh/htom/oh_htom_offcenter_vl12\.flac$|Samples/oh/htom/oh_htom_offcenter_.*\.flac$", dur=0.8, gain=0.88, tags=["tom"])
    add_vd("vd-tom-lo-hard", "Floor Tom Deep", "toms", r"Samples/oh/ltom/oh_ltom_center_vl16\.flac$", dur=1.0, gain=0.92, tags=["tom"])
    add_vd("vd-tom-lo-med", "Floor Tom Med", "toms", r"Samples/oh/ltom/oh_ltom_center_vl8\.flac$", dur=0.95, gain=0.9, tags=["tom"])
    add_vd("vd-tom-lo-rim", "Floor Tom Rim", "toms", r"Samples/oh/ltom/oh_ltom_rimshot_vl8\.flac$|Samples/oh/ltom/oh_ltom_offcenter_.*\.flac$", dur=0.9, gain=0.9, tags=["tom"])
    add_vd("vd-tom-lofi-hi", "Lo-Fi High Tom", "toms", r"Samples/lofi/htom/lofi_htom_center_vl14\.flac$", dur=0.8, gain=0.9, tags=["lofi", "tom"])
    add_vd("vd-tom-lofi-lo", "Lo-Fi Floor Tom", "toms", r"Samples/lofi/ltom/lofi_ltom_center_vl14\.flac$", dur=0.95, gain=0.92, tags=["lofi", "tom"])

    # Studio Percussion (18)
    perc_specs = [
        ("vd-perc-conga-open", "Conga Open Hit", r"Samples/perc/close/conga/.*open.*rr1.*\.(wav|flac)$|Samples/perc/close/conga/.*\.(wav|flac)$"),
        ("vd-perc-conga-slap", "Conga Slap", r"Samples/perc/close/conga/.*slap.*\.(wav|flac)$"),
        ("vd-perc-tumba", "Tumba Low Conga", r"Samples/perc/close/tumba/.*\.(wav|flac)$"),
        ("vd-perc-bongo-hi", "Bongo High", r"Samples/perc/close/bongoh/.*\.(wav|flac)$"),
        ("vd-perc-bongo-lo", "Bongo Low", r"Samples/perc/close/bongol/.*\.(wav|flac)$"),
        ("vd-perc-timbale-hi", "Timbale High", r"Samples/perc/oh/timbales/.*hi.*\.(wav|flac)$|Samples/perc/oh/timbales/.*\.(wav|flac)$"),
        ("vd-perc-timbale-lo", "Timbale Cascara", r"Samples/perc/oh/timbales/.*lo.*\.(wav|flac)$|Samples/perc/oh/timbales/.*rim.*\.(wav|flac)$|Samples/perc/oh/timbales/.*cascara.*\.(wav|flac)$"),
        ("vd-perc-cuica", "Cuica Squeak", r"Samples/perc/oh/cuica/.*\.(wav|flac)$"),
        ("vd-perc-agogo", "Agogo Bell", r"Samples/perc/close/agogo/.*\.(wav|flac)$"),
        ("vd-perc-cowbell", "Studio Cowbell", r"Samples/perc/close/cowbell/.*\.(wav|flac)$"),
        ("vd-perc-claves", "Studio Claves", r"Samples/perc/close/claves/.*\.(wav|flac)$"),
        ("vd-perc-cabasa", "Cabasa Shake", r"Samples/perc/close/cabasa/.*\.(wav|flac)$"),
        ("vd-perc-guiro", "Guiro Scrape", r"Samples/perc/close/guiro/.*\.(wav|flac)$"),
        ("vd-perc-shaker", "Studio Shaker", r"Samples/perc/close/shaker/.*\.(wav|flac)$"),
        ("vd-perc-tambourine", "Studio Tambourine", r"Samples/perc/close/tambourine/.*\.(wav|flac)$"),
        ("vd-perc-sleighbells", "Sleigh Bells", r"Samples/perc/close/sleighbells/.*\.(wav|flac)$"),
        ("vd-perc-triangle", "Studio Triangle", r"Samples/perc/close/triangle/.*\.(wav|flac)$"),
        ("vd-perc-woodblock", "Studio Woodblock", r"Samples/perc/oh/woodblock/.*\.(wav|flac)$"),
    ]
    for sid, label, pat in perc_specs:
        add_vd(sid, label, "percussion", pat, dur=0.9, fade=0.12, gain=0.82, tags=["percussion", "latin"])

    add_vd("vd-fx-belltree", "Bell Tree Shimmer", "fx", r"Samples/perc/close/belltree/.*\.(wav|flac)$", dur=1.6, fade=0.25, gain=0.75, tags=["fx", "shimmer"])
    add_vd("vd-fx-vibraslap", "Vibraslap Rattle", "fx", r"Samples/perc/close/vibraslap/.*\.(wav|flac)$", dur=1.4, fade=0.2, gain=0.8, tags=["fx", "perc"])
    add_vd("vd-fx-whistle", "Samba Whistle", "fx", r"Samples/perc/close/whistle/.*\.(wav|flac)$", dur=0.7, fade=0.1, gain=0.78, tags=["fx", "whistle"])

    return entries


def collect_vcsl(vcsl_paths: list[str]) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []

    def add_vcsl(
        sid: str,
        name: str,
        cat: str,
        pattern: str,
        *,
        ch: int = 1,
        dur: float = 1.4,
        fade: float = 0.2,
        gain: float = 0.85,
        root_note: int | None = None,
        decay: float | None = None,
        choke: str | None = None,
        tags: list[str] | None = None,
    ) -> None:
        path = pick_first(vcsl_paths, pattern)
        if not path:
            print(f"  [warn] vcsl miss: {sid} ({pattern})", file=sys.stderr)
            return
        inferred_root = root_note
        if inferred_root is None and decay is not None:
            m = re.search(r"_([A-G][#b]?-?\d)(?:_|\.wav$)", path)
            if m:
                inferred_root = note_to_midi(m.group(1))
        entries.append(
            make_entry(
                sid,
                name,
                cat,
                "VCSL",
                "CC0-1.0",
                {"kind": "url", "url": raw_url("sgossner/VCSL", path)},
                channels=ch,
                max_dur=dur,
                fade_dur=fade,
                gain=gain,
                root_note=inferred_root,
                decay=decay,
                choke_group=choke,
                tags=tags or [],
            )
        )

    # Kicks / Concert Bass Drums (4)
    add_vcsl("vcsl-kick-concert-ff", "Concert Bass Drum FF", "kicks", r"Membranophones/Struck Membranophones/Bass Drum 2/bassdrum_hit_ff\.wav$", dur=1.2, fade=0.2, gain=0.95, tags=["orchestral", "boom"])
    add_vcsl("vcsl-kick-concert-mf", "Concert Bass Drum MF", "kicks", r"Membranophones/Struck Membranophones/Bass Drum 2/bassdrum_hit_mf1\.wav$", dur=1.1, fade=0.2, gain=0.92, tags=["orchestral"])
    add_vcsl("vcsl-kick-gran-cassa", "Gran Cassa Deep", "kicks", r"Membranophones/Struck Membranophones/Bass Drum 1/.*\.wav$", dur=1.2, fade=0.2, gain=0.94, tags=["orchestral", "deep"])
    add_vcsl("vcsl-kick-cajon-bass", "Cajon Bass Thump", "kicks", r"Idiophones/Struck Idiophones/Cajon/.*Bass.*\.wav$|Idiophones/Struck Idiophones/Cajon/.*Low.*\.wav$|Idiophones/Struck Idiophones/Cajon/.*\.wav$", dur=0.7, fade=0.1, gain=0.95, tags=["cajon", "unplugged"])

    # Snares (5)
    add_vcsl("vcsl-snare-modern1", "Concert Snare Crisp", "snares", r"Membranophones/Struck Membranophones/Snare Drum, Modern 1/Snare2_HitNS_v6_rr1_Mid\.wav$", dur=0.7, gain=0.92, tags=["orchestral"])
    add_vcsl("vcsl-snare-modern2", "Modern Snare Tight", "snares", r"Membranophones/Struck Membranophones/Snare Drum, Modern 2/.*v[456].*\.wav$|Membranophones/Struck Membranophones/Snare Drum, Modern 2/.*\.wav$", dur=0.7, gain=0.92, tags=["modern"])
    add_vcsl("vcsl-snare-modern3", "Modern Snare Snap", "snares", r"Membranophones/Struck Membranophones/Snare Drum, Modern 3/.*\.wav$", dur=0.7, gain=0.92, tags=["modern"])
    add_vcsl("vcsl-snare-rope-hi", "Rope Tension Snare Hi", "snares", r"Membranophones/Struck Membranophones/Snare Drum, Rope Tension/Hi/.*\.wav$", dur=0.7, gain=0.9, tags=["vintage"])
    add_vcsl("vcsl-snare-marching", "Marching Snare Corps", "snares", r"Membranophones/Struck Membranophones/Legacy Snares/drum3_marching/.*\.wav$", dur=0.65, gain=0.92, tags=["marching"])

    # Toms & Timpani (6)
    add_vcsl("vcsl-tom-stick-hi", "Concert Tom Stick Hi", "toms", r"Membranophones/Struck Membranophones/Tom 1/Stick/.*\.wav$", dur=0.9, gain=0.9, tags=["orchestral"])
    add_vcsl("vcsl-tom-mallet-lo", "Concert Tom Mallet Lo", "toms", r"Membranophones/Struck Membranophones/Tom 2/Mallet/.*\.wav$", dur=1.0, gain=0.92, tags=["orchestral"])
    add_vcsl("vcsl-tom-tenor-hi", "Tenor Drum High", "toms", r"Membranophones/Struck Membranophones/Legacy Toms/tenor_higher/.*\.wav$", dur=0.85, gain=0.9, tags=["marching"])
    add_vcsl("vcsl-tom-tenor-lo", "Tenor Drum Low", "toms", r"Membranophones/Struck Membranophones/Legacy Toms/tenor_lower/.*\.wav$", dur=0.9, gain=0.9, tags=["marching"])
    add_vcsl("vcsl-timpani-hit1", "Timpani Hit C", "toms", r"Membranophones/Struck Membranophones/Timpani 1/Hit/Timpani1_Hit_v4_rr1_Sum\.wav$", dur=1.3, fade=0.25, gain=0.92, tags=["orchestral", "timpani"])
    add_vcsl("vcsl-timpani-hit2", "Timpani Hit F", "toms", r"Membranophones/Struck Membranophones/Timpani 1/Hit/Timpani2_Hit_v4_rr1_Sum\.wav$", dur=1.3, fade=0.25, gain=0.92, tags=["orchestral", "timpani"])

    # Hats / Cymbals (5)
    add_vcsl("vcsl-hh-orch", "Orchestral Hi-Hat", "hats", r"Idiophones/Struck Idiophones/Hi-Hat Cymbal/.*\.wav$", ch=2, dur=0.7, fade=0.1, gain=0.78, choke="hat", tags=["hat"])
    add_vcsl("vcsl-crash-clash1", "Orchestral Clash Cymbal", "hats", r"Idiophones/Struck Idiophones/Clash Cymbals 1/.*\.wav$", ch=2, dur=2.0, fade=0.4, gain=0.72, tags=["orchestral", "crash"])
    add_vcsl("vcsl-crash-clash2", "Piatti Clash Cymbal", "hats", r"Idiophones/Struck Idiophones/Clash Cymbals 2/.*\.wav$", ch=2, dur=2.0, fade=0.4, gain=0.72, tags=["orchestral", "crash"])
    add_vcsl("vcsl-cym-sus1", "Suspended Cymbal Mallet", "hats", r"Idiophones/Struck Idiophones/Suspended Cymbal 1/.*\.wav$", ch=2, dur=2.0, fade=0.4, gain=0.72, tags=["orchestral"])
    add_vcsl("vcsl-cym-sus2", "Suspended Cymbal Bright", "hats", r"Idiophones/Struck Idiophones/Suspended Cymbal 2/.*\.wav$", ch=2, dur=2.0, fade=0.4, gain=0.72, tags=["orchestral"])

    # Claps & World Percussion (24)
    add_vcsl("vcsl-clap-group", "Group Hand Clap", "percussion", r"Idiophones/Struck Idiophones/Claps/Clap_rr1\.wav$", dur=0.6, gain=0.92, tags=["clap"])
    add_vcsl("vcsl-clap-group2", "Group Hand Clap Alt", "percussion", r"Idiophones/Struck Idiophones/Claps/Clap_rr4\.wav$", dur=0.6, gain=0.92, tags=["clap"])
    add_vcsl("vcsl-clap-solo", "Solo Hand Clap", "percussion", r"Idiophones/Struck Idiophones/Claps/SoloClap_vl4\.wav$", dur=0.5, fade=0.08, gain=0.9, tags=["clap", "solo"])
    add_vcsl("vcsl-tambo1", "Tambourine Hit", "percussion", r"Idiophones/Struck Idiophones/Tambourine 1/Tamb1_Hit_v2_rr1_Mid\.wav$", dur=0.7, gain=0.82, tags=["tambourine"])
    add_vcsl("vcsl-tambo-shake", "Tambourine Shake", "percussion", r"Idiophones/Struck Idiophones/Tambourine 1/Tamb1_Shake_rr1_Mid\.wav$", dur=0.8, gain=0.78, tags=["tambourine"])
    add_vcsl("vcsl-tambo2", "Orchestral Tambourine", "percussion", r"Idiophones/Struck Idiophones/Tambourine 2/.*Hit.*\.wav$|Idiophones/Struck Idiophones/Tambourine 2/.*\.wav$", dur=0.75, gain=0.82, tags=["tambourine"])
    add_vcsl("vcsl-shaker-lg", "Large Shaker", "percussion", r"Idiophones/Struck Idiophones/Shaker, Large/.*\.wav$", dur=0.6, gain=0.76, tags=["shaker"])
    add_vcsl("vcsl-shaker-sm", "Small Shaker", "percussion", r"Idiophones/Struck Idiophones/Shaker, Small/.*\.wav$", dur=0.5, gain=0.76, tags=["shaker"])
    add_vcsl("vcsl-cowbell", "Latin Cowbell", "percussion", r"Idiophones/Struck Idiophones/Cowbells/.*\.wav$", dur=0.7, gain=0.82, tags=["cowbell"])
    add_vcsl("vcsl-claves", "Wood Claves", "percussion", r"Idiophones/Struck Idiophones/Claves/Claves.*\.wav$|Idiophones/Struck Idiophones/Claves/[^/]+\.wav$", dur=0.45, fade=0.06, gain=0.84, tags=["claves"])
    add_vcsl("vcsl-woodblock", "Concert Woodblock", "percussion", r"Idiophones/Struck Idiophones/Woodblock/.*\.wav$", dur=0.5, fade=0.08, gain=0.85, tags=["woodblock"])
    add_vcsl("vcsl-slapstick", "Orchestral Whip Slap", "percussion", r"Idiophones/Struck Idiophones/Slapstick/.*\.wav$", dur=0.5, fade=0.08, gain=0.88, tags=["clap", "whip"])
    add_vcsl("vcsl-cajon-slap", "Cajon Slap", "percussion", r"Idiophones/Struck Idiophones/Cajon/.*Slap.*\.wav$|Idiophones/Struck Idiophones/Cajon/.*\.wav$", dur=0.55, gain=0.88, tags=["cajon"])
    add_vcsl("vcsl-conga-vcsl", "Conga Mute/Tone", "percussion", r"Membranophones/Struck Membranophones/Conga/Conga_HitN_v2_rr1_Sum\.wav$", dur=0.7, gain=0.86, tags=["conga"])
    add_vcsl("vcsl-bongos-vcsl", "Bongo High Crisp", "percussion", r"Membranophones/Struck Membranophones/Bongos/.*\.wav$", dur=0.65, gain=0.86, tags=["bongo"])
    add_vcsl("vcsl-darbuka-1", "Darbuka Doum", "percussion", r"Membranophones/Struck Membranophones/Darbuka/Darbuka_1_hit_vl2_rr1\.wav$", dur=0.75, gain=0.88, tags=["darbuka", "world"])
    add_vcsl("vcsl-darbuka-2", "Darbuka Tek", "percussion", r"Membranophones/Struck Membranophones/Darbuka/Darbuka_2_hit_vl2_rr1\.wav$", dur=0.6, gain=0.86, tags=["darbuka", "world"])
    add_vcsl("vcsl-framedrum", "Frame Drum", "percussion", r"Membranophones/Struck Membranophones/Frame Drum/.*\.wav$", dur=0.85, gain=0.88, tags=["world"])
    add_vcsl("vcsl-slitdrum", "African Slit Drum", "percussion", r"Idiophones/Struck Idiophones/Slit Drum/.*\.wav$", dur=0.8, gain=0.86, tags=["world"])
    add_vcsl("vcsl-cabasa", "Cabasa", "percussion", r"Idiophones/Struck Idiophones/Cabasa/.*\.wav$", dur=0.6, gain=0.78, tags=["cabasa"])
    add_vcsl("vcsl-guiro", "Guiro", "percussion", r"Idiophones/Struck Idiophones/Guiro/[^/]+\.wav$", dur=0.75, gain=0.8, tags=["guiro"])
    add_vcsl("vcsl-agogo", "Agogo Bells", "percussion", r"Idiophones/Struck Idiophones/Agogo Bells/[^/]+\.wav$", dur=0.75, gain=0.82, tags=["agogo"])
    add_vcsl("vcsl-triangle", "Concert Triangle", "percussion", r"Idiophones/Struck Idiophones/Triangles/[^/]+\.wav$", dur=1.2, fade=0.2, gain=0.75, tags=["triangle"])
    add_vcsl("vcsl-finger-cym", "Finger Cymbal", "percussion", r"Idiophones/Struck Idiophones/Finger Cymbals/.*\.wav$", dur=1.3, fade=0.2, gain=0.75, tags=["cymbal"])

    # Keys, Pianos, Organs, Mallet Keyboards (28)
    add_vcsl("vcsl-tx81z-fm-c2", "TX81Z FM Piano C2", "keys", r"Electrophones/TX81Z/FM Piano/FMPiano_C2_vl3\.wav$", ch=2, dur=1.8, fade=0.3, gain=0.78, root_note=36, decay=1.15, tags=["fm", "epiano"])
    add_vcsl("vcsl-tx81z-fm-c3", "TX81Z FM Piano C3", "keys", r"Electrophones/TX81Z/FM Piano/FMPiano_C3_vl3\.wav$", ch=2, dur=1.8, fade=0.3, gain=0.78, root_note=48, decay=1.15, tags=["fm", "epiano"])
    add_vcsl("vcsl-tx81z-fm-c4", "TX81Z FM Piano C4", "keys", r"Electrophones/TX81Z/FM Piano/FMPiano_C4_vl3\.wav$", ch=2, dur=1.8, fade=0.3, gain=0.78, root_note=60, decay=1.15, tags=["fm", "epiano"])
    add_vcsl("vcsl-tx81z-clavi-c1", "TX81Z Clavisynth C1", "keys", r"Electrophones/TX81Z/Clavisynth/Clavisynth_C1_vl3\.wav$", ch=2, dur=1.5, fade=0.25, gain=0.78, root_note=24, decay=0.95, tags=["fm", "clav", "funk"])
    add_vcsl("vcsl-tx81z-clavi-c2", "TX81Z Clavisynth C2", "keys", r"Electrophones/TX81Z/Clavisynth/Clavisynth_C2_vl3\.wav$", ch=2, dur=1.5, fade=0.25, gain=0.78, root_note=36, decay=0.95, tags=["fm", "clav", "funk"])
    add_vcsl("vcsl-tx81z-clavi-c3", "TX81Z Clavisynth C3", "keys", r"Electrophones/TX81Z/Clavisynth/Clavisynth_C3_vl3\.wav$", ch=2, dur=1.5, fade=0.25, gain=0.78, root_note=48, decay=0.95, tags=["fm", "clav", "funk"])
    add_vcsl("vcsl-tx81z-pno-c2", "TX81Z Digital Piano C2", "keys", r"Electrophones/TX81Z/Piano 1/Piano 1_C2_vl3\.wav$", ch=2, dur=1.7, fade=0.3, gain=0.78, root_note=36, decay=1.1, tags=["fm", "piano"])
    add_vcsl("vcsl-tx81z-pno-c3", "TX81Z Digital Piano C3", "keys", r"Electrophones/TX81Z/Piano 1/Piano 1_C3_vl3\.wav$", ch=2, dur=1.7, fade=0.3, gain=0.78, root_note=48, decay=1.1, tags=["fm", "piano"])
    add_vcsl("vcsl-tx81z-pno-c4", "TX81Z Digital Piano C4", "keys", r"Electrophones/TX81Z/Piano 1/Piano 1_C4_vl3\.wav$", ch=2, dur=1.7, fade=0.3, gain=0.78, root_note=60, decay=1.1, tags=["fm", "piano"])

    add_vcsl("vcsl-steinway-c2", "Steinway Grand C2", "keys", r"Chordophones/Zithers/Grand Piano, Steinway B/Sus/JHPiano_Sus_Close_C2_vl3_rr1\.wav$", ch=2, dur=1.9, fade=0.3, gain=0.82, root_note=36, decay=1.25, tags=["piano", "grand"])
    add_vcsl("vcsl-steinway-c3", "Steinway Grand C3", "keys", r"Chordophones/Zithers/Grand Piano, Steinway B/Sus/JHPiano_Sus_Close_C3_vl3_rr1\.wav$", ch=2, dur=1.9, fade=0.3, gain=0.82, root_note=48, decay=1.25, tags=["piano", "grand"])
    add_vcsl("vcsl-steinway-c4", "Steinway Grand C4", "keys", r"Chordophones/Zithers/Grand Piano, Steinway B/Sus/JHPiano_Sus_Close_C4_vl3_rr1\.wav$", ch=2, dur=1.9, fade=0.3, gain=0.82, root_note=60, decay=1.25, tags=["piano", "grand"])
    add_vcsl("vcsl-kawai-c3", "Kawai Grand A#2", "keys", r"Chordophones/Zithers/Grand Piano, Kawai/Sustains/GPiano_sus_A#2_v3_rr1_Player\.wav$|Chordophones/Zithers/Grand Piano, Kawai/Sustains/.*v3.*\.wav$", ch=2, dur=1.8, fade=0.3, gain=0.8, root_note=46, decay=1.2, tags=["piano", "grand"])
    add_vcsl("vcsl-upright-yamaha-c3", "Yamaha Upright Piano C3", "keys", r"Chordophones/Zithers/Upright Piano, Yamaha/Sustains/Upright1_Sus_C3_vl2_rr1\.wav$", ch=2, dur=1.8, fade=0.3, gain=0.82, root_note=48, decay=1.15, tags=["piano", "upright", "lofi"])
    add_vcsl("vcsl-upright-knight-c3", "Knight Upright Piano A3", "keys", r"Chordophones/Zithers/Upright Piano, Knight/Sustains/Player_vl1_rr1_A3\.wav$|Chordophones/Zithers/Upright Piano, Knight/Sustains/.*A3\.wav$", ch=2, dur=1.8, fade=0.3, gain=0.82, root_note=57, decay=1.15, tags=["piano", "upright"])

    add_vcsl("vcsl-pipe-organ-loud", "Pipe Organ Loud C3", "keys", r"Aerophones/Edge-blown Aerophones/Pipe Organ/Loud/Rode_Man3Open_C3\.wav$", ch=2, dur=1.8, fade=0.3, gain=0.76, root_note=48, decay=1.2, tags=["organ"])
    add_vcsl("vcsl-pipe-organ-quiet", "Pipe Organ Soft C3", "keys", r"Aerophones/Edge-blown Aerophones/Pipe Organ/Quiet/.*C3.*\.wav$", ch=2, dur=1.8, fade=0.3, gain=0.76, root_note=48, decay=1.2, tags=["organ"])
    add_vcsl("vcsl-pipe-organ-pedal", "Pipe Organ Sub Pedal C2", "bass", r"Aerophones/Edge-blown Aerophones/Pipe Organ/Quiet Pedal/NT5_PedalQuiet_C2_rr1\.wav$", ch=2, dur=1.8, fade=0.3, gain=0.88, root_note=36, decay=1.2, tags=["organ", "bass"])
    add_vcsl("vcsl-ren-organ-full", "Renaissance Organ C3", "keys", r"Aerophones/Edge-blown Aerophones/Renaissance Organ/Full/.*C3.*\.wav$", ch=2, dur=1.7, fade=0.3, gain=0.76, root_note=48, decay=1.1, tags=["organ"])
    add_vcsl("vcsl-harpsi-french", "French Harpsichord C3", "keys", r"Chordophones/Zithers/Harpsichord, French/Sustains/Harpsi2_Normal_C3_rr1_Main\.wav$", ch=2, dur=1.6, fade=0.25, gain=0.78, root_note=48, decay=1.0, tags=["harpsichord"])
    add_vcsl("vcsl-harpsi-english", "English Harpsichord C3", "keys", r"Chordophones/Zithers/Harpsichord, English/Sustains/Normal/.*C3.*\.wav$", ch=2, dur=1.6, fade=0.25, gain=0.78, root_note=48, decay=1.0, tags=["harpsichord"])

    # Mallet & Plucked Idiophones (10)
    add_vcsl("vcsl-marimba-c3", "Marimba Warm C2", "keys", r"Idiophones/Struck Idiophones/Marimba/Marimba_hit_Outrigger_C2_med_01\.wav$|Idiophones/Struck Idiophones/Marimba/Marimba_hit_Outrigger_B2_med_01\.wav$", ch=2, dur=1.4, fade=0.25, gain=0.82, root_note=36, decay=1.0, tags=["marimba", "mallet"])
    add_vcsl("vcsl-vibes-c3", "Vibraphone Soft C3", "keys", r"Idiophones/Struck Idiophones/Vibraphone/Soft Mallets/Vibes_soft_C3_v2_rr1_Main\.wav$", ch=2, dur=1.8, fade=0.3, gain=0.78, root_note=48, decay=1.2, tags=["vibraphone", "jazz"])
    add_vcsl("vcsl-vibes-c4", "Vibraphone Hard A4", "keys", r"Idiophones/Struck Idiophones/Vibraphone/Hard Mallets/Vibes_hard_A4_v2_rr1_Main\.wav$|Idiophones/Struck Idiophones/Vibraphone/Hard Mallets/Vibes_hard_B3_v2_rr1_Main\.wav$", ch=2, dur=1.8, fade=0.3, gain=0.78, root_note=69, decay=1.2, tags=["vibraphone", "jazz"])
    add_vcsl("vcsl-xylo-c4", "Xylophone Crisp C4", "keys", r"Idiophones/Struck Idiophones/Xylophone/Medium Mallets/.*C4.*\.wav$|Idiophones/Struck Idiophones/Xylophone/Hard Mallets/.*C4.*\.wav$", ch=2, dur=1.0, fade=0.15, gain=0.8, root_note=60, decay=0.75, tags=["xylophone", "mallet"])
    add_vcsl("vcsl-glock-c5", "Glockenspiel Bell C5", "keys", r"Idiophones/Struck Idiophones/Glockenspiel/.*C5.*\.wav$|Idiophones/Struck Idiophones/Glockenspiel/.*C6.*\.wav$", ch=2, dur=1.6, fade=0.25, gain=0.72, root_note=72, decay=1.1, tags=["bell", "glock"])
    add_vcsl("vcsl-balafon-c3", "Balafon Wood C3", "keys", r"Idiophones/Struck Idiophones/Balafon/Traditional Mallet/.*C[34].*\.wav$|Idiophones/Struck Idiophones/Balafon/Traditional Mallet/.*\.wav$", ch=2, dur=1.2, fade=0.2, gain=0.82, root_note=48, decay=0.9, tags=["balafon", "world"])
    add_vcsl("vcsl-tubular-bells", "Tubular Bell Chime", "keys", r"Idiophones/Struck Idiophones/Tubular Bells 1/.*C4.*\.wav$|Idiophones/Struck Idiophones/Tubular Bells 1/.*\.wav$", ch=2, dur=2.0, fade=0.35, gain=0.78, root_note=60, decay=1.4, tags=["bell", "orchestral"])
    add_vcsl("vcsl-kalimba-kenya", "Kalimba Kenya", "keys", r"Idiophones/Plucked Idiophones/Kalimba, Kenya/.*C#?3.*\.wav$|Idiophones/Plucked Idiophones/Kalimba, Kenya/.*\.wav$", ch=2, dur=1.2, fade=0.2, gain=0.82, root_note=49, decay=0.9, tags=["kalimba", "world"])
    add_vcsl("vcsl-kalimba-tz", "Kalimba Tanzania", "keys", r"Idiophones/Plucked Idiophones/Kalimba, Tanzania/.*\.wav$", ch=2, dur=1.2, fade=0.2, gain=0.82, root_note=60, decay=0.9, tags=["kalimba", "world"])
    add_vcsl("vcsl-mbira-zim", "Mbira Zimbabwe", "keys", r"Idiophones/Plucked Idiophones/Mbira Mavembe.*Low G/.*\.wav$", ch=2, dur=1.3, fade=0.2, gain=0.82, root_note=55, decay=0.95, tags=["mbira", "world"])

    # Winds & Strings (16)
    add_vcsl("vcsl-harp-c4", "Concert Harp A4", "winds_strings", r"Chordophones/Composite Chordophones/Concert Harp/KSHarp_A4_f1\.wav$", ch=2, dur=1.8, fade=0.3, gain=0.82, root_note=69, decay=1.25, tags=["harp", "strings"])
    add_vcsl("vcsl-folk-harp-c4", "Folk Harp C4", "winds_strings", r"Chordophones/Composite Chordophones/Folk Harp/.*C4.*\.wav$|Chordophones/Composite Chordophones/Folk Harp/.*\.wav$", ch=2, dur=1.7, fade=0.3, gain=0.82, root_note=60, decay=1.2, tags=["harp", "folk"])
    add_vcsl("vcsl-strumstick", "Strumstick Pluck", "winds_strings", r"Chordophones/Composite Chordophones/Strumstick/Finger/.*C4.*\.wav$|Chordophones/Composite Chordophones/Strumstick/Finger/.*G3.*\.wav$|Chordophones/Composite Chordophones/Strumstick/Finger/.*\.wav$", ch=2, dur=1.4, fade=0.25, gain=0.82, root_note=60, decay=1.0, tags=["pluck", "guitar"])
    add_vcsl("vcsl-dantranh-norm", "Dan Tranh Zither B3", "winds_strings", r"Chordophones/Zithers/Dan Tranh/Normal/B3_f_1\.wav$|Chordophones/Zithers/Dan Tranh/Normal/B2_f_1\.wav$", ch=2, dur=1.6, fade=0.25, gain=0.8, root_note=59, decay=1.1, tags=["zither", "world"])
    add_vcsl("vcsl-dantranh-gliss", "Dan Tranh Gliss", "winds_strings", r"Chordophones/Zithers/Dan Tranh/Gliss/.*\.wav$", ch=2, dur=1.7, fade=0.3, gain=0.78, tags=["zither", "gliss", "world"])
    add_vcsl("vcsl-psaltery-bow", "Bowed Psaltery", "winds_strings", r"Chordophones/Zithers/Psaltery, Bowed and Plucked/LongBow/.*C5.*\.wav$|Chordophones/Zithers/Psaltery, Bowed and Plucked/LongBow/.*\.wav$", ch=2, dur=1.7, fade=0.3, gain=0.78, root_note=72, decay=1.1, tags=["strings", "bowed"])
    add_vcsl("vcsl-psaltery-pluck", "Plucked Psaltery", "winds_strings", r"Chordophones/Zithers/Psaltery, Bowed and Plucked/Pluck/.*C5.*\.wav$|Chordophones/Zithers/Psaltery, Bowed and Plucked/Pluck/.*\.wav$", ch=2, dur=1.4, fade=0.25, gain=0.8, root_note=72, decay=1.0, tags=["pluck"])
    add_vcsl("vcsl-sax-stac", "Tenor Sax Staccato", "winds_strings", r"Aerophones/Reed Aerophones/Tenor Saxophone/Staccato/BrettTenor_Staccato_Main_C3_vl2_rr1\.wav$|Aerophones/Reed Aerophones/Tenor Saxophone/Staccato/.*C3.*\.wav$", ch=2, dur=0.9, fade=0.15, gain=0.82, root_note=48, decay=0.75, tags=["sax", "jazz"])
    add_vcsl("vcsl-sax-sus", "Tenor Sax Sustain", "winds_strings", r"Aerophones/Reed Aerophones/Tenor Saxophone/Non-Vibrato/.*C3.*\.wav$", ch=2, dur=1.6, fade=0.25, gain=0.8, root_note=48, decay=1.1, tags=["sax", "jazz"])
    add_vcsl("vcsl-saxello", "Saxello Jazz Horn", "winds_strings", r"Aerophones/Reed Aerophones/Saxello/Staccato/.*C4.*\.wav$|Aerophones/Reed Aerophones/Saxello/Non-Vibrato/.*C4.*\.wav$|Aerophones/Reed Aerophones/Saxello/.*\.wav$", ch=2, dur=1.2, fade=0.2, gain=0.8, root_note=60, decay=0.9, tags=["sax", "brass"])
    add_vcsl("vcsl-harmonica-c4", "Blues Harmonica C4", "winds_strings", r"Aerophones/Free Aerophones/Harmonica-Hohner-Special20-C/Sustains/Normal/Hohner-Special20_Normal_C4\.wav$", ch=2, dur=1.4, fade=0.25, gain=0.8, root_note=60, decay=1.0, tags=["harmonica"])
    add_vcsl("vcsl-harmonica-stac", "Harmonica Accented", "winds_strings", r"Aerophones/Free Aerophones/Harmonica-Hohner-Special20-F/Sustains/Stac/.*\.wav$", ch=2, dur=0.8, fade=0.15, gain=0.82, root_note=65, decay=0.65, tags=["harmonica"])
    add_vcsl("vcsl-recorder-alto", "Alto Recorder C4", "winds_strings", r"Aerophones/Edge-blown Aerophones/Baroque Alto Recorder/Sustain/AltRecorder_Sus_C4_rr1_Main\.wav$", ch=2, dur=1.4, fade=0.25, gain=0.78, root_note=60, decay=1.0, tags=["flute", "recorder"])
    add_vcsl("vcsl-recorder-bass", "Bass Recorder C3", "winds_strings", r"Aerophones/Edge-blown Aerophones/Baroque Bass Recorder/Sustain/.*C3.*\.wav$", ch=2, dur=1.5, fade=0.25, gain=0.82, root_note=48, decay=1.0, tags=["flute", "recorder"])
    add_vcsl("vcsl-ocarina", "Ocarina Flute", "winds_strings", r"Aerophones/Edge-blown Aerophones/Ocarina, Small/Sustain/.*\.wav$", ch=2, dur=1.3, fade=0.2, gain=0.78, root_note=72, decay=0.95, tags=["flute", "ocarina"])
    add_vcsl("vcsl-didgeridoo", "Didgeridoo Drone", "winds_strings", r"Aerophones/Lip Aerophones/Didgeridoo/.*\.wav$", ch=1, dur=1.8, fade=0.3, gain=0.86, tags=["drone", "world"])

    # Orchestral / Sound FX (13)
    add_vcsl("vcsl-fx-gong", "Tam-Tam Gong", "fx", r"Idiophones/Struck Idiophones/Gong 1/.*\.wav$", ch=2, dur=2.2, fade=0.45, gain=0.76, tags=["gong", "orchestral"])
    add_vcsl("vcsl-fx-anvil", "Anvil Metallic Clang", "fx", r"Idiophones/Struck Idiophones/Anvil/.*\.wav$", ch=2, dur=1.3, fade=0.2, gain=0.8, tags=["metallic", "industrial"])
    add_vcsl("vcsl-fx-brakedrum", "Brake Drum Ping", "fx", r"Idiophones/Struck Idiophones/Brake Drum/.*\.wav$", ch=2, dur=1.2, fade=0.2, gain=0.8, tags=["metallic"])
    add_vcsl("vcsl-fx-flexatone", "Flexatone Wobble", "fx", r"Idiophones/Struck Idiophones/Flexatone/.*\.wav$", ch=2, dur=1.3, fade=0.2, gain=0.78, tags=["fx"])
    add_vcsl("vcsl-fx-marktree", "Wind Chimes Sweep", "fx", r"Idiophones/Struck Idiophones/Mark Trees/Legacy/.*\.wav$", ch=2, dur=1.9, fade=0.35, gain=0.74, tags=["chimes", "shimmer"])
    add_vcsl("vcsl-fx-ratchet", "Ratchet Crank", "fx", r"Idiophones/Struck Idiophones/Ratchet/.*\.wav$", ch=2, dur=0.9, fade=0.12, gain=0.78, tags=["fx"])
    add_vcsl("vcsl-fx-wineglass", "Crystal Wine Glass", "fx", r"Idiophones/Friction Idiophones/Wine Glasses/Sustains/Fast/.*\.wav$", ch=2, dur=1.8, fade=0.3, gain=0.74, root_note=72, decay=1.2, tags=["glass", "ambient"])
    add_vcsl("vcsl-fx-oceandrum", "Ocean Drum Wave", "fx", r"Membranophones/Other Membranophones/Ocean Drum/.*\.wav$", ch=2, dur=2.0, fade=0.35, gain=0.76, tags=["ambient", "noise"])
    add_vcsl("vcsl-fx-trainwhistle", "Train Whistle", "fx", r"Aerophones/Edge-blown Aerophones/Train Whistle, Toy/.*\.wav$", ch=2, dur=1.1, fade=0.2, gain=0.76, tags=["whistle"])
    add_vcsl("vcsl-fx-ballwhistle", "Referee Whistle", "fx", r"Aerophones/Edge-blown Aerophones/Ball Whistle/.*\.wav$", ch=2, dur=0.8, fade=0.12, gain=0.76, tags=["whistle"])
    add_vcsl("vcsl-fx-siren", "Hand Siren", "fx", r"Aerophones/Free Aerophones/Siren/.*\.wav$", ch=2, dur=1.5, fade=0.25, gain=0.76, tags=["siren", "fx"])
    add_vcsl("vcsl-fx-handbell", "Nepalese Hand Bell", "fx", r"Idiophones/Struck Idiophones/Hand Bells, Nepalese/.*\.wav$", ch=2, dur=1.6, fade=0.25, gain=0.76, tags=["bell", "world"])
    add_vcsl("vcsl-fx-handchimes", "Hand Chimes Chord", "fx", r"Idiophones/Struck Idiophones/Hand Chimes/.*C4.*\.wav$|Idiophones/Struck Idiophones/Hand Chimes/.*\.wav$", ch=2, dur=1.7, fade=0.3, gain=0.76, root_note=60, decay=1.1, tags=["bell", "chime"])

    return entries


def collect_meatbass(mb_paths: list[str]) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []
    specs = [
        ("mb-pizz-e1-hard", "Upright Bass Pizz C1", r"Samples/pizz/c1_vl3_rr1\.wav$", 24, 1.8, "pizz"),
        ("mb-pizz-e1-soft", "Upright Bass Soft Eb1", r"Samples/pizz/eb1_vl1_rr1\.wav$", 27, 1.8, "pizz"),
        ("mb-pizz-a1-hard", "Upright Bass Pizz A1", r"Samples/pizz/a1_vl3_rr1\.wav$", 33, 1.8, "pizz"),
        ("mb-pizz-a1-soft", "Upright Bass Soft A1", r"Samples/pizz/a1_vl1_rr1\.wav$", 33, 1.8, "pizz"),
        ("mb-pizz-d2-hard", "Upright Bass Pizz C2", r"Samples/pizz/c2_vl3_rr1\.wav$", 36, 1.7, "pizz"),
        ("mb-pizz-g2-hard", "Upright Bass Pizz Gb2", r"Samples/pizz/gb2_vl3_rr1\.wav$", 42, 1.6, "pizz"),
        ("mb-arco-e1", "Upright Bass Bowed C1", r"Samples/arco/c1_vl3_down\.wav$", 24, 1.9, "arco"),
        ("mb-arco-a1", "Upright Bass Bowed A1", r"Samples/arco/a1_vl3_down\.wav$", 33, 1.9, "arco"),
        ("mb-arco-d2", "Upright Bass Bowed C2", r"Samples/arco/c2_vl3_down\.wav$", 36, 1.8, "arco"),
        ("mb-arco-g2", "Upright Bass Bowed Gb2", r"Samples/arco/gb2_vl3_down\.wav$", 42, 1.7, "arco"),
    ]
    for sid, name, pat, root, dur, style in specs:
        path = pick_first(mb_paths, pat)
        if not path:
            print(f"  [warn] meatbass miss: {sid}", file=sys.stderr)
            continue
        entries.append(
            make_entry(
                sid,
                name,
                "bass",
                "Karoryfer Meatbass",
                "CC0-1.0",
                {"kind": "url", "url": raw_url("sfzinstruments/karoryfer.meatbass", path)},
                channels=1,
                max_dur=dur,
                fade_dur=0.25,
                gain=0.92,
                root_note=root,
                decay=0.95 if style == "pizz" else 1.25,
                tags=["bass", "upright", style, "jazz"],
            )
        )
    return entries


SYNTH_CATEGORY_MAP: dict[str, tuple[str, float, float, int | None, float | None, str | None]] = {
    "kick": ("kicks", 0.7, 0.1, None, None, None),
    "808 kick": ("kicks", 1.2, 0.2, None, None, None),
    "909 kick": ("kicks", 0.75, 0.1, None, None, None),
    "snare": ("snares", 0.6, 0.1, None, None, None),
    "909 snare": ("snares", 0.65, 0.1, None, None, None),
    "rim": ("snares", 0.4, 0.05, None, None, None),
    "clap": ("percussion", 0.6, 0.1, None, None, None),
    "conga": ("percussion", 0.7, 0.1, None, None, None),
    "cowbell": ("percussion", 0.6, 0.1, None, None, None),
    "shaker": ("percussion", 0.45, 0.08, None, None, None),
    "hat": ("hats", 0.4, 0.05, None, None, "hat"),
    "open hat": ("hats", 1.3, 0.2, None, None, "openhat"),
    "cymbal": ("hats", 2.0, 0.35, None, None, None),
    "tom": ("toms", 0.85, 0.15, None, None, None),
    "sub bass": ("bass", 1.5, 0.25, 36, 0.9, None),
    "acid bass": ("bass", 1.3, 0.2, 36, 0.75, None),
    "fm bass": ("bass", 1.3, 0.2, 36, 0.8, None),
    "reese": ("bass", 1.6, 0.25, 36, 1.0, None),
    "electric piano": ("keys", 1.6, 0.25, 60, 1.1, None),
    "organ": ("keys", 1.6, 0.25, 60, 1.1, None),
    "pad": ("keys", 2.0, 0.35, 60, 1.35, None),
    "lead": ("keys", 1.5, 0.25, 60, 1.0, None),
    "pluck": ("keys", 1.3, 0.2, 60, 0.85, None),
    "bell": ("keys", 1.7, 0.3, 60, 1.15, None),
    "marimba": ("keys", 1.2, 0.2, 60, 0.9, None),
    "kalimba": ("keys", 1.2, 0.2, 60, 0.9, None),
    "glass": ("keys", 1.7, 0.3, 60, 1.2, None),
    "choir": ("winds_strings", 1.8, 0.3, 60, 1.25, None),
    "string": ("winds_strings", 1.9, 0.35, 60, 1.3, None),
    "impact": ("fx", 1.6, 0.3, None, None, None),
    "riser": ("fx", 2.0, 0.25, None, None, None),
    "vinyl crackle": ("fx", 2.0, 0.3, None, None, None),
    "zap": ("fx", 0.7, 0.1, None, None, None),
}


def collect_rust_synth() -> list[dict[str, Any]]:
    with open(PRESETS_PATH, encoding="utf-8") as f:
        presets = json.load(f)
    entries: list[dict[str, Any]] = []
    for preset_name, design in presets.items():
        cat, dur, fade, default_root, decay, choke = SYNTH_CATEGORY_MAP.get(
            preset_name, ("fx", 1.2, 0.2, None, None, None)
        )
        root_note = default_root
        if root_note is not None:
            inst_root = (design.get("instrument") or {}).get("root")
            if isinstance(inst_root, str) and inst_root != "none":
                parsed = note_to_midi(inst_root)
                if parsed is not None:
                    root_note = parsed
            elif design.get("layers"):
                layer0_pitch = design["layers"][0].get("pitch")
                if isinstance(layer0_pitch, (int, float)) and 20 <= layer0_pitch <= 96:
                    root_note = int(round(layer0_pitch))

        slug = re.sub(r"[^a-z0-9]+", "-", preset_name.lower()).strip("-")
        pretty = f"Synth {preset_name.title()}"
        is_stereo = bool(design.get("stereo")) or cat in ("keys", "winds_strings", "fx", "hats")
        entries.append(
            make_entry(
                f"synth-{slug}",
                pretty,
                cat,
                "koii-studio Synth",
                "MIT",
                {"kind": "synth", "design": design},
                channels=2 if is_stereo else 1,
                max_dur=dur,
                fade_dur=fade,
                gain=0.88 if cat in ("kicks", "snares", "bass") else 0.78,
                root_note=root_note,
                decay=decay,
                choke_group=choke,
                tags=["synth", "electronic", preset_name],
            )
        )
    return entries


def process_one(entry: dict[str, Any]) -> dict[str, Any] | None:
    sid = entry["id"]
    raw_path = WORK_DIR / f"{sid}.src"
    tmp_wav = WORK_DIR / f"{sid}.wav"
    dst_path = OUT_DIR / entry["file"]
    dst_path.parent.mkdir(parents=True, exist_ok=True)

    origin = entry["origin"]
    try:
        if origin["kind"] == "url":
            req = urllib.request.Request(
                origin["url"], headers={"User-Agent": "ep133-studio-sample-builder"}
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                raw_path.write_bytes(resp.read())
        elif origin["kind"] == "synth":
            payload = json.dumps({"design": origin["design"], "similar": False}).encode("utf-8")
            req = urllib.request.Request(
                f"{BACKEND_URL}/api/design_preview",
                data=payload,
                headers={"Content-Type": "application/json", "X-Koii-Studio": "1"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                res = json.load(resp)
            if not res.get("ok"):
                raise RuntimeError(res.get("error", "design_preview failed"))
            wav_b64 = res["result"]["wav"]
            raw_path.write_bytes(base64.b64decode(wav_b64))
        else:
            raise ValueError(f"Unknown origin kind: {origin['kind']}")

        ch = entry["channels"]
        max_dur = entry["max_dur"]
        fade_dur = entry["fade_dur"]
        trim_filter = f"silenceremove=start_periods=1:start_threshold=-70dB,atrim=0:{max_dur}"

        vol_proc = subprocess.run(
            ["ffmpeg", "-y", "-i", str(raw_path), "-af", f"{trim_filter},volumedetect", "-f", "null", "-"],
            capture_output=True,
            text=True,
            check=True,
        )
        m = re.search(r"max_volume:\s*([-\d.]+)\s*dB", vol_proc.stderr)
        max_vol = float(m.group(1)) if m else 0.0
        gain_db = max(-24.0, min(28.0, -1.0 - max_vol))

        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-i", str(raw_path), "-af", trim_filter, "-f", "wav", str(tmp_wav)],
            check=True,
        )
        dur = float(
            subprocess.check_output(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-show_entries",
                    "format=duration",
                    "-of",
                    "default=noprint_wrappers=1:nokey=1",
                    str(tmp_wav),
                ],
                text=True,
            ).strip()
        )
        if dur < 0.02:
            raise RuntimeError(f"Audio too short after trim ({dur:.3f}s)")

        fade_start = max(0.0, dur - fade_dur)
        af = f"volume={gain_db:.2f}dB,afade=t=out:st={fade_start:.3f}:d={min(fade_dur, dur):.3f}"
        bitrate = "128k" if ch == 2 else "96k"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-v",
                "error",
                "-i",
                str(tmp_wav),
                "-af",
                af,
                "-ac",
                str(ch),
                "-ar",
                "44100",
                "-c:a",
                "libmp3lame",
                "-b:a",
                bitrate,
                str(dst_path),
            ],
            check=True,
        )

        out_dur = float(
            subprocess.check_output(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-show_entries",
                    "format=duration",
                    "-of",
                    "default=noprint_wrappers=1:nokey=1",
                    str(dst_path),
                ],
                text=True,
            ).strip()
        )
        result: dict[str, Any] = {
            "id": sid,
            "name": entry["name"],
            "category": entry["category"],
            "file": entry["file"],
            "source": entry["source"],
            "license": entry["license"],
            "gain": entry["gain"],
            "duration": round(out_dur, 3),
            "tags": entry["tags"],
        }
        if entry["rootNote"] is not None:
            result["rootNote"] = entry["rootNote"]
        if entry["decay"] is not None:
            result["decay"] = entry["decay"]
        if entry["chokeGroup"] is not None:
            result["chokeGroup"] = entry["chokeGroup"]
        return result
    except Exception as exc:
        print(f"  [error] {sid}: {exc}", file=sys.stderr)
        return None


def build_kits(valid_ids: set[str]) -> list[dict[str, Any]]:
    def first_valid(*candidates: str) -> str:
        for c in candidates:
            if c in valid_ids:
                return c
        return next(iter(sorted(valid_ids)))

    def pad_map(mapping: dict[str, str]) -> dict[str, str]:
        resolved: dict[str, str] = {}
        for pad in ALL_PADS:
            resolved[pad] = first_valid(mapping[pad])
        return resolved

    kits = [
        {
            "id": "ep133-default",
            "name": "EP-133 Hybrid Studio",
            "nameZh": "EP-133 混合工作室",
            "description": "Balanced acoustic drums, upright & synth bass, TX81Z FM keys, and world percussion",
            "descriptionZh": "均衡的真实鼓组、原声与合成贝斯、TX81Z 电钢及世界打击乐",
            "roles": {
                "kick": first_valid("vd-kick-snon-hard"),
                "snare": first_valid("vd-snare-center-hard"),
                "rim": first_valid("vd-snare-crossstick"),
                "clap": first_valid("vcsl-clap-group"),
                "hat": first_valid("vd-hh-closed-tight"),
                "openhat": first_valid("vd-hh-open"),
                "ride": first_valid("vd-ride-tip"),
                "crash": first_valid("vd-crash-bright"),
                "tom": first_valid("vd-tom-lo-hard"),
                "perc": first_valid("vcsl-tambo1"),
                "bass": first_valid("mb-pizz-a1-hard"),
                "keys": first_valid("vcsl-tx81z-fm-c3"),
            },
            "pads": pad_map({
                # Group A: Drums
                "A.": "vd-kick-snon-hard",
                "A0": "vd-kick-snoff-hard",
                "AEnter": "vcsl-clap-group",
                "A1": "vd-snare-center-hard",
                "A2": "vd-snare-rimshot",
                "A3": "vd-snare-crossstick",
                "A4": "vcsl-tambo1",
                "A5": "vd-hh-closed-tight",
                "A6": "vd-hh-open",
                "A7": "vd-perc-conga-open",
                "A8": "vd-ride-tip",
                "A9": "vd-crash-bright",
                # Group B: Basses
                "B.": "mb-pizz-a1-hard",
                "B0": "synth-sub-bass",
                "BEnter": "synth-fm-bass",
                "B1": "synth-acid-bass",
                "B2": "synth-reese",
                "B3": "mb-pizz-e1-hard",
                "B4": "mb-pizz-d2-hard",
                "B5": "mb-pizz-g2-hard",
                "B6": "mb-arco-a1",
                "B7": "mb-arco-e1",
                "B8": "vcsl-pipe-organ-pedal",
                "B9": "synth-808-kick",
                # Group C: Keys & Melodic
                "C.": "vcsl-tx81z-fm-c3",
                "C0": "vcsl-tx81z-clavi-c3",
                "CEnter": "vcsl-steinway-c3",
                "C1": "vcsl-upright-yamaha-c3",
                "C2": "vcsl-vibes-c3",
                "C3": "vcsl-marimba-c3",
                "C4": "synth-pluck",
                "C5": "synth-electric-piano",
                "C6": "synth-lead",
                "C7": "vcsl-harp-c4",
                "C8": "vcsl-sax-stac",
                "C9": "synth-pad",
                # Group D: Percussion & FX
                "D.": "vd-perc-bongo-hi",
                "D0": "vd-perc-bongo-lo",
                "DEnter": "synth-riser",
                "D1": "vd-perc-shaker",
                "D2": "vd-perc-cowbell",
                "D3": "synth-zap",
                "D4": "vcsl-clap-solo",
                "D5": "vd-perc-claves",
                "D6": "vd-fx-belltree",
                "D7": "vd-tom-hi-hard",
                "D8": "vd-tom-lo-hard",
                "D9": "synth-vinyl-crackle",
            }),
        },
        {
            "id": "boom-bap",
            "name": "Lo-Fi & Boom-Bap",
            "nameZh": "Lo-Fi / Boom-Bap 复古街拍",
            "description": "Crunchy lo-fi drums, muted snares, upright piano, vibes, and vinyl texture",
            "descriptionZh": "颗粒感 Lo-Fi 鼓组、闷音军鼓、立式钢琴、颤音琴与黑胶底噪",
            "roles": {
                "kick": first_valid("vd-kick-lofi-hard"),
                "snare": first_valid("vd-snare-lofi-center"),
                "rim": first_valid("vd-snare-lofi-cross"),
                "clap": first_valid("vcsl-clap-solo"),
                "hat": first_valid("vd-hh-lofi-closed"),
                "openhat": first_valid("vd-hh-lofi-open"),
                "ride": first_valid("vd-ride-lofi"),
                "crash": first_valid("vd-crash-lofi"),
                "tom": first_valid("vd-tom-lofi-lo"),
                "perc": first_valid("vcsl-shaker-sm"),
                "bass": first_valid("mb-pizz-e1-soft"),
                "keys": first_valid("vcsl-upright-yamaha-c3"),
            },
            "pads": pad_map({
                "A.": "vd-kick-lofi-hard",
                "A0": "vd-kick-lofi-snoff",
                "AEnter": "vcsl-clap-solo",
                "A1": "vd-snare-lofi-center",
                "A2": "vd-snare-lofi-rimshot",
                "A3": "vd-snare-lofi-cross",
                "A4": "vd-snare-lofi-muted",
                "A5": "vd-hh-lofi-closed",
                "A6": "vd-hh-lofi-open",
                "A7": "vcsl-shaker-sm",
                "A8": "vd-ride-lofi",
                "A9": "vd-crash-lofi",
                "B.": "mb-pizz-e1-soft",
                "B0": "mb-pizz-a1-soft",
                "BEnter": "synth-sub-bass",
                "B1": "mb-pizz-a1-hard",
                "B2": "mb-pizz-d2-hard",
                "B3": "mb-pizz-g2-hard",
                "B4": "synth-fm-bass",
                "B5": "mb-arco-e1",
                "B6": "mb-arco-a1",
                "B7": "synth-808-kick",
                "B8": "vcsl-kick-cajon-bass",
                "B9": "synth-reese",
                "C.": "vcsl-upright-yamaha-c3",
                "C0": "vcsl-upright-knight-c3",
                "CEnter": "vcsl-vibes-c3",
                "C1": "vcsl-tx81z-fm-c3",
                "C2": "vcsl-tx81z-clavi-c2",
                "C3": "vcsl-sax-stac",
                "C4": "vcsl-kalimba-kenya",
                "C5": "vcsl-harp-c4",
                "C6": "vcsl-harmonica-c4",
                "C7": "synth-electric-piano",
                "C8": "vcsl-sax-sus",
                "C9": "synth-pad",
                "D.": "synth-vinyl-crackle",
                "D0": "vcsl-tambo-shake",
                "DEnter": "vd-fx-vibraslap",
                "D1": "vcsl-cabasa",
                "D2": "vd-perc-cowbell",
                "D3": "vcsl-slapstick",
                "D4": "vcsl-clap-group",
                "D5": "vd-perc-claves",
                "D6": "vcsl-fx-marktree",
                "D7": "vd-tom-lofi-hi",
                "D8": "vd-tom-lofi-lo",
                "D9": "vcsl-fx-wineglass",
            }),
        },
        {
            "id": "acoustic-jazz",
            "name": "Acoustic Jazz Trio",
            "nameZh": "原声爵士三重奏",
            "description": "Overhead jazz drums, flat ride, upright pizz/arco bass, Steinway grand, vibes & sax",
            "descriptionZh": "Overhead 原声爵士鼓、Flat Ride、立式原声贝斯、施坦威大钢琴与萨克斯",
            "roles": {
                "kick": first_valid("vd-kick-oh-jazz"),
                "snare": first_valid("vd-snare-oh"),
                "rim": first_valid("vd-snare-crossstick-soft"),
                "clap": first_valid("vd-snare-center-ghost"),
                "hat": first_valid("vd-hh-pedal"),
                "openhat": first_valid("vd-hh-splash"),
                "ride": first_valid("vd-ride-flat"),
                "crash": first_valid("vd-crash-sizzle"),
                "tom": first_valid("vd-tom-hi-med"),
                "perc": first_valid("vd-perc-shaker"),
                "bass": first_valid("mb-pizz-a1-hard"),
                "keys": first_valid("vcsl-steinway-c3"),
            },
            "pads": pad_map({
                "A.": "vd-kick-oh-jazz",
                "A0": "vd-kick-snoff-soft",
                "AEnter": "vd-snare-center-ghost",
                "A1": "vd-snare-oh",
                "A2": "vd-snare-buzz",
                "A3": "vd-snare-crossstick-soft",
                "A4": "vd-perc-shaker",
                "A5": "vd-hh-pedal",
                "A6": "vd-hh-splash",
                "A7": "vd-hh-half",
                "A8": "vd-ride-flat",
                "A9": "vd-crash-sizzle",
                "B.": "mb-pizz-a1-hard",
                "B0": "mb-pizz-e1-hard",
                "BEnter": "mb-pizz-d2-hard",
                "B1": "mb-pizz-g2-hard",
                "B2": "mb-pizz-e1-soft",
                "B3": "mb-pizz-a1-soft",
                "B4": "mb-arco-e1",
                "B5": "mb-arco-a1",
                "B6": "mb-arco-d2",
                "B7": "mb-arco-g2",
                "B8": "vcsl-pipe-organ-pedal",
                "B9": "vcsl-kick-cajon-bass",
                "C.": "vcsl-steinway-c3",
                "C0": "vcsl-steinway-c2",
                "CEnter": "vcsl-steinway-c4",
                "C1": "vcsl-kawai-c3",
                "C2": "vcsl-vibes-c3",
                "C3": "vcsl-vibes-c4",
                "C4": "vcsl-sax-stac",
                "C5": "vcsl-sax-sus",
                "C6": "vcsl-saxello",
                "C7": "vcsl-harp-c4",
                "C8": "vcsl-harmonica-c4",
                "C9": "vcsl-harpsi-french",
                "D.": "vd-perc-conga-open",
                "D0": "vcsl-conga-vcsl",
                "DEnter": "vd-perc-tumba",
                "D1": "vd-perc-bongo-hi",
                "D2": "vd-perc-bongo-lo",
                "D3": "vd-perc-claves",
                "D4": "vcsl-tambo2",
                "D5": "vd-perc-triangle",
                "D6": "vd-ride-bell",
                "D7": "vd-tom-hi-med",
                "D8": "vd-tom-lo-med",
                "D9": "vcsl-cym-sus1",
            }),
        },
        {
            "id": "electronic-808",
            "name": "Electronic 808 / 909 Synth",
            "nameZh": "808 / 909 电子合成器",
            "description": "46.875 kHz analog/FM synth drums, acid & reese bass, TX81Z & synth leads, risers & zaps",
            "descriptionZh": "46.875 kHz 模拟/FM 电子鼓、Acid/Reese 贝斯、合成主音与电子音效",
            "roles": {
                "kick": first_valid("synth-808-kick"),
                "snare": first_valid("synth-909-snare"),
                "rim": first_valid("synth-rim"),
                "clap": first_valid("synth-clap"),
                "hat": first_valid("synth-hat"),
                "openhat": first_valid("synth-open-hat"),
                "ride": first_valid("synth-cymbal"),
                "crash": first_valid("synth-impact"),
                "tom": first_valid("synth-tom"),
                "perc": first_valid("synth-cowbell"),
                "bass": first_valid("synth-acid-bass"),
                "keys": first_valid("synth-lead"),
            },
            "pads": pad_map({
                "A.": "synth-808-kick",
                "A0": "synth-909-kick",
                "AEnter": "synth-clap",
                "A1": "synth-909-snare",
                "A2": "synth-snare",
                "A3": "synth-rim",
                "A4": "synth-shaker",
                "A5": "synth-hat",
                "A6": "synth-open-hat",
                "A7": "synth-conga",
                "A8": "synth-cymbal",
                "A9": "synth-impact",
                "B.": "synth-sub-bass",
                "B0": "synth-acid-bass",
                "BEnter": "synth-fm-bass",
                "B1": "synth-reese",
                "B2": "synth-808-kick",
                "B3": "synth-kick",
                "B4": "vcsl-tx81z-clavi-c1",
                "B5": "vcsl-tx81z-clavi-c2",
                "B6": "vcsl-tx81z-fm-c2",
                "B7": "vcsl-tx81z-pno-c2",
                "B8": "vcsl-pipe-organ-pedal",
                "B9": "mb-pizz-e1-hard",
                "C.": "synth-lead",
                "C0": "synth-pluck",
                "CEnter": "synth-electric-piano",
                "C1": "synth-pad",
                "C2": "synth-organ",
                "C3": "synth-bell",
                "C4": "synth-glass",
                "C5": "synth-choir",
                "C6": "synth-string",
                "C7": "vcsl-tx81z-fm-c3",
                "C8": "vcsl-tx81z-clavi-c3",
                "C9": "vcsl-tx81z-pno-c4",
                "D.": "synth-zap",
                "D0": "synth-riser",
                "DEnter": "synth-impact",
                "D1": "synth-cowbell",
                "D2": "synth-tom",
                "D3": "synth-marimba",
                "D4": "synth-kalimba",
                "D5": "synth-vinyl-crackle",
                "D6": "vcsl-fx-siren",
                "D7": "vcsl-fx-anvil",
                "D8": "vcsl-fx-flexatone",
                "D9": "vcsl-fx-wineglass",
            }),
        },
        {
            "id": "world-orchestral",
            "name": "World & Orchestral",
            "nameZh": "世界民族与管弦乐",
            "description": "Timpani, darbuka, kalimba, Dan Tranh zither, harp, pipe organ, recorders & gongs",
            "descriptionZh": "定音鼓、达布卡鼓、卡林巴、越南筝、竖琴、管风琴、竖笛与锣",
            "roles": {
                "kick": first_valid("vcsl-kick-concert-ff"),
                "snare": first_valid("vcsl-snare-modern1"),
                "rim": first_valid("vcsl-claves"),
                "clap": first_valid("vcsl-slapstick"),
                "hat": first_valid("vcsl-shaker-lg"),
                "openhat": first_valid("vcsl-hh-orch"),
                "ride": first_valid("vcsl-cym-sus1"),
                "crash": first_valid("vcsl-crash-clash1"),
                "tom": first_valid("vcsl-timpani-hit1"),
                "perc": first_valid("vcsl-darbuka-1"),
                "bass": first_valid("vcsl-pipe-organ-pedal"),
                "keys": first_valid("vcsl-harp-c4"),
            },
            "pads": pad_map({
                "A.": "vcsl-kick-concert-ff",
                "A0": "vcsl-kick-gran-cassa",
                "AEnter": "vcsl-slapstick",
                "A1": "vcsl-snare-modern1",
                "A2": "vcsl-snare-rope-hi",
                "A3": "vcsl-claves",
                "A4": "vcsl-tambo2",
                "A5": "vcsl-shaker-lg",
                "A6": "vcsl-hh-orch",
                "A7": "vcsl-darbuka-1",
                "A8": "vcsl-cym-sus1",
                "A9": "vcsl-crash-clash1",
                "B.": "vcsl-pipe-organ-pedal",
                "B0": "mb-arco-e1",
                "BEnter": "mb-arco-a1",
                "B1": "vcsl-timpani-hit1",
                "B2": "vcsl-timpani-hit2",
                "B3": "vcsl-didgeridoo",
                "B4": "vcsl-kick-concert-mf",
                "B5": "vcsl-framedrum",
                "B6": "vcsl-slitdrum",
                "B7": "mb-pizz-e1-hard",
                "B8": "mb-pizz-a1-hard",
                "B9": "vcsl-tom-mallet-lo",
                "C.": "vcsl-harp-c4",
                "C0": "vcsl-folk-harp-c4",
                "CEnter": "vcsl-dantranh-norm",
                "C1": "vcsl-kalimba-kenya",
                "C2": "vcsl-mbira-zim",
                "C3": "vcsl-balafon-c3",
                "C4": "vcsl-marimba-c3",
                "C5": "vcsl-glock-c5",
                "C6": "vcsl-tubular-bells",
                "C7": "vcsl-recorder-alto",
                "C8": "vcsl-ocarina",
                "C9": "vcsl-pipe-organ-loud",
                "D.": "vcsl-darbuka-2",
                "D0": "vcsl-agogo",
                "DEnter": "vcsl-fx-gong",
                "D1": "vcsl-guiro",
                "D2": "vcsl-cowbell",
                "D3": "vcsl-woodblock",
                "D4": "vcsl-triangle",
                "D5": "vcsl-finger-cym",
                "D6": "vcsl-fx-marktree",
                "D7": "vcsl-dantranh-gliss",
                "D8": "vcsl-psaltery-bow",
                "D9": "vcsl-fx-oceandrum",
            }),
        },
    ]
    return kits


def main() -> None:
    print("Cleaning output directory & work dir...")
    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    if WORK_DIR.exists():
        shutil.rmtree(WORK_DIR)
    WORK_DIR.mkdir(parents=True, exist_ok=True)

    print("Fetching CC0 GitHub repository trees (3 API calls)...")
    vd_paths = fetch_tree("sfzinstruments/virtuosity_drums")
    vcsl_paths = fetch_tree("sgossner/VCSL")
    mb_paths = fetch_tree("sfzinstruments/karoryfer.meatbass")
    print(f"  Tree sizes: vd={len(vd_paths)}, vcsl={len(vcsl_paths)}, meatbass={len(mb_paths)}")

    planned: list[dict[str, Any]] = []
    planned.extend(collect_virtuosity_drums(vd_paths))
    planned.extend(collect_vcsl(vcsl_paths))
    planned.extend(collect_meatbass(mb_paths))
    planned.extend(collect_rust_synth())
    print(f"Planned {len(planned)} samples; downloading, rendering, and encoding...")

    results: list[dict[str, Any]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        futures = [pool.submit(process_one, item) for item in planned]
        for idx, fut in enumerate(concurrent.futures.as_completed(futures), 1):
            res = fut.result()
            if res is not None:
                results.append(res)
            if idx % 30 == 0 or idx == len(planned):
                print(f"  Progress: {idx}/{len(planned)} ({len(results)} succeeded)")

    category_order = {
        "kicks": 0,
        "snares": 1,
        "hats": 2,
        "toms": 3,
        "percussion": 4,
        "bass": 5,
        "keys": 6,
        "winds_strings": 7,
        "fx": 8,
    }
    results.sort(key=lambda x: (category_order.get(x["category"], 99), x["name"].lower()))

    valid_ids = {s["id"] for s in results}
    kits = build_kits(valid_ids)

    catalog = {
        "version": 1,
        "samples": results,
        "kits": kits,
    }
    catalog_path = OUT_DIR / "catalog.json"
    catalog_path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Verify size and integrity
    mp3_files = list(OUT_DIR.rglob("*.mp3"))
    total_bytes = sum(p.stat().st_size for p in mp3_files)
    shutil.rmtree(WORK_DIR, ignore_errors=True)

    print(f"\nDone! Built {len(results)} samples and {len(kits)} 48-pad kits.")
    print(f"Total MP3 count: {len(mp3_files)}, Total size: {total_bytes / (1024 * 1024):.2f} MB")
    if len(results) < 200:
        raise SystemExit(f"Expected >= 200 samples, got {len(results)}")
    for kit in kits:
        assert len(kit["pads"]) == 48, f"Kit {kit['id']} missing pads"
        for pad, sid in kit["pads"].items():
            assert sid in valid_ids, f"Kit {kit['id']} pad {pad} references missing sample {sid}"
        for role, sid in kit["roles"].items():
            assert sid in valid_ids, f"Kit {kit['id']} role {role} references missing sample {sid}"
    print("Verification OK: all 5 kits x 48 pads + 12 roles resolve to existing MP3 files.")


if __name__ == "__main__":
    main()
