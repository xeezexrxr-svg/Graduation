"""Experiment: read each Chinese page as 3 overlapping horizontal strips (more pixels per character)
and join them, removing the text repeated in the overlaps. Same scoring as run_chinese.py."""
import difflib, io, json, re, sys, unicodedata, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image
BASE = "https://improve-v4.graduation-6j1.pages.dev"
HERE = Path(__file__).parent / "chinese"
truth = json.loads((HERE / "chinese-truth.json").read_text(encoding="utf-8"))
norm = lambda t: re.sub(r"\s|[⟦⟧]", "", unicodedata.normalize("NFKC", t))

def page_box(image):
    """The bright page inside the darker photo, so strips cut only the page."""
    gray = image.convert("L").point(lambda v: 255 if v > 150 else 0)
    return gray.getbbox() or (0, 0, *image.size)

def read(blob):
    request = urllib.request.Request(BASE + "/api/identify?page=1", data=blob, headers={
        "Content-Type": "image/jpeg", "X-ClearView-Client": "phone", "Origin": BASE, "User-Agent": "Mozilla/5.0"})
    return json.loads(urllib.request.urlopen(request, timeout=160).read())["page"]["lines"]

def join(parts):
    """Each strip's text, minus its start when that start repeats the end of the text so far."""
    text = norm("".join(parts[0]))
    for part in parts[1:]:
        nxt = norm("".join(part))
        best = 0
        for size in range(min(len(text), len(nxt)), 3, -1):
            if text.endswith(nxt[:size]):
                best = size; break
        if not best:  # look for the overlap a little inside (a line skipped as cut off)
            match = difflib.SequenceMatcher(None, text[-120:], nxt[:160], autojunk=False).find_longest_match(0, len(text[-120:]), 0, len(nxt[:160]))
            if match.size >= 6:
                text = text[: len(text) - 120 + match.a] if len(text) > 120 else text[: match.a]
                best = match.b
        text += nxt[best:]
    return text

def one(name):
    image = Image.open(HERE / name).convert("RGB")
    left, top, right, bottom = page_box(image)
    height = bottom - top
    blobs = []
    for start in (0.0, 0.3, 0.6):
        y0, y1 = top + int(height * start), top + int(height * min(1.0, start + 0.42))
        strip = image.crop((left, y0, right, y1)); buffer = io.BytesIO(); strip.save(buffer, "JPEG", quality=92)
        blobs.append(buffer.getvalue())
    with ThreadPoolExecutor(3) as pool:
        parts = list(pool.map(read, blobs))
    return name, join(parts)

total_wrong = total = 0
with ThreadPoolExecutor(2) as pool:
    for name, got in pool.map(one, sorted(truth)):
        want = norm(truth[name])
        ops = difflib.SequenceMatcher(None, want, got, autojunk=False).get_opcodes()
        errors = sum(max(a2 - a1, b2 - b1) for op, a1, a2, b1, b2 in ops if op != "equal")
        wrong = [f"{want[a1:a2] or '∅'}→{got[b1:b2] or '∅'}" for op, a1, a2, b1, b2 in ops if op != "equal"]
        total_wrong += errors; total += len(want)
        print(f"{name:20} {1 - errors / len(want):.1%}  wrong={wrong[:8]}", flush=True)
print(f"STRIPS ALL: {1 - total_wrong / total:.2%} ({total_wrong} wrong of {total})")
