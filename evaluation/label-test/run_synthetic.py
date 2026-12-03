"""Scores "Read the label" on the generated label photos (make_label_photos.py), where every word is known.

For each photo: label lines read word-perfect (and how close the rest came), nutrition
numbers right / held back as "?" / WRONG, and dates right / held back / WRONG.
Usage: python run_synthetic.py [--base URL] [--query checker=mistral] [--tag name] [--repeat 1]
"""
import argparse, difflib, io, json, time, urllib.error, urllib.request
from pathlib import Path
from PIL import Image

args = argparse.ArgumentParser()
args.add_argument("--base", default="https://label-v2.graduation-6j1.pages.dev")
args.add_argument("--query", default="")
args.add_argument("--tag", default="v2")
args.add_argument("--repeat", type=int, default=1)
args = args.parse_args()
HERE = Path(__file__).parent
PHOTOS = HERE / "synthetic"
truth = json.loads((PHOTOS / "synthetic-truth.json").read_text(encoding="utf-8"))
squash = lambda text: "".join(str(text).replace("⟦", "").replace("⟧", "").lower().replace("（", "(").replace("）", ")").replace("：", ":").replace("，", ",").split())


def app_photo(path):  # like the app's sharp copy: longest side 2048, JPEG 0.9
    image = Image.open(path).convert("RGB")
    image.thumbnail((2048, 2048))
    buffer = io.BytesIO()
    image.save(buffer, "JPEG", quality=90)
    return buffer.getvalue()


def score(reading, expected):
    shown_lines = [*reading.get("main", []), *(f"{n}: {v}" for n, v in reading.get("facts", [])),
                   *reading.get("other", []), reading.get("unclear", "")]
    shown = squash(" ".join(shown_lines))
    perfect = [line for line in expected["lines"] if squash(line) in shown or squash(line.split("：", 1)[-1]) in shown]
    closeness = [max((difflib.SequenceMatcher(None, squash(line), squash(piece)).ratio() for piece in shown_lines), default=0)
                 for line in expected["lines"]]
    table = reading.get("nutrition") or {}
    rows = {squash(row[0]): row[1:] for row in table.get("rows", [])}
    right = held = wrong = missing = 0
    wrong_cells = []
    for name, *cells in expected["nutrition"]:
        got = rows.get(squash(name))
        for index, cell in enumerate(cells):
            if not cell:
                continue
            value = got[index] if got and index < len(got) else None
            if value is None or value == "":
                missing += 1
            elif value == "?":
                held += 1
            elif squash(value) == squash(cell):
                right += 1
            else:
                wrong += 1
                wrong_cells.append(f"{name}: {value} (is {cell})")
    date_text = " ".join(v for n, v in reading.get("facts", []) if n == "Dates")
    dates = {"right": sum(squash(d) in squash(date_text) for d in expected["dates"]),
             "held": int(not date_text), "wrong_text": date_text if date_text and not all(squash(d) in squash(date_text) for d in expected["dates"]) else ""}
    return {"lines_perfect": f"{len(perfect)}/{len(expected['lines'])}", "line_closeness": round(sum(closeness) / len(closeness), 3),
            "nutrition": {"right": right, "held": held, "wrong": wrong, "missing": missing}, "wrong_cells": wrong_cells, "dates": dates}


out_file = HERE / f"synthetic-{args.tag}.json"
results = {}
for round_ in range(args.repeat):
    for photo, expected in truth.items():
        request = urllib.request.Request(args.base + "/api/identify?label=1" + (f"&{args.query}" if args.query else ""),
                                         data=app_photo(PHOTOS / photo), headers={
            "Content-Type": "image/jpeg", "X-ClearView-Client": "phone", "Origin": args.base, "User-Agent": "Mozilla/5.0"})
        started = time.time()
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                body = json.loads(response.read())
        except urllib.error.HTTPError as error:
            body = {"error": f"{error.code} {error.read()[:200]!r}"}
        except Exception as error:
            body = {"error": repr(error)}
        reading = body.get("reading") or {}
        result = score(reading, expected)
        import re
        result["marked"] = re.findall(r"⟦([^⟧]*)⟧", json.dumps(reading, ensure_ascii=False))
        result.update(seconds=round(time.time() - started, 1), neurons=(body.get("usage") or {}).get("neurons"),
                      check_neurons=(body.get("checkUsage") or {}).get("neurons"), reading=reading,
                      answer=body.get("answer"), check=body.get("checkAnswer"), error=body.get("error"))
        results[f"{photo}#{round_}"] = result
        n = result["nutrition"]
        print(f"{photo:20} lines {result['lines_perfect']:6} close {result['line_closeness']:.2f}  nutrition right {n['right']:2} "
              f"? {n['held']:2} WRONG {n['wrong']} missing {n['missing']:2}  date {result['dates']}  {result['seconds']:5.1f}s "
              f"marked={result['marked']} {body.get('error') or ''}", flush=True)
        out_file.write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
