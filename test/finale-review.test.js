// Reader cases found by the judges on the night before the finale (Dec 12). Each sentence that
// failed is a test, with the record it should give. P0 = wrong danger call, P1 = wrong value or
// someone else's sign, P2 = a value missed.
import test from "node:test";
import assert from "node:assert/strict";
import { understand } from "../public/js/understand.js";
import { flagCodes } from "../public/js/rules.js";

const read = (s, t) => understand(s, t);
const rec = (s, t) => understand(s, t).record;
const said = (s, t, field) => { const r = read(s, t); const e = r.evidence[field]; return e ? s.slice(e.start, e.end) : null; };

test("P0-1: 'feeding good no fever' (no comma) is good feeding, not 'not feeding'", () => {
  assert.deepEqual(rec("feeding good no fever", "newborn"), { type: "newborn", feeding: "good", symptoms: { hot_to_touch: false } });
  assert.deepEqual(rec("feeding well no fever", "newborn"), { type: "newborn", feeding: "good", symptoms: { hot_to_touch: false } });
  assert.deepEqual(rec("feeding ok no fever", "newborn"), { type: "newborn", feeding: "good", symptoms: { hot_to_touch: false } });
  assert.deepEqual(rec("baby sucking well no problem", "newborn"), { type: "newborn", feeding: "good" });
  assert.deepEqual(rec("weight 2800 feeding well no vomiting", "newborn"), { type: "newborn", weight_g: 2800, feeding: "good", symptoms: { vomiting: false } });
  assert.deepEqual(rec("breastfeeding properly no fever no jaundice", "newborn"), { type: "newborn", feeding: "good", symptoms: { jaundice: false, hot_to_touch: false } });
  for (const s of ["feeding good no fever", "feeding well no fever", "baby sucking well no problem", "breastfeeding properly no fever no jaundice"]) assert.ok(!flagCodes(rec(s, "newborn")).includes("nb_not_feeding"), s);
  // the evidence stops before the next sign's "no"
  assert.equal(said("feeding good no fever", "newborn", "feeding"), "feeding good");
  assert.equal(said("breastfeeding properly no fever no jaundice", "newborn", "feeding"), "breastfeeding properly");
  // still not feeding when it is said
  assert.equal(rec("doodh nahi pee raha", "newborn").feeding, "none");
  assert.equal(rec("baby not feeding, no fever", "newborn").feeding, "none");
  assert.equal(rec("not feeding no fever", "newborn").feeding, "none");
  assert.equal(rec("doodh theek pee raha hai na bukhar na ulti", "newborn").feeding, "good");
  assert.equal(rec("doodh peeta hai koi dikkat nahi", "newborn").feeding, "good");
});

test("P0-2: 'jagta nahi' / 'जागता नहीं' / 'उठत नाही' is lethargy; its 'nahi' does not deny 'sust'", () => {
  assert.deepEqual(rec("bachcha sust hai jagata nahi", "newborn"), { type: "newborn", symptoms: { lethargy: true } });
  assert.deepEqual(rec("सुस्त है जागता नहीं", "newborn"), { type: "newborn", symptoms: { lethargy: true } });
  for (const s of ["baby jagta nahi", "bachcha uthta nahi", "बच्चा जागता नहीं", "बाळ उठत नाही", "baby jagata nahi"]) assert.equal(rec(s, "newborn").symptoms?.lethargy, true, s);
  assert.ok(flagCodes(rec("bachcha sust hai jagata nahi", "newborn")).includes("nb_lethargy"));
  // another sign's own "nahi" still denies it
  assert.deepEqual(rec("bachcha sust hai jagta nahi aur bukhar nahi", "newborn").symptoms, { lethargy: true, hot_to_touch: false });
  assert.equal(rec("bachcha sust nahi hai, jagta hai", "newborn").symptoms?.lethargy, false);
});

