// Speech as browsers write it (no punctuation), negations that belong to the nearest sign, the other
// patient's words, and new sign codes (Dec 12 finale review).
import test from "node:test";
import assert from "node:assert/strict";
import { understand, detectType } from "../public/js/understand.js";
import { checkRecord } from "../public/js/rules.js";

const R = (s, t) => understand(s, t).record;
const S = (s, t) => R(s, t).symptoms || {};
const codes = (r) => checkRecord(r).map((f) => f.code);

test("a negation said after a sign binds to the nearest sign before it, with no punctuation", () => {
  assert.equal(S("नववा महिना आहे सकाळपासून पाणी जातंय कळा अजून सुरू नाहीत", "anc").leaking_fluid, true);
  assert.equal(S("Anjali navva mahina pani jaatay kal paasun dukhat nahi", "anc").leaking_fluid, true);
  assert.equal(S("Vaishali satva mahina Thoda thoda raktasrav hotoy lal daag kapdyavar Pani jat nahi", "anc").bleeding, true);
  const nb = S("बच्चा सातवें दिन का है तापमान सैंतीस दशमलव चार दूध अच्छे से पी रहा पीलिया नहीं झटके भी नहीं आए", "newborn");
  assert.equal(nb.convulsions, false); assert.equal(nb.jaundice, false);
  assert.equal(S("jhatke nahi breathing theek hai", "newborn").convulsions, false);
  const f = R("fits nahi feeding achha hai", "newborn"); assert.equal(f.symptoms.convulsions, false); assert.equal(f.feeding, "good");
  const k = R("the baby is kicking a lot no bleeding no water leaking BP one twenty by eighty", "anc");
  assert.equal(k.fetal_movement, "normal"); assert.equal(k.symptoms.leaking_fluid, false); assert.equal(k.symptoms.bleeding, false);
  assert.equal(k.bp_sys, 120); assert.equal(k.bp_dia, 80);
  assert.equal(S("Varsha baalantpanala aath divas laghvi aapoaap hote thambat nahi", "pnc").incontinence, true);
  assert.equal(S("Baby of Pinky day 18 eyes look yellow palms are not yellow feeding well", "newborn").jaundice_palms_soles, false);
});

test("a 'no' after good feeding does not reach back", () => {
  assert.equal(R("active no lethargy feeding well", "newborn").feeding, "good");
  assert.equal(R("baby feeding well no", "newborn").feeding, "good");
  assert.equal(R("feeding well na haan feeding well bas thoda jaundice hai", "newborn").feeding, "good");
  const r = R("Kamla's baby 6 days old weight 3100 grams temperature 36.9 breathing 42 feeding well no danger signs", "newborn");
  assert.deepEqual({ name: r.name, weight_g: r.weight_g, temp_c: r.temp_c, resp_rate: r.resp_rate, feeding: r.feeding }, { name: "Kamla", weight_g: 3100, temp_c: 36.9, resp_rate: 42, feeding: "good" });
  assert.deepEqual(codes(r), []);
  // still read as poor when the negation is the feeding's
  assert.equal(R("Rekha ka baby, das din, baby feeding theek nahi hai", "newborn").feeding, "poor");
  assert.equal(R("I wouldn't say she is feeding well", "newborn").feeding, "poor");
  assert.equal(R("mother doing KMC baby feeding well", "newborn").name, undefined);
});

test("foetal movement: 'lekin kam' is reduced, 'bilkul nahi hil raha' is absent", () => {
  assert.equal(R("bachcha pet mein hil raha hai lekin kam", "anc").fetal_movement, "reduced");
  assert.equal(R("bachcha hil raha hai magar pehle se kam", "anc").fetal_movement, "reduced");
  assert.equal(R("बिल्कुल नहीं हिल रहा", "anc").fetal_movement, "absent");
  assert.equal(R("bilkul nahi hil raha", "anc").fetal_movement, "absent");
});

