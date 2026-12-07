// Tests for who may call /api/identify.  Run from phone-web/:  node --test
import assert from "node:assert/strict";
import test from "node:test";

import { CLIENT_HEADER, dropRepeatedSentences, isAllowedCaller, normalizeLabel, onRequestPost, checkLabelReading, checkNutritionSums, hedged, markUnchecked, parseLabelReading, parseRecognition, readAiResult } from "../functions/api/identify.js";

// Calls /api/identify with a fake Workers AI and returns the models it was asked to use.
async function modelsUsed(query, branch) {
  const used = [];
  const env = {
    CF_PAGES_BRANCH: branch,
    AI: {
      run: async (model) => {
        used.push(model);
        return model.includes("moondream") ? { answer: "A red apple." } : { response: "A red apple." };
      },
    },
  };
  const request = new Request(`https://graduation-6j1.pages.dev/api/identify${query}`, {
    method: "POST",
    headers: { "Content-Type": "image/jpeg", [CLIENT_HEADER]: "test" },
    body: new Uint8Array([1, 2, 3]),
  });
  const response = await onRequestPost({ request, env });
  assert.equal((await response.json()).label, "apple");
  return used;
}

test("normal scans use Moondream; 'Try again' (careful) uses only Qwen", async () => {
  assert.deepEqual(await modelsUsed("", "main"), ["@cf/moondream/moondream3.1-9B-A2B", "@cf/moondream/moondream3.1-9B-A2B"]);
  assert.deepEqual(await modelsUsed("?careful=1", "main"), ["@cf/qwen/qwen3.8-27b"]);
});

test("when today's free limit is used up, the reader is told when it comes back", async () => {
  const env = { CF_PAGES_BRANCH: "main", AI: { run: async () => { throw new Error("4006: you have used up your daily free allocation of 10,000 neurons"); } } };
  const request = new Request("https://graduation-6j1.pages.dev/api/identify", {
    method: "POST",
    headers: { "Content-Type": "image/jpeg", [CLIENT_HEADER]: "test" },
    body: new Uint8Array([1, 2, 3]),
  });
  const response = await onRequestPost({ request, env });
  assert.equal(response.status, 429);
  assert.match((await response.json()).error, /8:00/);
});

test("the model test switch works on test branches only, never on the main site", async () => {
  assert.deepEqual(await modelsUsed("?model=llama4", "main"), ["@cf/moondream/moondream3.1-9B-A2B", "@cf/moondream/moondream3.1-9B-A2B"]);
  assert.equal((await modelsUsed("?model=llama4", "model-test"))[0], "@cf/meta/llama-4-scout-17b-16e-instruct");
});

test("the object's name is taken from the start of the description", () => {
  assert.equal(normalizeLabel("A black computer mouse. It is used to move the pointer."), "mouse");
  assert.equal(normalizeLabel("The main object is a blue bus parked on a city street."), "bus");
  assert.equal(normalizeLabel("A stapler with a silver top."), "stapler");
  assert.equal(normalizeLabel("A ceramic teapot. It is used to make tea."), "teapot");
  assert.equal(normalizeLabel("unknown"), null);
});

// Real Moondream answers from the 2026-11-22 photo test that were named wrongly.
test("openings like 'This is a' and 'A pair of' are not taken as the name", () => {
  assert.equal(normalizeLabel("This is a stainless steel refrigerator. It has a silver handle."), "refrigerator");
  assert.equal(normalizeLabel("This is a dust-free eraser from Faber-Castell."), "eraser");
  assert.equal(normalizeLabel("A pair of silver-framed eyeglasses. The lenses are clear."), "glasses");
  assert.equal(normalizeLabel("The main object is a pair of scissors. They are black."), "scissors");
  assert.equal(normalizeLabel("The photo shows a large, round, yellow fruit."), "large, round, yellow fruit");
  assert.equal(normalizeLabel("A yellow citrus fruit, likely a pomelo. It has a large round shape."), "yellow citrus fruit");
  assert.equal(normalizeLabel("Two pieces of raw meat wrapped in plastic inside a refrigerator."), "raw meat");
  assert.equal(normalizeLabel("A slice of chocolate cake on a plate."), "cake");
  assert.equal(normalizeLabel("A bundle of carrots. They are bright orange and wrapped in clear plastic."), "carrot");
  assert.equal(normalizeLabel("This is a clear plastic egg carton containing two eggs."), "egg");
});

test("the object's own name wins over a colour, material, or a later sentence", () => {
  assert.equal(normalizeLabel("The main object is a frosted glass mug. It has a grid pattern."), "mug");
  assert.equal(normalizeLabel("A clear plastic water bottle with a light teal lid."), "water bottle");
  assert.equal(normalizeLabel("The main object is a tablet computer. It has a white stylus resting on top."), "tablet");
  assert.equal(normalizeLabel("A pink clothes hanger. It is pink and has a hook at the end."), "hanger");
  assert.equal(normalizeLabel("The orange chair is the main object in the photo."), "chair");
});

// Real Moondream answers from the 2026-11-24 supermarket test: the packaging was named, not the product.
test("a bag, package or box of something is named by what is inside", () => {
  assert.equal(normalizeLabel("A plastic bag of ripe yellow bananas. Visible features: yellow color."), "banana");
  assert.equal(normalizeLabel("The main object is a plastic bag of broccoli. A white label is visible."), "broccoli");
  assert.equal(normalizeLabel("A plastic bag of tomatoes. The bag is clear plastic."), "tomato");
  assert.equal(normalizeLabel("A plastic bag containing several round bread rolls."), "bread");
  assert.equal(normalizeLabel("This is a package of Pentel EnerGel X pens. The package contains two pens."), "pen");
  assert.equal(normalizeLabel("The main object is a pack of Energizer Max batteries."), "battery");
  assert.equal(normalizeLabel("This is a package of Colgate toothbrushes. The package is red."), "toothbrush");
  assert.equal(normalizeLabel("This is a stack of Colgate toothpaste boxes. The boxes are red."), "toothpaste");
  assert.equal(normalizeLabel("The main objects are containers of Greek yogurt. They are blue."), "yogurt");
  assert.equal(normalizeLabel("This is a bag of Lay's potato chips. The bag is brown."), "chips");
});

