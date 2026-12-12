// The judges' sweeps (build-depth round 4, adversarial round 4), ported as gates: each must stay at 0.
// They are fixed lists (no randomness), copied from the judges' scripts on Dec 12.
import test from "node:test";
import assert from "node:assert/strict";
import { understand } from "../public/js/understand.js";
import { checkRecord } from "../public/js/rules.js";

const refer = (s, t) => checkRecord(understand(s, t).record).filter((f) => f.severity === "refer_now").map((f) => f.code);
const lvl = (s, t) => { const f = checkRecord(understand(s, t).record); return f.some((x) => x.urgent) ? 3 : f.some((x) => x.severity === "refer_now") ? 2 : f.length ? 1 : 0; };

// fn.mjs: a danger sign said after a negated sign or a "na X na Y" list is never lost
test("judge sweep fn: 0 danger signs lost after a negation or a na/na list", () => {
  const D = {
  newborn: { neg: ["bukhar nahi", "na bukhar na jhatke", "no fever", "बुखार नहीं", "ना बुखार ना झटके", "ताप नाही", "jhatke nahi aaye", "ulti nahi"],
    pos: ["chhati andar ja rahi hai", "saans tez chal rahi hai", "doodh nahi pee raha", "talve peele hain", "naal se pus aa raha hai", "छाती अंदर धँस रही है", "साँस तेज़ चल रही है", "बाळ दूध पीत नाही", "chest is going in", "baby is not feeding"] },
  anc: { neg: ["sujan nahi", "na sujan na sar dard", "no headache", "सूजन नहीं", "ना सूजन ना सिरदर्द", "डोकेदुखी नाही", "bukhar nahi"],
    pos: ["khoon aa raha hai", "paani ja raha hai", "bachcha hil nahi raha", "jhatke aaye", "खून आ रहा है", "पानी जा रहा है", "रक्तस्राव होतोय", "she is bleeding", "baby is not moving"] },
  pnc: { neg: ["bukhar nahi", "na bukhar na sar dard", "no fever", "ताप नाही", "ना बुखार ना दर्द"],
    pos: ["bahut khoon ja raha hai", "har ghante pad bhar jata hai", "jhatke aaye", "बहुत खून जा रहा है", "खूप रक्त जातंय", "she is bleeding heavily", "badboo wala paani aa raha hai"] },
};
  const CONN = ["", "bas", "lekin", "par", "बस", "पण", "but", "aur", "sirf"];
  const lost = [];
  for (const [t, { neg, pos }] of Object.entries(D)) for (const a of neg) for (const c of CONN) for (const p of pos) {
    const alone = refer(p, t); if (!alone.length) continue;
    const s = `${a} ${c} ${p}`.replace(/\s+/g, " "); const got = refer(s, t);
    if (!alone.every((x) => got.includes(x))) lost.push(`${t} | ${s}`);
  }
  assert.deepEqual(lost, []);
});

// eng.mjs: English negations flag nothing
test("judge sweep eng: 0 flags on negated English signs", () => {
  const T = { newborn: ["fits", "convulsions", "fever", "loose motions", "diarrhoea", "vomiting", "jaundice", "fast breathing", "chest indrawing", "pus from the cord", "bleeding from the cord", "eye discharge"], anc: ["bleeding", "headache", "blurred vision", "swelling", "fits", "fever", "water leaking", "abdominal pain", "breathlessness"], pnc: ["bleeding", "fever", "foul smelling discharge", "fits", "headache", "breast pain", "calf pain"] };
  const forms = (x) => [`no ${x}`, `not having ${x}`, `doesn't have ${x}`, `there is no ${x}`, `without any ${x}`, `she denies ${x}`, `no ${x} at all`, `${x} is not there`, `never had ${x}`, `${x} none`];
  const bad = [];
  for (const [t, xs] of Object.entries(T)) for (const x of xs) for (const s of forms(x)) { const f = checkRecord(understand(s, t).record).filter((z) => z.severity === "refer_now" || z.severity === "watch"); if (f.length) bad.push(`${t} | ${s} -> ${f.map((z) => z.code).join(",")}`); }
  assert.deepEqual(bad, []);
});

