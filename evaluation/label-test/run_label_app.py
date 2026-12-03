"""Label test of the app's own "Read the label": app-sized photo (1280 px), real prompt, scored on
what the screen shows (main + facts + unclear + other).
Usage: python run_label_app.py [--query think=off&detail=high] [--side 2048] [--tag name] truth.json [...]"""
import argparse, io, json, sys, time, urllib.request, urllib.error
from pathlib import Path
from PIL import Image

import os
BASE = os.environ.get("LABEL_BASE", "https://label-reading.graduation-6j1.pages.dev")
HERE = Path(__file__).parent
PHOTOS = HERE.parent / "photos-store"
args = argparse.ArgumentParser()
args.add_argument("--query", default="")
args.add_argument("--side", type=int, default=1280)
args.add_argument("--tag", default="app")
args.add_argument("truth", nargs="+")
args = args.parse_args()
out_file = HERE / f"answers-{args.tag}.json"
results = json.loads(out_file.read_text(encoding="utf-8")) if out_file.exists() else {}
squash = lambda text: "".join(text.replace("⟦", "").replace("⟧", "").lower().replace("’", "'").split())

def app_photo(path):  # same as the app: longest side 1280, JPEG quality 0.82
    image = Image.open(path).convert("RGB")
    image.thumbnail((args.side, args.side))
    buffer = io.BytesIO()
    image.save(buffer, "JPEG", quality=82)
    return buffer.getvalue()

for truth_file in args.truth:
    for photo, keys in json.loads((HERE / truth_file).read_text(encoding="utf-8")).items():
        request = urllib.request.Request(BASE + "/api/identify?label=1" + (f"&{args.query}" if args.query else ""), data=app_photo(PHOTOS / photo), headers={
            "Content-Type": "image/jpeg", "X-ClearView-Client": "phone", "Origin": BASE, "User-Agent": "Mozilla/5.0"})
        started = time.time()
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                body = json.loads(response.read())
        except urllib.error.HTTPError as error:
            body = {"error": f"{error.code} {error.read()[:200]!r}"}
        except Exception as error:
            body = {"error": repr(error)}
        reading = body.get("reading") or {}
        shown = " ".join([*reading.get("main", []), *(f"{n} {v}" for n, v in reading.get("facts", [])),
                          reading.get("unclear", ""), *reading.get("other", [])])
        found = [k for k in keys if squash(k) in squash(shown)]
        results[photo] = {"set": truth_file, "seconds": round(time.time() - started, 1), "score": f"{len(found)}/{len(keys)}",
                          "missed": [k for k in keys if k not in found], "neurons": (body.get("usage") or {}).get("neurons"),
                          "reading": reading, "answer": body.get("answer"), "check": body.get("checkAnswer"),
                          "error": body.get("error")}
        import re
        results[photo]["marked"] = re.findall(r"⟦([^⟧]*)⟧", json.dumps(reading, ensure_ascii=False))
        print(f"marked={results[photo]['marked']}")
        print(f"{photo:16} {len(found)}/{len(keys)}  {results[photo]['seconds']:5.1f}s  {results[photo]['neurons']}  {body.get('error') or ''}", flush=True)
        out_file.write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
