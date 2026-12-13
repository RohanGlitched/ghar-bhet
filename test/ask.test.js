import test from "node:test";
import assert from "node:assert/strict";
import { answer } from "../public/js/ask.js";

const S = {
  people: [
    { id: "a", kind: "baby", name: "Sunita", dayOfLife: 7, atRisk: true, dueToday: true, last: { refer: true } },
    { id: "b", kind: "pregnant", name: "Meena", weeks: 32, dueToday: false, last: { watch: true } },
    { id: "c", kind: "mother", name: "Sudha", dayAfter: 3, dueToday: true, last: null },
  ],
  referrals: [
    { id: "v1", status: "open", type: "newborn", name: "Sunita", flags: [{ title: "Chest indrawing" }] },
    { id: "v0", status: "seen", type: "anc", name: "Meena", flags: [{ title: "High BP" }] },
  ],
};

test("the nurse can ask the board in Hindi, Marathi and English", () => {
  for (const q of ["Aaj kaun kaun refer hua?", "आज कौन कौन रेफर हुआ?", "आज कोणाला रेफर केलं?", "Who was referred today?"]) {
    const a = answer(q, S);
    assert.equal(a.intent, "referrals", q);
    assert.match(a.en, /^1 open referral: Sunita's baby, chest indrawing/);
  }
  for (const q of ["Aaj kiske ghar jaana hai?", "आज कोणाची भेट बाकी आहे?", "Whose visits are due today?"]) {
    const a = answer(q, S);
    assert.equal(a.intent, "due", q);
    assert.match(a.en, /2 home visits due today/);
  }
  for (const q of ["Kaun khatre mein hai?", "कोण धोक्यात आहे?", "Who is at risk?"]) assert.equal(answer(q, S).intent, "risk", q);
  assert.match(answer("How is Meena?", S).en, /^Meena: 32 weeks pregnant, to watch/);
  assert.match(answer("सुनीता का बच्चा कैसा है?", S).en, /^Sunita's baby: day 7/);
  assert.equal(answer("hello", S).intent, "help");
});

test("one definition of who to watch, for the tile and the spoken answer, listing every name", async () => {
  const { toWatch } = await import("../public/js/ask.js");
  const people = [...S.people, { id: "d", kind: "mother", name: "Laxmi", dayAfter: 2, last: { refer: false, watch: false } }];
  const a = answer("Who is at risk?", { ...S, people });
  assert.equal(toWatch(people).length, 2);
  assert.match(a.en, /^2 to keep an eye on \(1 referred, 1 to watch\): Sunita's baby \(referred\), Meena \(watch\)\.$/);
  assert.equal(a.items.length, 2);
});

test("Hindi and Marathi referral answers say the reason too", () => {
  const S2 = { ...S, referrals: [{ id: "v1", status: "open", type: "newborn", name: "Sunita", flags: [{ code: "nb_chest_indrawing", title: "Chest indrawing" }] }] };
  assert.match(answer("Aaj kaun kaun refer hua?", S2).hi, /Sunita का बच्चा, पसली चलना/);
  assert.match(answer("आज कोणाला रेफर केलं?", S2).mr, /Sunita चं बाळ, छाती आत ओढली जाणे/); // Dec 13: natural Marathi for chest indrawing (was "छाती आत ओढणे")
});

test("a named person's last values, and one field when asked", () => {
  const people = S.people.map((p) => p.id === "b" ? { ...p, last: { watch: true, record: { bp_sys: 150, bp_dia: 100, weight_kg: 55 } } } : p);
  const a = answer("Meena ka BP kitna tha?", { ...S, people });
  assert.match(a.en, /last visit: BP 150\/100\.$/);
  assert.match(a.hi, /बीपी 150 बटा 100/);
  assert.match(answer("How is Meena?", { ...S, people }).en, /BP 150\/100, weight 55 kg/);
});

test("'X dekh liya' marks that person's open referral as seen", () => {
  for (const q of ["Sunita dekh liya", "सुनीता का बच्चा देख लिया", "Sunita seen", "सुनीताचं बाळ पाहिलं"]) {
    const a = answer(q, S);
    assert.equal(a.intent, "seen", q);
    assert.equal(a.id, "v1", q);
  }
  assert.equal(answer("Meena dekh liya", S).id, undefined);
});

test("the alert's big line comes from each rule's urgent field: go now for urgent rules, today for the rest", async () => {
  const { bigLine } = await import("../public/js/ask.js");
  const { RULE_TABLE } = await import("../public/js/rules.js");
  const refer = RULE_TABLE.filter((r) => r.severity === "refer_now");
  assert.ok(refer.some((r) => r.urgent) && refer.some((r) => !r.urgent), "the table has both kinds");
  for (const r of refer) {
    const line = bigLine([{ ...r }], r.type);
    if (r.urgent) assert.match(line, /now\. Call 108\.$/, r.code);
    else { assert.match(line, /today\.$/, r.code); assert.doesNotMatch(line, /now|108/, r.code); }
  }
});

test("urgent referrals come first in the spoken answer; outcomes and undo are understood", () => {
  const S2 = { people: S.people, referrals: [
    { id: "v1", status: "open", type: "newborn", name: "Sunita", flags: [{ code: "nb_chest_indrawing", title: "Chest indrawing" }] },
    { id: "v2", status: "open", type: "anc", name: "Meena", urgent: true, flags: [{ code: "anc_imminent_eclampsia", title: "Very high BP", urgent: true }] }] };
  const a = answer("Aaj kaun kaun refer hua?", S2);
  assert.match(a.en, /^1 go now\. 2 open referrals: Meena, go now/);
  assert.match(a.hi, /^2 रेफरल बाकी हैं, इनमें से 1 तुरंत भेजना है। Meena, बहुत ज़्यादा बीपी, तुरंत।/); // Dec 13: count first, "तुरंत" after the reason
  for (const [q, o] of [["Sunita PHC pahunchi", "reached"], ["Sunita gaye nahi", "refused"], ["सुनीता पहुंची नहीं", "refused"], ["Meena bharti ho gayi", "admitted"], ["Meena ka phone nahi lag raha", "not_reachable"]]) {
    const r = answer(q, S2);
    assert.equal(r.intent, "outcome", q); assert.equal(r.outcome, o, q);
  }
  assert.equal(answer("wapas", S2).intent, "undo");
  assert.equal(answer("Kal kaun refer hua tha?", S2).intent, "help");
});

test("asking about a name that is not on the board says so, in Hindi, Marathi and English (Dec 13 QA)", () => {
  for (const q of ["Priyanka ka BP?", "प्रियंका का बीपी?", "Priyankacha BP kiti hota?", "What was Priyanka's BP?", "Priyanka?", "प्रियंका?", "How is Priyanka?"]) {
    const a = answer(q, S);
    assert.equal(a.intent, "nobody", q);
    assert.equal(a.en, "No one named Priyanka on the board.", q);
    assert.equal(a.hi, "बोर्ड पर Priyanka नाम का कोई नहीं है।", q);
    assert.equal(a.mr, "बोर्डवर Priyanka नावाचं कोणी नाही.", q);
  }
  // a seen or outcome command for a name nobody has
  assert.equal(answer("Priyanka dekh liya", S).en, "No one named Priyanka on the board.");
  assert.equal(answer("Priyanka PHC pahunchi", S).en, "No one named Priyanka on the board.");
  assert.equal(answer("Priyanka PHC pahunchi", S).id, undefined);
  // no name at all still gets the help, and known names still answer
  for (const q of ["hello", "नमस्ते", "ok"]) assert.equal(answer(q, S).intent, "help", q);
  assert.match(answer("PHC pahunchi", S).en, /^Say whose referral/);
  assert.equal(answer("Meena ka BP?", S).intent, "person");
});

test("asking about one person names her open danger sign and the outcome when one is set (Dec 13 QA)", () => {
  const people = [...S.people.filter((p) => p.id !== "c"), { id: "c", kind: "mother", name: "Sudha", dayAfter: 3, dueToday: false, last: { refer: true } }];
  const heavy = { code: "pnc_heavy_bleeding", title: "Heavy bleeding", urgent: true };
  const base = { id: "r9", personId: "c", status: "open", type: "pnc", name: "Sudha", urgent: true, flags: [heavy], at: 2 };
  let a = answer("Sudha?", { people, referrals: [...S.referrals, base] });
  assert.equal(a.intent, "person"); assert.equal(a.id, "r9");
  assert.match(a.en, /^Sudha: day 3 after birth, referred after the last visit\. Open referral, go now: heavy bleeding\. No outcome yet\.$/);
  assert.match(a.hi, /रेफरल बाकी है: बहुत खून जाना, तुरंत भेजना है।$/);
  assert.match(a.mr, /रेफरल बाकी आहे: जास्त रक्तस्राव, तातडीने पाठवायचा आहे\.$/);
  a = answer("सुधा कैसी है?", { people, referrals: [...S.referrals, { ...base, outcome: "refused" }] });
  assert.match(a.en, /Open referral, go now: heavy bleeding\. After the referral: did not go\.$/);
  assert.match(a.hi, /अस्पताल नहीं गईं।$/);
  // a seen referral with an outcome is still told; a field question stays short
  a = answer("Sudha?", { people, referrals: [{ ...base, status: "seen", outcome: "admitted" }] });
  assert.match(a.en, /Referral for heavy bleeding: admitted\.$/);
  assert.match(a.mr, /दाखल झाली\.$/);
  assert.doesNotMatch(answer("Sudha ka BP?", { people, referrals: [base] }).en, /referral:/i);
  // without a person id the referral is matched by name, and a baby's referral is not her mother's
  assert.match(answer("Sunita ka baby?", S).en, /Open referral: chest indrawing\. No outcome yet\./);
});