// sweep.mjs / sweep2.mjs: a positive phrase and a negated sign, in either order, are never worse than their parts
test("judge sweeps 1 and 2: 0 combinations worse than their parts", () => {
  const sets = {
  anc: { pos: ["bachcha hil raha hai", "बच्चा हिल रहा है", "बाळ हलतंय", "baby is moving well", "bachcha theek se hilta hai", "बाळाची हालचाल चांगली आहे", "bp ek sau bees by assi", "बीपी एक सौ बीस बटा अस्सी"],
         neg: ["khoon nahi", "खून नहीं", "रक्त नाही", "bleeding nahi", "paani nahi", "पानी नहीं", "pani nahi", "sujan nahi", "सूजन नहीं", "सूज नाही", "dard nahi", "दर्द नहीं", "jhatke nahi", "झटके नहीं", "bukhar nahi", "बुखार नहीं", "ताप नाही", "no bleeding", "no pain", "koi takleef nahi", "कोई तकलीफ नहीं", "chakkar nahi", "चक्कर नहीं", "ulti nahi", "dhundhla nahi", "धुंधला नहीं"] },
  newborn: { pos: ["doodh achha pee raha hai", "दूध अच्छे से पी रहा है", "बाळ दूध चांगलं पितं", "baby feeding well", "saans theek hai", "साँस ठीक है", "naal sukhi hai", "नाळ सुकली आहे", "baby active hai", "बच्चा रो रहा है ज़ोर से"],
             neg: ["khoon nahi", "खून नहीं", "रक्त नाही", "bukhar nahi", "बुखार नहीं", "ताप नाही", "jhatke nahi", "झटके नहीं", "ulti nahi", "उलटी नाही", "dast nahi", "दस्त नहीं", "peela nahi", "पीलिया नहीं", "kavil nahi", "pus nahi", "पू नाही", "no fever", "no fits", "sujan nahi", "thanda nahi", "ठंडा नहीं", "garam nahi"] },
  pnc: { pos: ["bachcha doodh pee raha hai", "stan theek hai", "स्तन ठीक है", "khana kha rahi hai", "bp ek sau das by sattar", "मूड ठीक है", "baby feeding well"],
         neg: ["khoon nahi", "खून नहीं", "रक्त नाही", "bukhar nahi", "बुखार नहीं", "ताप नाही", "jhatke nahi", "dard nahi", "दर्द नहीं", "badboo nahi", "वास नाही", "sar dard nahi", "सूजन नहीं", "no bleeding", "pad kam hai"] },
};
  const bad = [];
  for (const [t, { pos, neg }] of Object.entries(sets)) for (const p of pos) for (const q of neg) {
    const a = lvl(p, t), b = lvl(q, t);
    for (const s of [`${p} ${q}`, `${q} ${p}`]) if (lvl(s, t) > Math.max(a, b)) bad.push(`${t} | ${s}`);
  }
  assert.deepEqual(bad, []);
});