// A Whiskas packet was named "cat".
test("pet food is named as food, not as the animal", () => {
  assert.equal(normalizeLabel("A package of Whiskas cat food. The package is purple."), "cat food");
  assert.equal(normalizeLabel("A bag of dog food."), "dog food");
  assert.equal(normalizeLabel("A gray cat sitting on a sofa."), "cat");
});

// A FamilyMart onigiri was named "ball".
test("a rice ball is not a ball", () => {
  assert.equal(normalizeLabel("A packaged onigiri (rice ball). It is a triangular rice ball wrapped in seaweed."), "rice ball");
  assert.equal(normalizeLabel("A red ball on the grass."), "ball");
});

// A FamilyMart strawberry milk was named "milk".
test("flavoured milk keeps its flavour", () => {
  assert.equal(normalizeLabel("A red carton of strawberry milk. It has a straw."), "strawberry milk");
  assert.equal(normalizeLabel("A bottle of chocolate milk."), "chocolate milk");
  assert.equal(normalizeLabel("A cup of strawberry milk tea."), "milk tea");
  assert.equal(normalizeLabel("A glass of milk."), "milk");
});

// A FamilyMart cat food packet got no name: the product name was too long.
test("a long product name keeps its first part", () => {
  assert.equal(
    normalizeLabel("This is a packet of Whiskas Matured 1 Year Mackerel and Chicken Flavour. It is purple."),
    "Whiskas Matured 1 Year Mackerel",
  );
});

// A FamilyMart apple juice was named "apple".
test("a fruit followed by another word is a flavour, not the fruit", () => {
  assert.equal(normalizeLabel("This is a plastic bottle of apple juice. The bottle is clear."), "apple juice");
  assert.equal(normalizeLabel("A jar of strawberry jam."), "strawberry jam");
  assert.equal(normalizeLabel("A bottle of tomato sauce."), "tomato sauce");
  assert.equal(normalizeLabel("A red apple on a table."), "apple");
  assert.equal(normalizeLabel("A bunch of bananas."), "banana");
  assert.equal(normalizeLabel("A pineapple."), "pineapple");
});

// A honey tube was named "tube"; saved supermarket answers named "loaf" and "tub".
test("a tube, jar, bottle, can or loaf of something is named by what is inside", () => {
  assert.equal(normalizeLabel("A tube of honey with a yellow cap."), "honey");
  assert.equal(normalizeLabel("This is a glass jar of honey on a table."), "honey");
  assert.equal(normalizeLabel("Two bottles of soy sauce."), "soy sauce");
  assert.equal(normalizeLabel("A can of tuna."), "tuna");
  assert.equal(normalizeLabel("A cup of coffee on a desk."), "coffee");
  assert.equal(normalizeLabel("A roll of toilet paper."), "toilet paper");
  assert.equal(normalizeLabel("A loaf of white bread. It is wrapped in clear plastic."), "bread");
  assert.equal(normalizeLabel("A tub of Greek-style yogurt. It has a blue label."), "yogurt");
  // Not containers of something: the container itself is the object.
  assert.equal(normalizeLabel("A bottle."), "bottle");
  assert.equal(normalizeLabel("A clear plastic water bottle with a light teal lid."), "water bottle");
  assert.equal(normalizeLabel("A pair of glasses."), "glasses");
  assert.notEqual(normalizeLabel("A trash can full of paper."), "paper");
  assert.equal(normalizeLabel("A package of An Sung noodle soup."), "An Sung noodle soup");
});

test("'orange', 'milk' and the like only name the object when they end the phrase", () => {
  assert.equal(normalizeLabel("An orange held in a hand."), "orange");
  assert.equal(normalizeLabel("This is a carton of FreshDelight milk. It is white."), "milk");
  assert.notEqual(normalizeLabel("A bright orange, oblong object wrapped in clear plastic."), "orange");
  assert.notEqual(normalizeLabel("This is a box of Koko milk chocolate. The box is brown."), "milk");
});

test("'A hand holding' is skipped, so the name comes from what is held", () => {
  assert.equal(normalizeLabel("A hand holding a red apple."), "apple");
  assert.equal(normalizeLabel("A hand holding a round, yellowish-green fruit with visible stem."), "round, yellowish-green fruit");
});

test("objects not on the list keep the model's own words", () => {
  assert.equal(normalizeLabel("The main object is a ceiling light fixture. It has three bulbs."), "ceiling light fixture");
});

test("AI results are read whether they come as data, a Response, or a stream", async () => {
  const plain = { answer: "A computer mouse.", finish_reason: "stop" };
  assert.equal((await readAiResult(plain)).answer, "A computer mouse.");
  assert.equal((await readAiResult(new Response(JSON.stringify(plain)))).answer, "A computer mouse.");
  const events = 'data: {"answer":"A computer"}\n\ndata: {"answer":" mouse."}\n\ndata: [DONE]\n\n';
  assert.equal((await readAiResult(new Response(events).body)).answer, "A computer mouse.");
  // The shape Moondream actually returns on Cloudflare.
  const wrapped = { result: { answer: "A computer mouse.", finish_reason: "stop" }, usage: {} };
  assert.equal((await readAiResult(wrapped)).answer, "A computer mouse.");
});

const SITE = "https://graduation-6j1.pages.dev";

function request(headers) {
  return new Request(`${SITE}/api/identify`, { method: "POST", headers });
}

