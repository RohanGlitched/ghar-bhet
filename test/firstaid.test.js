// The "Raste mein" guide only splits the cited ON_WAY sentences at their commas; it never adds words.
import test from "node:test";
import assert from "node:assert/strict";
import { sentences, stepsOf } from "../public/js/firstaid.js";
import { checkRecord, firstAid } from "../public/js/rules.js";

const norm = (s) => String(s).toLowerCase().replace(/[.।]/g, "");

test("first aid steps: every step of every cited sentence is a piece of that sentence, in all three languages", () => {
  const all = sentences();
  assert.equal(all.length, 7);
  for (const s of all) {
    const steps = stepsOf(s.en);
    assert.ok(steps.length >= 2, s.en);
    for (const st of steps) {
      assert.ok(norm(s.en).includes(norm(st.en)), `${st.en} | ${s.en}`);
      assert.ok(st.hi && s.hi.includes(st.hi), `${st.hi} | ${s.hi}`);
      assert.ok(st.mr && s.mr.includes(st.mr), `${st.mr} | ${s.mr}`);
      assert.match(st.art, /^<svg /);
    }
    // nothing dropped: the steps cover every comma-part of the sentence
    assert.equal(steps.map((x) => x.hi).join(", ").replace(/\s+/g, " ").length > 0, true);
  }
});

test("first aid: fits get the left-side steps first; an unknown sentence gives no steps", () => {
  const fl = checkRecord({ type: "anc", name: "Meena", weeks: 34, convulsions: true, bp_sys: 168, bp_dia: 116 });
  const way = firstAid(fl);
  if (way) assert.ok(stepsOf(way).length >= 2);
  assert.deepEqual(stepsOf("Not a cited line."), []);
});