test("the other patient's words are returned in `others`, and stay out of the record", () => {
  const o = (s, t) => understand(s, t).others.map(({ who, text }) => ({ who, text }));
  assert.deepEqual(o("सुनीता का बेबी 7 दिन का है, सुनीता को बहुत खून जा रहा है और चक्कर आ रहे हैं", "newborn"), [{ who: "mother", text: "सुनीता को बहुत खून जा रहा है और चक्कर आ रहे हैं" }]);
  assert.deepEqual(o("Sunita ko bahut khoon aa raha hai, behosh si ho rahi hai", "newborn"), [{ who: "mother", text: "Sunita ko bahut khoon aa raha hai, behosh si ho rahi hai" }]);
  assert.deepEqual(o("maa behosh ho gayi", "newborn"), [{ who: "mother", text: "maa behosh ho gayi" }]);
  assert.deepEqual(o("maa keh rahi hai mar jaana chahti hoon", "newborn"), [{ who: "mother", text: "maa keh rahi hai mar jaana chahti hoon" }]);
  assert.deepEqual(o("mom is bleeding a lot", "newborn"), [{ who: "mother", text: "mom is bleeding a lot" }]);
  const u = understand("baby 5 din ka, maa ko bahut khoon aa raha hai, baby theek hai", "newborn");
  assert.deepEqual(u.record, { type: "newborn", day: 5 });
  assert.deepEqual(u.others.map((x) => x.text), ["maa ko bahut khoon aa raha hai"]);
  const { start, end, text } = u.others[0]; assert.equal("baby 5 din ka, maa ko bahut khoon aa raha hai, baby theek hai".slice(start, end), text);
  const p = understand("Meena prasav ke baad 4 din, baby ko bukhar hai, Meena ko bhi bukhar 101", "pnc");
  assert.deepEqual(p.others.map(({ who, text }) => ({ who, text })), [{ who: "baby", text: "baby ko bukhar hai" }]);
  assert.equal(p.record.symptoms.fever, true);
  assert.deepEqual(o("Meena 4 din, theek hai, baby ko jhatke aa rahe hain", "pnc"), [{ who: "baby", text: "baby ko jhatke aa rahe hain" }]);
  assert.deepEqual(o("Sunita ka baby 5 din ka hai, saas ko bukhar hai", "newborn"), []); // other relatives are not listed
});

test("new sign codes: vision_dark, palpitations, breathless_rest, cord_bleeding", () => {
  for (const s of ["aankh ke saamne andhera aata hai", "aankhon ke aage andhera chha jata hai", "आँखों के सामने अंधेरा आता है", "डोळ्यासमोर अंधारी येते", "andhari yete"]) {
    for (const t of ["anc", "pnc"]) { const y = S(s, t); assert.equal(y.vision_dark, true, `${t} ${s}`); assert.equal(y.dizziness, true, `${t} ${s}`); }
  }
  for (const s of ["dil zor se dhadakta hai", "dhak dhak hota hai", "ghabrahat hoti hai", "dhadkan tez hai", "छाती धडधडते"]) for (const t of ["anc", "pnc"]) assert.equal(S(s, t).palpitations, true, `${t} ${s}`);
  for (const s of ["aaram karte hue bhi saans phoolti hai", "baithe baithe saans phoolti", "lete hue bhi saans phoolti hai"]) for (const t of ["anc", "pnc"]) { const y = S(s, t); assert.equal(y.breathless_rest, true, s); assert.equal(y.breathless, true, s); }
  assert.equal(S("aaram se saans le rahi hai saatva mahina", "anc").breathless_rest, undefined);
  // blood alone is cord_bleeding only (clinical round 4); with pus or redness both
  for (const s of ["baby ki naal se khoon aa raha hai", "cord is bleeding", "नाल से खून आ रहा है"]) { const y = S(s, "newborn"); assert.equal(y.cord_bleeding, true, s); assert.equal(y.cord_pus, undefined, s); }
  assert.equal(S("no cord bleeding no eye discharge", "newborn").cord_bleeding, undefined); // a denial stays cord_pus: false
});

