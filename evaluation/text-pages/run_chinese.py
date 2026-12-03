"""Reads the generated Chinese pages with Read a page (online) and lists every wrong character.
Usage: python run_chinese.py [tag] [base]"""
import difflib, io, json, re, sys, time, unicodedata, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image
TAG = sys.argv[1] if len(sys.argv) > 1 else "run"
BASE = sys.argv[2] if len(sys.argv) > 2 else "https://improve-v4.graduation-6j1.pages.dev"
HERE = Path(__file__).parent / "chinese"
truth = json.loads((HERE / "chinese-truth.json").read_text(encoding="utf-8"))
norm = lambda t: re.sub(r"\s|[⟦⟧]", "", unicodedata.normalize("NFKC", t))

def read(name):
    image = Image.open(HERE / name).convert("RGB"); image.thumbnail((2400, 2400)); buffer = io.BytesIO(); image.save(buffer, "JPEG", quality=90)
    request = urllib.request.Request(BASE + "/api/identify?page=1", data=buffer.getvalue(), headers={
        "Content-Type": "image/jpeg", "X-ClearView-Client": "phone", "Origin": BASE, "User-Agent": "Mozilla/5.0"})
    started = time.time()
    body = json.loads(urllib.request.urlopen(request, timeout=160).read())
    return name, body, round(time.time() - started, 1)

results, total_wrong, total_chars = {}, 0, 0
with ThreadPoolExecutor(3) as pool:
    for name, body, seconds in pool.map(read, sorted(truth)):
        got, want = norm("\n".join(body["page"]["lines"])), norm(truth[name])
        wrong = []
        for op, a1, a2, b1, b2 in difflib.SequenceMatcher(None, want, got, autojunk=False).get_opcodes():
            if op != "equal":
                wrong.append(f"{want[a1:a2] or '∅'}→{got[b1:b2] or '∅'}")
        errors = sum(max(a2 - a1, b2 - b1) for op, a1, a2, b1, b2 in difflib.SequenceMatcher(None, want, got, autojunk=False).get_opcodes() if op != "equal")
        total_wrong += errors; total_chars += len(want)
        flagged = body["page"]["unsure"]
        results[name] = {"accuracy": round(1 - errors / len(want), 4), "wrong": wrong, "unsure": flagged, "seconds": seconds,
                         "text": body["page"]["lines"], "answer": body.get("answer"), "check": body.get("checkAnswer")}
        print(f"{name:20} {1 - errors / len(want):.1%}  {seconds:5.1f}s  wrong={wrong[:8]}  listed-to-check={flagged[:8]}", flush=True)
print(f"ALL: {1 - total_wrong / total_chars:.2%} of {total_chars} characters right ({total_wrong} wrong)")
(Path(__file__).parent / f"chinese-{TAG}.json").write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