test("the ClearView website itself is allowed", () => {
  assert.equal(isAllowedCaller(request({ Origin: SITE })), true);
});

test("other websites are refused", () => {
  assert.equal(isAllowedCaller(request({ Origin: "https://example.com" })), false);
  assert.equal(
    isAllowedCaller(request({ Origin: "https://example.com", [CLIENT_HEADER]: "phone" })),
    false,
  );
});

test("the desktop app (no Origin, client header) is allowed", () => {
  assert.equal(isAllowedCaller(request({ [CLIENT_HEADER]: "desktop" })), true);
});

test("anonymous scripts (no Origin, no client header) are refused", () => {
  assert.equal(isAllowedCaller(request({})), false);
});

test("label reading ignores answers that echo the instructions instead of real text", () => {
  const read = (visible) => parseRecognition(JSON.stringify({ visible_text: visible, product: "mouse" }));
  assert.equal(read("Traditional Chinese characters").recognizedText, "");
  assert.equal(read("No visible text").recognizedText, "");
  assert.equal(read("").recognizedText, "");
  assert.equal(read("烏龍茶 無糖").recognizedText, "烏龍茶 無糖");
  assert.equal(read("cero emisiones").recognizedText, "cero emisiones");
});

// "Read the label": real answers from the 2026-12-03 label test (evaluation/label-test/answers.json).
test("a label reading keeps exact words, and says what could not be read", () => {
  const reading = parseLabelReading('{"item":"milk carton","main":["福樂","鈣多多"],"brand":"FreshDelight","type":"低脂牛乳","dates":"有效日期 2026 (rest of date obscured by cap)","unclear":"The full use-by date is partly hidden behind the white cap.","other":["Vit D","補鈣金字塔","乳飲品"]}');
  assert.deepEqual(reading.main, ["福樂", "鈣多多"]);
  // The date is partly hidden, so it is taken out (since 2026-12-05) and the reader is asked to check it.
  assert.deepEqual(reading.facts, [["Brand", "FreshDelight"], ["Type", "低脂牛乳"]]);
  assert.match(reading.unclear, /Part of the date is hidden.*hidden behind the white cap/);
  assert.deepEqual(reading.other, ["Vit D", "補鈣金字塔", "乳飲品"]);
});

test("slightly broken label JSON is still read field by field", () => {
  // Qwen listed "other" as "a","b" without brackets on the cereal photo.
  const reading = parseLabelReading('{"item":"breakfast cereal","main":["KOKO KRUNCH","可可脆片"],"brand":"雀巢 Nestlé","size":"NET WEIGHT 淨重 330 g","other":"Whole Grain* Guaranteed TM","無添加人工色素 No Artificial Colours","unclear":"The small footnote line is partly cut off."}');
  assert.deepEqual(reading.main, ["KOKO KRUNCH", "可可脆片"]);
  assert.deepEqual(reading.facts, [["Brand", "雀巢 Nestlé"], ["Size", "NET WEIGHT 淨重 330 g"]]);
  assert.deepEqual(reading.other, ["Whole Grain* Guaranteed TM", "無添加人工色素 No Artificial Colours"]);
  assert.match(reading.unclear, /cut off/);
});

test("'unclear' and empty placeholders are not shown as facts", () => {
  // Mistral filled fields it could not see with "unclear" or [] (in a ```json fence).
  const reading = parseLabelReading('```json\n{"item":"milk","main":["福樂 鈣多多"],"brand":"Fresh Delight","dose":"unclear","allergens":"","dates":[],"warnings":"none"}\n```');
  assert.deepEqual(reading.facts, [["Brand", "Fresh Delight"]]);
  assert.equal(parseLabelReading("I cannot read this photo."), null);
});

test("'Read the label' asks Qwen and returns the sorted reading only", async () => {
  const used = [];
  const env = {
    CF_PAGES_BRANCH: "main",
    AI: {
      run: async (model) => {
        used.push(model);
        return { response: model.includes("qwen") ? '{"item":"batteries","main":["Energizer MAX"],"dates":"12-2035"}' : '{"dates":["12-2035"],"dose":[]}' };
      },
    },
  };
  const request = new Request("https://graduation-6j1.pages.dev/api/identify?label=1", {
    method: "POST",
    headers: { "Content-Type": "image/jpeg", [CLIENT_HEADER]: "test" },
    body: new Uint8Array([1, 2, 3]),
  });
  const body = await (await onRequestPost({ request, env })).json();
  assert.deepEqual(used, ["@cf/qwen/qwen3.8-27b", "@cf/qwen/qwen3.8-27b"]);
  assert.deepEqual(body.reading.facts, [["Dates", "12-2035"]]);
  assert.equal(body.answer, undefined); // the raw answer is for test branches only
});

test("a date is shown only when the checking model read the same digits", () => {
  const reading = { item: "yogurt", main: ["希臘式優酪"], facts: [["Size", "500 g"], ["Dates", "2025.12.16"]], unclear: "", other: [] };
  // Real case: Qwen read 2025.12.16 once, but the tub says 2026.12.16.
  const doubted = checkLabelReading(reading, '{"dates":["2026.12.16"],"dose":[],"size":["500g"]}');
  assert.deepEqual(doubted.facts, [["Size", "500 g"]]);
  assert.match(doubted.unclear, /could not read the date for sure/);
  const agreed = checkLabelReading({ ...reading, facts: [["Dates", "2026.12.16"]] }, '{"dates":["2026/12/16"]}');
  assert.deepEqual(agreed.facts, [["Dates", "2026.12.16"]]);
  // A partial read or a failed check never confirms a date.
  assert.equal(checkLabelReading(reading, '{"dates":["12.16"]}').facts.length, 0);
  assert.equal(checkLabelReading(reading, "").facts.length, 0);
});