test("Roman spellings, corrections, hiccups, months, ages, weights", () => {
  for (const s of ["diarrhea with blood", "bloody stools", "loose motion with blood", "dast mein khoon", "खून वाले दस्त"]) assert.equal(S(s, "newborn").blood_stool, true, s);
  assert.equal(S("neeche se paani aa raha hai", "anc").leaking_fluid, true);
  assert.equal(S("kharr kharr awaaz aa rahi hai naak phoolti hai", "newborn").difficulty_breathing, true);
  assert.equal(S("ghurr ghurr kar raha hai", "newborn").difficulty_breathing, true);
  assert.equal(S("breathing with pauses", "newborn").difficulty_breathing, true);
  assert.equal(S("rang thoda neela sa pad gaya", "newborn").cyanosis, true);
  assert.equal(S("she cant see properly", "anc").blurred_vision, true);
  assert.equal(S("saaf nahi dikhta", "anc").blurred_vision, true);
  assert.equal(S("chhati mein gaanth hai laal ho gayi", "pnc").breast_problem, true);
  for (const s of ["can't wake the baby", "baby ko jagaana mushkil hai", "बच्चे को जगाना मुश्किल है"]) assert.equal(S(s, "newborn").lethargy, true, s);
  assert.equal(S("belly button red and smelly", "newborn").cord_pus, true);
  assert.equal(S("changing pads every hour", "pnc").heavy_bleeding, true);
  assert.equal(S("bleeding bahut hai no I mean bleeding is normal now", "pnc").heavy_bleeding, false);
  assert.equal(S("bleeding normal hai matlab bahut bleeding ho rahi hai", "pnc").heavy_bleeding, true);
  // hiccups are not fits; a fit someone else saw is asked again, never recorded as absent
  let u = understand("jhatke jaisa laga par hichki thi", "newborn");
  assert.equal(u.record.symptoms?.convulsions, undefined); assert.ok(u.doubts.some((d) => d.code === "convulsions"));
  u = understand("saas says baby had fits but I didn't see", "newborn");
  assert.equal(u.record.symptoms?.convulsions, undefined); assert.ok(u.doubts.some((d) => d.code === "convulsions"));
  for (const [s, m] of [["saatwa mahina", 7], ["aathwa mahina", 8], ["chhatwa mahina", 6], ["nauwa mahina", 9]]) assert.equal(R(s, "anc").month, m, s);
  assert.equal(R("umar sattrah saal hai saatva mahina", "anc").age, 17);
  assert.equal(R("wajan kilo and a half", "newborn").weight_g, 1500);
  u = understand("baby weighs 4 pounds", "newborn");
  assert.equal(u.record.weight_g, undefined); assert.ok(u.doubts.some((d) => d.field === "weight"));
});

test("names: surnames, a relative's name, words that are never names", () => {
  assert.equal(R("Sunita Sharma ka baby 5 din ka", "newborn").name, "Sunita");
  assert.equal(R("Rekha Patil cha baal saat divas", "newborn").name, "Rekha");
  assert.equal(R("pati ka naam Ramesh hai, Sunita ka baby 5 din", "newborn").name, "Sunita");
  assert.equal(R("Thik hai baby 5 din ka", "newborn").name, undefined);
  assert.equal(R("Haan baby 5 din ka", "newborn").name, undefined);
});

