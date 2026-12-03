"""Times the two reads of "Read the label" (main read and check) on a few photos.
Usage: python timing.py [--query wordcheck=1] [--tag name]"""
import argparse, io, json, time, urllib.request
from pathlib import Path
from PIL import Image
a = argparse.ArgumentParser(); a.add_argument("--query", default=""); a.add_argument("--tag", default="t"); a = a.parse_args()
BASE = "https://label-v2.graduation-6j1.pages.dev"
HERE = Path(__file__).parent
photos = [HERE / "synthetic" / f for f in ("cookies-easy.jpg", "cookies-hard.jpg", "vitamin-easy.jpg", "vitamin-hard.jpg", "granola-easy.jpg", "granola-hard.jpg")]
photos += [HERE.parent / "photos-store" / f for f in ("yogurt.jpg", "bread1.jpg", "batteries.jpg", "toothpaste1.jpg")]
out = {}
for path in photos:
    image = Image.open(path).convert("RGB"); image.thumbnail((2048, 2048)); buffer = io.BytesIO(); image.save(buffer, "JPEG", quality=90)
    request = urllib.request.Request(BASE + "/api/identify?label=1" + (f"&{a.query}" if a.query else ""), data=buffer.getvalue(), headers={
        "Content-Type": "image/jpeg", "X-ClearView-Client": "phone", "Origin": BASE, "User-Agent": "Mozilla/5.0"})
    started = time.time()
    try:
        body = json.loads(urllib.request.urlopen(request, timeout=120).read())
    except Exception as error:
        body = {"error": repr(error)}
    t = body.get("timing") or {}
    out[path.name] = {"total": round(time.time() - started, 1), **t, "main_tokens": (body.get("usage") or {}).get("completion_tokens"),
                      "check_tokens": (body.get("checkUsage") or {}).get("completion_tokens"), "late": body.get("checkLate"),
                      "answer": body.get("answer"), "check": body.get("checkAnswer"), "reading": body.get("reading")}
    print(f"{path.name:18} total {out[path.name]['total']:5.1f}s  main {t.get('main')}s ({out[path.name]['main_tokens']} tok)  check {t.get('check')}s ({out[path.name]['check_tokens']} tok)  late={body.get('checkLate')}", flush=True)
(HERE / f"timing-{a.tag}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
