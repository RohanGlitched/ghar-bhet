// The same visit said another way must give the same danger decision.
// Uses eval/invariance.js (also run by hand: `node eval/invariance.js` prints the rates for every set).
import test from "node:test";
import assert from "node:assert/strict";
import { understand } from "../public/js/understand.js";
import { checkRecord } from "../public/js/rules.js";
import { SETS, SEALED, changes, decision } from "../eval/invariance.js";

// Items whose decision may change under a variant, with the reason. Keep this list short and explicit:
// every entry is a known reader limit, not a pass. Format: "<id> <kind>" (kind: strip, name:Kamla, filler).
const ALLOW = new Map([
  // (none: every non-sealed item gives the same decision without punctuation, with a -la name and with fillers)
]);

for (const set of SETS.filter((s) => !SEALED.has(s))) {
  test(`invariance on ${set}: no punctuation, a -la name, "na"/"matlab" fillers give the same decision`, () => {
    const r = changes(set);
    const bad = r.changes.filter((c) => !ALLOW.has(`${c.id} ${c.kind}`) && !ALLOW.has(`${c.id} ${c.kind.split(":")[0]}`));
    assert.deepEqual(bad.map((c) => `${c.id} ${c.kind}: ${c.base} -> ${c.got} | ${c.text}`), []);
  });
}

// Names that end in -la are names, not the Marathi "to her" ending (Kamla is not "Kam" + "la")
const LA_NAMES = ["Kamla", "Sheela", "Nirmala", "Bimla", "Shakuntala", "Pramila", "Urmila", "Kamala", "Leela", "Sharmila", "Shila", "Sushila", "Jamila", "Ujjwala", "Mangala"];
test("names ending in -la keep the baby's and the mother's signs and readings", () => {
  const S = (r, c) => r.symptoms?.[c];
  const codes = (r) => checkRecord(r).map((f) => f.code);
  for (const n of LA_NAMES) {
    // newborn: the woman named before "ka baby" is the mother, and the signs are the baby's
    let r = understand(`${n} ka baby jhatke aa rahe hai`, "newborn").record;
    assert.equal(r.name, n, n); assert.equal(S(r, "convulsions"), true, `${n}: newborn fits`); assert.ok(codes(r).includes("nb_convulsions"), n);
    r = understand(`${n} ka baby thanda hai temperature 35`, "newborn").record;
    assert.equal(S(r, "cold_to_touch"), true, `${n}: newborn cold`); assert.equal(r.temp_c, 35, `${n}: newborn temperature`); assert.ok(codes(r).includes("nb_hypothermia"), n);
    r = understand(`${n} ka baby weight 1.6 kilo`, "newborn").record;
    assert.equal(r.weight_g, 1600, `${n}: newborn weight`);
    // pregnancy: the woman is the patient
    r = understand(`${n} ko jhatke aa rahe hai saatva mahina`, "anc").record;
    assert.equal(S(r, "convulsions"), true, `${n}: anc fits`); assert.equal(r.month, 7, n);
    r = understand(`${n} saatva mahina thanda lag raha hai temperature 35`, "anc").record;
    assert.equal(r.temp_c, 35, `${n}: anc temperature`);
    r = understand(`${n} saatva mahina vajan 50 kilo`, "anc").record;
    assert.equal(r.weight_kg, 50, `${n}: anc weight`);
    // Marathi "to her": the name with -la added ("Kamlala jhatke yetat")
    r = understand(`${n}la jhatke yet aahet aathva mahina`, "anc").record;
    assert.equal(S(r, "convulsions"), true, `${n}la: anc fits`);
    // after delivery (the record has no weight; the baby's weight is the newborn visit's)
    r = understand(`${n} ko jhatke aa rahe hai delivery ko 4 din`, "pnc").record;
    assert.equal(S(r, "convulsions"), true, `${n}: pnc fits`);
    r = understand(`${n} ko thand lag rahi hai temperature 35 delivery ko 4 din`, "pnc").record;
    assert.equal(r.temp_c, 35, `${n}: pnc temperature`);
    r = understand(`${n} ke baby ko jhatke aa rahe hai delivery ko 4 din`, "pnc").record;
    assert.equal(S(r, "convulsions"), undefined, `${n}: the baby's fits are not the mother's`);
  }
  // Devanagari: कमला, निर्मला, शकुंतला are whole names
  for (const n of ["कमला", "शीला", "निर्मला", "बिमला", "शकुंतला", "प्रमिला", "उर्मिला", "विमला", "मंगला"]) {
    let r = understand(`${n} का बच्चा झटके आ रहे हैं`, "newborn").record;
    assert.equal(r.symptoms?.convulsions, true, n);
    r = understand(`${n}चं बाळ वजन दीड किलो`, "newborn").record;
    assert.equal(r.weight_g, 1500, n);
    r = understand(`डिलीवरी को तीन दिन हुए बुखार नहीं ${n}`, "pnc").record;
    assert.ok(r.name && r.name.length >= 4, `${n}: named ${r.name}`);
  }
});

