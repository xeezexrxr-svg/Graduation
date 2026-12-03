"""Runs Read the label as the app does since label-v3: part=core and part=text at the same time.
Usage: python run_parts.py <folder> <out.json> [base]"""
import io, json, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image
folder, out = Path(sys.argv[1]), Path(sys.argv[2])
BASE = sys.argv[3] if len(sys.argv) > 3 else "https://label-v3.graduation-6j1.pages.dev"
def call(data, part):
    started = time.time()
    request = urllib.request.Request(f"{BASE}/api/identify?label=1&part={part}", data=data, headers={
        "Content-Type": "image/jpeg", "X-ClearView-Client": "phone", "Origin": BASE, "User-Agent": "Mozilla/5.0"})
    try:
        body = json.loads(urllib.request.urlopen(request, timeout=160).read())
    except Exception as error:
        body = {"error": repr(error)}
    return round(time.time() - started, 1), body
results = {}
for index, path in enumerate(sorted(folder.glob("*.jpg")), 1):
    image = Image.open(path).convert("RGB"); image.thumbnail((2048, 2048)); buffer = io.BytesIO(); image.save(buffer, "JPEG", quality=90)
    with ThreadPoolExecutor(2) as pool:
        core, text = pool.submit(call, buffer.getvalue(), "core"), pool.submit(call, buffer.getvalue(), "text")
        (core_s, core_body), (text_s, text_body) = core.result(), text.result()
    neurons = sum((b.get(k) or {}).get("neurons") or 0 for b in (core_body, text_body) for k in ("usage", "checkUsage"))
    results[f"{index:02d}"] = {"core_seconds": core_s, "text_seconds": text_s, "neurons": round(neurons),
        "reading": core_body.get("reading"), "words": text_body.get("words"), "error": core_body.get("error") or text_body.get("error")}
    print(f"{index:02d} core {core_s:5.1f}s text {text_s:5.1f}s {results[f'{index:02d}']['error'] or ''}", flush=True)
    out.write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
