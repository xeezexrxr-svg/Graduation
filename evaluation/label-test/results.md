# Label reading test — 2026-12-03

Question: can a cloud model read the whole label (not just the brand) well enough
for a label-first result screen? Branch `label-reading`, `/api/identify?label=1`
(prompt `FULL_LABEL_QUESTION` in `phone-web/functions/api/identify.js`).

5 store photos with lots of text (milk, toothpaste1, cereal, noodles, batteries),
8 key words per photo written down by hand (`truth.json`). Score = key words found
in the answer. Answers in `answers.json`; run with `python run_label_test.py`.

| Model | Key words found | Time per photo | Made-up or wrong facts |
|---|---|---|---|
| Moondream 3.1 (live today) | 9 / 40 | ~2 s | — (reads almost nothing) |
| Llama 4 Scout | 30 / 40 | ~5 s | noodles price 43 taken from the next product's tag |
| Mistral Small 3.1 | 33 / 40 | ~5 s | toothpaste "expiry 12-102028-001" (a shelf-tag code); cereal: 10 invented vitamins ("高鐵", "B12"…); simplified 抗敏专家 |
| Qwen 3.8 | 40 / 40 * | 14–26 s | toothpaste price "223元" is the crossed-out old price |

\* Scored 39/40 because it wrote "Nestlé" with an accent; the word was there.

What Qwen did well: it said when something was hidden instead of guessing.
Milk: "the use-by date is partly hidden behind the cap; only '2026' is legible".
Toothpaste: the special price was under glare, "so it is not transcribed".

Problems still to fix:
- Shelf price tags: old (crossed-out) prices and the neighbouring product's tag get mixed in.
- Qwen's JSON is sometimes slightly broken (cereal); the app must read it leniently.
- Speed: 14–26 s per photo. Cost per scan in the free daily limit not yet measured.

Small test (5 photos, key words chosen by me, the prompt written before the test
and not changed after it). Not yet a held-out measure of dates or medicine.

## 2. The app's "Read the label" (same day, branch `label-reading`)

Built into the phone app: after a scan, **Read the label** sends the whole photo
(1280 px, as the app sends it) to Qwen with a stricter prompt (exact script, never
complete a word or date, plain-English "unclear" note). Scored on what the screen
shows. `run_label_app.py`, answers in `answers-app*.json`.

**Key words: 67 / 72 (93%)** — the 5 photos above 36/40, 4 new photos (yogurt,
chips, chocolate, toothpaste2; key words written before the run) 31/32.

Hand check of every fact on screen, first run (with prices):
- Right: yogurt date 2026.12.16, battery date 12-2035, all brands/types/sizes;
  milk and noodle dates correctly reported as hidden.
- Wrong: toothpaste price "199" (under glare: 1?9 — guessed); yogurt price "99"
  (2-for deal average; one costs 153); noodles "TASTE" for "PASTE"; cereal
  "108千卡" for 109 (folded-away small print).

Fixes:
1. **Shelf prices left out** (not part of the label; the worst errors). Re-run of
   toothpaste and yogurt: no price shown, 8/8 each.
2. That re-run read the yogurt date as **2025.12.16** (wrong year; right the time
   before). So **dates and doses are now checked by a second model** (Llama 4,
   ~60 neurons, in parallel): shown only if it read the same digits, else
   "I could not read the date for sure. Check it yourself."
   Re-run: yogurt 2026.12.16 confirmed and shown; battery 12-2035 (right) not
   confirmed by the checker, so hidden with the check-it note; noodles date
   reported cut off. No wrong date or dose shown.

Cost: Qwen 195–434 neurons per read + ~60 for the check → about 25 reads per day
on the free 10,000. Time: 9–47 s, usually ~20 s.

Limits: 9 photos, one shop, no medicine boxes yet (dose checking untested on real
photos); the checker sometimes hides a correct date (safe, but less helpful).
Small wording slips (one letter, one digit in small print) still happen in the
non-checked text.

## 3. Faster and sharper (2026-12-03 evening, Workers Paid)

15 photos: the 9 above + 6 new (bulb-box, toothbrush1, toothbrush2, pens,
bread1, hotdog-bun; key words in `truth-more.json`, written before the runs).
Three versions, each on all 15 (`answers-A-now.json`, `-B-nothink`, `-C-nothink-sharp`):

| Version | Key words | Usual time | Neurons |
|---|---|---|---|
| A: thinking on (low), 1280 px | 107/116 | 10–25 s | ~250 |
| B: thinking off, 1280 px | 95/116 (1 timeout) | 4–8 s | ~110 |
| C: thinking off, 2048 px, image detail "high" | 106/116 | 4–10 s | ~185 |

C chosen. Two bugs found in the hand check, fixed:
- Bread: both models read both dates right, but the check compared the two
  dates as one number, so it hid them. Numbers are now checked one by one.
- Bread: both models read the unit price "48.0" as size "480" (the weight box is
  under a sticker). Agreement cannot catch a shared mistake, so a size must now
  have a unit (g, ml, 公克, W, mm, 入) to be shown.

**Final version (D, `answers-D-final.json`): 106/116 key words; usually 4–8 s
(a few 20–50 s, Cloudflare queueing); ~190 neurons (+ ~60 check) ≈ US$0.003 per read.**

Hand check of every date, size and dose on screen: **no wrong one in 15 photos.**
Dates shown: yogurt 2026.12.16, bread 2026.11.23 / 2026.11.25 (both right);
milk and noodles dates reported hidden; battery date hidden because the checker
did not read it (right, but not confirmed). Sizes all right.

Still wrong in plain text (not checked by the second model):
- pens: type "Refillable Gel Roller Pen" (printed: Retractable) — shown under Important
- chocolate: 하쉬 for 허쉬 (folded section)
- bread: "數量/重量(g) 480" (hidden by a sticker; folded section)
- toothbrush1: "WITH GENTLE JAWS" (not found on the pack)
Also some facts land in the wrong row (cereal serving size under "Dose", "無加膠"
under "Warnings"); the text itself is right.

Not tested: medicine (user chose to skip), real phone camera photos (all tests
used saved photos), other shops.
