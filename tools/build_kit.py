"""Builds samples/*.flac from Virtuosity Drums (CC0, github.com/sfzinstruments/virtuosity_drums).

Only needed to change the blend or the choice of hits. Needs numpy and macOS afconvert.
Usage: python tools/build_kit.py <folder of the original hits converted to 44.1 kHz float WAV>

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
    # name: (file pattern, close mic, hits for accent / normal / soft, overhead gain, slot seconds, fade start)
    "kick": ("{mic}_kick_snoff_vl{v}_rr{r}", "kickmic", [[(v, r) for r in (1, 2, 3, 4)] for v in (4, 3, 2)], 2.5, 0.5, 0.12),
    "snare": ("{mic}_snare_center_vl{v}", "snaremic", [[(v, 0) for v in g] for g in ((29, 30, 31, 32), (21, 22, 23, 24), (9, 10, 11, 12))], 0.6, 0.45, 0.15),
    "stick": ("{mic}_snare_crossstick_vl{v}", "snaremic", [[(v, 0) for v in g] for g in ((13, 14, 15, 16), (9, 10, 11, 12), (5, 6, 7, 8))], 0.6, 0.25, 0.1),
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


def hit(source, pattern, close, v, r, overhead, seconds, fade):
    near = read(source / (pattern.format(mic=close, v=v, r=r) + ".wav"))
    far = read(source / (pattern.format(mic="oh", v=v, r=r) + ".wav"))
    n = min(len(near), len(far))
    mix = near[:n] + overhead * far[:n]
    onset = int(np.argmax(np.abs(near) > 0.15 * np.abs(near).max())) - int(0.0015 * RATE)
    out = np.zeros(int(seconds * RATE))
    piece = mix[max(0, onset):][:len(out)].copy()
    piece[:44] *= np.linspace(0, 1, 44)
    out[:len(piece)] = piece
    start = int(fade * RATE)
    out[start:] *= np.cos(np.linspace(0, np.pi / 2, len(out) - start)) ** 2
    return out / np.sqrt(np.mean(out[:int(0.08 * RATE)] ** 2))  # equal loudness; the app sets the level


source, target = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).parent.parent / "samples"
for name, (pattern, close, layers, overhead, seconds, fade) in KIT.items():
    audio = np.concatenate([hit(source, pattern, close, v, r, overhead, seconds, fade) for layer in layers for v, r in layer])
    pcm = (audio / np.abs(audio).max() * 0.95 * 32767).astype("<i2").tobytes()
    with tempfile.TemporaryDirectory() as tmp:
        wav = pathlib.Path(tmp) / "kit.wav"
        wav.write_bytes(b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, RATE, RATE * 2, 2, 16) + b"data" + struct.pack("<I", len(pcm)) + pcm)
        subprocess.run(["afconvert", "-f", "flac", "-d", "flac", str(wav), str(target / f"{name}.flac")], check=True)
    print(name, len(audio) / RATE, "s", (target / f"{name}.flac").stat().st_size // 1024, "KB")