test("P0-3: 'N kilo M' keeps the grams when another field follows without punctuation", () => {
  assert.deepEqual(rec("वजन 1 किलो 900 सांस 65 1 मिनट में", "newborn"), { type: "newborn", weight_g: 1900, resp_rate: 65 });
  assert.deepEqual(rec("wajan 2 kilo 300 saans 50", "newborn"), { type: "newborn", weight_g: 2300, resp_rate: 50 });
  assert.deepEqual(rec("weight 2 kilo 100 respiratory rate 58", "newborn"), { type: "newborn", weight_g: 2100, resp_rate: 58 });
  assert.deepEqual(rec("वजन 1 किलो 900 दूध ठीक", "newborn"), { type: "newborn", weight_g: 1900, feeding: "good" });
  assert.equal(said("वजन 1 किलो 900 सांस 65 1 मिनट में", "newborn", "weight_g"), "1 किलो 900");
  assert.equal(rec("wajan do kilo teen sau saans pachas", "newborn").weight_g, 2300);
  // a unit after the number claims it
  assert.deepEqual(rec("wajan 2 kilo 7 din ka", "newborn"), { type: "newborn", weight_g: 2000, day: 7 });
  assert.deepEqual(rec("weight 2 kilo 38 degree", "newborn"), { type: "newborn", weight_g: 2000, temp_c: 38 });
  assert.equal(rec("weight 2 kilo ek baar ulti", "newborn").weight_g, 2000);
  assert.equal(rec("wajan 2 kilo 300 gram", "newborn").weight_g, 2300);
});

test("P1-1: BP 'by' heard as बात / bye / bai / बाई / और", () => {
  const bp = (s, t = "anc") => { const r = rec(s, t); return [r.bp_sys, r.bp_dia]; };
  for (const s of ["बीपी 160 बात 110", "bp 160 bye 110", "बीपी 160 और 110", "bp 160 bai 110", "बीपी 160 बाइ 110", "bp 160 over 110", "bp 160 slash 110"]) assert.deepEqual(bp(s), [160, 110], s);
  assert.deepEqual(bp("बीपी 160 बाई 110", "pnc"), [160, 110]);
  assert.ok(flagCodes(rec("बीपी 160 बात 110", "anc")).includes("anc_severe_hypertension"));
  assert.equal(said("बीपी 160 बात 110", "anc", "bp_sys"), "160");
  // an "and" is a BP only right after the BP word and when the numbers fit one
  assert.equal(rec("BP 120 aur pulse 80", "anc").bp_sys, undefined);
  assert.equal(rec("bp 90 aur 120", "anc").bp_sys, undefined);
  assert.equal(rec("weight 60 aur 110", "anc").bp_sys, undefined);
});

test("P1-2: a neighbour's baby's fits are not this baby's", () => {
  assert.deepEqual(rec("padosi ke bachche ko jhatke aaye the", "newborn"), { type: "newborn" });
  assert.deepEqual(rec("bagal wale ghar ke baby ko jhatke aate hain hamara baby theek hai", "newborn"), { type: "newborn" });
  assert.deepEqual(rec("पड़ोसी के बच्चे को झटके आए थे", "newborn"), { type: "newborn" });
  assert.deepEqual(rec("padosi ke bachche ko jhatke aaye the, hamare baby ko nahi", "newborn"), { type: "newborn" });
  assert.deepEqual(rec("bagal wale ko bukhar hai, baby theek hai", "newborn"), { type: "newborn" });
  // the neighbour telling us about this baby still counts, and is not a name
  assert.deepEqual(rec("Padosi ne bataya baby ko jhatke aaye", "newborn"), { type: "newborn", symptoms: { convulsions: true } });
  assert.equal(rec("baby ko jhatke aaye", "newborn").symptoms.convulsions, true);
});

test("P1-3: 'BP 140 by 90 pehle tha, ab normal hai' is an earlier reading; ask for today's", () => {
  for (const s of ["BP 140 by 90 pehle tha ab normal hai", "BP pehle 140 by 90 tha ab normal hai"]) {
    const r = read(s, "pnc");
    assert.deepEqual(r.record, { type: "pnc", bp_sys: 140, bp_dia: 90, bp_source: "earlier" }, s);
    assert.equal(r.doubts.length, 1, s);
    assert.equal(r.doubts[0].field, "bp");
    assert.match(r.doubts[0].say_en, /earlier reading.*BP today/);
    assert.ok(r.doubts[0].say_hi && r.doubts[0].say_mr);
  }
  // a reading said for today is still today's
  assert.deepEqual(rec("BP 150 by 100 tha ab 130 by 80 hai", "pnc"), { type: "pnc", bp_sys: 130, bp_dia: 80 });
  assert.equal(rec("BP 140 by 90 tha, aaj 130 by 80", "anc").bp_source, "today");
  assert.deepEqual(read("BP kal 170/110 tha hospital mein", "anc").doubts, []);
});

