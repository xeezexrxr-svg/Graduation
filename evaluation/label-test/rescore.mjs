// Scores Qwen's own table (before the check) and the checker's table, against the truth.
import fs from "node:fs";
import { parseLabelReading } from "../../phone-web/functions/api/identify.js";
const [file] = process.argv.slice(2);
const results = JSON.parse(fs.readFileSync(file, "utf8"));
const truth = JSON.parse(fs.readFileSync("synthetic/synthetic-truth.json", "utf8"));
const sq = (t) => String(t).toLowerCase().replace(/\s+/g, "");
const score = (rows, expected) => {
  const map = new Map(rows.map((r) => [sq(r[0]), r.slice(1)]));
  let right = 0, wrong = 0, missing = 0; const bad = [];
  for (const [name, ...cells] of expected) cells.forEach((cell, i) => {
    if (!cell) return;
    const got = map.get(sq(name))?.[i];
    if (got == null || got === "" || got === "?") missing++;
    else if (sq(got) === sq(cell)) right++;
    else { wrong++; bad.push(`${name}:${got}≠${cell}`); }
  });
  return `right ${right} wrong ${wrong} missing ${missing} ${bad.join(" | ")}`;
};
for (const [key, r] of Object.entries(results)) {
  const exp = truth[key.split("#")[0]].nutrition;
  const own = parseLabelReading(r.answer)?.nutrition?.rows || [];
  let check = [];
  try { check = JSON.parse(r.check.slice(r.check.indexOf("{"), r.check.lastIndexOf("}") + 1)).nutrition || []; } catch {}
  console.log(key.padEnd(20), "QWEN", score(own, exp));
  console.log("".padEnd(20), "CHECK", score(check.filter(Array.isArray), exp));
}