test("ASHA end-user round: honorifics, the mother after birth, sign flips, BP on the card, Marathi days", () => {
  // names: honorifics, polite possessives and surnames are not the name
  assert.equal(R("सुनीता पवार यांचं बाळ आज सातवा दिवस", "newborn").name, "Sunita");
  assert.equal(R("सुनीता पवार यांचं बाळ आज सातवा दिवस", "newborn").day, 7);
  assert.equal(R("रेखा ताईंचं बाळ", "newborn").name, "Rekha");
  assert.equal(R("बेबी ऑफ़ अश्विनी डिलिव्हरी 5 तारखेला झाली", "newborn").name, "Ashvini");
  assert.equal(R("बेबी ऑफ़ अश्विनी डिलिव्हरी 5 तारखेला झाली", "newborn").day, undefined); // a date, not a day of life
  assert.equal(R("सुनीता दीदी का बच्चा", "newborn").name, "Sunita");
  assert.equal(R("कार्डवर 130 बाय 90 लिहिलंय", "anc").name, undefined);
  // the mother's heavy bleeding after delivery, said in a newborn visit, goes to `others`
  const s = "सविता गायकवाड डिलिव्हरी होऊन पाच दिवस झाले खूप रक्त जातंय";
  const nb = understand(s, "newborn");
  assert.equal(nb.record.name, "Savita"); assert.equal(nb.record.day, 5);
  assert.deepEqual(nb.others.map(({ who, text }) => ({ who, text })), [{ who: "mother", text: s }]);
  const pnc = R(s, "pnc");
  assert.equal(pnc.symptoms.heavy_bleeding, true); assert.equal(pnc.day, 5);
  assert.deepEqual(understand("baby ki naal se khoon aa raha hai, delivery 5 din pehle hui", "newborn").others, []); // the baby's cord
  // sign flips
  const b = R("baby weight 3.1 kg temperature normal breathing normal feeding good", "newborn");
  assert.notEqual(b.symptoms?.difficulty_breathing, true); assert.equal(b.feeding, "good"); assert.equal(b.weight_g, 3100);
  assert.equal(R("दूध ठीक पी रहा है कोई खतरा नहीं", "newborn").feeding, "good");
  assert.equal(S("चक्कर येते बाकी नाही", "pnc").dizziness, true);
  assert.equal(S("chakkar aate hain baaki kuch nahi", "pnc").dizziness, true);
  // BP written on the card
  for (const t of ["कार्ड पे लिखा है 130 बाई 90", "card pe likha hai 130 by 90", "कार्डवर 130 बाय 90 लिहिलंय"]) {
    const r = R(t, "anc"); assert.deepEqual([r.bp_sys, r.bp_dia, r.bp_source], [130, 90, "card"], t);
  }
  // Marathi ordinal days, the navel, nothing measured
  for (const [t, d] of [["बाळ एकविसावा दिवस", 21], ["बाळ अठ्ठाविसावा दिवस", 28], ["बाळ सातवा दिवस", 7], ["बाळ चौदावा दिवस", 14], ["बाळ तिसरा दिवस", 3]]) assert.equal(R(t, "newborn").day, d, t);
  assert.equal(R("बेचाळिसावा दिवस", "pnc").day, 42);
  assert.equal(S("बेंबीतून पू येतोय", "newborn").cord_pus, true);
  assert.equal(S("बेंबी लाल झाली आहे", "newborn").cord_pus, true);
  const nm = R("वजन नहीं लिया मशीन खराब है", "newborn"); assert.equal(nm.weight_g, undefined);
  const bp = R("बीपी नहीं किया मशीन खराब है", "anc"); assert.equal(bp.bp_sys, undefined);
});

test("ASHA end-user round 2: honorifics glued to names, chatter, a reading after 'no fever', Devanagari 'no danger sign', not felt yet, delivery date", () => {
  assert.equal(R("शांताबाईंचं बाळ सातवा दिवस", "newborn").name, "Shanta");
  assert.equal(R("कमल आक्कांचं बाळ सातवा दिवस", "newborn").name, "Kamal");
  assert.equal(R("सुनीता मावशींचं बाळ", "newborn").name, "Sunita");
  assert.equal(R("रेखा काकूंचं बाळ", "newborn").name, "Rekha");
  assert.equal(R("हो हो बसा", "newborn").name, undefined);
  assert.equal(R("हो हो बसा रेखाचं बाळ पाचवा दिवस", "newborn").name, "Rekha");
  const t = R("रेखाचं बाळ पाचवा दिवस वजन 2 किलो 700 ताप नाही 36.7", "newborn");
  assert.deepEqual([t.temp_c, t.symptoms.hot_to_touch, t.weight_g, t.day], [36.7, false, 2700, 5]);
  for (const s of ["नो डेंजर साइन", "नो डेंजर साईन बाळ ठीक आहे", "no danger sign"]) assert.ok(understand(s, "newborn").cleared, s);
  assert.equal(R("अजून हालचाल नाही जाणवत पाचवा महिना", "anc").fetal_movement, "not_yet");
  assert.equal(R("abhi harkat mehsoos nahi hoti chautha mahina", "anc").fetal_movement, "not_yet");
  assert.equal(R("बाळाची हालचाल नाही", "anc").fetal_movement, "absent");
  assert.equal(R("kal se bachcha hil nahi raha", "anc").fetal_movement, "absent");
  assert.deepEqual(understand("डिलिव्हरी 5 तारखेला झाली", "newborn").birthDate, { day: 5 });
  assert.deepEqual(understand("paanch tarikh ko hui delivery", "newborn").birthDate, { day: 5 });
  assert.equal(understand("5 तारखेला ताप आला", "newborn").birthDate, null);
});