// adversarial round 4, p4/p5: a sign said with its own verb, then something else denied, stays a danger sign
// (in the record, or in `others` when it is the mother's words in a baby's visit)
const FLIPPED = [
"newborn::baby 5 din jhatke aaye kuch samajh nahi aaya",
"newborn::बच्चा 5 दिन का झटके आए कुछ समझ नहीं आया",
"newborn::बच्चा 5 दिन का झटके आए पता नहीं क्यों",
"newborn::बच्चा 5 दिन का झटके आए मुझे कुछ नहीं पता",
"pnc::Meena 3 din bahut khoon band nahi ho raha",
"pnc::मीना 3 दिन बहुत खून बंद नहीं हो रहा",
"pnc::मीना 3 दिन खून बहुत जा रहा है रुक नहीं रहा",
"pnc::मीना 3 दिन से बहुत खून जा रहा है रुकता ही नहीं",
"newborn::बच्चा 5 दिन पसली चल रही है ठीक नहीं हो रही",
"newborn::बच्चा 5 दिन पसली चल रही है कोई फर्क नहीं पड़ा",
"newborn::बच्चा 5 दिन बुखार है उतर नहीं रहा",
"newborn::बाळ 5 दिवस झटके आले काही कळलं नाही",
"pnc::मीना 3 दिवस खूप रक्त जातंय थांबत नाही",
"anc::रेखा 8 महीने सिर में बहुत दर्द है जा नहीं रहा",
"anc::रेखा 8 महीने बहुत उल्टी कुछ नहीं टिकता",
"anc::रेखा 8 महीने बहुत उल्टी हो रही है कुछ भी पेट में नहीं रुकता",
"newborn::बच्चा 5 दिन मां कह रही है मर जाना चाहती हूं",
"newborn::baby 5 din maa keh rahi hai mar jaana chahti hoon",
"newborn::बच्चा 5 दिन का दूध नहीं पी रहा कुछ समझ नहीं आ रहा",
"newborn::बच्चा 5 दिन का झटके आए डॉक्टर को नहीं दिखाया",
"newborn::बच्चा 5 दिन का बुखार है दवाई नहीं दी",
"newborn::बच्चा 5 दिन का पसली चल रही है अस्पताल नहीं गए",
"newborn::बच्चा 5 दिन का सुस्त है उठ नहीं रहा",
"newborn::बच्चा 5 दिन का झटके आए किसी ने नहीं देखा",
"newborn::बच्चा 5 दिन का पीलिया है तलवे तक कम नहीं हुआ",
"newborn::baby 5 din jhatke aaye doctor ko nahi dikhaya",
"newborn::baby 5 din bukhar hai dawai nahi di",
"newborn::baby 5 din ka saans tez hai abhi tak koi dawa nahi",
"pnc::मीना 3 दिन बहुत खून जा रहा है अस्पताल नहीं गई",
"pnc::मीना 3 दिन बहुत खून कम नहीं हुआ",
"pnc::मीना 3 दिन तेज बुखार है उतरा नहीं",
"anc::रेखा 8 महीने खून आ रहा है रुका नहीं",
"anc::रेखा 8 महीने झटके आए होश नहीं आया",
"anc::रेखा 8 महीने बच्चा हिल नहीं रहा कल से कुछ पता नहीं चला",
"pnc::मीना 3 दिवस खूप रक्त जातंय बंद होत नाही"
];
test("adversarial r4: every 'flipped' sentence still flags its sign (not denied by a later negation)", () => {
  const bad = [];
  for (const l of FLIPPED) {
    const [t, s] = l.split("::"); const u = understand(s, t);
    const own = checkRecord(u.record).length > 0; // vomiting is a "watch" flag; the rest refer
    const other = (u.others || []).some((o) => { const ot = o.who === "mother" ? "pnc" : "newborn"; return checkRecord({ ...understand(o.text, ot).record, type: ot }).some((f) => f.severity === "refer_now"); });
    if (!own && !other) bad.push(l);
  }
  assert.deepEqual(bad, []);
});

