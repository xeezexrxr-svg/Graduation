"""Character accuracy of "Read a page": online reader (two reads) vs on-phone Tesseract.
Usage: python run_pages.py [base]"""
import io, json, re, subprocess, sys, time, urllib.request
from pathlib import Path
from PIL import Image
BASE = sys.argv[1] if len(sys.argv) > 1 else "https://improve-v4.graduation-6j1.pages.dev"
HERE = Path(__file__).parent
truth = {**json.loads((HERE / "truth.json").read_text(encoding="utf-8")),
         **{f"book/{k}": v for k, v in json.loads((HERE / "book" / "book-truth.json").read_text(encoding="utf-8")).items()}}
squash = lambda t: re.sub(r"[\s⟦⟧]", "", t).replace("“", "\"").replace("”", "\"").replace("’", "'")

def distance(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        prev, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            prev, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, prev + (x != y))
    return row[-1]

def accuracy(got, want):
    got, want = squash(got), squash(want)
    return max(0.0, 1 - distance(got, want) / max(1, len(want)))

results = {}
for name, want in truth.items():
    image = Image.open(HERE / name).convert("RGB"); image.thumbnail((2400, 2400)); buffer = io.BytesIO(); image.save(buffer, "JPEG", quality=90)
    request = urllib.request.Request(BASE + "/api/identify?page=1", data=buffer.getvalue(), headers={
        "Content-Type": "image/jpeg", "X-ClearView-Client": "phone", "Origin": BASE, "User-Agent": "Mozilla/5.0"})
    started = time.time()
    body = json.loads(urllib.request.urlopen(request, timeout=160).read())
    online = "\n".join(body["page"]["lines"])
    lang = "chi_tra+eng"
    tess = subprocess.run(["node", "C:/Users/tjahy/AppData/Local/Temp/claude/s/660097497600/scratchpad/tess/page.js", str(HERE / name), lang],
                          capture_output=True, text=True, encoding="utf-8").stdout
    results[name] = {"online": round(accuracy(online, want), 3), "tesseract": round(accuracy(tess, want), 3),
                     "seconds": round(time.time() - started, 1), "unsure": body["page"]["unsure"], "note": body["page"]["note"],
                     "online_text": online, "tesseract_text": tess}
    r = results[name]
    print(f"{name:24} online {r['online']:.1%}  phone {r['tesseract']:.1%}  {r['seconds']}s  unsure={r['unsure'][:6]}", flush=True)
(HERE / "pages-online.json").write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
