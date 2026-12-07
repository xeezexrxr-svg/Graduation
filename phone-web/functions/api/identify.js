import VOCABULARY from "../../shared/vocabulary.js";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
// Cloudflare retired LLaVA (@cf/llava-hf/llava-1.5-7b-hf) on 2026-11-20, so one
// vision model now both describes the object and reads its label.
const VISION_MODEL = "@cf/moondream/moondream3.1-9B-A2B";
// "Not right? Try again" (?careful=1) asks this slower, smarter model. In the
// 2026-11-25 test it named pears, a wrapped carrot, bread and a cereal box that
// Moondream missed, but often took over 20 seconds. On 2026-11-30 it got 12 of
// the 16 photos Moondream found hardest right (Moondream: 7). Asking Moondream
// for "the exact kind of food" instead was tried and did not help (6/16).
const CAREFUL_MODEL = "@cf/qwen/qwen3.8-27b";
// Other vision models to compare with Moondream: POST /api/identify?model=llama4.
// Only on test branches, never on the main site.
const TEST_MODELS = {
  llama4: "@cf/meta/llama-4-scout-17b-16e-instruct",
  qwen: "@cf/qwen/qwen3.8-27b",
  mistral: "@cf/mistralai/mistral-small-3.1-24b-instruct",
};
const DESCRIBE_QUESTION = "What is the main object in this photo? Answer in one or two short sentences "
  + "using simple, everyday words, starting with its name (for example: \"A computer mouse. It is "
  + "used to move the pointer on a computer screen.\"). Name exactly what you see and mention useful "
  + "visible features such as colour or contents. Do not guess details that are not visible.";
// No example object besides the mouse: an earlier "a tea bottle, not just a
// bottle" example made the model call pears, eggs and glasses "tea bottles".
// Worded so the model has no phrase to echo back as fake "label text" (an earlier
// prompt mentioning "Traditional Chinese characters" got exactly that phrase back).
const LABEL_QUESTION = "Is any text printed or written on the object? If yes, copy it exactly in its "
  + "original language and script, without translating. If you cannot read any text, use an empty "
  + "string. Return JSON only: {\"visible_text\":\"\",\"product\":\"\"} where product is the product "
  + "name in English if the text names one.";
// "Read the label" (?label=1): the whole label, sorted for the label-first result.
// Qwen read 40 of 40 key words on 5 store photos (Moondream 9, Llama 4 30,
// Mistral 33 but it invented an expiry date), see evaluation/label-test/.
// It costs ~200-430 of the 10,000 free daily neurons, so it runs only when asked.
// Shelf price tags are left out: on 9 photos the worst wrong facts came from them
// (a price under glare guessed as 199; a 2-for deal's average read as the price).
const LABEL_MODEL = "@cf/qwen/qwen3.8-27b";
// Tagged lines, not JSON: no quotes or brackets to write, so the answer comes faster.
const FULL_LABEL_QUESTION = "Read the label of the main product in this photo for someone who finds "
  + "reading hard. Accuracy matters more than completeness. Rules: copy words and numbers exactly as "
  + "printed, in their original language and script (do not translate, do not change Traditional "
  + "Chinese to Simplified). Never guess or complete a word, number or date: if any part of it is cut "
  + "off, blurred, covered or under glare, leave it out and name it in UNCLEAR. Use only text on "
  + "the main product itself; ignore shelf price tags and signs. Dates: copy each one with its printed "
  + "label (for example 有效日期, EXP), only if every digit is readable; a date that is not fully "
  + "readable goes only in UNCLEAR. Lines hold only text printed on the label, never your own notes. "
  + "Nutrition table (營養標示, Nutrition Facts): only if one is printed and visible in this photo, "
  + "copy every row in order, each value in the row it is printed on; write ? for a value you cannot "
  + "read. Never fill in a table or allergens from what such products usually contain. "
  + "Allergens: only a printed allergen line (過敏原, 含有, Contains, May contain). DOSE is for medicine "
  + "or supplements only.\n"
  + "Answer only with lines like these, each starting with its tag, leaving out tags you have nothing for:\n"
  + "ITEM: what it is, in 1-3 plain English words\n"
  + "MAIN: one line of the biggest words on the label (up to 3 MAIN lines)\n"
  + "BRAND: \nTYPE: \nSIZE: weight, volume or count\nDATES: \nDOSE: how much to take and how often\n"
  + "ALLERGENS: \nWARNINGS: \n"
  + "TABLE: the nutrition table's title\nSERVING: a line above the table, such as the serving size\n"
  + "COLUMNS: column headings separated by |\nROW: row name | value | value (one ROW line per table row)\n"
  + "TURN: only if most of the label's text runs sideways or upside down: how many degrees the photo must "
  + "be turned clockwise for that text to be upright (90, 180 or 270)\n"
  + "UNCLEAR: one short sentence, in simple everyday English words a child knows, about important text "
  + "you could not read\n"
  + "TEXT: one line of any other readable text on the product, small print too (one TEXT line per "
  + "printed line, in reading order)";
// Two parts, read at the same time, so a long label's important part comes fast:
// "core" (main words, facts, nutrition table) and "text" (all other words).
const CORE_LABEL_QUESTION = () => FULL_LABEL_QUESTION.replace(/\nTEXT: [^\n]*$/, "");
const TEXT_LABEL_QUESTION = "Copy every line of readable text on the main product in this photo, exactly "
  + "as printed, in its original language and script (do not translate), one printed line per line of "
  + "your answer, in reading order. Leave out the nutrition table. Never guess or complete a word or "
  + "number: leave out anything cut off, blurred or hidden. Ignore shelf price tags. Answer with the "
  + "copied lines only.";
const CHECK_CORE_QUESTION = "Copy, exactly as printed (do not translate), these lines from the main "
  + "product in this photo: the biggest words, the brand, every line with a date, a dose or direction of "
  + "use, a size, an allergen or a warning, and every row of the nutrition table with all of its "
  + "numbers, amounts and % values (name and values on one line, separated by |). One printed line per "
  + "line of your answer. Ignore shelf price tags. "
  + "Leave out anything not fully readable. Answer with the copied lines only.";
