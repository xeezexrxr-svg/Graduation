"""Reads the medicine label photos with Read the label (important part) and checks the doses and
dates shown, and every number shown anywhere: a number that is not on the label is a mistake.
Usage: python run_medicine.py [tag] [base]"""
import io, json, re, sys, unicodedata, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image
TAG = sys.argv[1] if len(sys.argv) > 1 else "run"
BASE = sys.argv[2] if len(sys.argv) > 2 else "https://improve-v4.graduation-6j1.pages.dev"
HERE = Path(__file__).parent / "medicine"
truth = json.loads((HERE / "medicine-truth.json").read_text(encoding="utf-8"))
squash = lambda t: re.sub(r"[\s⟦⟧]", "", unicodedata.normalize("NFKC", t)).replace("～", "~")
NUMBER = re.compile(r"\d+(?:\.\d+)?")

def call(name, part):
    image = Image.open(HERE / name).convert("RGB"); image.thumbnail((2048, 2048)); buffer = io.BytesIO(); image.save(buffer, "JPEG", quality=90)
    request = urllib.request.Request(f"{BASE}/api/identify?label=1&part={part}", data=buffer.getvalue(), headers={
        "Content-Type": "image/jpeg", "X-ClearView-Client": "phone", "Origin": BASE, "User-Agent": "Mozilla/5.0"})
    return json.loads(urllib.request.urlopen(request, timeout=160).read())

def run(name):
    with ThreadPoolExecutor(2) as pool:
        core, text = pool.submit(call, name, "core"), pool.submit(call, name, "text")
        return name, core.result(), text.result()

results = {}
with ThreadPoolExecutor(3) as pool:
    for name, core, text in pool.map(run, sorted(truth)):
        want = truth[name]; label = squash(want["text"])
        reading = core.get("reading") or {}
        facts = dict(reading.get("facts", []))
        shown = json.dumps([reading.get("main"), reading.get("facts"), (text.get("words") or {}).get("other")], ensure_ascii=False)
        dose = squash(facts.get("Dose", ""))
        doses_found = [d for d in want["doses"] if squash(d) in dose or squash(d) in squash(shown)]
        dates_ok = [d for d in want["dates"] if squash(d) in squash(facts.get("Dates", ""))]
        label_numbers = set(NUMBER.findall(label))
        foreign = sorted(set(n for n in NUMBER.findall(re.sub(r"[⟦⟧]", "", shown)) if n not in label_numbers))
        results[name] = {"dose_shown": facts.get("Dose"), "dates_shown": facts.get("Dates"), "doses_found": f"{len(doses_found)}/{len(want['doses'])}",
                         "dates_found": f"{len(dates_ok)}/{len(want['dates'])}", "numbers_not_on_label": foreign,
                         "unclear": reading.get("unclear"), "reading": reading, "words": text.get("words")}
        r = results[name]
        print(f"{name:20} doses {r['doses_found']}  dates {r['dates_found']}  numbers not on the label: {foreign}", flush=True)
        print(f"{'':20} Dose: {r['dose_shown']}", flush=True)
(Path(__file__).parent / f"medicine-{TAG}.json").write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