test("sizes with numbers are checked too", () => {
  const reading = { item: "light bulb", main: ["PHILIPS"], facts: [["Size", "15.2W"], ["Type", "球泡"]], unclear: "", other: [] };
  assert.deepEqual(checkLabelReading(reading, '{"dates":[],"size":["15.2W LED"]}').facts, reading.facts);
  const misread = checkLabelReading({ ...reading, facts: [["Size", "152W"]] }, '{"size":["15.2W"]}');
  // The decimal point counts: "152W" is not "15.2W".
  assert.equal(misread.facts.length, 0);
  assert.match(checkLabelReading(reading, '{"size":["12W"]}').unclear, /could not read the size for sure/);
});

test("two dates in one fact are checked one by one", () => {
  // Real bread sticker: both models read both dates, as one string and as two.
  const reading = { item: "bread", main: ["白吐司半條"], facts: [["Dates", "製造日期 2026.11.23 有效日期 2026.11.25"]], unclear: "", other: [] };
  assert.equal(checkLabelReading(reading, '{"dates":["2026.11.23","2026.11.25"]}').facts.length, 1);
  assert.equal(checkLabelReading(reading, '{"dates":["2026.11.23","2026.11.26"]}').facts.length, 0);
});

test("a size without a unit is not shown", () => {
  assert.deepEqual(parseLabelReading('{"item":"bread","main":["白吐司半條"],"size":"480"}').facts, []);
  assert.deepEqual(parseLabelReading('{"item":"bread","main":["白吐司半條"],"size":"1入"}').facts, [["Size", "1入"]]);
});

test("a nutrition table is read row by row, even from slightly broken JSON", () => {
  const answer = '{"item":"cookies","main":["奶油夾心餅乾"],"nutrition":{"title":"營養標示","serving":["每一份量 30公克","本包裝含 10份"],'
    + '"columns":["每份","每100公克"],"rows":[["熱量","152大卡","507大卡"],["鈉","95毫克","317毫克"],["","",""]]},'
    + '"other":"成分：小麥粉","過敏原資訊：本產品含有小麥"}';
  const reading = parseLabelReading(answer);
  assert.deepEqual(reading.nutrition.rows, [["熱量", "152大卡", "507大卡"], ["鈉", "95毫克", "317毫克"]]);
  assert.deepEqual(reading.nutrition.serving, ["每一份量 30公克", "本包裝含 10份"]);
  assert.deepEqual(reading.other, ["成分：小麥粉", "過敏原資訊：本產品含有小麥"]);
});

test("nutrition numbers the checker did not read in the same row show ?", () => {
  const reading = {
    item: "cookies", main: ["餅乾"], facts: [], unclear: "", other: [],
    nutrition: { title: "營養標示", serving: [], columns: ["每份", "每100公克"], rows: [["熱量", "152大卡", "507大卡"], ["糖", "8.4公克", "28.0公克"]] },
  };
  const checked = checkLabelReading(reading, '{"nutrition":[["熱量","152大卡","507大卡"],["糖","8.4公克","23.0公克"]]}');
  assert.deepEqual(checked.nutrition.rows, [["熱量", "152大卡", "507大卡"], ["糖", "8.4公克", "?"]]);
  assert.match(checked.unclear, /nutrition table.*\?/);
  // A number found only in another row is not a confirmation.
  // Not one number confirmed: the whole table is left out (it may be invented).
  const swapped = checkLabelReading(reading, '{"nutrition":[["熱量","8.4公克"],["糖","152大卡","507大卡"]]}');
  assert.equal(swapped.nutrition, undefined);
  assert.match(swapped.unclear, /could not read a nutrition table in this photo/);
});

test("a row is matched by its own name before a shorter name inside it", () => {
  // Real bug: 飽和脂肪 (saturated fat) was compared with the 脂肪 (fat) row.
  const reading = {
    item: "cookies", main: ["餅乾"], facts: [], unclear: "", other: [],
    nutrition: { title: "營養標示", serving: [], columns: [], rows: [["脂肪", "7.5公克"], ["飽和脂肪", "3.2公克"]] },
  };
  const checked = checkLabelReading(reading, '{"nutrition":[["脂肪","7.5公克"],["飽和脂肪","3.2公克"]]}');
  assert.deepEqual(checked, reading);
});

test("a stray mark is not shown as the brand", () => {
  assert.deepEqual(parseLabelReading('{"item":"bread","main":["白吐司半條"],"brand":"i__","type":"白吐司半條"}').facts, [["Type", "白吐司半條"]]);
});

test("a date among the other words is kept only if the checker read it", () => {
  const reading = { item: "noodles", main: ["安城湯麵"], facts: [], unclear: "", other: ["7.07.15", "A 2314", "PRODUCT OF KOREA"] };
  assert.deepEqual(checkLabelReading(reading, '{"dates":[]}').other, ["A 2314", "PRODUCT OF KOREA"]);
  assert.deepEqual(checkLabelReading(reading, '{"dates":["7.07.15"]}').other, reading.other);
  // A cut-off date is not confirmed by a different, whole one.
  assert.deepEqual(checkLabelReading(reading, '{"dates":["2027.07.15"]}').other, ["A 2314", "PRODUCT OF KOREA"]);
  // Ordinary numbers are not dates.
  const sizes = { ...reading, other: ["0.5 mm", "15.2W", "1/2 cup (45g)"] };
  assert.deepEqual(checkLabelReading(sizes, '{"dates":[]}').other, sizes.other);
  assert.deepEqual(checkLabelReading({ ...reading, other: ["USE BY 12-2035"] }, '{"dates":[]}').other, []);
});