const ALLERGEN_LINE = /過敏|含|contain|allerg|trace/i;
const SIZE_WITH_UNIT = /(?<![A-Za-z\d.])\d[\d.,]*\s*(?:k?g|mg|m?l|oz|lbs?|w|mm|cm|kw|v|cc|ct|pcs|count|packs?|tablets?|capsules?|公克|克|毫克|公斤|毫升|公升|升|瓦|入|粒|錠|颗|顆|片|包|盒|瓶|罐|條|条|支|個|个|張|张|份|袋)(?![a-z])/i;
const NUTRIENT_WORD = /蛋白質|蛋白质|熱量|热量|脂肪|碳水|糖|鈉|钠|鈣|钙|protein|calorie|\bfat\b|sugar|sodium|carb/i;
// A batch or lot number with its heading: "BATCH NO: 2LV1101", "LOT CM14109", "批號 A123".
// The code has a digit in it, so words such as "lots of" are left alone.
const BATCH_NUMBER = /((?:\bbatch\b|\blot\b|批號|批号|製造號碼)(?:\s*(?:(?:no|number)\b|#))?\.?\s*[:：.]?\s*)([A-Z0-9]*\d[A-Z0-9\-\/]*)/i;
// A sentence of UNCLEAR that names a date, then says it is hidden or not fully readable.
const MADE_ON = /manufactur|made on|\bmfg\b|\bmfd\b|製造|生產|生产/i;
const EXPIRY_TOPIC = /expir|\bexp\b|best before|use by|有效|到期|保存期限/i;
const DATE_THEN_HIDDEN =/(?:date|expir|\bexp\b|best before|use by|有效|日期|期限|到期).*(?:hidden|covered|cut off|torn|blurr?y|blurred|partly|partially|not fully|not visible|cannot be read|can't be read|hard to read|unreadable|missing|glare|看不清|遮住)/i;
const LABEL_FACTS = [
  ["brand", "Brand"], ["type", "Type"], ["size", "Size"],
  ["dates", "Dates"], ["dose", "Dose"], ["allergens", "Allergens"], ["warnings", "Warnings"],
];
// Values that only say "nothing here".
const EMPTY_VALUE = /^(none|n\/?a|unclear|unknown|not (visible|shown|stated|readable)|-|—)?\.?$/i;

function plainValue(value) {
  if (typeof value === "string") return value.replace(/\s+/g, " ").trim();
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(plainValue).filter((piece) => !EMPTY_VALUE.test(piece)).join("; ");
  if (value && typeof value === "object") {
    return Object.entries(value)
      .map(([key, piece]) => [key, plainValue(piece)])
      .filter(([, piece]) => !EMPTY_VALUE.test(piece))
      .map(([key, piece]) => `${key}: ${piece}`)
      .join("; ");
  }
  return "";
}

function listValue(value) {
  const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[;\n]/) : [];
  return list.map(plainValue).filter((piece) => !EMPTY_VALUE.test(piece));
}

// The model's JSON is sometimes slightly broken (one answer listed "other" as
// "a","b","c" without brackets), so fall back to picking out each known field.
function looseLabelJson(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  const body = start >= 0 && end > start ? text.slice(start, end + 1) : text;
  try {
    return JSON.parse(body);
  } catch {
    const fields = {};
    const pattern = /"(\w+)"\s*:\s*("(?:[^"\\]|\\.)*"(?:\s*,\s*"(?:[^"\\]|\\.)*"(?!\s*:))*|\[[^\]]*\])/g;
    for (const [, key, raw] of body.matchAll(pattern)) {
      try {
        fields[key] = JSON.parse(raw.startsWith("[") ? raw : `[${raw}]`);
      } catch {
        // Leave out a field that still cannot be read.
      }
    }
    for (const [key, value] of Object.entries(fields)) {
      if (Array.isArray(value) && value.length === 1 && key !== "main" && key !== "other") fields[key] = value[0];
    }
    const nutrition = balancedValue(body, "nutrition");
    if (nutrition) {
      try {
        fields.nutrition = JSON.parse(nutrition);
      } catch {
        // A broken table is left out, never half-read.
      }
    }
    return Object.keys(fields).length ? fields : null;
  }
}

// The text of `"key": {...}` or `"key": [...]`, brackets balanced (strings respected).
function balancedValue(text, key) {
  const start = text.search(new RegExp(`"${key}"\\s*:\\s*[[{]`));
  if (start < 0) return null;
  const open = text.slice(start).search(/[[{]/) + start;
  let depth = 0;
  let inString = false;
  for (let index = open; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (char === "\\") index += 1;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === "[" || char === "{") depth += 1;
    else if (char === "]" || char === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(open, index + 1);
    }
  }
  return null;
}

// { title, serving: [...], columns: [...], rows: [[name, value, ...]] }, or null.
function parseNutrition(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const rows = (Array.isArray(value.rows) ? value.rows : [])
    .filter(Array.isArray)
    .map((row) => row.slice(0, 4).map((cell) => plainValue(cell).slice(0, 40)))
    .filter((row) => row[0] && row.slice(1).some(Boolean))
    .slice(0, 30);
  if (!rows.length) return null;
  return {
    title: plainValue(value.title).slice(0, 40),
    serving: listValue(value.serving).slice(0, 4),
    columns: listValue(value.columns).slice(0, 4),
    rows,
  };
}

const TAGS = {
  ITEM: "item", MAIN: "main", BRAND: "brand", TYPE: "type", SIZE: "size", DATES: "dates", DOSE: "dose",
  ALLERGENS: "allergens", WARNINGS: "warnings", UNCLEAR: "unclear", TEXT: "other",
};

function taggedFields(text) {
  const fields = { main: [], other: [] };
  const table = { serving: [], columns: [], rows: [] };
  for (const line of text.split(/\r?\n/)) {
    const match = line.replace(/^[\s*•-]+/, "").match(/^([A-Z]+)\s*[:：]\s*(.*)$/);
    if (!match) continue;
    const [, tag, value] = match;
    const cells = () => value.split("|").map((cell) => cell.trim());
    if (tag === "MAIN" || tag === "TEXT") fields[TAGS[tag]].push(value);
    else if (TAGS[tag]) fields[TAGS[tag]] = fields[TAGS[tag]] ? `${fields[TAGS[tag]]}; ${value}` : value;
    else if (tag === "TURN") fields.turn = value;
    else if (tag === "TABLE") table.title = value;
    else if (tag === "SERVING") table.serving.push(value);
    else if (tag === "COLUMNS") table.columns = cells().filter(Boolean);
    else if (tag === "ROW") table.rows.push(cells());
  }
  if (table.rows.length) fields.nutrition = table;
  return fields;
}

export function parseLabelReading(answer) {
  const text = String(answer || "");
  // Older answers (and the tests) are JSON; the label question now asks for tagged lines.
  const fields = /^\s*(```(json)?\s*)?\{/.test(text) ? looseLabelJson(text) : taggedFields(text);
  if (!fields || typeof fields !== "object") return null;
  // Big words past the third line are kept, at the top of the other words.
  const allMain = listValue(fields.main);
  const main = allMain.slice(0, 3);
  const facts = LABEL_FACTS
    .map(([key, name]) => [name, plainValue(fields[key]).slice(0, 160)])
    .filter(([, value]) => value && !EMPTY_VALUE.test(value))
    // A size is a number with its unit (500 g, 15.2W, 1入). A bare number may be
    // something else: both models once read the bread's unit price "48.0" as size "480".
    // A size is a number with a unit (500 g, 15.2W, 1入, 60錠): not a bare number, not a
    // model code ("ZC703"), not a count of bristles ("3000+ 柔絲").
    .filter(([name, value]) => name !== "Size" || SIZE_WITH_UNIT.test(value))
    // Only a heading with nothing after it ("有效日期：") says nothing.
    .filter(([, value]) => !/^[^:：]{1,12}[:：]\s*$/.test(value))
    // A brand is a word, not a stray mark ("i__" from a bread sticker).
    .filter(([name, value]) => name !== "Brand" || (value.match(/\p{L}/gu) || []).length >= 2);
  // A batch or lot number is not a date: on an Imodium strip Qwen put "BATCH NO: 5141101"
  // under Dates. It moves to the other words; a date beside it ("LOT CM14109 EXP 06 2026") stays.
  const movedOut = [];
  const datesIndex = facts.findIndex(([name]) => name === "Dates");
  if (datesIndex >= 0) {
    const kept = [];
    for (const piece of facts[datesIndex][1].split(/\s*;\s*/)) {
      const batch = piece.match(BATCH_NUMBER);
      const rest = batch ? piece.replace(BATCH_NUMBER, " ").replace(/\s+/g, " ").trim() : piece;
      if (batch) movedOut.push(batch[0].trim());
      // What is left beside a batch number is kept only if it has a number in it;
      // a line with no batch number stays as it is ("有效日期：標示於瓶身").
      if (!batch || /\d/.test(rest)) kept.push(rest);
    }
    facts[datesIndex] = ["Dates", kept.join("; ")];
  }
  // The model says part of a date is hidden, yet wrote a whole date: on a torn Voltaren
  // strip it wrote "EXP 01/2025" when the month's first digit was under the foil.
  // The date is taken out and the reader is asked to check it.
  const unclearText = plainValue(fields.unclear);
  // Only when one sentence says the date itself is hidden ("the full expiry dates are hidden"),
  // not something near it ("I cannot read the small numbers under the date" kept a right
  // yogurt date), and only a value that holds a date (not "保存期限：15個月").
  const hiddenDate = datesIndex >= 0 && (DATE_LIKE.test(facts[datesIndex][1]) || /\b(?:19|20)\d\d\b/.test(facts[datesIndex][1]))
    && unclearText.split(/(?<=[.!?。])\s*/).some((sentence) => DATE_THEN_HIDDEN.test(sentence)
      // Only the made-on date is unreadable, and an expiry date was read: the expiry stays.
      && !(MADE_ON.test(sentence) && !EXPIRY_TOPIC.test(sentence) && EXPIRY_TOPIC.test(facts[datesIndex][1])));
  if (datesIndex >= 0 && (hiddenDate || !facts[datesIndex][1])) facts.splice(datesIndex, 1);
  // Allergens is only an allergen statement. Qwen also put "乳飲品" (milk drink) and a
  // whole ingredient list there; those move to the other words.
  const notAllergens = facts.filter(([name, value]) => name === "Allergens" && !ALLERGEN_LINE.test(value));
  notAllergens.push(...movedOut.map((line) => ["Batch", line]));
  // A size is not a nutrient amount ("每杯 蛋白質 27g" is protein per cup): to the other words.
  notAllergens.push(...facts.filter(([name, value]) => name === "Size" && NUTRIENT_WORD.test(value)));
  const reading = {
    item: plainValue(fields.item).slice(0, 40),
    main,
    facts: facts.filter((fact) => !notAllergens.includes(fact)),
    unclear: [
      hiddenDate ? "Part of the date is hidden, so it is not shown. Check the date yourself." : "",
      EMPTY_VALUE.test(unclearText) ? "" : unclearText.slice(0, 240),
    ].filter(Boolean).join(" "),
    other: [...allMain.slice(3), ...notAllergens.map(([, value]) => value), ...listValue(fields.other)].slice(0, 40),
  };
  const nutrition = parseNutrition(fields.nutrition);
  if (nutrition) reading.nutrition = nutrition;
  // The text is sideways or upside down: the app turns the photo and reads again.
  const turn = Number(String(fields.turn || "").match(/\d+/)?.[0]);
  if ([90, 180, 270].includes(turn)) reading.turn = turn;
  return reading.main.length || reading.facts.length || reading.other.length || nutrition ? reading : null;
}

// Dates, doses and sizes are checked by a second model: the same yogurt photo read as
// 2026.12.16 once and 2025.12.16 the next time. One that the checker did not
// read with the same digits is taken out and the reader is asked to check it.
// The checker is a second Qwen read with its own question: on 6 generated labels
// Llama 4 shifted nutrition rows on tilted photos and doubted 41 of 94 right
// numbers; a second Qwen read confirmed all 94 and confirmed nothing wrong.
const CHECK_MODEL = "@cf/qwen/qwen3.8-27b";
const CHECK_QUESTION = "Copy every line of readable text on the main product in this photo, exactly "
  + "as printed (do not translate), one printed line per line of your answer, in reading order. For a "
  + "table row, put its name and values on one line, separated by |. Ignore shelf price tags. Leave out "
  + "anything not fully readable. Answer with the copied lines only.";
const CHECK_GRACE_MS = 35000;
// The tie-breaker: only the numbers, worded differently again.
const TIE_BREAK_QUESTION = "Look closely at the main product in this photo and write down, exactly as "
  + "printed, every date, every dose or direction of use, every size or weight, and every row of the "
  + "nutrition table with all of its numbers (name and values on one line, separated by |). Ignore shelf "
  + "price tags. Leave out anything not fully readable. Answer with those lines only.";
// When the main read's one date is not in the other reads, but those two agree on one
// date of the same shape, theirs is used: 2 of 3 reads. (A pork sticker's 2026.12.05 was
// read as 2024.12.05 by the main read and as 2026.12.05 by the other two.)
const DATE_TOKEN = /\d{1,4}[.\/-]\d{1,2}(?:[.\/-]\d{1,4})?/g;
export function majorityDate(reading, checkAnswer, tieAnswer) {
  const dates = reading?.facts.find(([name]) => name === "Dates");
  if (!dates) return reading;
  const own = tightNumbers(dates[1]).match(DATE_TOKEN) || [];
  if (own.length !== 1) return reading;
  const tokens = (text) => new Map((tightNumbers(text).match(DATE_TOKEN) || []).map((token) => [numberKey(token), token]));
  const checked = tokens(checkAnswer);
  const tied = tokens(tieAnswer);
  if (checked.has(numberKey(own[0]))) return reading;
  const shape = (token) => numberKey(token).split(".").map((part) => part.length).join("-");
  const agreed = [...checked.keys()].filter((key) => tied.has(key) && shape(key) === shape(own[0]));
  if (agreed.length !== 1) return reading;
  const fixed = tightNumbers(dates[1]).replace(own[0], checked.get(agreed[0]));
  return { ...reading, facts: reading.facts.map((fact) => (fact === dates ? ["Dates", fixed] : fact)) };
}

// A date, dose or size left out, or a nutrition number shown as ?, after the check.
export const heldBack = (reading) => Boolean(reading)
  && /could not read (the date|the size|how much|a nutrition)|nutrition table could not be read for sure/.test(reading.unclear || "");

// Read a page online. Two differently worded questions, so the reads are less alike.
const PAGE_QUESTION = "Copy all the text on this page exactly as printed, in its original language and "
  + "script (do not translate; keep Traditional or Simplified Chinese as printed). Leave out pinyin and "
  + "zhuyin (注音) pronunciation printed above or beside the characters. Keep the reading order, one "
  + "printed line per line, and an empty line between paragraphs. Copy each character exactly as its "
  + "strokes appear, even if it is rare or looks unusual: never replace it with a more common character "
  + "that looks similar, and never correct the text. Never guess or complete a word: leave out anything "
  + "cut off, blurred or hidden. Answer with the text only.";
const PAGE_CHECK_QUESTION = "Transcribe the printed text in this photo, line by line, exactly as it "
  + "appears (same language and characters, no translation, no pinyin or zhuyin). Look at the strokes of "
  + "every character: write the character that is printed, even an uncommon one, not a common one that "
  + "resembles it, and do not fix anything. Leave out anything you cannot read with certainty. Output "
  + "only the transcribed text.";

// The page as lines: words the second read did not read the same way are wrapped
// in ⟦ ⟧ (the app lists them to check), and a line stuck in a loop is left out.
export function checkPage(answer, checkAnswer) {
  const lines = String(answer || "").replace(/^```\w*\n?|```$/g, "").split(/\r?\n/).map((line) => line.trimEnd());
  const kept = lines.filter((line) => !loopingLine(line));
  const notes = [];
  if (kept.length < lines.length) notes.push("Some text could not be read reliably: check the page yourself.");
  const checkLines = String(checkAnswer || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!checkLines.length) {
    notes.push("The words could not be double-checked this time. Read it again to check them.");
    return { lines: kept, unsure: [], checked: false, note: notes.join(" ") };
  }
  const corpus = checkLines.map(comparable).join("");
  const numbers = numberParts(new Set(checkLines.flatMap((line) => (tightNumbers(line).match(NUMBER) || []).map(numberKey))));
  const marked = kept.map((line) => markUnchecked(line, corpus, numbers).text);
  const unsure = [...new Set(marked.flatMap((line) => (line.match(/⟦[^⟧]*⟧/g) || []).map((word) => word.slice(1, -1))))];
  if (unsure.length) notes.push("The listed words could not be double-checked: check them on the page.");
  return { lines: marked, unsure, checked: true, note: notes.join(" ") };
}
// Some reads wait 20-80 s in Cloudflare's queue before they start (one 92-token
// check took 28 s; it normally takes 3). A read that has not answered after 10 s
// (a long label normally takes 8-12 s) is sent again and the first answer wins.
// Costs more only when it happens (about US$0.002 each time).
const HEDGE_AFTER_MS = 10000;

export function hedged(call, afterMs = HEDGE_AFTER_MS) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let running = 0;
    let lastError;
    const attempt = () => {
      running += 1;
      call().then((value) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(value);
        }
      }, (error) => {
        running -= 1;
        lastError = error;
        if (!settled && running === 0) {
          settled = true;
          clearTimeout(timer);
          reject(lastError);
        }
      });
    };
    const timer = setTimeout(() => { if (!settled) attempt(); }, afterMs);
    attempt();
  });
}
// Looks like a date: 2026.11.23, 7.07.15, 12/2035, 2026-12-16.
const DATE_LIKE = /\d{1,4}[.\/-]\d{1,2}[.\/-]\d{1,4}|\b\d{1,2}[\/-]\d{4}\b/;
const CHECKED_FACTS = { Dates: "the date", Dose: "how much to take or use", Size: "the size" };
const digitsOf = (text) => String(text).replace(/\D/g, "");
// A number to compare, keeping its decimal point: "48.0" is not "480" (both
// models once read a bread sticker's 48.0 as size 480g, and dropping the point
// let that pass), but 2026/12/16 and 2026.12.16 are the same date.
const numberKey = (number) => String(number).replace(/[\/\-:]/g, ".");
// For dotted lines only: the parts of each number the checker read also count
// ("2026 -12- 25" on the label is shown as 2026, 12, 25, which the checker read as one).
const numberParts = (numbers) => new Set([...numbers].flatMap((number) => [number, ...number.split(".")]));
// "2026 -12- 25" and "2026-12-25" are one date: no spaces around - . / : between digits.
const tightNumbers = (text) => String(text).replace(/(\d)\s*([.\/\-:])\s*(?=\d)/g, "$1$2");
// One number as printed, with its dots, slashes or dashes: 2026.11.23, 12-2035, 15.2.
const NUMBER = /\d+(?:[.\/\-:]\d+)*/g;
const squashed = (text) => String(text).toLowerCase().replace(/\s+/g, "");

// The checker's answer as lines. JSON answers (older checks, tests) become lines too.
function checkLines(checkAnswer) {
  const text = String(checkAnswer || "");
  if (/^\s*(```(json)?\s*)?\{/.test(text)) {
    const fields = looseLabelJson(text) || {};
    return {
      fullText: Array.isArray(fields.text),
      lines: [
        ...listValue(fields.text), ...listValue(fields.dates), ...listValue(fields.dose), ...listValue(fields.size),
        ...(Array.isArray(fields.nutrition) ? fields.nutrition : []).filter(Array.isArray)
          .map((row) => row.map(plainValue).join(" | ")),
      ],
    };
  }
  const lines = text.split(/\r?\n/).map((line) => line.replace(/^[\s*•-]+/, "").trim()).filter(Boolean);
  return { fullText: lines.length > 0, lines };
}

// Marks with ⟦ ⟧ the words the checker did not read the same way. A Chinese,
// Japanese or Korean character counts as read when it and a neighbour appear
// together in the checker's text; other words and numbers must appear whole.
const CJK_RUN = /^[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]+$/u;
// A Latin word stops where Chinese starts: "億光LED照明" is 億光 + LED + 照明. (Treating
// "LED照明" as one Chinese run marked every Latin letter next to Chinese as unsure.)
const CHECK_UNIT = /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]+|\d+(?:[.\/\-:]\d+)*|(?:(?![\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}])[\p{L}\p{N}])(?:(?![\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}])[\p{L}\p{N}'’])*/gu;
// Text made comparable: full-width letters (ＬＥＤ) as normal ones, any case, no spaces.
export const comparable = (text) => String(text).normalize("NFKC").toLowerCase().replace(/\s+/g, "").replace(/’/g, "'");

export function markUnchecked(text, corpus, numbers) {
  let marked = "";
  let cursor = 0;
  let count = 0;
  for (const match of String(text).matchAll(CHECK_UNIT)) {
    const unit = match[0];
    marked += text.slice(cursor, match.index);
    cursor = match.index + unit.length;
    if (CJK_RUN.test(unit)) {
      // Compared in normalised form, shown as printed.
      const keys = [...comparable(unit)];
      const chars = keys.length === [...unit].length ? [...unit] : keys;
      const ok = keys.map((char, index) => (keys.length === 1 ? corpus.includes(char)
        : (index > 0 && corpus.includes(keys[index - 1] + char))
          || (index < keys.length - 1 && corpus.includes(char + keys[index + 1]))));
      chars.forEach((char, index) => {
        if (!ok[index] && (index === 0 || ok[index - 1])) marked += "⟦";
        marked += char;
        if (!ok[index] && (index === chars.length - 1 || ok[index + 1])) marked += "⟧";
      });
      count += ok.filter((value) => !value).length;
    } else {
      // A number as printed (2027.03.18) must be one the checker read; a word must appear in its text.
      const ok = /^\p{No}+$/u.test(unit) // a footnote mark such as ² is not a word
        || (/^\d[\d.\/:-]*$/.test(unit) ? numbers.has(numberKey(unit)) : corpus.includes(comparable(unit)));
      marked += ok ? unit : `⟦${unit}⟧`;
      if (!ok) count += 1;
    }
  }
  return { text: marked + text.slice(cursor), count };
}

// The "text" part answers with plain lines: they become the other words.
export function textOnlyReading(answer) {
  const other = String(answer || "").split(/\r?\n/)
    .map((line) => line.replace(/^[\s*•-]+/, "").replace(/^TEXT\s*[:：]\s*/, "").trim())
    .filter((line) => line && !EMPTY_VALUE.test(line))
    .slice(0, 60);
  return { item: "", main: [], facts: [], unclear: "", other };
}

// A line stuck in a loop: the same 40 characters twice (both reads once repeated
// "調味劑(水解大豆蛋白)、調味劑(水解乳清蛋白)…" on a sideways Heinz bottle). Shorter
// repeats are normal: a fish-oil dose repeats "每次一顆，隨餐食用，或依專業人員建議食用"
// for adults and children, and cheese ingredient lists repeat "(牛奶、食鹽、乳酸菌…)".
export function loopingLine(text) {
  const plain = String(text).replace(/[⟦⟧]/g, "");
  const seen = new Set();
  for (let index = 0; index + 40 <= plain.length; index += 1) {
    const piece = plain.slice(index, index + 40);
    if (seen.has(piece)) return true;
    seen.add(piece);
  }
  return false;
}

// More than 40% of the line was not read the same way by the second read.
export function mostlyUnsure(marked) {
  const letters = String(marked).replace(/[⟦⟧\s]/g, "").length;
  const unsure = (String(marked).match(/⟦[^⟧]*⟧/g) || []).join("").replace(/[⟦⟧\s]/g, "").length;
  return letters > 12 && unsure / letters > 0.4;
}

export function checkLabelReading(reading, checkAnswer) {
  if (!reading) return reading;
  const { lines, fullText } = checkLines(checkAnswer);
  // Every number the checker read, as printed with its dots or dashes.
  const seenNumbers = new Set(lines.flatMap((line) => (tightNumbers(line).match(NUMBER) || []).map(numberKey)));
  const confirmed = (value) => {
    // Each number in it ("2026.11.23", "500 g") must be one the checker read too.
    // Numbers are checked one by one: a fact can hold two dates.
    const numbers = tightNumbers(value).match(NUMBER) || [];
    if (numbers.length) return numbers.every((number) => seenNumbers.has(numberKey(number)));
    return lines.some((line) => squashed(line).includes(squashed(value)));
  };
  // A size with no number in it ("large") has nothing to misread.
  const doubtful = reading.facts.filter(([name, value]) =>
    CHECKED_FACTS[name] && (name !== "Size" || digitsOf(value)) && !confirmed(value));
  // A date in the other words needs the same check: a cut-off "7.07.15" once
  // landed there and could be taken for a whole date.
  let other = reading.other.filter((piece) => !DATE_LIKE.test(piece) || confirmed(piece.match(DATE_LIKE)[0]));
  const notes = [];
  if (doubtful.length) {
    notes.push(`I could not read ${doubtful.map(([name]) => CHECKED_FACTS[name]).join(" or ")} for sure. Check it yourself.`);
  }
  const nutrition = checkNutrition(reading.nutrition, lines);
  // Not one number confirmed: the table may not be there at all (Qwen once
  // invented one for the front of a yogurt tub), so leave it out.
  const noTable = nutrition && !nutrition.confirmed;
  if (noTable) notes.push("I could not read a nutrition table in this photo.");
  else if (nutrition?.doubted) notes.push("Some numbers in the nutrition table could not be read for sure: they show ?.");

  let main = reading.main;
  let unchecked = [];
  let facts = reading.facts.filter((fact) => !doubtful.includes(fact));
  let table = noTable ? null : nutrition?.table;
  // Words: only when the checker copied the whole label (not just numbers).
  if (fullText) {
    // Joined without breaks: the checker often breaks a line inside a word ("未開" / "封後").
    const corpus = lines.map(comparable).join("");
    let unsureWords = 0;
    const mark = (text) => {
      const result = markUnchecked(text, corpus, numberParts(seenNumbers));
      unsureWords += result.count;
      return result.text;
    };
    main = main.map(mark);
    facts = facts.map(([name, value]) => [name, mark(value)]);
    other = other.map(mark);
    if (table) {
      table = {
        ...table,
        title: mark(table.title),
        serving: table.serving.map(mark),
        rows: table.rows.map(([name, ...cells]) => [mark(name), ...cells]),
      };
    }
    // A line that is mostly unconfirmed, or that repeats itself, is left out: on a
    // sideways Heinz bottle both reads got stuck in a loop and invented a long list.
    // A looping line is invented text: left out. A mostly unconfirmed line may just be
    // small print the second read skipped: kept, but apart, as "Not double-checked",
    // and never as an Important fact.
    const looped = [...other, ...facts.map(([, value]) => value)].filter(loopingLine).length;
    other = other.filter((line) => !loopingLine(line));
    facts = facts.filter(([, value]) => !loopingLine(value));
    unchecked = [
      ...facts.filter(([, value]) => mostlyUnsure(value)).map(([name, value]) => `${name}: ${value}`),
      ...other.filter(mostlyUnsure),
    ].map((line) => line.replace(/[⟦⟧]/g, ""));
    facts = facts.filter(([, value]) => !mostlyUnsure(value));
    other = other.filter((line) => !mostlyUnsure(line));
    if (looped) notes.push("Some text could not be read reliably: check the label yourself.");
    if (unsureWords && JSON.stringify([main, facts, other, table]).includes("⟦")) {
      notes.push("Words with a dotted line could not be double-checked: check them yourself.");
    }
  }
  if (table) {
    const sums = checkNutritionSums(table);
    table = sums.table;
    notes.push(...sums.notes);
  }
  // A batch or lot code is always dotted: pressed into foil, both reads can misread it
  // the same way (an Imodium strip's 2LV1101 was read as 5141101 twice).
  const doubtBatch = (line) => String(line).replace(new RegExp(BATCH_NUMBER.source, "gi"), (match, lead, code) => `${lead}⟦${code}⟧`);
  const batchOther = other.map(doubtBatch);
  if (batchOther.some((line, index) => line !== other[index])) {
    other = batchOther;
    if (!notes.some((note) => note.startsWith("Words with a dotted line"))) {
      notes.push("Words with a dotted line could not be double-checked: check them yourself.");
    }
  }
  if (!notes.length && other.length === reading.other.length && !fullText) return reading;
  const checkedReading = {
    ...reading,
    main,
    other,
    ...(unchecked.length ? { uncheckedLines: unchecked } : {}),
    facts,
    unclear: [...notes, reading.unclear].filter(Boolean).join(" "),
  };
  if (table) checkedReading.nutrition = table;
  else delete checkedReading.nutrition;
  return checkedReading;
}

// The table must add up: per serving x 100 / serving size is about the per-100 g
// (or ml) value. Two reads can share a mistake; the sum catches it. Real cases from
// the Carrefour photos: a glare-covered "每一份量 10公克" read as 30公克 by both reads
// (every row then fails), and sodium "46.5" read as 465 by both (that row fails).
const SERVING = /([\d.]+)\s*(公克|克|毫升|g|ml)(?![a-z])/i;
const AMOUNT = /^\s*([\d.]+)\s*([^\d\s].*)?$/;

function decimalsOf(text) {
  return (String(text).split(".")[1] || "").length;
}

export function checkNutritionSums(table) {
  const plain = (text) => String(text || "").replace(/[⟦⟧]/g, "");
  const servingIndex = table.serving.findIndex((line) => /份量|serving size/i.test(plain(line)) && SERVING.test(plain(line)));
  const size = servingIndex >= 0 ? Number(plain(table.serving[servingIndex]).match(SERVING)[1]) : NaN;
  const values = Math.max(0, ...table.rows.map((row) => row.length - 1));
  // Only the value headings count; Qwen sometimes puts the serving lines among the columns.
  const columns = table.columns.filter((name) => /每份|100|serving|%|百分比|每日|daily/i.test(name) && !/份量|包裝|size|per container/i.test(name));
  const per100 = columns.findIndex((name) => /100/.test(name));
  const perServing = columns.findIndex((name) => /每份|serving/i.test(name) && !/100|%|百分比/.test(name));
  if (!(size > 0) || per100 < 0 || perServing < 0 || columns.length !== values) return { table, notes: [] };
  let checked = 0;
  const bad = new Set();
  table.rows.forEach((row, index) => {
    const one = plain(row[1 + perServing]).match(AMOUNT);
    const hundred = plain(row[1 + per100]).match(AMOUNT);
    if (!one || !hundred || (one[2] || "").replace(/\s/g, "") !== (hundred[2] || "").replace(/\s/g, "")) return;
    const expected = (Number(one[1]) * 100) / size;
    const actual = Number(hundred[1]);
    // Labels round, and are often 5-10% off themselves (Heinz ketchup: 6.7 大卡 per 17 g
    // but 42 per 100 g). A misread is far bigger (x3, x10), so allow the rounding plus 15%.
    const allowed = (0.5 * 10 ** -decimalsOf(one[1]) * 100) / size + 0.5 * 10 ** -decimalsOf(hundred[1])
      + 0.15 * Math.max(actual, expected);
    checked += 1;
    if (Math.abs(expected - actual) > allowed) bad.add(index);
  });
  if (!bad.size) return { table, notes: [] };
  // Most rows wrong: the serving size is what was misread.
  if (checked >= 3 && bad.size >= Math.ceil(checked * 0.6)) {
    const serving = table.serving.map((line, index) => (index !== servingIndex || /⟦[^⟧]*\d/.test(line) ? line
      : line.replace(/(\d[\d.]*)(\s*(?:公克|克|毫升|g|ml))/i, "⟦$1⟧$2")));
    return { table: { ...table, serving }, notes: ["The serving size does not match the table: check it yourself."] };
  }
  const rows = table.rows.map((row, index) => (bad.has(index)
    ? [row[0], ...row.slice(1).map((cell, cellIndex) => (cellIndex === perServing || cellIndex === per100 ? "?" : cell))]
    : row));
  return { table: { ...table, rows }, notes: ["Some numbers in the nutrition table do not add up: they show ?."] };
}

// Each number in the table must be on the checker's line for the row of the same
// name; a number it did not read there (or read in another row) becomes "?".
function checkNutrition(table, lines) {
  if (!table) return null;
  const theirs = lines.map((line) => {
    const name = line.includes("|") ? line.split("|")[0] : line.replace(/[\d.\/,%-].*$/, "");
    return { name: squashed(name).replace(/[:：]$/, ""), numbers: (line.match(NUMBER) || []).map(numberKey) };
  }).filter((row) => row.name && row.numbers.length);
  let doubted = 0;
  let confirmed = 0;
  const rows = table.rows.map((row) => {
    const name = squashed(row[0]);
    // Same name first: "飽和脂肪" (saturated fat) also contains "脂肪" (fat).
    const match = theirs.find((other) => other.name === name)
      || theirs.find((other) => other.name.includes(name) || name.includes(other.name));
    return [row[0], ...row.slice(1).map((cell) => {
      const numbers = (cell.match(NUMBER) || []).map(numberKey);
      if (cell === "?") {
        doubted += 1;
        return cell;
      }
      if (!numbers.length) return cell;
      if (numbers.every((number) => match?.numbers.includes(number))) {
        confirmed += 1;
        return cell;
      }
      doubted += 1;
      return "?";
    })];
  });
  return { table: { ...table, rows }, doubted, confirmed };
}
// Answers that describe the instructions or say "no text" instead of quoting text.
const NOT_LABEL_TEXT = /^(none|no( readable| visible)? text|n\/a|empty|unknown)$|traditional chinese|chinese characters|label text|visible text|exact text|original language/i;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const HUMAN_LABELS = new Set(["person", "people", "human", "hand", "arm", "finger"]);
// Names the description is matched against: the on-device detector's list
// (built from vocabulary.txt) plus a few everyday synonyms.
const OBJECT_LABELS = [
  ...VOCABULARY.filter((name) => !HUMAN_LABELS.has(name)),
  "mouse", "phone", "mobile phone", "cellphone", "remote", "shoes", "eyeglasses",
  "chips", "crisps", // else "potato chips" is named "potato"
  "cat food", "dog food", // else "cat food" is named "cat"
  "rice ball", // else "rice ball" is named "ball"
  "milk",
  "strawberry milk", "banana milk", "chocolate milk", "soy milk", "milk tea", // else just "milk"
];
// Words that also describe other things ("bright orange object", "milk chocolate",
// "apple juice", "strawberry jam"): they name the object only when nothing follows them.
const ONLY_AT_END = new Set([
  "orange", "peach", "lemon", "milk",
  "apple", "banana", "mango", "pear", "pineapple", "strawberry", "watermelon", "tomato",
]);
const LABEL_ALIASES = new Map([
  ["computer mouse", "mouse"],
  ["mobile phone", "cell phone"],
  ["cellphone", "cell phone"],
  ["eyeglasses", "glasses"],
]);
// How descriptions open before the name: "This is a", "The main object is a pair of".
const OPENING = /^(?:(?:the\s+)?main\s+objects?(?:\s+in\s+(?:this|the)\s+(?:photo|image|picture))?\s+(?:is|are)|this\s+is|these\s+are|it\s+is|it's|here\s+is|there\s+is|i\s+see|(?:the\s+|this\s+)?(?:photo|image|picture)\s+shows)\s+/i;
// Packaging, containers and amounts before the object: "a plastic bag of tomatoes" is tomatoes,
// "a squeeze tube of honey" is honey, "two pieces of raw meat" is raw meat.
const PACKAGING = /^(?:[a-z-]+\s+){0,2}?(?:pair|set|bag|package|pack|packet|box|carton|stack|container|tray|bunch|bundle|piece|slice|tube|jar|bottle|(?<!(?:trash|garbage|rubbish|waste|watering)\s)can|tin|tub|pouch|sachet|jug|pitcher|cup|mug|glass|bowl|plate|dish|pot|basket|bucket|crate|case|roll|bar|stick|sheet|block|loaf|loaves|cluster|pile|handful|scoop|serving|portion)(?:e?s)?\s+(?:of|containing|filled\s+with|full\s+of)\s+(?:(?:a|the|some)\s+)?/i;
// Packaging that is also on the list: it loses to the product named with it ("toothpaste boxes").
const PACKAGING_NAMES = new Set(["box", "bag", "plastic bag"]);

function jsonResponse(payload, status = 200) {
  return Response.json(payload, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function readImage(request) {
  const declaredLength = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_IMAGE_BYTES) {
    return null;
  }
  if (!request.body) {
    return new Uint8Array();
  }

  const reader = request.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_IMAGE_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  const image = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    image.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return image;
}

// The known name inside a short phrase. In English the noun comes last
// ("frosted glass mug" is a mug), so the name that ends latest wins, and the
// longer one breaks a tie ("water bottle" over "bottle"). Plurals count
// ("tomatoes", "batteries"), and packaging loses to any other name.
function knownNameIn(phrase) {
  let best = null;
  for (const name of OBJECT_LABELS) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = /y$/.test(name) ? `${escaped.slice(0, -1)}(?:y|ies)` : `${escaped}(?:e?s)?`;
    for (const match of phrase.matchAll(new RegExp(`(?<![a-z-])${pattern}(?![a-z-])`, "gi"))) {
      const end = match.index + match[0].length;
      if (ONLY_AT_END.has(name) && phrase.slice(end).trim()) continue;
      const packaging = PACKAGING_NAMES.has(name);
      if (
        !best
        || (best.packaging && !packaging)
        || (best.packaging === packaging
          && (end > best.end || (end === best.end && name.length > best.name.length)))
      ) {
        best = { end, name, packaging };
      }
    }
  }
  return best && (LABEL_ALIASES.get(best.name) || best.name);
}

export function normalizeLabel(answer) {
  // "This is a pair of silver-framed eyeglasses. The lenses…" → "silver-framed eyeglasses"
  const phrase = answer
    .split(/\r?\n/, 1)[0]
    .replace(/^\s*(?:object|item|answer)\s*[:=-]\s*/i, "")
    .replace(/^[\s"'`]+|[\s"'`]+$/g, "")
    .replace(OPENING, "")
    // "A hand holding a red apple" is about the apple.
    .replace(/^(?:(?:a|an|the)\s+)?(?:person'?s\s+)?hand\s+(?:is\s+)?holding\s+/i, "")
    .replace(/^(?:a|an|the)\s+/i, "")
    .replace(PACKAGING, "")
    .replace(/[.!?].*$/, "")
    // A guess after the name stays in the description, not the name
    // ("yellow citrus fruit, likely a pomelo" → "yellow citrus fruit").
    .replace(/\s*[,;(]\s*(?:likely|probably|possibly|perhaps|maybe)\b.*$/i, "")
    // Keep the name, not what follows it ("bus parked on a street" → "bus").
    .replace(/\s+(?:parked|sitting|lying|standing|placed|resting|held|holding|containing|wrapped|made|being|that|which|with|on|in|at|of|for|from|next|near|is|are|used)\b.*$/i, "");
  const known = knownNameIn(phrase);
  if (known) return known;

  let label = phrase
    .replace(/[.,;:]+$/, "")
    .trim()
    .replace(/\s+/g, " ");
  // A long product name keeps its first part ("Whiskas Matured 1 Year Mackerel and Chicken Flavour").
  if (label.length > 48 && /^[\p{L}\p{N}\s'&-]+$/u.test(label)) label = label.replace(/\s*(?:,|;|\s-\s|\band\b).*$/i, "");
  if (
    !label
    || label.length > 48
    || /^(none|unknown|unclear|no object)$/i.test(label)
    || HUMAN_LABELS.has(label.toLowerCase())
  ) {
    return null;
  }
  return label;
}

// Workers AI usually returns plain data, but some models hand back a Response or
// a stream (server-sent events). Normalise all three to an object with `answer`.
export async function readAiResult(result) {
  let value = result;
  if (value && typeof value.json === "function" && typeof value.text === "function") {
    value = parseAiText(await value.text(), "response");
  } else if (value && typeof value.getReader === "function") {
    value = parseAiText(await new Response(value).text(), "stream");
  }
  // Moondream wraps its output as { result: { answer, … }, usage }, unlike its docs.
  if (value && typeof value.result === "object" && value.result !== null && !("answer" in value)) {
    value = value.usage ? { ...value.result, usage: value.usage } : value.result;
  }
  return value;
}

export function parseAiText(text, kind) {
  try {
    return JSON.parse(text);
  } catch {
    // Server-sent events: "data: {...}" lines, each with a piece of the answer.
    let answer = "";
    for (const line of text.split(/\r?\n/)) {
      const data = line.replace(/^data:\s*/, "").trim();
      if (!line.startsWith("data:") || !data || data === "[DONE]") continue;
      try {
        const piece = JSON.parse(data);
        answer += piece.answer ?? piece.response ?? piece.text ?? piece.caption ?? "";
      } catch {
        // Ignore lines that aren't JSON.
      }
    }
    return { answer, receivedAs: kind };
  }
}

// Chat-style vision models take the photo as part of a message, not an `image` field.
// extra: { thinking: false, detail: "high", json: true } (label reading tests).
async function askChatModel(env, model, imageUri, question, maxTokens, extra = {}) {
  const reasoning = model.includes("qwen") && extra.thinking !== false;
  const raw = await env.AI.run(model, {
    messages: [{
      role: "user",
      content: [
        { type: "text", text: question },
        { type: "image_url", image_url: extra.detail ? { url: imageUri, detail: extra.detail } : { url: imageUri } },
      ],
    }],
    temperature: 0.1,
    // A reasoning model spends tokens thinking first, so it needs more room.
    max_tokens: reasoning ? maxTokens + 1024 : maxTokens,
    ...(reasoning ? { reasoning_effort: "low" } : {}),
    ...(extra.thinking === false ? { chat_template_kwargs: { enable_thinking: false } } : {}),
    ...(extra.json ? { response_format: { type: "json_object" } } : {}),
  });
  const value = await readAiResult(raw);
  const answer = value?.response ?? value?.choices?.[0]?.message?.content ?? value?.answer ?? "";
  const text = typeof answer === "string" ? answer : JSON.stringify(answer);
  return { answer: text.replace(/<think>[\s\S]*?<\/think>/g, "").trim(), usage: value?.usage };
}

function imageDataUri(image, contentType) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < image.length; offset += chunkSize) {
    binary += String.fromCharCode(...image.subarray(offset, offset + chunkSize));
  }
  return `data:${contentType};base64,${btoa(binary)}`;
}

// The models sometimes say the same thing twice ("This is a food label. A food label.
// It is…"); the reader would hear it twice.
const sentenceCore = (sentence) => sentence.toLowerCase()
  .replace(/^(this is|it is|it's|the main object is)\s+/, "")
  .replace(/^(a|an|the)\s+/, "")
  .replace(/[^\p{L}\p{N}]+/gu, "");
export function dropRepeatedSentences(text) {
  const kept = [];
  // A sentence ends at . ! ? before a space, or right before a capital ("label.This").
  for (const sentence of text.split(/(?<=[.!?])\s+|(?<=\p{Ll}[.!?])(?=\p{Lu})/u)) {
    if (kept.length && sentenceCore(sentence) && sentenceCore(sentence) === sentenceCore(kept.at(-1))) continue;
    kept.push(sentence);
  }
  return kept.join(" ");
}

export function parseRecognition(answer) {
  let objectText = "";
  let visibleText = "";
  let product = "";
  let structuredResult;

  const jsonMatch = answer.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      structuredResult = JSON.parse(jsonMatch[0]);
    } catch {
      structuredResult = null;
    }
  }

  if (structuredResult && typeof structuredResult === "object") {
    objectText = typeof structuredResult.object === "string"
      ? structuredResult.object
      : "";
    visibleText = typeof structuredResult.visible_text === "string"
      ? structuredResult.visible_text
      : "";
    product = typeof structuredResult.product === "string"
      ? structuredResult.product
      : "";
  } else {
    objectText = answer.match(/^\s*(?:object|item)\s*[:=-]\s*(.+)$/im)?.[1] || "";
    visibleText = answer.match(/^\s*visible[_ ]text\s*[:=-]\s*(.+)$/im)?.[1] || "";
    product = answer.match(/^\s*product\s*[:=-]\s*(.+)$/im)?.[1] || "";
  }

  const label = normalizeLabel(objectText || answer);
  const normalizedVisibleText = visibleText
    .replace(/^\s*["'`]+|["'`]+\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return {
    label,
    recognizedText: NOT_LABEL_TEXT.test(normalizedVisibleText)
      ? ""
      : normalizedVisibleText.slice(0, 240),
    product: product
      .replace(/^\s*["'`]+|["'`]+\s*$/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120),
  };
}

// Every call spends Workers AI quota, so only ClearView may use this endpoint.
// Browsers always send Origin on POST: it must be this site, which blocks
// other websites from borrowing the API. Non-browser callers (the desktop
// app) must identify themselves. This stops casual misuse, not a determined
// attacker; the hourly usage alert (.github/workflows/usage-alert.yml) is the real backstop.
export const CLIENT_HEADER = "X-ClearView-Client";

export function isAllowedCaller(request) {
  const origin = request.headers.get("Origin");
  if (origin) {
    return origin === new URL(request.url).origin;
  }
  return Boolean(request.headers.get(CLIENT_HEADER));
}

// The second read, or an empty "late" one once CHECK_GRACE_MS has passed.
async function waitForCheck(checking) {
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve({ answer: "", late: true }), CHECK_GRACE_MS); });
  try {
    return await Promise.race([checking, late]);
  } finally {
    clearTimeout(timer);
  }
}

export async function onRequestPost({ request, env }) {
  if (!isAllowedCaller(request)) {
    return jsonResponse({ error: "This endpoint is only for the ClearView app." }, 403);
  }
  if (!env.AI || typeof env.AI.run !== "function") {
    return jsonResponse({
      error: "Object recognition is not configured yet. Add the Workers AI binding named AI to this Pages project.",
    }, 503);
  }

  const contentType = (request.headers.get("Content-Type") || "")
    .split(";", 1)[0]
    .trim()
    .toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
    return jsonResponse({ error: "Upload a JPEG, PNG, or WebP photo." }, 415);
  }

  let image;
  try {
    image = await readImage(request);
  } catch (error) {
    console.error("Could not read uploaded image", error);
    return jsonResponse({ error: "Could not read the uploaded photo." }, 400);
  }
  if (image === null) {
    return jsonResponse({ error: "Photo is too large. Choose an image under 4 MB." }, 413);
  }
  if (!image.length) {
    return jsonResponse({ error: "Choose a photo before starting the scan." }, 400);
  }

  try {
    const imageUri = imageDataUri(image, contentType);
    const options = new URL(request.url).searchParams;
    const testBranch = Boolean(env.CF_PAGES_BRANCH && env.CF_PAGES_BRANCH !== "main");
    const careful = options.get("careful") === "1";
    const testModel = careful ? CAREFUL_MODEL : testBranch ? TEST_MODELS[options.get("model")] : undefined;
    const ask = async (question, maxTokens) => {
      if (testModel) {
        // Test branches: ?think=off asks the model without its thinking step (much faster).
        return askChatModel(env, testModel, imageUri, question, maxTokens,
          testBranch && options.get("think") === "off" ? { thinking: false } : {});
      }
      const raw = await env.AI.run(VISION_MODEL, {
      task: "query",
      image: imageUri,
      question,
      reasoning: false,
      stream: false,
      temperature: 0.1,
      max_tokens: maxTokens,
      });
      return readAiResult(raw);
    };
    if (options.get("page") === "1") {
      // Read a page (online): two separate reads of the whole page; words they
      // disagree on are listed for the reader to check.
      const started = Date.now();
      const checking = hedged(() => askChatModel(env, CHECK_MODEL, imageUri, PAGE_CHECK_QUESTION, 3000, {
        detail: "high", thinking: false,
      })).catch((error) => {
        console.error("Page check failed", error);
        return { answer: "" };
      });
      const { answer = "", usage } = await hedged(() => askChatModel(env, LABEL_MODEL, imageUri, PAGE_QUESTION, 3000, {
        detail: "high", thinking: false,
      }));
      const check = await waitForCheck(checking);
      return jsonResponse({
        page: checkPage(answer, check.answer),
        ...(testBranch ? { answer, usage, checkAnswer: check.answer, checkUsage: check.usage, seconds: (Date.now() - started) / 1000 } : {}),
      });
    }
    if (options.get("label") === "1") {
      const model = (testBranch && TEST_MODELS[options.get("model")]) || LABEL_MODEL;
      // A failed or late check leaves every date, dose, size and nutrition number
      // unconfirmed, never trusted.
      const started = Date.now();
      const timing = {};
      const checkModel = (testBranch && TEST_MODELS[options.get("checker")]) || CHECK_MODEL;
      const part = options.get("part"); // "core", "text", or both at once (older app pages)
      const mainQuestion = part === "core" ? CORE_LABEL_QUESTION() : part === "text" ? TEXT_LABEL_QUESTION : FULL_LABEL_QUESTION;
      const checkQuestion = part === "core" ? CHECK_CORE_QUESTION : CHECK_QUESTION;
      const checking = hedged(() => askChatModel(env, checkModel, imageUri, checkQuestion, 2500, {
        detail: "high",
        thinking: false,
      })).then((result) => {
        timing.check = (Date.now() - started) / 1000;
        return result;
      }).catch((error) => {
        console.error("Label check failed", error);
        return { answer: "" };
      });
      // No thinking step, sharp image: on 15 photos as accurate as thinking
      // (106 vs 107 of 116 key words) and 4-10 s instead of 10-25 s.
      const { answer = "", usage } = await hedged(() => askChatModel(env, model, imageUri, mainQuestion, 2500, {
        thinking: testBranch && options.get("think") === "on" ? undefined : false,
        detail: (testBranch && options.get("detail")) || "high",
      }));
      timing.main = (Date.now() - started) / 1000;
      // The reader is waiting: give the check at most 35 more seconds (on a busy
      // evening 1 in 6 checks came back more than 20 s after the main read).
      const check = await waitForCheck(checking);
      const parsed = part === "text" ? textOnlyReading(answer) : parseLabelReading(answer);
      let reading = checkLabelReading(parsed, check.answer);
      // Something was held back because the two reads differed: a third, short read of
      // only the numbers decides. Shown when the main read agrees with either other read.
      let tieBreak = null;
      if (part !== "text" && check.answer && heldBack(reading)) {
        tieBreak = await hedged(() => askChatModel(env, CHECK_MODEL, imageUri, TIE_BREAK_QUESTION, 1500, {
          detail: "high", thinking: false,
        })).catch(() => null);
        if (tieBreak?.answer) {
          reading = checkLabelReading(majorityDate(parsed, check.answer, tieBreak.answer), `${check.answer}\n${tieBreak.answer}`);
        }
      }
      if (part === "text") {
        // Without a check, other words are not shown as if they were checked.
        const words = check.answer ? reading
          : { other: [], uncheckedLines: parsed.other, unclear: "" };
        return jsonResponse({
          words: { other: words.other, uncheckedLines: words.uncheckedLines || [], note: words.unclear || "" },
          ...(testBranch ? { answer, usage, checkAnswer: check.answer, checkUsage: check.usage, timing } : {}),
        });
      }
      // No check came back (too slow or failed): every number is hidden, and the
      // note says why, so the reader knows trying again can help.
      if (reading && !check.answer && reading.unclear !== parsed.unclear) {
        reading = {
          ...reading,
          unchecked: true,
          unclear: ["I could not double-check the numbers in time, so they are hidden. Try Read the label again.",
            parsed.unclear].filter(Boolean).join(" "),
        };
      }
      return jsonResponse({
        reading: reading || undefined,
        // Test branches also return the raw answers and cost, for evaluation/label-test.
        ...(testBranch ? { answer, usage, model, checkAnswer: check.answer, checkUsage: check.usage, checkLate: check.late, timing,
          tieBreak: tieBreak?.answer, tieBreakUsage: tieBreak?.usage } : {}),
      });
    }
    // Describe and read the label at the same time; a failed label read
    // doesn't block the description.
    const [objectResult, textResult] = await Promise.all([
      ask(DESCRIBE_QUESTION, 128),
      // The careful model is slow and costly, so it only names the object.
      careful ? null : ask(LABEL_QUESTION, 256).catch((error) => {
        console.error("Workers AI label reading failed; keeping object result", error);
        return null;
      }),
    ]);
    const objectAnswer = typeof objectResult?.answer === "string"
      ? objectResult.answer
      : "";
    const label = normalizeLabel(objectAnswer);
    const textAnswer = typeof textResult?.answer === "string"
      ? textResult.answer
      : "";

    const ocrResult = parseRecognition(textAnswer);
    const recognizedText = ocrResult.recognizedText;
    return jsonResponse({
      found: Boolean(label || recognizedText),
      label,
      description: dropRepeatedSentences(objectAnswer.trim().replace(/\s+/g, " ")).slice(0, 360) || undefined,
      recognizedText: recognizedText || undefined,
      product: recognizedText ? ocrResult.product || undefined : undefined,
      answer: label ? undefined : objectAnswer.slice(0, 120),
    });
  } catch (error) {
    console.error("Workers AI object recognition failed", error);
    // The free plan's daily allowance is used up (error 4006); it comes back at 00:00 UTC.
    if (/4006|daily free allocation/i.test(String(error?.message || error))) {
      return jsonResponse({
        error: "The online helper has used up today's free limit. It works again at 8:00 in the morning "
          + "(Taiwan time). Names found on the phone still work.",
      }, 429);
    }
    return jsonResponse({
      error: "Cloudflare could not identify this photo. Please try again.",
      // On test branches, say why, so a model comparison can be fixed.
      detail: env.CF_PAGES_BRANCH && env.CF_PAGES_BRANCH !== "main" ? String(error?.message || error).slice(0, 300) : undefined,
    }, 502);
  }
}
