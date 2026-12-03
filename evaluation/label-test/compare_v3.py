"""Compares the two-part run (carrefour-v3.json) with the earlier one (carrefour-all.json):
times, and every fact or nutrition number that differs (those get a hand check)."""
import json, re, statistics
old = {k[:2]: v for k, v in json.load(open("carrefour-all.json", encoding="utf-8")).items()}
new = json.load(open("carrefour-v3.json", encoding="utf-8"))
plain = lambda x: re.sub(r"[⟦⟧\s]", "", json.dumps(x, ensure_ascii=False))
core = sorted(v["core_seconds"] for v in new.values()); text = sorted(v["text_seconds"] for v in new.values())
before = sorted(v["seconds"] for v in old.values())
print(f"important part: median {statistics.median(core)} s, slowest {core[-1]} s")
print(f"other words:    median {statistics.median(text)} s, slowest {text[-1]} s")
print(f"before (one part): median {statistics.median(before)} s, slowest {before[-1]} s")
print("neurons median", statistics.median(v["neurons"] for v in new.values()), "| errors", [k for k, v in new.items() if v["error"]])
dots = sum(plain(v["reading"]).count("") * 0 + json.dumps(v["reading"], ensure_ascii=False).count("⟦") for v in new.values())
print("dotted words in important part:", dots, "| in other words:", sum(json.dumps(v["words"], ensure_ascii=False).count("⟦") for v in new.values()))
for k in sorted(new):
    a, b = old[k]["reading"] or {}, new[k]["reading"] or {}
    fa = {n: v for n, v in a.get("facts", [])}; fb = {n: v for n, v in b.get("facts", [])}
    for name in sorted(set(fa) | set(fb)):
        if name in ("Dates", "Dose", "Size") and plain(fa.get(name)) != plain(fb.get(name)):
            print(f"{k} {name}: before {fa.get(name)!r} | now {fb.get(name)!r}")
    ta = {r[0].replace("⟦", "").replace("⟧", ""): r[1:] for r in (a.get("nutrition") or {}).get("rows", [])}
    tb = {r[0].replace("⟦", "").replace("⟧", ""): r[1:] for r in (b.get("nutrition") or {}).get("rows", [])}
    if bool(ta) != bool(tb):
        print(f"{k} table: before {'yes' if ta else 'no'} | now {'yes' if tb else 'no'}  {b.get('unclear', '')[:80]}")
    for row in sorted(set(ta) & set(tb)):
        if plain(ta[row]) != plain(tb[row]):
            print(f"{k} row {row}: before {ta[row]} | now {tb[row]}")