test("P1-4: twins keep the lower weight and ask for a separate visit per baby", () => {
  const cases = [["dono judwa bachche, pehle ka wajan 2500 doosre ka 1600", 1600], ["जुड़वा बच्चे हैं, एक का वजन दो किलो, दूसरे का एक किलो आठ सौ ग्राम", 1800], ["twins first baby 2.2 kg second baby 1.9 kg", 1900], ["twins first baby 1.9 kg second baby 2.2 kg", 1900]];
  for (const [s, g] of cases) {
    const r = read(s, "newborn");
    assert.equal(r.record.weight_g, g, s);
    const d = r.doubts.find((x) => x.code === "twins");
    assert.ok(d, s);
    assert.equal(d.field, "weight_g");
    assert.equal(d.heard, String(g));
    assert.match(d.say_en, /separate visit for each baby/);
    assert.ok(d.say_hi && d.say_mr);
  }
  assert.deepEqual(read("twins nahi hai, wajan 2500", "newborn").doubts, []);
});

test("P2-1: 'din paanch nahi chhe', 'baby 5 din nahi 6 din ka hai' is day 6", () => {
  assert.deepEqual(rec("din paanch nahi chhe", "newborn"), { type: "newborn", day: 6 });
  assert.deepEqual(rec("baby 5 din nahi 6 din ka hai", "newborn"), { type: "newborn", day: 6 });
  assert.equal(rec("baby din saat ka hai", "newborn").day, 7);
  // "din mein 6 pad", "din bhar" are not a day of life
  assert.equal(rec("Kavita, din mein 6 pad", "pnc").day, undefined);
  assert.equal(rec("din bhar soya", "newborn").day, undefined);
});

test("P2-2: clinical English written in Devanagari reads like the Roman words", () => {
  assert.deepEqual(rec("बेबी ब्रीदिंग फास्ट है", "newborn"), rec("baby breathing fast hai", "newborn"));
  assert.equal(rec("बेबी ब्रीदिंग फास्ट है", "newborn").symptoms.difficulty_breathing, true);
  assert.equal(rec("बेबी को लूज़ मोशन हो रहे हैं", "newborn").symptoms.diarrhoea, true);
  assert.equal(rec("बेबी को जॉन्डिस है", "newborn").symptoms.jaundice, true);
  assert.equal(rec("फीडिंग नॉर्मल है", "newborn").feeding, "good");
  assert.equal(rec("बेबी को फिट्स आए", "newborn").symptoms.convulsions, true);
  assert.equal(rec("रेस्पिरेटरी रेट 64", "newborn").resp_rate, 64);
  assert.equal(rec("टेंपरेचर 38.2", "newborn").temp_c, 38.2);
  // mixed-script phrases keep working
  assert.deepEqual(rec("खून नॉर्मल है", "pnc").symptoms, { heavy_bleeding: false });
  assert.equal(rec("दिन में 6 पैड", "pnc").pads, 6);
  assert.equal(rec("बीपी 140 बटा 90, हीमोग्लोबिन 9", "anc").hb, 9);
  assert.equal(rec("बच्चा नॉर्मल है", "newborn").name, undefined);
});

test("P2-3: 'teen mahine pehle caesarean hua tha' is not month 3", () => {
  assert.deepEqual(rec("teen mahine pehle caesarean hua tha", "anc"), { type: "anc", prev_caesarean: true });
  assert.equal(rec("teen mahine ki pregnancy", "anc").month, 3);
  assert.equal(rec("paanch mahine se", "anc").month, 5);
});

test("finale regression guard: sentences that worked before still work", () => {
  assert.deepEqual(rec("Sunita ka baby, saat din ka hai. Wajan ek kilo saat sau gram. Doodh kam pee raha hai, aur pasli chal rahi hai.", "newborn"),
    { type: "newborn", name: "Sunita", weight_g: 1700, day: 7, feeding: "poor", symptoms: { chest_indrawing: true } });
  assert.deepEqual(rec("तापमान 36.8 साँस 48", "newborn"), { type: "newborn", temp_c: 36.8, resp_rate: 48 });
  assert.deepEqual(rec("Kavita, delivery ko 4 din. Din mein 6 pad. Bukhar 38.6.", "pnc"), { type: "pnc", name: "Kavita", temp_c: 38.6, day: 4, pads: 6, symptoms: { fever: true } });
  assert.equal(rec("vajan paavne don kilo", "newborn").weight_g, 1750);
  assert.equal(rec("vajan deedh kilo", "newborn").weight_g, 1500);
  assert.equal(rec("temperature 38 nahi nahi 37.8", "newborn").temp_c, 37.8);
  assert.equal(rec("bukhar 38 nahi nahi 37.8", "pnc").temp_c, 37.8);
});

