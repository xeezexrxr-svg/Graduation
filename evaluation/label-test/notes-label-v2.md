# Read the label v2 — what changed while you were at Carrefour (2026-12-03 evening)

Branch `label-v2` (pushed, **not live**). Test link: https://label-v2.graduation-6j1.pages.dev
The live site still runs the earlier version, so it didn't change while you were shopping.
Say "put it live" to merge.

## What's new

1. **Nutrition table.** 營養標示 / Nutrition Facts is shown as a table: serving lines
   on top, one row per nutrient, columns lined up. Read aloud says "熱量: 152大卡, 507大卡."
2. **Every word.** All other words on the label (up to 40 lines, small print too)
   are in the folded "All other words on the label". Big words past the third line
   used to be thrown away (my bug); they now go there.
3. **Every number is double-checked.** A second, separate Qwen read must give the
   same number for each date, dose, size and nutrition value (in the same table row).
   If not, a nutrition value shows **?** ("not sure" when read aloud), and a date,
   dose or size is left out with a "Check this yourself" note.
4. **No invented facts.** Qwen once invented a whole nutrition table for the front of
   a yogurt tub, and once guessed "Allergens: 牛奶" for milk. Now:
   - a table with no number confirmed is left out ("I could not read a nutrition
     table in this photo");
   - allergens come only from a printed allergen line (過敏原 / 含有 / Contains);
   - "dose" is only for medicine and supplements;
   - a date-looking piece in the other words (a cut-off "7.07.15") needs the check too.
5. **When Cloudflare is slow:** the app waits up to 90 s. If the check comes back more
   than 35 s after the main read, every number is hidden, the note says "I could not
   double-check the numbers in time… Try Read the label again", and the button stays.
6. The table fits a phone screen without breaking words in the middle.

## How it was tested

**Generated labels** (`make_label_photos.py`, `synthetic/`): 3 label backs with known
text, each easy and hard (tilted, blurry, dark): a Chinese snack with 營養標示, a
vitamin C tube with a dose, an English granola Nutrition Facts. Scored by
`run_synthetic.py`.

| Run | Nutrition numbers right | Held back (?) | **Wrong** | Dates right | Lines word-perfect |
|---|---|---|---|---|---|
| Llama 4 as checker | 53 / 94 | 41 | 0 | 6 / 6 | 35 / 36 |
| Qwen as checker (final), 3 runs | 94 / 94 each time when the check came back | 0 | **0** | 6 / 6 | 35 / 36, 35 / 36, 33 / 36 |

Llama 4 shifted rows on tilted tables, so it doubted right numbers; Qwen read all
94 right before any check. In 2 of 18 final runs the check came back too late (busy
Cloudflare), and every number was hidden with the "try again" note: no wrong number shown.

**Your 15 store photos** (`run_label_app.py`, answers-G-v2.json): 106 / 116 key words,
median 6.8 s. Every date, size and nutrition value shown was right (yogurt 2026.12.16,
bread 2026.11.23 / 2026.11.25, batteries 12-2035, cereal 109千卡 / 112大卡, sizes).

## Still not perfect

- Words (not numbers) aren't double-checked: tiny print can still be misread
  ("Refillable" for "Retractable" on the pens; 하쉬 for 허쉬 on the chocolate).
- Some runs skip small print (chips: 嚴選馬鈴薯, 100%原切).
- Two reads by the same model could share a mistake; none was seen.
- Speed: usually 5–15 s, sometimes 30–80 s when Cloudflare is busy.
- Cost: about 400–530 neurons per read with the check ≈ US$0.005. Tonight's testing
  cost roughly US$0.50.
- Not tested: real phone photos through the app (your Carrefour photos will be the
  first), medicine boxes.

## Bugs of mine found and fixed tonight

- 飽和脂肪 (saturated fat) was matched with the 脂肪 (fat) row, so right numbers showed "?".
- Main lines after the third were dropped.
- The note blamed reading when the real cause was a slow check.

---

# v3: faster, and words double-checked too (same night, after you got back)

**Speed**
- Most of the waiting was **Cloudflare's queue**, not reading: one check wrote 92 tokens
  but took 28 s. Now a read that hasn't answered after 10 s is sent again and the first
  answer wins (costs ~US$0.002 extra, only when it happens).
- The main read answers in short tagged lines (`MAIN:`, `ROW: 熱量 | 152大卡 | 507大卡`)
  instead of JSON: 15–40% fewer tokens to write.
- Result on your 15 store photos: **median 5.6 s, slowest 17 s** (before: median 13 s,
  some 30–80 s).

**Words double-checked**
- The second read now copies every line of the label as plain text. Every word on
  screen is compared with it; a word it didn't read the same way gets a **dotted
  underline**, and the note says "Words with a dotted line could not be double-checked".
- Caught tonight: 高 for 極 on the pen pack (高速鋼珠筆 should be 極速鋼珠筆); words from the
  neighbouring packs on the toothbrush photo; "85度C" as a brand on the hotdog bun and
  早餐穀片 on the cereal (both look invented).
- False alarms: a correct word is marked when the second read got it wrong
  ("Retractable" on the pens; 鈉 in 碳酸氫鈉).

**Two more number bugs fixed**
- The check dropped decimal points, so "48.0" confirmed a wrong "480g" on the bread.
  Decimal points now count (2026/12/16 and 2026.12.16 still match).
- Allergens only from an allergen line (過敏 / 含 / contains): "乳飲品" (milk drink) and a
  whole ingredient list had been shown as allergens; they now go to the other words.

**Final runs:** generated labels 94/94 nutrition numbers, 0 wrong, 6/6 dates; store
photos 110/116 key words (was 106), every date and size shown correct. 54 tests pass.
Branch `label-v2`, not live.

---

# Your Carrefour photos (2026-12-04)

60 phone photos (`evaluation/photos-carrefour/`, not committed), all run through the
`label-v2` test link (`run_folder.py` → `carrefour-all.json`, `carrefour-readings.txt`).
Every photo got a reading. Cost ≈ 30,000 neurons (≈ US$0.33).

**Checked by hand against the photos**
- Nutrition tables, every number: UHA candy, noodle cup, 阿猴 milk, Greek yogurt,
  鮮乳坊 milk, 林鳳營 milk, bagel chips (English), Heinz ketchup — **all right**. Half-hidden
  rows showed **?** (UHA sodium).
- Dates: bread 2026.12.05; bread 2026.12.02 / 2026.12.04; pork 2026.12.05; UHA 2028.02.07;
  Greek yogurt 2026.12.23; Lindt 14/09/2027 — **all right**. Hidden ones said "check it yourself".
- Doses: Q10 (每日1顆，一日請勿超過1顆), fish oil (adults 3×1, children 4–12 2×1) — **right**.

**Two wrong numbers, both shared by the two reads** (so the second read could not catch them):
- photo 8: "每一份量 30公克" — the label says 10公克; a glare streak covers the "1".
- photo 32 (photographed sideways): sodium per serving "465" — the label says 46.5.

**Fix: the table must add up.** Per serving × 100 ÷ serving size must be within 15% of
the per-100 g value (labels round, Heinz ketchup itself is ~7% off). On all 21 tables
from these photos it flags exactly those two (serving size → dotted, "does not match the
table"; sodium row → ?) and nothing else.

**Speed:** median 12 s, but long backs (Lindt, Heinz, shampoo, 3,000+ characters in
several languages) took 40–120 s. The app now waits up to 150 s and says "This label has
a lot of text. Still reading…" after 20 s.

**Word marks seen:** typos caught (HENNZ for HEINZ, 烘焙課 brand guess), neighbouring
products, codes; some correct words marked when the second read differed.

---

# v3 (2026-12-04, branch `label-v3`): faster on long labels, fewer false dotted lines

**Two parts at once.** The important part (main words, facts, nutrition table) and all
other words are read by separate requests at the same time; the result shows the
important part first and fills in the folded section later. On the 60 Carrefour photos
(`run_parts.py` → `carrefour-v3.json`, `compare_v3.py`):

| | before (one part) | now |
|---|---|---|
| important part | median 12 s, slowest 118 s | median 7.5 s, slowest 43 s |
| other words | — | median 8.6 s, slowest 68 s |
| cost per label | ~430 neurons | ~730 neurons (≈ US$0.008) |

**Accuracy changes found by the comparison (hand-checked):** photo 32 sodium now read
46.5 (both earlier reads said 465); photo 4 beef date 2026.12.05 now shown (right).
Photo 31's English % column showed ? because the second read left it out — its question
now asks for every number of a row; re-run: all 13 rows confirmed and right.

**False dotted lines** (on the 60 earlier answers, offline): 312 → 159.
- Bug: Latin letters next to Chinese ("億光LED照明", "10W白光") were compared letter by
  letter in the wrong case, so they were always marked. Fixed.
- Full-width letters (ＬＥＤ) and line breaks inside a word in the second read now match.

**Loops:** on the sideways Heinz bottle both reads repeated "調味劑(水解大豆蛋白)…" — a line
that repeats 40 characters is left out. (20 characters wrongly caught the fish-oil dose,
which repeats a phrase for adults and children, so 40 was chosen.) Lines mostly not
confirmed (often small print one read skipped) are kept apart under "Not double-checked".

**Not changed:** a table seen by only one read stays out (2 of 60 photos, both half
cut off — leaving them out was right). Words both reads misread the same way still can't
be caught; numbers in a nutrition table are covered by the add-up rule.

---

# improve-v4 (2026-12-04 morning, preview only): tips, another side, medicine

**Better photo tip.** One tip under the result, from what the reader could not read: shine
→ tilt; covered (sticker, hand, fold) → move it; sideways → turn the product; cut off → move
back; blurry / tiny → move closer; on another side → Add another side. On the 60 Carrefour
notes: another side 15, move closer 28, shine 7, covered 5, move back 4, none 1 (three wrong
matches found and fixed: "washing" contains "shin", "on the side" of a stove, "not readable").

**Sideways.** The reader now says when label text is sideways (TURN): right on 7 of 7 test
photos (3 sideways Heinz bottles, 4 upright). Its direction was wrong (turning by its "90" put
the text upside down and the reading got worse), so the photo is not turned automatically:
the tip asks the reader to turn the product.

**Add another side.** A second photo of the same product is read and merged: facts from either
side (a missing date filled in, the longer wording kept), notes about a now-found date removed.
A different product is refused ("This looks like a different product"): brand, name or big
words must match (HEINZ and 亨氏 match through the name). End to end on the preview with the
real reader: yogurt front (9 s, tip "another side") + lid (14 s) → Dates 2026.12.23 added
(right); a bulb box as "side 3" refused.

**Medicine labels** (made-up names; `make_medicine_photos.py`, `run_medicine.py`): 繁體 cold
tablets with adult/child doses, English Drug Facts, 简体 cough syrup, 繁體 children's syrup
with a dose table by age; easy and hard: **every dose and every date right, and no number
shown that is not on the label** (8 of 8 photos). Real medicine-box photos still to test.

**Smaller fixes:** dates with spaces around dashes (2026 -12- 25) match the same date written
without, and their parts get no dotted line; a quote mark alone is not a "word to check"; a
nutrient amount ("每杯 蛋白質 27g") is never shown as the size.

**Regression run** (60 Carrefour photos, `carrefour-v4.json`): no wrong number shown; the
English % column fixed; a few dates or table values held back where the two reads differed
this time (safe).

**Tie-breaker (third read).** When a date, dose, size or table number is held back, a third
short read of only the numbers decides: shown if the main read agrees with either other read;
and if the other two agree on a different date, theirs is shown (2 of 3). Real case: the
pork sticker says 2026.12.05; the main read said 2024.12.05 (twice), the other two 2026.12.05
→ 2026.12.05 shown. In the regression it also brought back right values held before (UHA
sodium 320/478, vitamin B2/B6/B12, ω-3 300毫克 — checked against the photos).

**Size rule.** A size is a number with a unit; model codes (ZC703, M301W), "無添加" and
"3000+ 柔絲" are no longer shown as sizes (all 48 real sizes in the runs kept).

**Read aloud of the nutrition table** says each column: "熱量: 每份 152大卡, 每100公克 507大卡".

**Final check** (two parts + tie-breaker, `check_final.py`): generated labels 78 numbers right,
16 held back (one whole table on one photo), 0 wrong; store photos: every fact checked by hand
right. Dark tint: all new parts ≥ 6.4:1 contrast.

**Naming (first step), not changed** (`evaluation/naming-v4/`): Moondream 20/22 home, 18/27
store, ~2 s; Qwen without thinking 20/22, 20/27, ~5–6 s. Not worth ~3× slower naming on every
scan; "Not right? Try again" already uses Qwen.