test("ASHA end-user round 3: birth weight markers, temperature said as two numbers, 'no danger sign' in a long phrase, 'I'll tell later'", () => {
  let r = R("डिस्चार्ज कार्ड वर जन्माचं वजन 2 किलो 600 आज वजन 2 किलो 550", "newborn");
  assert.deepEqual([r.birth_weight_g, r.weight_g, r.name], [2600, 2550, undefined]);
  r = R("डिस्चार्ज कार्ड वर 2 किलो 600", "newborn"); assert.deepEqual([r.birth_weight_g, r.weight_g], [2600, undefined]);
  r = R("जन्माचं वजन 2 किलो 600", "newborn"); assert.deepEqual([r.birth_weight_g, r.name], [2600, undefined]);
  r = R("जन्मतः वजन 2 किलो 600 आता 2 किलो 500", "newborn"); assert.deepEqual([r.birth_weight_g, r.weight_g], [2600, 2500]);
  r = R("हॉस्पिटल मध्ये वजन 2 किलो 600 होतं आज 2 किलो 550", "newborn"); assert.deepEqual([r.birth_weight_g, r.weight_g], [2600, 2550]);
  r = R("janam ke samay wajan 2600 gram aaj 2550", "newborn"); assert.deepEqual([r.birth_weight_g, r.weight_g], [2600, 2550]);
  r = R("discharge card pe 2 kilo 600 likha hai aaj 2 kilo 550", "newborn"); assert.deepEqual([r.birth_weight_g, r.weight_g], [2600, 2550]);
  r = R("janma vajan 2 kilo 600", "newborn"); assert.deepEqual([r.birth_weight_g, r.name], [2600, undefined]);
  assert.equal(R("aankh se discharge aa raha hai wajan 2 kilo 600", "newborn").weight_g, 2600); // an eye discharge is not the discharge card
  for (const s of ["तापमान छत्तीस सात", "taapmaan chhattis saat", "temperature thirty six seven", "तापमान छत्तीस दशांश सात", "तापमान छत्तीस दशमलव सात", "temperature 36 7"]) assert.equal(R(s, "newborn").temp_c, 36.7, s);
  r = R("temperature 36 saans 44", "newborn"); assert.deepEqual([r.temp_c, r.resp_rate], [36, 44]);
  r = R("temperature 37 7 din ka baby", "newborn"); assert.deepEqual([r.temp_c, r.day], [37, 7]);
  assert.ok(understand("रेखाचं बाळ पाचवा दिवस वजन 2 किलो 700 दूध ठीक पी रहा है नो डेंजर साइन", "newborn").cleared);
  for (const s of ["नंतर सांगते", "baad mein batati hoon", "वजन बाद में बताती हूँ"]) { r = R(s, "newborn"); assert.deepEqual(Object.keys(r), ["type"], s); }
});

test("ASHA end-user round 4: card and 'taken' words are not names, swelling said by body part, fragments joined", () => {
  for (const s of ["बीपी कार्डवर 130 बाय 90", "बीपी कार्ड वर 130 बाय 90", "कार्डवरचा आहे बीपी 130 बाय 90", "बीपी आज घेतला 120 बाय 80"]) assert.equal(R(s, "anc").name, undefined, s);
  for (const [s, feet, face] of [["पैरों में सूजन है दो-तीन दिन से चेहरे पे नहीं", true, false], ["पैरों में सूजन है हाथ पे नहीं", true, false], ["पायांना सूज आहे चेहऱ्यावर नाही", true, false]]) {
    const y = S(s, "anc"); assert.deepEqual([y.swelling_feet, y.swelling_face_hands], [feet, face], s);
  }
  assert.equal(R("वजन तीन किलो सौ ग्राम है", "newborn").weight_g, 3100);
  assert.equal(R("तीन किलो सौ ग्राम", "newborn").weight_g, 3100);
});

