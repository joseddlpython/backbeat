"""Makes dist/: only the files the app needs, with offline support, ready to upload to any https host."""
import hashlib
import json
import pathlib
import shutil

ROOT = pathlib.Path(__file__).parent
DIST = ROOT / "dist"
PARTS = ["index.html", "style.css", "manifest.webmanifest", "icons", "samples", "src"]

shutil.rmtree(DIST, ignore_errors=True)
DIST.mkdir()
for part in PARTS:
    if (ROOT / part).is_dir():
        shutil.copytree(ROOT / part, DIST / part, ignore=shutil.ignore_patterns(".*"))
    else:
        shutil.copy(ROOT / part, DIST / part)

files = sorted(p for p in DIST.rglob("*") if p.is_file())
worker = (ROOT / "sw.js").read_text()
digest = hashlib.sha256(worker.encode())
for p in files:
    digest.update(p.relative_to(DIST).as_posix().encode() + p.read_bytes())
names = ["./"] + [p.relative_to(DIST).as_posix() for p in files if p.suffix != ".md"]
version = "backbeat-" + digest.hexdigest()[:10]
(DIST / "sw.js").write_text(worker.replace("__VERSION__", version).replace("__FILES__", json.dumps(names)))
size = sum(p.stat().st_size for p in DIST.rglob("*") if p.is_file())
print(f"dist/ is ready: {version}, {len(files) + 1} files, {size // 1024} KB")