test("big words past the third line are kept, not dropped", () => {
  // Real bulb box: Qwen gave five main lines and the last two were lost.
  const reading = parseLabelReading('{"item":"bulb","main":["PHILIPS","LED ESSENTIAL 球泡","15.2W LED","3000K 燈泡色","2100 流明"],"other":["省電 88%*"]}');
  assert.deepEqual(reading.main, ["PHILIPS", "LED ESSENTIAL 球泡", "15.2W LED"]);
  assert.deepEqual(reading.other, ["3000K 燈泡色", "2100 流明", "省電 88%*"]);
});

test("when the check does not come back, the numbers are hidden and the reader is told why", async () => {
  const env = {
    CF_PAGES_BRANCH: "main",
    AI: {
      run: async (model, input) => {
        if (input.messages[0].content[0].text.startsWith("Copy every line")) throw new Error("timeout");
        return { response: '{"item":"yogurt","main":["希臘式優酪"],"brand":"福樂","dates":"2026.12.16"}' };
      },
    },
  };
  const request = new Request("https://graduation-6j1.pages.dev/api/identify?label=1", {
    method: "POST",
    headers: { "Content-Type": "image/jpeg", [CLIENT_HEADER]: "test" },
    body: new Uint8Array([1, 2, 3]),
  });
  const { reading } = await (await onRequestPost({ request, env })).json();
  assert.deepEqual(reading.facts, [["Brand", "福樂"]]);
  assert.equal(reading.unchecked, true);
  assert.match(reading.unclear, /double-check the numbers in time/);
});

test("the tagged-line answer is read like the JSON one", () => {
  const reading = parseLabelReading([
    "ITEM: cookies", "MAIN: 奶油夾心餅乾", "SIZE: 300公克", "DATES: 有效日期：2027.03.18",
    "TABLE: 營養標示", "SERVING: 每一份量 30公克", "COLUMNS: 每份 | 每100公克",
    "ROW: 熱量 | 152大卡 | 507大卡", "ROW: 鈉 | 95毫克 | 317毫克", "TEXT: 製造商：大福食品股份有限公司",
  ].join("\n"));
  assert.deepEqual(reading.main, ["奶油夾心餅乾"]);
  assert.deepEqual(reading.facts, [["Size", "300公克"], ["Dates", "有效日期：2027.03.18"]]);
  assert.deepEqual(reading.nutrition, { title: "營養標示", serving: ["每一份量 30公克"], columns: ["每份", "每100公克"], rows: [["熱量", "152大卡", "507大卡"], ["鈉", "95毫克", "317毫克"]] });
  assert.deepEqual(reading.other, ["製造商：大福食品股份有限公司"]);
});

test("the checker's plain lines confirm numbers row by row and words one by one", () => {
  const reading = parseLabelReading("MAIN: 奶油夾心餅乾\nDATES: 有效日期：2027.03.18\nROW: 熱量 | 152大卡 | 507大卡\nROW: 糖 | 8.4公克 | 28.0公克\nTEXT: 保存方式：請置於陰涼乾燥處");
  const check = "奶油夾心餅乾\n營養標示\n熱量 | 152大卡 | 507大卡\n糖 | 8.4公克 | 23.0公克\n有效日期：2027.03.18\n保存方式：請置於陰涼乾燥處";
  const checked = checkLabelReading(reading, check);
  assert.deepEqual(checked.nutrition.rows, [["熱量", "152大卡", "507大卡"], ["糖", "8.4公克", "?"]]);
  assert.deepEqual(checked.facts, [["Dates", "有效日期：2027.03.18"]]);
  assert.deepEqual(checked.main, ["奶油夾心餅乾"]);
  assert.deepEqual(checked.other, ["保存方式：請置於陰涼乾燥處"]);
});

test("a word the checker read differently gets a dotted line (⟦ ⟧)", () => {
  // Real misreads from 2026-12-03: "Refillable" for "Retractable", 하쉬 for 허쉬.
  const corpus = "retractablegelrollerpen\n허쉬쿠키앤크림";
  assert.deepEqual(markUnchecked("Refillable Gel Roller Pen", corpus, new Set()), { text: "⟦Refillable⟧ Gel Roller Pen", count: 1 });
  assert.equal(markUnchecked("하쉬 쿠키 앤 크림", corpus, new Set()).text, "⟦하쉬⟧ 쿠키 앤 크림");
  assert.equal(markUnchecked("極速鋼珠筆", "速鋼珠筆", new Set()).text, "⟦極⟧速鋼珠筆");
  assert.equal(markUnchecked("90 g", "", new Set(["90"])).text, "90 ⟦g⟧");
});

test("a slow read is asked again and the first answer wins", async () => {
  let calls = 0;
  const value = await hedged(() => {
    calls += 1;
    return new Promise((resolve) => setTimeout(() => resolve(calls === 1 ? "slow" : "fast"), calls === 1 ? 200 : 10));
  }, 50);
  assert.equal(value, "fast");
  assert.equal(calls, 2);
  // A quick answer is never asked twice.
  let once = 0;
  assert.equal(await hedged(async () => { once += 1; return "ok"; }, 50), "ok");
  assert.equal(once, 1);
});

test("a decimal point counts: 48.0 does not confirm 480", () => {
  // Real bread sticker: the weight box was hidden and both reads gave "480g"; the checker had "48.0".
  const reading = { item: "bread", main: ["白吐司半條"], facts: [["Size", "480g"]], unclear: "", other: [],
    nutrition: { title: "", serving: [], columns: [], rows: [["蛋白質", "7.0公克"]] } };
  const checked = checkLabelReading(reading, "單價(元/100g) 48.0\n蛋白質 | 70公克");
  assert.deepEqual(checked.facts, []);
  assert.equal(checked.nutrition, undefined);
  assert.equal(checkLabelReading({ ...reading, facts: [["Dates", "2026.12.16"]] }, "2026/12/16").facts.length, 1);
});

