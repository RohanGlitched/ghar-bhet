// Family advice (/care): every story is sourced, spoken in three languages, drawn, and free of doses.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ART_KEYS, art } from "../public/js/care-art.js";

const care = JSON.parse(readFileSync(new URL("../public/data/care.json", import.meta.url), "utf8"));

test("care: every topic has a government source and 2 to 6 scenes", () => {
  assert.ok(care.topics.length >= 12);
  for (const t of care.topics) {
    assert.match(t.src, /MCP card|HBNC|SSBSK|MoHFW|NHSRC/, t.id);
    assert.ok(t.scenes.length >= 2 && t.scenes.length <= 6, t.id);
    assert.ok(care.stages[t.stage], t.id);
  }
  assert.match(care.note, /MoHFW guidelines; a doctor reviews it before any pilot/);
});

test("care: every scene is drawn and has an English caption and hi/mr narration in Devanagari", () => {
  for (const t of care.topics) for (const sc of t.scenes) {
    assert.ok(ART_KEYS.includes(sc.art), `${t.id}: ${sc.art}`);
    assert.match(art(sc.art), /^<svg[^>]*viewBox="0 0 320 200"/);
    assert.ok(sc.cap && sc.en, t.id);
    assert.doesNotMatch(sc.cap + sc.en, /[\u0900-\u097F]/, t.id);
    assert.match(sc.hi, /[\u0900-\u097F]/, t.id);
    assert.match(sc.mr, /[\u0900-\u097F]/, t.id);
  }
});

test("care: no medicine doses or quantities beyond the MCP card", () => {
  const all = JSON.stringify(care.topics);
  assert.doesNotMatch(all, /\b\d+\s?(mg|ml|g|gm|tablets? a day|IU)\b/i);
  assert.doesNotMatch(all, /paracetamol|syrup|antibiotic/i);
});

test("care: each stage has its key stories", () => {
  const ids = new Set(care.topics.map((t) => t.id));
  for (const id of ["breastfeed", "warmth", "cord", "danger", "hands", "vaccines", "ancfood", "tablets", "checkups", "rest", "birthprep", "ancdanger", "pncfood", "attach", "pncdanger"]) assert.ok(ids.has(id), id);
});