test("adversarial P0: a baby who is not breathing, gasping or stops breathing is urgent", () => {
  for (const s of ["baby saans nahi le raha", "baby saans nahi le rahi", "bachche ki saans ruk rahi hai", "baby ki saans band ho gayi thi", "saans ruk ruk ke aa rahi hai",
    "baby is not breathing", "baby stopped breathing", "gasping", "हाँफ रहा है", "साँस नहीं ले रहा", "साँस रुक रही है", "shwas ghet nahi", "श्वास घेत नाही", "श्वास थांबतोय", "baby not breathing properly"]) {
    const r = rec(s, "newborn");
    assert.equal(r.symptoms?.difficulty_breathing, true, s);
    assert.ok(flagCodes(r).includes("nb_difficulty_breathing"), s);
  }
  // its "nahi" denies no other sign
  assert.deepEqual(rec("saans nahi le raha, bukhar nahi", "newborn").symptoms, { difficulty_breathing: true, hot_to_touch: false });
  // a breathing problem said as absent stays absent
  for (const s of ["saans mein koi taklif nahi", "no difficulty breathing", "saans lene mein takleef nahi", "not breathing fast", "breathing not fast", "saans tez nahi hai"]) assert.equal(rec(s, "newborn").symptoms?.difficulty_breathing, false, s);
  for (const s of ["saans theek hai", "breathing normal", "baby breathing fine", "saans theek se le raha hai", "saans band nahi hui", "baby ki saans theek hai, ruk nahi rahi"]) assert.ok(!flagCodes(rec(s, "newborn")).includes("nb_difficulty_breathing"), s);
  assert.deepEqual(rec("saans 48", "newborn"), { type: "newborn", resp_rate: 48 });
});

test("adversarial P1: a fit, unconsciousness, blue lips, bleeding or self-harm said for yesterday still counts", () => {
  assert.equal(rec("baby ko jhatke aaye the kal, aaj nahi", "newborn").symptoms.convulsions, true);
  assert.equal(rec("kal jhatke aaye the, aaj nahi", "newborn").symptoms.convulsions, true);
  assert.equal(rec("kal jhatke aaye the aaj nahi", "pnc").symptoms.convulsions, true);
  assert.equal(rec("the baby had fits yesterday, not today", "newborn").symptoms.convulsions, true);
  assert.equal(rec("baby kal behosh ho gaya tha, aaj nahi", "newborn").symptoms.lethargy, true);
  assert.equal(rec("kal behosh ho gayi thi, aaj nahi", "anc").symptoms.dizziness, true);
  assert.equal(rec("kal honth neele pad gaye the, ab nahi", "newborn").symptoms.cyanosis, true);
  assert.equal(rec("kal khoon gaya tha, aaj nahi", "anc").symptoms.bleeding, true);
  assert.equal(rec("kal aatmahatya ki baat kar rahi thi, aaj nahi", "pnc").symptoms.self_harm, true);
  assert.ok(flagCodes(rec("kal jhatke aaye the, aaj nahi", "newborn")).includes("nb_convulsions"));
  // never said as yes: still no
  assert.equal(rec("kal jhatke nahi aaye the, aaj bhi nahi", "newborn").symptoms.convulsions, false);
  assert.equal(rec("kal se jhatke nahi aaye", "newborn").symptoms.convulsions, false);
  assert.equal(rec("pehle jhatke aaye the? nahi", "newborn").symptoms.convulsions, false);
});

test("adversarial P1: signs that pass (fever, vomiting, sleepiness, dizziness) said for yesterday and denied today are no today", () => {
  assert.equal(rec("bukhar kal tha, aaj nahi hai", "newborn").symptoms.hot_to_touch, false);
  assert.equal(rec("bukhar tha kal, aaj nahi", "pnc").symptoms.fever, false);
  assert.equal(rec("ulti kal hui thi aaj nahi", "newborn").symptoms.vomiting, false);
  assert.equal(rec("kal sust tha, aaj nahi", "newborn").symptoms.lethargy, false);
  assert.equal(rec("kal chakkar aaya tha aaj nahi", "anc").symptoms.dizziness, false);
});