test("only an allergen statement is shown as allergens", () => {
  const milk = parseLabelReading("MAIN: 福樂\nALLERGENS: 乳飲品\nTEXT: Vit D");
  assert.deepEqual(milk.facts, []);
  assert.deepEqual(milk.other, ["乳飲品", "Vit D"]);
  assert.deepEqual(parseLabelReading("MAIN: 餅乾\nALLERGENS: 本產品含有小麥、牛奶").facts, [["Allergens", "本產品含有小麥、牛奶"]]);
  assert.equal(markUnchecked("幫助拋光去漬²", "幫助拋光去漬", new Set()).count, 0);
});

test("a nutrition table must add up", () => {
  // Carrefour photo 8: glare over "每一份量 10公克"; both reads gave 30公克. Every row then fails.
  const nuts = { title: "營養標示", serving: ["每一份量30公克"], columns: ["每份", "每100公克"], rows: [
    ["熱量", "57 大卡", "569.2 大卡"], ["蛋白質", "1.7 公克", "16.9 公克"], ["脂肪", "5 公克", "50 公克"],
    ["飽和脂肪", "0.3 公克", "2.6 公克"], ["反式脂肪", "0 公克", "0 公克"], ["糖", "0.2 公克", "1.7 公克"], ["鈉", "10 毫克", "103 毫克"]] };
  const wrongServing = checkNutritionSums(nuts);
  assert.deepEqual(wrongServing.table.serving, ["每一份量⟦30⟧公克"]);
  assert.match(wrongServing.notes[0], /serving size does not match/);
  // With the real 10公克 every row adds up.
  assert.deepEqual(checkNutritionSums({ ...nuts, serving: ["每一份量 10公克"] }).notes, []);
  // Carrefour photo 32: sodium per serving "46.5" read as 465 by both reads. Only that row fails.
  const sauce = { title: "營養標示", serving: ["每一份量 10公克", "本包裝含 48.5份"], columns: ["每份", "每100公克"], rows: [
    ["熱量", "6.6大卡", "66.4大卡"], ["蛋白質", "0.2公克", "2.1公克"], ["脂肪", "0.4公克", "4.4公克"],
    ["碳水化合物", "0.5公克", "4.6公克"], ["糖", "0.1公克", "1.2公克"], ["鈉", "465毫克", "465毫克"]] };
  const wrongRow = checkNutritionSums({ ...sauce, columns: ["每一份量 10公克", "本包裝含 48.5份", "每份", "每100公克"] });
  assert.deepEqual(wrongRow.table.rows.at(-1), ["鈉", "?", "?"]);
  assert.deepEqual(wrongRow.table.rows[0], ["熱量", "6.6大卡", "66.4大卡"]);
  // Milk with a 185.8 ml serving adds up; a table with % columns is not checked.
  assert.deepEqual(checkNutritionSums({ title: "", serving: ["每一份量185.8毫升"], columns: ["每份", "每100毫升"], rows: [["熱量", "122.3 大卡", "65.8 大卡"], ["鈣", "206.98 毫克", "111.4 毫克"]] }).notes, []);
  assert.deepEqual(checkNutritionSums({ title: "", serving: ["每一份量100公克"], columns: ["每份", "每日參考值百分比"], rows: [["熱量", "85大卡", "4%"]] }).notes, []);
  // Heinz ketchup's own rounding (6.7 per 17 g, 42 per 100 g) is not a misread.
  assert.deepEqual(checkNutritionSums({ title: "", serving: ["每一份量 17公克"], columns: ["每份", "每100公克"], rows: [["熱量", "6.7大卡", "42大卡"], ["碳水化合物", "1.3公克", "8.4公克"], ["鈉", "194毫克", "1213毫克"]] }).notes, []);
});

test("Latin letters next to Chinese are checked as words (億光LED照明)", () => {
  // Real false alarms from the Carrefour bulb box: LED and W were printed and read by both.
  assert.equal(markUnchecked("億光LED照明", "億光led照明", new Set()).text, "億光LED照明");
  assert.equal(markUnchecked("10W白光", "10w白光", new Set(["10"])).text, "10W白光");
  assert.equal(markUnchecked("ＬＥＤ球泡燈", "led球泡燈", new Set()).text, "ＬＥＤ球泡燈");
  // A real misread is still caught.
  assert.equal(markUnchecked("億光LEB照明", "億光led照明", new Set()).text, "億光⟦LEB⟧照明");
});

test("a looping line is left out; a mostly unconfirmed line is kept apart", async () => {
  const { loopingLine, mostlyUnsure } = await import("../functions/api/identify.js");
  // Real loop from the sideways Heinz bottle.
  assert.equal(loopingLine("調味酸(乳酸、檸檬酸)、調味劑(酵母萃取物)、調味劑(水解植物蛋白)、調味劑(水解大豆蛋白)、調味劑(水解乳清蛋白)、調味劑(水解酵母蛋白)、調味劑(水解玉米蛋白)、調味劑(水解小麥蛋白)、調味劑(水解大豆蛋白)、調味劑(水解乳清蛋白)、調味劑(水解酵母蛋白)、調味劑(水解玉米蛋白)、調味劑(水解小麥蛋白)"), true);
  // Real long lists with short repeats are not loops.
  assert.equal(loopingLine("WATER, SODIUM LAURETH SULFATE, SODIUM CHLORIDE, SODIUM CITRATE, SODIUM BENZOATE, SODIUM HYDROXIDE"), false);
  assert.equal(loopingLine("切達乾酪(牛奶、食鹽、乳酸菌、凝乳酶)、馬蘇瑞拉起司(牛奶、食鹽、乳酸菌、凝乳酶)"), false);
  // The fish-oil dose repeats a 20-character phrase for adults and children: it must stay.
  assert.equal(loopingLine("成人及13-17歲青少年每日三次，每次一顆，隨餐食用，或依專業人員建議食用；4-12歲孩童，每日兩次，每次一顆，隨餐食用，或依專業人員建議食用。"), false);
  assert.equal(mostlyUnsure("⟦負責廠商電話⟧：⟦0800⟧-⟦011169⟧"), true);
  assert.equal(mostlyUnsure("成分：小麥粉、砂糖、植物油（棕櫚油）、奶油、全脂奶粉、玉米澱粉、食鹽、膨脹劑（碳酸氫⟦鈉⟧）、香料"), false);
  const reading = parseLabelReading("MAIN: 餅乾\nTEXT: 成分：小麥粉、砂糖\nTEXT: 負責廠商電話：0800-011169");
  const checked = checkLabelReading(reading, "餅乾\n成分：小麥粉、砂糖");
  assert.deepEqual(checked.other, ["成分：小麥粉、砂糖"]);
  assert.deepEqual(checked.uncheckedLines, ["負責廠商電話：0800-011169"]);
});