// "बाळ नीट हलतं धोक्याचं लक्षण नाही" once read the movement as absent (go now): a "no danger signs" said after a
// positive phrase, with no punctuation, must change nothing before it
test("'no danger signs' after a positive phrase flips nothing (no punctuation)", () => {
  const POS = {
    anc: ["बाळ नीट हलतं", "बाळाची हालचाल चांगली आहे", "बच्चा ठीक से हिल रहा है", "baby movement normal hai", "baby is moving well", "bachcha achhe se hil raha", "बीपी 120 बाय 80", "ठीक है", "theek hai", "normal", "सगळं ठीक आहे", "हिमोग्लोबिन 11"],
    pnc: ["रक्तस्राव कमी आहे", "bleeding normal hai", "दूध येतंय", "ठीक है", "theek hai", "normal", "टाके ठीक आहेत", "सगळं ठीक आहे", "बीपी 110 बाय 70"],
    newborn: ["बाळ नीट दूध पितं", "नीट पितं", "दूध पितं", "दूध ठीक पी रहा है", "doodh achha pee raha hai", "feeding well", "baby active hai", "बाळ नीट हलतं", "रडणं जोरात आहे", "ठीक है", "theek hai", "normal", "नाळ कोरडी आहे", "वजन 3 किलो", "तापमान 36.8"],
  };
  const TAILS = ["धोक्याचं लक्षण नाही", "धोक्याची लक्षणं नाहीत", "कोई खतरा नहीं", "koi khatra nahi", "khatre ka lakshan nahi", "कोई खतरे का लक्षण नहीं", "no danger signs", "no danger sign", "नो डेंजर साइन"];
  const flips = [];
  for (const [t, list] of Object.entries(POS)) for (const p of list) { const base = decision(p, t); for (const tail of TAILS) { const d = decision(`${p} ${tail}`, t); if (d !== base) flips.push(`[${t}] ${p} ${tail}: ${base} -> ${d}`); } }
  assert.deepEqual(flips, []);
  assert.equal(understand("बाळ नीट हलतं धोक्याचं लक्षण नाही", "anc").record.fetal_movement, "normal");
});

// "neither hot nor cold", "ना गरम ना ठंडा": every item of a "na ... na ..." / "neither ... nor ..." list is denied
test("'neither A nor B' and 'na A na B' lists deny every item, in any order", () => {
  const flags = (s, t) => checkRecord(understand(s, t).record).filter((f) => f.severity === "refer_now").map((f) => f.code);
  for (const [t, s] of [["newborn", "neither hot nor cold"], ["newborn", "body is neither cold nor hot"], ["newborn", "बदन ना गरम ना ठंडा"], ["newborn", "बदन ना ठंडा ना गरम"], ["newborn", "अंग ना गरम ना थंड"],
    ["newborn", "baby is not hot nor cold feeding well"], ["anc", "ना सूजन ना सिर दर्द"], ["anc", "न सूजन न सिरदर्द"], ["newborn", "na bukhar na jhatke"], ["newborn", "ना ताप ना झटके"], ["newborn", "na jhatke na bukhar doodh achha pee raha"]]) {
    assert.deepEqual(flags(s, t), [], `${t}: ${s}`);
  }
  const y = understand("ना ताप ना झटके", "newborn").record.symptoms;
  assert.deepEqual([y.hot_to_touch, y.convulsions], [false, false]);
  const z = understand("na bukhar na jhatke", "newborn").record.symptoms;
  assert.deepEqual([z.hot_to_touch, z.convulsions], [false, false]);
  // genuinely negative about the baby, read like "doodh nahi peeta"
  assert.equal(understand("na doodh peeta hai na rota hai", "newborn").record.feeding, understand("doodh nahi peeta", "newborn").record.feeding);
  // the question tag "na" after a verb does not start a list
  assert.equal(understand("bukhar hai na? jhatke aaye na? ulti hui", "newborn").record.symptoms.convulsions, true);
});