test("live P0: बिल्कुल (absolutely) is an intensifier, negative only with नहीं", () => {
  assert.deepEqual(rec("पेट में बच्चा बिल्कुल ठीक हिल रहा है", "anc"), { type: "anc", fetal_movement: "normal" });
  assert.deepEqual(rec("बिल्कुल ठीक पी रहा है", "newborn"), { type: "newborn", feeding: "good" });
  assert.deepEqual(rec("हां जी बिल्कुल पी रहा है", "newborn"), { type: "newborn", feeding: "good" });
  assert.deepEqual(rec("bilkul theek pee raha hai", "newborn"), { type: "newborn", feeding: "good" });
  assert.equal(rec("baccha bilkul theek hil raha hai", "anc").fetal_movement, "normal");
  for (const s of ["पेट में बच्चा बिल्कुल ठीक हिल रहा है", "बिल्कुल ठीक पी रहा है", "हां जी बिल्कुल पी रहा है"]) assert.deepEqual(flagCodes(rec(s, /पेट/.test(s) ? "anc" : "newborn")), [], s);
  // with नहीं it is still "not at all"
  assert.equal(rec("बिल्कुल नहीं हिल रहा", "anc").fetal_movement, "absent");
  assert.equal(rec("हलचल बिल्कुल नहीं", "anc").fetal_movement, "absent");
  assert.equal(rec("bilkul hil nahi raha", "anc").fetal_movement, "absent");
  assert.equal(rec("बच्चा बिल्कुल नहीं हिल रहा", "newborn").symptoms.lethargy, true);
  assert.equal(rec("दूध बिल्कुल नहीं पी रहा", "newborn").feeding, "none");
  assert.equal(rec("doodh bilkul nahi pee raha", "newborn").feeding, "none");
  assert.equal(rec("बुखार बिल्कुल नहीं है", "newborn").symptoms.hot_to_touch, false);
  assert.equal(rec("झटके बिल्कुल नहीं आए", "newborn").symptoms.convulsions, false);
  assert.deepEqual(rec("सूजन बिल्कुल नहीं", "anc").symptoms, { swelling_face_hands: false, swelling_feet: false });
});

test("live P1: 'no danger signs' / 'sab normal hai' clears the visit type's danger-question signs (beside the record)", () => {
  const NB = ["convulsions", "chest_indrawing", "jaundice_palms_soles", "lethargy"];
  const s = "Pooja's baby, 4 days old, weight 2900 grams, temperature 36.9, breathing 44, feeding well, no danger signs";
  const r = read(s, "newborn");
  assert.deepEqual(r.record, { type: "newborn", name: "Pooja", weight_g: 2900, temp_c: 36.9, resp_rate: 44, day: 4, feeding: "good" });
  assert.deepEqual(r.cleared.codes, NB);
  assert.equal(s.slice(r.cleared.at.start, r.cleared.at.end), "no danger signs");
  assert.deepEqual(read("कोई खतरे का लक्षण नहीं है", "newborn").cleared.codes, NB);
  assert.equal(rec("कोई खतरे का लक्षण नहीं है", "newborn").name, undefined);
  assert.deepEqual(read("कोणतंही धोक्याचं लक्षण नाही", "newborn").cleared.codes, NB);
  assert.equal(rec("कोणतंही धोक्याचं लक्षण नाही", "newborn").name, undefined);
  assert.deepEqual(read("koi khatre ka lakshan nahi", "anc").cleared.codes, ["bleeding", "convulsions", "severe_headache", "blurred_vision"]);
  assert.deepEqual(read("sab normal hai", "pnc").cleared.codes, ["heavy_bleeding", "convulsions", "blurred_vision", "severe_headache", "foul_discharge"]);
  // a sign said in the same visit is never cleared
  const j = read("no danger signs but jhatke aaye the", "newborn");
  assert.equal(j.record.symptoms.convulsions, true);
  assert.ok(!j.cleared.codes.includes("convulsions"));
  assert.ok(!read("jhatke aaye, baaki koi khatre ka lakshan nahi", "newborn").cleared.codes.includes("convulsions"));
  // one sign denied is not "no danger signs"; "BP sab normal" says something else
  assert.equal(read("no fever", "newborn").cleared, null);
  assert.equal(read("bukhar nahi hai", "newborn").cleared, null);
});