test("Read a page online: words the two reads disagree on are listed", async () => {
  const { checkPage } = await import("../functions/api/identify.js");
  const page = checkPage("小狐狸和小鴨子坐在河邊，\n一起看著太陽下山。\n\nThe fox sat by the river.", "小狐狸和小鴨子坐在河邊，\n一起看著太陽下⟦山⟧。\nThe fox sat by the river.".replace(/[⟦⟧]/g, "").replace("下山", "下出"));
  assert.deepEqual(page.lines, ["小狐狸和小鴨子坐在河邊，", "一起看著太陽下⟦山⟧。", "", "The fox sat by the river."]);
  assert.deepEqual(page.unsure, ["山"]);
  assert.equal(page.checked, true);
  // No second read: nothing is marked, and the reader is told.
  const unchecked = checkPage("Take one tablet.", "");
  assert.equal(unchecked.checked, false);
  assert.match(unchecked.note, /could not be double-checked/);
});

test("a sideways label says how far to turn the photo", () => {
  assert.equal(parseLabelReading("MAIN: 亨氏\nTURN: 90").turn, 90);
  assert.equal(parseLabelReading("MAIN: 亨氏\nTURN: 270 degrees").turn, 270);
  assert.equal(parseLabelReading("MAIN: 亨氏\nTURN: 45").turn, undefined);
  assert.equal(parseLabelReading("MAIN: 亨氏").turn, undefined);
});

test("a nutrient amount is not shown as the size", () => {
  const reading = parseLabelReading("MAIN: 希臘式優酪\nSIZE: 每杯 蛋白質 27g");
  assert.deepEqual(reading.facts, []);
  assert.deepEqual(reading.other, ["每杯 蛋白質 27g"]);
  assert.deepEqual(parseLabelReading("MAIN: 優酪\nSIZE: 500 g").facts, [["Size", "500 g"]]);
});

test("a date with spaces around its dashes matches the same date without", () => {
  const reading = { item: "eggs", main: ["鄉野土雞蛋"], facts: [["Dates", "有效日期：2026 -12- 25"]], unclear: "", other: [] };
  assert.deepEqual(checkLabelReading(reading, '{"dates":["2026-12-25"]}').facts, reading.facts);
  assert.deepEqual(checkLabelReading({ ...reading, facts: [["Dates", "2026-12-25"]] }, '{"dates":["有效日期： 2026 -12- 25"]}').facts, [["Dates", "2026-12-25"]]);
  // A different day still does not match.
  assert.deepEqual(checkLabelReading(reading, '{"dates":["2026-12-26"]}').facts, []);
});

test("a confirmed spaced date gets no dotted line", () => {
  const reading = parseLabelReading("MAIN: 鄉野土雞蛋\nDATES: 有效日期：2026 -12- 25");
  const checked = checkLabelReading(reading, "鄉野土雞蛋\n有效日期：2026-12-25");
  assert.deepEqual(checked.facts, [["Dates", "有效日期：2026 -12- 25"]]);
});

test("a quote mark on its own is not a word to check", () => {
  assert.equal(markUnchecked("“咕咚”就在我們‘咕咚’", "咕咚就在我們咕咚", new Set()).count, 0);
  assert.equal(markUnchecked("Don’t", "don't", new Set()).count, 0); // the checker text is normalised first
});

test("a held-back date is decided by a third read", async () => {
  const { heldBack } = await import("../functions/api/identify.js");
  const questions = [];
  const env = {
    CF_PAGES_BRANCH: "main",
    AI: {
      run: async (model, input) => {
        const question = input.messages[0].content[0].text;
        questions.push(question.slice(0, 20));
        if (question.startsWith("Read the label")) return { response: "ITEM: batteries\nMAIN: Energizer MAX\nDATES: 12-2035" };
        if (question.startsWith("Look closely")) return { response: "12-2035" }; // the third read
        return { response: "Energizer MAX\n10 YEAR SHELF LIFE" }; // the check missed the date
      },
    },
  };
  const request = new Request("https://graduation-6j1.pages.dev/api/identify?label=1&part=core", {
    method: "POST", headers: { "Content-Type": "image/jpeg", [CLIENT_HEADER]: "test" }, body: new Uint8Array([1, 2, 3]),
  });
  const { reading } = await (await onRequestPost({ request, env })).json();
  assert.deepEqual(reading.facts, [["Dates", "12-2035"]]);
  assert.equal(questions.length, 3);
  assert.equal(heldBack({ unclear: "I could not read the date for sure. Check it yourself." }), true);
  assert.equal(heldBack({ unclear: "Some small text is blurry." }), false);
});

