#!/usr/bin/env python3
"""Read-only EP-133 pad / MIDI mapping probe for firmware 2.6.1.

The probe never writes metadata, files or projects. It only:
  1. sends a MIDI Universal Identity Request;
  2. reads the active project from /projects metadata;
  3. reads the metadata of all 48 pad nodes for that project;
  4. optionally listens to incoming MIDI notes while you press pads.

Run it with the epsysex virtualenv from the reference checkout:

    ../../kmorrill-ep-series-sysex/.venv/bin/python \
        .scratch/firmware-2.6.1-mapping/probe_read_only.py --listen 20

The default epsysex path is resolved from this file:
<repo>/references/kmorrill-ep-series-sysex. Override it with
--epsysex-path or EPSYSEX_PATH.

Read-only, but it still opens FILE sessions, so close EP Sample Tool, the
Studio and any other MIDI client first. The epsysex lock serialises sessions;
never run two FILE clients at the same time.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

GROUPS = "ABCD"
PAD_NUMBERS = {
    "7": 1,
    "8": 2,
    "9": 3,
    "4": 4,
    "5": 5,
    "6": 6,
    "1": 7,
    "2": 8,
    "3": 9,
    ".": 10,
    "0": 11,
    "Enter": 12,
}
# Chromatic order inside a group: . 0 Enter 1 2 3 4 5 6 7 8 9
NOTE_ORDER = [".", "0", "Enter", "1", "2", "3", "4", "5", "6", "7", "8", "9"]
NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]


def note_name(note: int) -> str:
    return f"{NOTE_NAMES[note % 12]}{note // 12 - 1}"


def expected_pad(note: int) -> str | None:
    if not 36 <= note <= 83:
        return None
    index = note - 36
    return f"{GROUPS[index // 12]}{NOTE_ORDER[index % 12]}"


def find_epsysex(explicit: str | None) -> Path:
    candidates = []
    if explicit:
        candidates.append(Path(explicit).expanduser())
    if os.environ.get("EPSYSEX_PATH"):
        candidates.append(Path(os.environ["EPSYSEX_PATH"]).expanduser())
    # Works from both the main checkout and .worktrees/<name>: walk up and
    # look for a sibling or a references/ checkout.
    here = Path(__file__).resolve()
    for parent in here.parents:
        candidates.append(parent / "kmorrill-ep-series-sysex")
        candidates.append(parent / "references" / "kmorrill-ep-series-sysex")
    for candidate in candidates:
        if (candidate / "epsysex" / "fileclient.py").is_file():
            return candidate
    checked = "\n  ".join(str(candidate) for candidate in candidates)
    raise SystemExit(
        "could not find the epsysex checkout. Pass --epsysex-path or set "
        f"EPSYSEX_PATH. Checked:\n  {checked}"
    )


def load_epsysex(path: Path):
    sys.path.insert(0, str(path))
    from epsysex.fileclient import FileClient, PROJECTS_NODE_ID, pad_fid
    from epsysex.identity import identity_from_device
    from epsysex.sysex import EP133_PRODUCT

    return FileClient, PROJECTS_NODE_ID, pad_fid, identity_from_device, EP133_PRODUCT


def active_project(client, projects_node_id: int) -> tuple[int, int]:
    metadata = client.get_metadata(projects_node_id, key="active")
    active = metadata.get("active") if isinstance(metadata, dict) else metadata
    if not isinstance(active, int):
        raise SystemExit(f"/projects did not return an integer active fid: {metadata!r}")
    offset = active - 3000
    if offset < 0 or offset % 1000 != 0:
        raise SystemExit(f"unexpected project fid {active}; expected 3000 + (P-1)*1000")
    project = offset // 1000 + 1
    if not 1 <= project <= 9:
        raise SystemExit(f"project fid {active} is outside 1..9")
    return project, active


def read_pads(client, project: int, pad_fid) -> list[dict]:
    rows = []
    for group_index, group in enumerate(GROUPS):
        for note_offset, key in enumerate(NOTE_ORDER):
            fid = pad_fid(project, group, PAD_NUMBERS[key])
            metadata = client.get_metadata(fid)
            if not isinstance(metadata, dict):
                metadata = {"_raw": metadata}
            rows.append(
                {
                    "note": 36 + group_index * 12 + note_offset,
                    "pad": f"{group}{key}",
                    "fid": fid,
                    "sym": metadata.get("sym"),
                    "midi.channel": metadata.get("midi.channel"),
                    "sound.playmode": metadata.get("sound.playmode"),
                    "sound.rootnote": metadata.get("sound.rootnote"),
                    "sound.amplitude": metadata.get("sound.amplitude"),
                    "envelope.attack": metadata.get("envelope.attack"),
                    "envelope.release": metadata.get("envelope.release"),
                    "sample.start": metadata.get("sample.start"),
                    "sample.end": metadata.get("sample.end"),
                    "time.mode": metadata.get("time.mode"),
                    "raw": metadata.get("_raw"),
                }
            )
    return rows


def print_pads(rows: list[dict], project: int) -> None:
    print(f"\nPad metadata for project {project} (read-only)\n")
    header = (
        f"{'note':>4}  {'pad':<7} {'fid':>5} {'sym':>4} {'ch':>2} "
        f"{'mode':<7} {'root':>4} {'amp':>4} {'atk':>3} {'rel':>3} "
        f"{'trim':>17}  raw"
    )
    print(header)
    print("-" * len(header))
    for row in rows:
        trim = f"{row['sample.start']}..{row['sample.end']}"
        raw = "YES" if row["raw"] else ""
        print(
            f"{row['note']:>4}  {row['pad']:<7} {row['fid']:>5} "
            f"{str(row['sym']):>4} {str(row['midi.channel']):>2} "
            f"{str(row['sound.playmode']):<7} {str(row['sound.rootnote']):>4} "
            f"{str(row['sound.amplitude']):>4} {str(row['envelope.attack']):>3} "
            f"{str(row['envelope.release']):>3} {trim:>17}  {raw}"
        )


def listen(seconds: float, port_hint: str | None) -> None:
    import mido

    names = mido.get_input_names()
    if not names:
        raise SystemExit("no MIDI input ports found")
    if port_hint:
        matches = [name for name in names if port_hint.lower() in name.lower()]
        if not matches:
            raise SystemExit(f"no MIDI input matching {port_hint!r}; available: {names}")
        port_name = matches[0]
    else:
        hints = ("ep-133", "ep133", "k.o", "ko ii", "ep-40", "ep40", "riddim")
        matches = [name for name in names if any(h in name.lower() for h in hints)]
        if not matches:
            raise SystemExit(f"no EP-like MIDI input; available: {names}")
        port_name = matches[0]

    print(f"\nListening on {port_name!r} for {seconds:g}s. Press pads or play the sequencer.\n")
    end = time.time() + max(0.0, seconds)
    with mido.open_input(port_name) as midi_in:
        while time.time() < end:
            for message in midi_in.iter_pending():
                if message.type not in ("note_on", "note_off"):
                    continue
                on = message.type == "note_on" and message.velocity > 0
                channel = message.channel + 1
                pad = expected_pad(message.note) if channel == 1 else None
                marker = "+" if on else "-"
                suffix = f"  pad={pad}" if pad else ""
                print(
                    f"{marker} ch{channel:<2} note={message.note:<3} "
                    f"{note_name(message.note):<3} vel={message.velocity:<3}{suffix}"
                )
            time.sleep(0.005)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--project", type=int, default=None, help="project 1..9 (default: active)")
    parser.add_argument("--listen", type=float, default=0.0, metavar="SECONDS",
                        help="after the read, listen to incoming MIDI notes for SECONDS")
    parser.add_argument("--listen-only", action="store_true",
                        help="skip identity/FILE and only listen (requires --listen)")
    parser.add_argument("--port", help="MIDI port name substring (default: EP-133 auto-detect)")
    parser.add_argument("--epsysex-path", help="path to a kmorrill/ep-series-sysex checkout")
    parser.add_argument("--json", action="store_true", help="print the pad table as JSON")
    parser.add_argument("--list-ports", action="store_true", help="list MIDI ports and exit")
    args = parser.parse_args()

    if args.list_ports:
        import mido
        print("inputs:", mido.get_input_names())
        print("outputs:", mido.get_output_names())
        return 0

    if args.listen_only:
        if args.listen <= 0:
            raise SystemExit("--listen-only requires --listen SECONDS")
        try:
            listen(args.listen, args.port)
        except Exception as error:
            print(f"listen failed: {type(error).__name__}: {error}", file=sys.stderr)
            return 1
        return 0

    epsysex_path = find_epsysex(args.epsysex_path)
    FileClient, PROJECTS_NODE_ID, pad_fid, identity_from_device, EP133_PRODUCT = load_epsysex(
        epsysex_path
    )

    print("READ-ONLY probe: no metadata, file or project writes.")
    print(f"epsysex: {epsysex_path}")

    try:
        identity = identity_from_device(port_substr=args.port)
        print("identity:", json.dumps(identity, indent=2))
    except Exception as error:
        print(f"identity request failed: {type(error).__name__}: {error}")

    client = FileClient(
        product_byte=EP133_PRODUCT,
        port_hint=args.port,
        lock_owner="ep133-mapping-probe",
    )
    try:
        if args.project is None:
            project, active_fid = active_project(client, PROJECTS_NODE_ID)
            print(f"\nactive project: {project} (fid {active_fid})")
        else:
            project = args.project
            if not 1 <= project <= 9:
                raise SystemExit("--project must be 1..9")
            print(f"\nproject: {project} (forced by --project)")

        rows = read_pads(client, project, pad_fid)
    except Exception as error:
        print(f"\nFILE read failed: {type(error).__name__}: {error}", file=sys.stderr)
        if "DebugFrame" in type(error).__name__:
            print("A firmware debug frame was seen: stop and power-cycle the device.", file=sys.stderr)
        return 1

    if args.json:
        print(json.dumps({"project": project, "pads": rows}, indent=2))
    else:
        print_pads(rows, project)

    if args.listen > 0:
        try:
            listen(args.listen, args.port)
        except Exception as error:
            print(f"\nlisten failed: {type(error).__name__}: {error}", file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
