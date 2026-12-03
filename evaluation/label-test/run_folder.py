"""Runs "Read the label" (label-v2 test link) on every photo in a folder, as the app sends it (2048 px).
Usage: python run_folder.py <folder> <out.json> [part] [parts]"""
import io, json, sys, time, urllib.request
from pathlib import Path
from PIL import Image
BASE = "https://label-v2.graduation-6j1.pages.dev"
folder, out = Path(sys.argv[1]), Path(sys.argv[2])
part, parts = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (0, 1)
files = sorted(folder.glob("*.jpg"))
results = {}
for index, path in enumerate(files, 1):
    if index % parts != part:
        continue
    image = Image.open(path).convert("RGB"); image.thumbnail((2048, 2048)); buffer = io.BytesIO(); image.save(buffer, "JPEG", quality=90)
    request = urllib.request.Request(BASE + "/api/identify?label=1", data=buffer.getvalue(), headers={
        "Content-Type": "image/jpeg", "X-ClearView-Client": "phone", "Origin": BASE, "User-Agent": "Mozilla/5.0"})
    started = time.time()
    try:
        body = json.loads(urllib.request.urlopen(request, timeout=120).read())
    except Exception as error:
        body = {"error": repr(error)}
    results[f"{index:02d} {path.name}"] = {"seconds": round(time.time() - started, 1), "timing": body.get("timing"),
        "neurons": (body.get("usage") or {}).get("neurons"), "check_neurons": (body.get("checkUsage") or {}).get("neurons"),
        "reading": body.get("reading"), "answer": body.get("answer"), "check": body.get("checkAnswer"), "error": body.get("error")}
    print(f"{index:02d} {results[f'{index:02d} {path.name}']['seconds']:5.1f}s {body.get('error') or ''}", flush=True)
    out.write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