test("two other reads that agree on a date outvote the main read", async () => {
  const { majorityDate } = await import("../functions/api/identify.js");
  const reading = { item: "pork", main: ["五花火鍋片"], facts: [["Dates", "有效日期 2024.12.05"]], unclear: "", other: [] };
  // Real case: the sticker says 2026.12.05.
  const fixed = majorityDate(reading, "有效日期 2026.12.05\n348 45.0 157", "2026.12.05\n348");
  assert.deepEqual(fixed.facts, [["Dates", "有效日期 2026.12.05"]]);
  assert.deepEqual(checkLabelReading(fixed, "有效日期 2026.12.05\n2026.12.05").facts, [["Dates", "有效日期 2026.12.05"]]);
  // The other two disagree with each other: nothing is changed (and the date stays held back).
  assert.deepEqual(majorityDate(reading, "2026.12.05", "2026.12.06").facts, reading.facts);
  // Already confirmed: unchanged.
  assert.deepEqual(majorityDate(reading, "2024.12.05", "2026.12.05").facts, reading.facts);
});

test("a size needs a number, and an empty heading is not a fact", () => {
  // Real cases from the Carrefour regression: "Size: 無添加" (no additives), "Dates: 有效日期：".
  assert.deepEqual(parseLabelReading("MAIN: 鮮乳\nSIZE: 無添加\nDATES: 有效日期：").facts, []);
  assert.deepEqual(parseLabelReading("MAIN: 蛋\nSIZE: 規格：10粒\nDATES: 有效日期：2026.12.25").facts, [["Size", "規格：10粒"], ["Dates", "有效日期：2026.12.25"]]);
});

test("a size is a number with a unit", () => {
  const size = (text) => parseLabelReading(`MAIN: x\nSIZE: ${text}`).facts.length === 1;
  for (const ok of ["500 g", "15.2W", "110公克", "NET WT 13OZ (369g)", "1入", "60錠入", "0.5 mm", "1858ml", "2入/盒", "10粒", "65 mm 刀長"]) assert.equal(size(ok), true, ok);
  for (const bad of ["ZC703", "3000+ 柔絲", "480", "無添加", "AAA", "M301W"]) assert.equal(size(bad), false, bad);
});

test("a batch or lot number is never shown as a date (real Imodium and Claratyne strips)", () => {
  const imodium = parseLabelReading("ITEM: diarrhea medicine\nMAIN: Imodium®\nDATES: BATCH NO: 5141101\nUNCLEAR: The expiration date is partly hidden.");
  assert.equal(imodium.facts.find(([name]) => name === "Dates"), undefined);
  assert.ok(imodium.other.includes("BATCH NO: 5141101"));
  const claratyne = parseLabelReading("ITEM: allergy tablets\nMAIN: Claratyne®\nDATES: LOT CM14109 EXP 06 2026");
  assert.deepEqual(claratyne.facts.find(([name]) => name === "Dates"), ["Dates", "EXP 06 2026"]);
  assert.ok(claratyne.other.includes("LOT CM14109"));
});

test("a date the model says is partly hidden is taken out and the reader is asked to check it (real Voltaren strip)", () => {
  const reading = parseLabelReading("ITEM: pain relief tablets\nMAIN: Voltaren Rapid 12.5\nDATES: EXP 01/2025\n"
    + "UNCLEAR: Some of the batch numbers and the full expiry dates are hidden by the torn foil.");
  assert.equal(reading.facts.find(([name]) => name === "Dates"), undefined);
  assert.match(reading.unclear, /Part of the date is hidden.*Check the date yourself/);
  // Hidden words that are not a date leave the date alone.
  const other = parseLabelReading("MAIN: Claratyne®\nDATES: EXP 06 2026\nUNCLEAR: Some of the printed words are hidden under the torn silver foil.");
  assert.deepEqual(other.facts.find(([name]) => name === "Dates"), ["Dates", "EXP 06 2026"]);
});

test("batch and lot codes are always dotted: both reads can misread them the same way (real Imodium strip)", () => {
  const reading = checkLabelReading({ item: "", main: [], facts: [], unclear: "", other: ["BATCH NO: 5141101", "LOT CM14109 EXP 06 2026", "A lot of 2 tablets"] },
    "BATCH NO: 5141101\nLOT CM14109 EXP 06 2026\nA lot of 2 tablets");
  assert.deepEqual(reading.other, ["BATCH NO: ⟦5141101⟧", "LOT ⟦CM14109⟧ EXP 06 2026", "A lot of 2 tablets"]);
  assert.match(reading.unclear, /dotted line/);
});

test("a blurry made-on date does not hold back a readable expiry date", () => {
  const reading = parseLabelReading("MAIN: Vitamin C\nDATES: EXP 2027.03.01\nUNCLEAR: The manufacturing date is blurry.");
  assert.deepEqual(reading.facts.find(([name]) => name === "Dates"), ["Dates", "EXP 2027.03.01"]);
  const hidden = parseLabelReading("MAIN: Vitamin C\nDATES: EXP 2027.03.01\nUNCLEAR: The expiry date is partly hidden.");
  assert.equal(hidden.facts.find(([name]) => name === "Dates"), undefined);
});

test("a sentence the model says twice is read once", () => {
  assert.equal(dropRepeatedSentences("This is a food label. A food label. It is a white sheet."),
    "This is a food label. It is a white sheet.");
  assert.equal(dropRepeatedSentences("This is a product label. This is a product label. It shows the name."),
    "This is a product label. It shows the name.");
  // The model sometimes leaves out the space after the full stop.
  assert.equal(dropRepeatedSentences("This is a product label.This is a product label. It shows the name."),
    "This is a product label. It shows the name.");
  // Different sentences, or a repeat that isn't next to it, stay; numbers are not split.
  assert.equal(dropRepeatedSentences("A cup. It holds tea. A cup."), "A cup. It holds tea. A cup.");
  assert.equal(dropRepeatedSentences("It holds 2.5 L. It is blue."), "It holds 2.5 L. It is blue.");
});
