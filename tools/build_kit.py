"""Builds samples/*.flac from Virtuosity Drums and Frankensnare (both CC0, see samples/README.md).

Only needed to change the blend or the choice of hits. Needs numpy and macOS afconvert.
Usage: python tools/build_kit.py <folder of the original hits converted to 44.1 kHz float WAV> [names to build]
Frankensnare hits are named by folder: Samples/14s_basic/top/sn_vl1_rr1.flac becomes 14s_basic_top_sn_vl1_rr1.wav.

Each output holds 12 equal slots: 4 accents, 4 normal hits, 4 soft hits. src/drums.js relies on that layout.
"""
import pathlib
import struct
import subprocess
import sys
import tempfile

import numpy as np

RATE = 44100
KIT = {
    # name: (file pattern, {mic: gain} with the close mic first, hits for accent / normal / soft, slot seconds, fade start)
    "kick": ("{mic}_kick_snoff_vl{v}_rr{r}", {"kickmic": 1, "oh": 2.5}, [[(v, r) for r in (1, 2, 3, 4)] for v in (4, 3, 2)], 0.5, 0.12),
    "snare": ("{mic}_snare_center_vl{v}", {"snaremic": 1, "oh": 0.6}, [[(v, 0) for v in g] for g in ((29, 30, 31, 32), (21, 22, 23, 24), (9, 10, 11, 12))], 0.45, 0.15),
    "stick": ("{mic}_snare_crossstick_vl{v}", {"snaremic": 1, "oh": 0.6}, [[(v, 0) for v in g] for g in ((13, 14, 15, 16), (9, 10, 11, 12), (5, 6, 7, 8))], 0.25, 0.1),
    # The bottom mic adds some wires. It faces the other way, so it is flipped.
    "snare-birch": ("14s_basic_{mic}_sn_vl{v}_rr{r}", {"top": 1, "btm": -0.4, "oh": 0.6}, [[(v, r) for r in (1, 2, 3, 4)] for v in (8, 6, 3)], 0.45, 0.2),
}


def read(path):
    data, pos, channels = path.read_bytes(), 12, 1
    while True:
        name, size = data[pos:pos + 4], struct.unpack("<I", data[pos + 4:pos + 8])[0]
        if name == b"fmt ":
            channels = struct.unpack("<H", data[pos + 10:pos + 12])[0]
        if name == b"data":
            return np.frombuffer(data, "<f4", size // 4, pos + 8).reshape(-1, channels).mean(1)
        pos += 8 + size + (size & 1)


def hit(source, pattern, mics, v, r, seconds, fade):
    sides = [gain * read(source / (pattern.format(mic=mic, v=v, r=r) + ".wav")) for mic, gain in mics.items()]
    near = sides[0]
    mix = sum(side[:min(map(len, sides))] for side in sides)
    onset = int(np.argmax(np.abs(near) > 0.15 * np.abs(near).max())) - int(0.0015 * RATE)
    out = np.zeros(int(seconds * RATE))
    piece = mix[max(0, onset):][:len(out)].copy()
    piece[:44] *= np.linspace(0, 1, 44)
    out[:len(piece)] = piece
    start = int(fade * RATE)
    out[start:] *= np.cos(np.linspace(0, np.pi / 2, len(out) - start)) ** 2
    return out / np.sqrt(np.mean(out[:int(0.08 * RATE)] ** 2))  # equal loudness; the app sets the level


source, target = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).parent.parent / "samples"
for name in sys.argv[2:] or KIT:
    pattern, mics, layers, seconds, fade = KIT[name]
    audio = np.concatenate([hit(source, pattern, mics, v, r, seconds, fade) for layer in layers for v, r in layer])
    pcm = (audio / np.abs(audio).max() * 0.95 * 32767).astype("<i2").tobytes()
    with tempfile.TemporaryDirectory() as tmp:
        wav = pathlib.Path(tmp) / "kit.wav"
        wav.write_bytes(b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, RATE, RATE * 2, 2, 16) + b"data" + struct.pack("<I", len(pcm)) + pcm)
        subprocess.run(["afconvert", "-f", "flac", "-d", "flac", str(wav), str(target / f"{name}.flac")], check=True)
    print(name, len(audio) / RATE, "s", (target / f"{name}.flac").stat().st_size // 1024, "KB")
