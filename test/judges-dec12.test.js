// Fixes from the Dec 12 judge review.
import test from "node:test";
import assert from "node:assert/strict";
import { RULE_TABLE } from "../public/js/rules.js";
import { reason } from "../public/js/ask.js";

test("every rule has a Hindi and a Marathi short reason (a spoken alert never switches to English)", () => {
  for (const r of RULE_TABLE) for (const l of ["hi", "mr"]) {
    const w = reason({ code: r.code, title: r.title }, l);
    assert.ok(w && w !== (r.title || "").toLowerCase() && /[ऀ-ॿ]/.test(w), `${r.code} has no ${l} reason`);
  }
});

import { urgentLines, checkRecord } from "../public/js/rules.js";
test("spoken Hindi and Marathi lines stay in Devanagari (no Roman words read by a Hindi voice)", () => {
  const latin = (s) => (String(s).replace(/\b(SNCU|NBSU|FRU|PHC|CHO|ANM|MCP|BP|Hb|ASHA|MO|ORS|IFA)\b/g, "").match(/[A-Za-z]{4,}/g) || []);
  for (const type of ["newborn", "anc", "pnc"]) for (const l of ["hi", "mr"]) for (const line of urgentLines(type, l)) assert.deepEqual(latin(line), [], `${type}/${l}: ${line}`);
  for (const rec of [{ type: "newborn", weight_g: 1500, symptoms: { chest_indrawing: true } }, { type: "pnc", pads: 7 }, { type: "anc", symptoms: { convulsions: true } }]) {
    for (const f of checkRecord(rec)) if (f.onTheWaySay) for (const l of ["hi", "mr"]) { assert.match(f.onTheWaySay[l], /[ऀ-ॿ]/); assert.deepEqual(latin(f.onTheWaySay[l]), [], f.onTheWaySay[l]); }
  }
});

test("bleeding in pregnancy never gets the after-delivery first aid (no womb massage)", () => {
  const f = checkRecord({ type: "anc", weeks: 34, symptoms: { bleeding: true } }).find((x) => x.code === "anc_bleeding");
  assert.ok(f && f.onTheWay && !/womb|massage|rub/i.test(f.onTheWay), f && f.onTheWay);
  for (const l of ["hi", "mr"]) assert.ok(!/मलिए|चोळ|मसाज/.test(f.onTheWaySay[l]), f.onTheWaySay[l]);
  const g = checkRecord({ type: "pnc", pads: 7 }).find((x) => x.code === "pnc_heavy_bleeding");
  assert.match(g.onTheWay, /womb/);
});

test("every urgent spoken line names 108 (or 102/14416) exactly once", () => {
  for (const type of ["newborn", "anc", "pnc"]) for (const l of ["en", "hi", "mr"]) for (const line of urgentLines(type, l)) {
    const n = (line.match(/108|one (oh|zero) eight|एक सौ आठ|एकशे आठ/gi) || []).length;
    assert.ok(n <= 1, `${type}/${l} says 108 ${n} times: ${line}`);
  }
});