test("clinical round 4: blood from the navel, calf pain in pregnancy, movement not felt yet, no machine", () => {
  for (const s of ["बेंबीतून रक्त येतंय", "blood coming from the navel", "belly button is bleeding", "naabhi se khoon aa raha hai"]) {
    const y = S(s, "newborn"); assert.equal(y.cord_bleeding, true, s); assert.equal(y.cord_pus, undefined, s); // blood alone is not an infected cord
  }
  for (const s of ["बाळाच्या नाळेतून पू आणि रक्त येतंय", "cord is red and bleeding"]) { const y = S(s, "newborn"); assert.deepEqual([y.cord_bleeding, y.cord_pus], [true, true], s); }
  assert.equal(S("her calf is swollen and painful", "anc").calf_pain, true);
  assert.equal(S("her calf is swollen and painful", "anc").abdominal_pain, undefined);
  const c = S("पिंडली में दर्द और सूजन", "anc"); assert.deepEqual([c.calf_pain, c.abdominal_pain, c.swelling_feet], [true, undefined, undefined]);
  assert.equal(S("painful", "anc").abdominal_pain, undefined);
  assert.equal(R("26 weeks, she has not felt the baby move yet", "anc").fetal_movement, "not_yet");
  assert.equal(R("not yet felt the baby move, 20 weeks", "anc").fetal_movement, "not_yet");
  assert.equal(R("बच्चा अभी हिलता नहीं पांचवां महीना", "anc").fetal_movement, "not_yet");
  assert.equal(R("बच्चा अभी हिलता नहीं आठवां महीना", "anc").fetal_movement, "absent"); // late in pregnancy "not moving now" stays the danger
  assert.equal(R("बच्चा कल से हिलता नहीं", "anc").fetal_movement, "absent");
  for (const s of ["मशीन नहीं है", "बीपी मशीन नाही", "no BP machine", "बीपी घेतला नाही"]) assert.deepEqual(Object.keys(R(s, "anc")), ["type"], s);
});

