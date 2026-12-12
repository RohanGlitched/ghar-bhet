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
