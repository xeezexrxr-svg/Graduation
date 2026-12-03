"""Send each photo to the label-reading test branch with each model; save answers and a key-word score.

Usage: python run_label_test.py [models...]   (default: moondream llama4 mistral qwen)
"""
import json, sys, time, urllib.request, urllib.error
from pathlib import Path

URL = "https://label-reading.graduation-6j1.pages.dev/api/identify?label=1"
HERE = Path(__file__).parent
PHOTOS = HERE.parent / "photos-store"
truth = json.loads((HERE / "truth.json").read_text(encoding="utf-8"))
models = sys.argv[1:] or ["moondream", "llama4", "mistral", "qwen"]
out_file = HERE / "answers.json"
answers = json.loads(out_file.read_text(encoding="utf-8")) if out_file.exists() else {}

def squash(text):
    return "".join(text.lower().split())

for model in models:
    for photo, keys in truth.items():
        url = URL + ("" if model == "moondream" else f"&model={model}")
        request = urllib.request.Request(url, data=(PHOTOS / photo).read_bytes(), headers={
            "Content-Type": "image/jpeg", "X-ClearView-Client": "phone",
            "Origin": "https://label-reading.graduation-6j1.pages.dev", "User-Agent": "Mozilla/5.0"})
        started = time.time()
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                body = json.loads(response.read())
        except urllib.error.HTTPError as error:
            body = {"answer": "", "error": f"{error.code} {error.read()[:200]!r}"}
        except Exception as error:
            body = {"answer": "", "error": repr(error)}
        answer = body.get("answer", "")
        found = [k for k in keys if squash(k) in squash(answer)]
        answers.setdefault(model, {})[photo] = {
            "seconds": round(time.time() - started, 1), "score": f"{len(found)}/{len(keys)}",
            "missed": [k for k in keys if k not in found], "answer": answer, "error": body.get("error")}
        print(f"{model:10} {photo:16} {len(found)}/{len(keys)}  {time.time() - started:5.1f}s  {body.get('error') or ''}", flush=True)
        out_file.write_text(json.dumps(answers, ensure_ascii=False, indent=1), encoding="utf-8")