test("round 4 judges: cord, swelling compounds, eye/chest, Roman Marathi numbers, refusals, the mother's words, lexicon, colds, dates", () => {
  // cord: bleeding never implies pus; a denied bleeding is nothing
  for (const s of ["cord is dry no bleeding", "naal se khoon nahi aa raha", "khoon nahi naal sukhi hai"]) { const y = S(s, "newborn"); assert.notEqual(y.cord_bleeding, true, s); assert.notEqual(y.cord_pus, true, s); }
  // swelling of hands and feet together shares the negation
  for (const s of ["haath pair mein sujan nahi", "हाथ पैर में सूजन नहीं", "hath pair par sujan nahi", "no swelling of hands and feet"]) { const y = S(s, "anc"); assert.deepEqual([y.swelling_face_hands, y.swelling_feet], [false, false], s); }
  assert.equal(S("डोळ्यातून पिवळं पाणी येतं", "newborn").jaundice, undefined);
  assert.equal(S("डोळ्यातून पिवळं पाणी येतं", "newborn").eye_discharge, true);
  assert.equal(S("chhati mein dard hai saans lene mein", "pnc").breast_problem, undefined);
  let r = R("BP ekshe chalis baay navvad", "anc"); assert.deepEqual([r.bp_sys, r.bp_dia], [140, 90]);
  assert.equal(S("paay suje aahet", "anc").swelling_feet, true); assert.equal(S("paayala suj nahi", "anc").swelling_feet, false);
  for (const s of ["the baby refuses feeds", "बच्चा दूध पीने से मना कर रहा है", "बाळ दूध प्यायला नकार देतंय", "doodh pine se mana kar raha hai", "chusta nahi", "refuses milk", "not drinking milk since morning", "baby feeding well uh I mean not feeding at all since last night"]) assert.equal(R(s, "newborn").feeding, "none", s);
  for (const s of ["feeding very little", "drinks only a little milk"]) assert.equal(R(s, "newborn").feeding, "poor", s);
  // the mother's words in a baby's visit
  let u = understand("बच्चा 5 दिन का ठीक है मां का बीपी 160 बाय 110 है सिर दर्द", "newborn");
  assert.deepEqual(u.others.map((o) => o.who), ["mother"]); assert.equal(u.record.bp_sys, undefined);
  u = understand("सुनीता का बच्चा 5 दिन का ठीक है सुनीता बेहोश हो गई थी", "newborn");
  assert.deepEqual(u.others.map((o) => o.text), ["सुनीता बेहोश हो गई थी"]); assert.equal(u.record.symptoms?.lethargy, undefined);
  u = understand("sunita ka baby 5 din ka sunita ko bahut khoon ja raha hai", "newborn"); assert.deepEqual(u.others.map((o) => o.who), ["mother"]);
  assert.equal(R("maa kehti hai raat ko jhatke aaye the", "newborn").symptoms.convulsions, true); // what she reports is the baby's
  u = understand("आईचं बीपी 160 बाय 110 बाळ 5 दिवसांचं", "newborn"); assert.deepEqual(u.others.map((o) => o.who), ["mother"]);
  assert.equal(detectType("आईचं बीपी 160 बाय 110 बाळ 5 दिवसांचं"), "newborn");
  assert.equal(R("maa ka temperature 38.5 hai, baby ka 37", "newborn").temp_c, 37);
  // Roman lexicon
  assert.equal(S("bachche ke hoth neele pad gaye", "newborn").cyanosis, true);
  assert.equal(S("rota nahi bas pada rehta hai", "newborn").lethargy, true);
  assert.equal(S("khudko nuksan pahunchane ki baat karti hai", "pnc").self_harm, true);
  assert.equal(S("dhabbe aa rahe hain", "anc").bleeding, true);
  assert.equal(S("sar phat raha hai dard se", "anc").severe_headache, true);
  assert.equal(S("aankhon ke saamne tare dikhte hain", "anc").blurred_vision, true);
  assert.equal(S("pair mein ek taraf sujan aur dard", "pnc").calf_pain, true);
  for (const s of ["बच्चा 5 दिन का झटके आए पता नहीं क्यों", "बच्चा 5 दिन का झटके आए डॉक्टर को नहीं दिखाया", "बच्चा 5 दिन का झटके आए किसी ने नहीं देखा"]) assert.equal(R(s, "newborn").name, undefined, s);
  // a cold (the illness, the weather) is not a cold baby; a cold baby still is
  for (const s of ["has a slight cold and cough", "baby has a cold", "caught a cold", "thand lag gayi", "ठंड लग गई", "sardi khansi", "it is very cold outside", "cold weather"]) assert.notEqual(S(s, "newborn").cold_to_touch, true, s);
  for (const s of ["baby feels cold to touch", "hands and feet cold", "thanda hai", "बच्चा ठंडा है"]) assert.equal(S(s, "newborn").cold_to_touch, true, s);
  assert.equal(S("has a slight cold and cough", "newborn").cough, true);
  assert.deepEqual(understand("has a slight cold and cough no danger signs", "newborn").unread, []);
  // chatter after a name, dates, ages
  for (const s of ["Sita ka baby 5 din. Amma ji aap baithiye", "Sita ka baby 5 din. अम्मा जी आप बैठिए दो मिनट", "Sita ka baby 5 din. Gita didi zara pankha chala do"]) assert.equal(R(s, "newborn").name, "Sita", s);
  for (const s of ["born on 5th December baby feeding well", "Monday visit baby 5 days old"]) assert.equal(R(s, "newborn").name, undefined, s);
  assert.deepEqual(understand("born on 5th December baby feeding well", "newborn").birthDate, { day: 5 });
  assert.equal(R("C-section 5 days ago baby feeding well", "newborn").day, 5);
  assert.equal(R("delivered 5 days ago", "pnc").day, 5);
  assert.equal(R("born yesterday", "newborn").day, 1); assert.equal(R("born today", "newborn").day, 0);
  assert.equal(R("Hi, I'm visiting Priya, her baby is 5 days old", "newborn").name, "Priya");
});
