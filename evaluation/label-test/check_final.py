"""Scores the final two-part runs: generated labels against their answer key (every nutrition number
and date), and the store photos against the facts checked by hand on 2026-12-03."""
import json, re, unicodedata
from pathlib import Path
HERE = Path(__file__).parent
squash = lambda t: re.sub(r"[\s⟦⟧]", "", unicodedata.normalize("NFKC", str(t))).lower()

synthetic = json.loads((HERE / "synthetic-parts-v5.json").read_text(encoding="utf-8"))
truth = json.loads((HERE / "synthetic" / "synthetic-truth.json").read_text(encoding="utf-8"))
right = held = wrong = 0
by_name = {k: v for k, v in synthetic.items()}
for index, name in enumerate(sorted(truth), 1):
    reading = by_name[f"{index:02d}"]["reading"] or {}
    rows = {squash(r[0]): r[1:] for r in (reading.get("nutrition") or {}).get("rows", [])}
    for row_name, *cells in truth[name]["nutrition"]:
        got = rows.get(squash(row_name), [])
        for i, cell in enumerate(cells):
            if not cell:
                continue
            value = got[i] if i < len(got) else None
            if value in (None, "", "?"):
                held += 1
            elif squash(value) == squash(cell):
                right += 1
            else:
                wrong += 1
                print(f"WRONG {name} {row_name}: {value} (is {cell})")
    dates = dict(reading.get("facts", [])).get("Dates", "")
    for date in truth[name]["dates"]:
        state = "right" if squash(date) in squash(dates) else ("held" if not dates else "WRONG")
        print(f"{name:20} date {date}: {state} ({dates})")
print(f"generated labels: nutrition numbers right {right}, held back {held}, WRONG {wrong}")

store = json.loads((HERE / "store-v5.json").read_text(encoding="utf-8"))
files = sorted(p.name for p in (HERE.parent / "photos-store").glob("*.jpg"))
expect = {"yogurt.jpg": {"Dates": "2026.12.16", "Size": "500"}, "bread1.jpg": {"Dates": ["2026.11.23", "2026.11.25"]},
          "batteries.jpg": {"Dates": "12-2035"}, "toothpaste1.jpg": {"Size": "110"}, "cereal.jpg": {"Size": "330"},
          "chocolate.jpg": {"Size": "90"}, "bulb-box.jpg": {"Size": "15.2"}, "pens.jpg": {"Size": "0.5"}, "milk.jpg": {}}
for index, name in enumerate(files, 1):
    reading = store[f"{index:02d}"]["reading"] or {}
    facts = dict(reading.get("facts", []))
    for fact, want in expect.get(name, {}).items():
        wants = want if isinstance(want, list) else [want]
        shown = facts.get(fact, "")
        state = "right" if all(squash(w) in squash(shown) for w in wants) else ("held" if not shown else "WRONG")
        print(f"store {name:16} {fact}: {state} ({shown})")
    if name not in expect:
        numbers = {k: v for k, v in facts.items() if k in ("Dates", "Size", "Dose")}
        if numbers:
            print(f"store {name:16} (to look at) {numbers}")
