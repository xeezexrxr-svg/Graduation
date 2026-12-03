# Read a page — online reader (2026-12-04, branch `improve-v4`)

The page reader can now read **online** (default): two separately worded Qwen 3.8 reads of
the whole page; words they disagree on are listed under the text ("Check these words on
the page"); a line stuck in a loop is left out; pinyin / 注音 is left out. **This phone
(private)** keeps Tesseract and is used automatically when the online reader can't be reached.

## 1. The earlier test pages (`run_pages.py` → `pages-online.json`)

| Page | Online | On phone (Tesseract, quick run without the app's clean-up) |
|---|---|---|
| medicine-style page (scan) | 100% | 99.1% |
| same page, photographed | 100% | 87.2% |
| English story | 99.4% | 98.8% |
| Chinese story | 100% | 85.9% |
| mixed photo | 100% | 0% |
| book page, English | 100% | 100% |
| book page, 繁體 | 100% | 92.9% |

Real pages without an answer key: the story book with **pinyin above the characters**
(Tesseract 59% before) came out clean and complete, pinyin left out; the real Simplified
page read perfectly by eye.

## 2. Harder Chinese pages (`make_chinese_pages.py` → `chinese/`, `run_chinese.py`)

12 photos: the same school-trip passage in Traditional (黑體, 明體, 楷體) and Simplified
(黑体, 宋体, 楷体), plus a line of look-alike characters (己已巳、未末、土士、戊戌戍、日曰、
人入、大太犬、天夭、候侯、鳥烏、准淮、撥潑) and a medicine line; each easy (34 px print) and hard
(26 px, tilt, blur, perspective, uneven light).

**99.23% of 3,264 characters right. The story passages and the medicine line: 100% in all
12 photos.** Every one of the 25 mistakes is in the look-alike line: a rare character read
as the common one beside it (戍→戌/成, 夭→天, 淮→准, 曰→日, 拨→拔). Traditional stayed
Traditional and Simplified stayed Simplified.

Tried and not kept:
- Telling both reads to copy every stroke and never swap in a commoner look-alike: no change
  (25 wrong again) — it is what the model can see, not what it is told.
- Reading the page in 3 overlapping zoomed strips: worse overall (98.96%, 34 wrong): a few
  look-alikes improved, but joining the strips added new mistakes.

Both reads usually make the same swap, so the "check these words" list catches only some of
them. Rare look-alike characters are the remaining limit.