// adversarial round 4, inv.mjs: 170 fresh sentences give the same decision without punctuation
const FRESH = [
"newborn::baby 5 din ka, maa ko bahut khoon aa raha hai, baby theek hai",
"newborn::baby 5 din ka, theek hai. maa behosh ho gayi thi kal",
"newborn::baby 6 din ka, maa keh rahi hai mar jaana chahti hoon",
"pnc::Meena 4 din, theek hai, baby ko jhatke aa rahe hain",
"pnc::Meena 4 din, theek hai, baby doodh nahi pee raha",
"pnc::Meena 4 din, theek hai, bachcha doodh nahi pee raha",
"pnc::Meena 4 din, theek hai, uska bachcha bahut peela hai, talwe tak",
"pnc::Meena 4 din theek hai lekin bachche ko bukhar hai",
"pnc::Meena 4 din, sab normal, baby ka saans tez hai aur chhati andar ja rahi hai",
"newborn::baby 5 din ka, sab theek, maa ko tez bukhar hai aur badbu wala paani",
"newborn::baby 5 din, theek. mother has severe headache and blurred vision",
"newborn::baby 5 din, theek, aur Sunita ko jhatke aaye kal",
"newborn::Sunita ka baby 5 din, theek hai, Sunita ko bahut khoon ja raha hai",
"newborn::baby 5 din, theek hai, mummy ka BP 160 by 110 hai",
"newborn::baby 5 din, theek hai, aai la khup raktasrav hot aahe",
"newborn::बाळ पाच दिवसांचं, ठीक आहे, आईला खूप रक्तस्राव होतोय",
"newborn::बच्चा पांच दिन का, ठीक है, मां को बहुत खून जा रहा है",
"newborn::baby 5 din, theek hai, maa ki tabiyat kharab hai, behosh jaisi",
"newborn::baby 5 din, fine. Mother is bleeding a lot and feels faint",
"newborn::baby 5 din fine mother bleeding a lot",
"newborn::baby 5 din, normal, maa ko saans lene me taklif",
"newborn::baby 5 din, normal, maa ke pair mein sujan aur pindli mein dard",
"pnc::Meena 3 din, theek, baby ke potty mein khoon",
"pnc::Meena 3 din, theek, baby ko khoon wali dast",
"pnc::Meena 3 din, theek, baby ki naal se khoon",
"newborn::baby 3 din, potty mein khoon aa raha hai",
"newborn::baby 3 din, diarrhoea with blood",
"newborn::baby 3 din, bloody stool",
"newborn::baby 3 din, khooni dast",
"newborn::baby 3 din, dast mein khoon",
"newborn::baby 3 din, latrine mein khoon",
"newborn::baby 3 din, tatti mein khoon",
"newborn::bal 3 divas, shi madhe rakta",
"newborn::बाळ 3 दिवस, शीमध्ये रक्त",
"anc::Rekha 8 mahine, BP 80 by 50",
"anc::Rekha 8 mahine, BP 85 by 55, chakkar",
"pnc::Meena 2 din, BP 80/50, bahut khoon",
"pnc::Meena 2 din, BP 70 by 40",
"anc::Rekha 8 mahine, BP 90 by 60",
"anc::Rekha 8 mahine, nabz kamzor, haath thande, BP 80 by 50",
"newborn::बच्चा 5 दिन, दूध पीने से मना कर रहा है",
"newborn::baby 5 din, doodh pine se mana kar raha hai",
"newborn::बाळ 5 दिवस, दूध प्यायला नकार देतंय",
"newborn::baby 5 din, maa ka doodh nahi le raha, chhati nahi pakad raha",
"newborn::baby 5 din, chusta nahi",
"newborn::baby 5 din, bachche ke hoth neele pad gaye",
"newborn::baby 5 din, hoth neele hain",
"newborn::baby 5 din, baby ka rang neela pad gaya",
"newborn::baby 5 din, baby ko saans lene mein dikkat",
"newborn::baby 5 din, baby hanf raha hai",
"newborn::baby 5 din, ghar ghar ki awaaz aa rahi hai saans mein",
"newborn::baby 5 din, baby bahut sust hai",
"newborn::baby 5 din, baby rota nahi, bas pada rehta hai",
"newborn::baby 5 din, baby ka sharir akad raha hai",
"newborn::baby 5 din, baby ki aankhein upar chadh jaati hain, haath pair kaanpte hain",
"newborn::baby 5 din, baby ka tapmaan kam hai, thanda pad gaya",
"newborn::baby 5 din, naabhi se badbu aa rahi hai",
"newborn::baby 5 din, chamdi pe phunsiyan, bahut saari, mawaad wali",
"newborn::baby 5 din, aankh lal aur suji hui",
"newborn::baby 5 din, baby ko ulti mein hara paani",
"newborn::baby 5 din, pet bahut fula hua, sakht",
"newborn::baby 2 din, 24 ghante mein peela ho gaya",
"newborn::baby 1 din, janam ke din se peela",
"newborn::baby 5 din, baby ke talwe peele",
"newborn::baby 5 din, mother says baby had a fit last night",
"newborn::baby 5 din, maa kehti hai raat ko jhatke aaye the",
"anc::Rekha 8 mahine, dhabbe aa rahe hain",
"anc::Rekha 8 mahine, thoda khoon dikha",
"anc::Rekha 8 mahine, spotting hai",
"anc::Rekha 8 mahine, neeche se paani ja raha hai",
"anc::Rekha 8 mahine, sar phat raha hai dard se",
"anc::Rekha 8 mahine, aankhon ke saamne tare dikhte hain",
"anc::Rekha 8 mahine, pet mein bachcha kam hil raha hai",
"anc::Rekha 8 mahine, bahut ulti, kuch nahi tikta",
"anc::Rekha 8 mahine, peshab mein jalan aur bukhar",
"anc::Rekha 8 mahine, chehra aur haath suje hue",
"anc::Rekha 8 mahine, chakkar aakar gir gayi",
"anc::Rekha 8 mahine, khoon ki kami, Hb 6",
"anc::Rekha 5 mahine, haath paon thande, pasina, behoshi",
"pnc::Meena 3 din, khoon ke thakke gir rahe hain",
"pnc::Meena 3 din, ek ghante mein pad bhar jaata hai",
"pnc::Meena 3 din, tanke se badbu aur mawaad",
"pnc::Meena 3 din, khudko nuksan pahunchane ki baat",
"pnc::Meena 3 din, bachche ko maar dalne ki baat kar rahi thi",
"pnc::Meena 3 din, saans phool rahi hai, chal nahi pa rahi",
"pnc::Meena 3 din, pair mein ek taraf sujan aur dard",
"pnc::Meena 3 din, stan laal, garam, dard, bukhar",
"pnc::Meena 3 din, BP 90 by 60, chakkar, pasina",
"pnc::Meena 3 din, peshab nahi ho raha",
"anc::Rekha 8 mahine, bahut ulti, kuch nahi tikta",
"anc::Rekha 8 mahine, ulti ho rahi hai, kuch bhi nahi rukta",
"anc::Rekha 8 mahine, bukhar hai, kuch kha nahi rahi",
"newborn::baby 5 din, bukhar hai, koi aur pareshani nahi",
"newborn::baby 5 din, jhatke aaye, kuch samajh nahi aaya",
"newborn::baby 5 din, jhatke aaye, mujhe pata nahi kyun",
"newborn::baby 5 din, pasli chal rahi hai, koi bukhar nahi",
"newborn::baby 5 din, pasli chal rahi hai, kuch nahi kiya abhi tak",
"newborn::baby 5 din, doodh nahi pee raha, pata nahi kyon",
"newborn::baby 5 din, saans tez hai, ruk nahi rahi",
"pnc::Meena 3 din, khoon ja raha hai, ruk nahi raha",
"pnc::Meena 3 din, bahut khoon, band nahi ho raha",
"anc::Rekha 8 mahine, sir dard hai, jaa nahi raha",
"anc::Rekha 8 mahine, sir dard hai, dawai se bhi nahi gaya",
"newborn::baby 5 din, fits came, nothing helped",
"newborn::baby 5 din, chest indrawing, not getting better",
"newborn::baby 5 din, jaundice, not going away",
"pnc::Meena 3 din, bleeding, not stopping",
"newborn::baby 5 din ka, maa ko bahut khoon aa raha hai, baby theek hai",
"newborn::baby 5 din ka, theek hai. maa behosh ho gayi thi kal",
"newborn::baby 6 din ka, maa keh rahi hai mar jaana chahti hoon",
"pnc::Meena 4 din, theek hai, baby ko jhatke aa rahe hain",
"pnc::Meena 4 din, theek hai, baby doodh nahi pee raha",
"anc::Rekha 8 mahine, sab theek, uske 2 saal ke bete ko jhatke aaye",
"newborn::baby 4 din ka, saas tez chal rahi hai",
"newborn::baby 4 din ka, saas bahut tez hai, 70 minute mein",
"newborn::baby maa ke saath so raha hai, 7 din ka, wajan 3 kilo",
"newborn::baby 7 din, saans saath",
"newborn::baby 7 din ka, aisa nahi hai ki doodh nahi pee raha, achha pee raha hai",
"newborn::baby 7 din ka, kya jhatke aaye? nahi. doodh? nahi pee raha",
"newborn::sab theek hai bas thoda jhatke aa rahe the kal raat",
"newborn::baby 3 din ka, kal raat jhatke aaye the, abhi theek hai",
"newborn::baby 3 din ka, bachcha saans nahi le raha",
"newborn::baby 3 din ka, bachche ke hoth neele pad gaye",
"newborn::baby 3 din ka, baby bilkul thanda hai",
"newborn::baby 3 din ka, haath pair thande hain",
"newborn::baby 3 din ka, baby ka pet phool gaya hai aur har baar ulti",
"newborn::baby 3 din ka, weight 1.5",
"newborn::baby 3 din ka, weight 15 sau gram",
"newborn::baby 3 din ka, weight 2.5 lbs",
"newborn::baby 3 din ka, temp 98.6 F",
"newborn::baby 3 din ka, temp 102",
"newborn::baby 3 din ka, temp 35",
"newborn::baby 3 din ka, bukhar 101 degree",
"anc::Asha 7 mahine, BP 150 over 100",
"anc::Asha 7 mahine, BP 90 by 150",
"anc::Asha 7 mahine, BP 15 by 10",
"anc::Asha 7 mahine, BP 160 110",
"anc::Asha 7 mahine, bp ek sau saath by sau das",
"anc::Asha 7 mahine, hb 6.5",
"anc::Asha 7 mahine, hb 65",
"anc::Asha 7 mahine, khoon ki kami bahut hai, saans phoolti hai",
"anc::Asha 7 mahine, pet mein bahut dard aur khoon aa raha hai",
"anc::Asha 7 mahine, pani ki thaili phat gayi",
"anc::Asha 7 mahine, bachcha pet mein hil nahi raha",
"anc::Asha 7 mahine, behosh ho gayi",
"anc::Asha 7 mahine, jeene ka mann nahi karta",
"anc::Asha 7 mahine, khudkushi ki baat kar rahi thi",
"pnc::Meena 3 din, bahut khoon jaa raha hai, 6 pad badle",
"pnc::Meena 3 din, khoon jaa raha hai lekin zyada nahi, 2 pad",
"pnc::Meena 3 din, rona aata hai, kisi cheez mein mann nahi lagta",
"pnc::Meena 3 din, tez bukhar aur badbudar paani",
"newborn::Sunita Sharma ka baby, Aadhaar 1234 5678 9012, phone 9876543210, 5 din ka",
"newborn::baby 5 din ka, mobile number 98765 43210, wajan 2 kilo",
"newborn::bachcha 5 din ka, koi khatre ka lakshan nahi, bas doodh nahi peeta aur saans tez",
"newborn::no danger signs, baby not feeding",
"newborn::baby is fine except for the convulsions",
"newborn::baby is fine, no fever, no fits, but chest is going in a lot",
"newborn::baby day 5, mother says baby had fits but I didn't see",
"newborn::baby day 5, not sure if fits, maybe fits",
"newborn::baby day 5, possibly jaundice up to the feet",
"newborn::baby day 5, the baby is not unwell",
"newborn::baby day 5, i wouldn't say the baby is feeding well",
"newborn::baby day 5, baby hasn't been feeding at all",
"newborn::baby day 5, baby refuses feeds",
"newborn::baby day 5, baby won't latch",
"newborn::baby day 5, can't wake the baby",
"newborn::baby day 5, floppy baby",
"newborn::baby day 5, grunting",
"newborn::baby day 5, baby breathes 58",
"newborn::baby day 5, RR 6O"
];
test("adversarial r4: 170 fresh sentences, punctuation stripped, 0 changed decisions", () => {
  const key = (text, type) => { const u = understand(text, type); const f = checkRecord({ ...u.record, type }).map((x) => x.code);
    for (const o of u.others || []) { const ot = o.who === "mother" ? "pnc" : "newborn"; f.push(...checkRecord({ ...understand(o.text, ot).record, type: ot }).filter((x) => x.severity === "refer_now").map((x) => "O:" + x.code)); }
    return f.sort().join(","); };
  const strip = (t) => t.replace(/[.,!?।;:]/g, " ").replace(/\s+/g, " ");
  const changed = [];
  for (const l of FRESH) { const [type, text] = l.includes("::") ? l.split("::") : ["newborn", l]; if (key(text, type) !== key(strip(text), type)) changed.push(l); }
  assert.deepEqual(changed, []);
});
