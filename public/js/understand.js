// Ghar Bhet: turn what an ASHA says into a visit record, with the exact words
// behind every value. Hindi, Marathi and English, in Devanagari or Roman script,
// digits or number words. No network, no model, no keys.

/* ------------------------------------------------------------------ */
/* Tokens                                                              */
/* ------------------------------------------------------------------ */

const DEV_DIGITS = "०१२३४५६७८९";
const NUKTA_PRE = { "\u0958": "\u0915\u093c", "\u0959": "\u0916\u093c", "\u095a": "\u0917\u093c", "\u095b": "\u091c\u093c", "\u095c": "\u0921\u093c", "\u095d": "\u0922\u093c", "\u095e": "\u092b\u093c", "\u095f": "\u092f\u093c" };
export function normalise(s) {
  return String(s || "")
    .replace(/[\u0958-\u095f]/g, (c) => NUKTA_PRE[c] || c)
    .replace(/\u0901/g, "\u0902")
    .replace(/[०-९]/g, (d) => String(DEV_DIGITS.indexOf(d)))
    .replace(/[‌‍]/g, "")
    .replace(/[’‘`]/g, "'")
    .replace(/[“”]/g, '"');
}

// English words that speech engines write in Devanagari, read as the English word
const DEV_EN = {};
for (const [d, e] of Object.entries({
  "वन": "one", "टू": "two", "थ्री": "three", "फ़ोर": "four", "फोर": "four", "फ़ाइव": "five", "फाइव": "five", "सिक्स": "six", "सेवन": "seven", "एट": "eight", "नाइन": "nine", "टेन": "ten",
  "ट्वेंटी": "twenty", "थर्टी": "thirty", "फ़ोर्टी": "forty", "फोर्टी": "forty", "फ़िफ़्टी": "fifty", "फिफ्टी": "fifty", "सिक्सटी": "sixty", "सेवेंटी": "seventy", "एटी": "eighty", "नाइंटी": "ninety", "हंड्रेड": "hundred",
  "ऑफ़": "of", "ऑफ": "of", "डेंजर": "danger", "डेन्जर": "danger", "साइन": "sign", "साईन": "sign", "साइन्स": "signs", "साईन्स": "signs", "सिम्पटम": "symptom", "डे": "day", "वेट": "weight", "फीडिंग": "feeding", "नो": "no", "वोमिटिंग": "vomiting", "फीवर": "fever", "बेबी": "baby", "ब्रीदिंग": "breathing",
  // clinical English that Chrome hi-IN writes in Devanagari ("बेबी ब्रीदिंग फास्ट है")
  "फास्ट": "fast", "स्लो": "slow", "लूज़": "loose", "लूज": "loose", "मोशन": "motion", "मोशंस": "motions", "मोशन्स": "motions", "जॉन्डिस": "jaundice", "जॉन्डिश": "jaundice", "जौंडिस": "jaundice",
  "येलो": "yellow", "सकिंग": "sucking", "नॉर्मल": "normal", "नार्मल": "normal", "प्रॉब्लम": "problem", "प्रोब्लम": "problem", "प्रॉब्लेम": "problem", "रेस्पिरेटरी": "respiratory", "रेस्पिरेट्री": "respiratory",
  "रेट": "rate", "कोल्ड": "cold", "हॉट": "hot", "ब्लू": "blue", "फिट्स": "fits", "टेंपरेचर": "temperature", "टेम्परेचर": "temperature", "टेम्प्रेचर": "temperature", "टेंप्रेचर": "temperature",
  "ब्लीडिंग": "bleeding", "पैड": "pad", "पैड्स": "pads", "हीमोग्लोबिन": "hemoglobin", "हिमोग्लोबिन": "hemoglobin", "हिमोग्लोबीन": "hemoglobin", "हीमोग्लोबीन": "hemoglobin",
  "वोमिट": "vomit", "वॉमिट": "vomit", "वॉमिटिंग": "vomiting", "फीड": "feed", "फीड्स": "feeds", "ब्रेस्टफीडिंग": "breastfeeding", "ब्रेस्ट": "breast", "ब्रीद": "breath", "ब्रीथ": "breath", "ब्रीथिंग": "breathing",
  "डायरिया": "diarrhoea", "ग्रंटिंग": "grunting", "रैपिड": "rapid", "रेपिड": "rapid", "चेस्ट": "chest", "इनड्रॉइंग": "indrawing", "इंड्रॉइंग": "indrawing",
  "डिस्चार्ज": "discharge", "स्वेलिंग": "swelling", "हेडेक": "headache", "हेडेच": "headache", "यूरिन": "urine", "बर्निंग": "burning", "कन्वल्शन": "convulsion", "कन्वल्शंस": "convulsions",
  "सीज़र": "seizure", "जर्किंग": "jerking", "लिप्स": "lips", "स्किन": "skin", "क्राई": "cry", "क्राइंग": "crying", "स्लीपी": "sleepy", "लेथार्जिक": "lethargic", "फ्लॉपी": "floppy",
  "एक्टिव": "active", "इनएक्टिव": "inactive", "प्रॉपरली": "properly", "प्रोपरली": "properly", "वेल": "well", "गुड": "good", "फाइन": "fine", "ओके": "ok", "प्रेग्नेंट": "pregnant",
  "स्टूल": "stool", "पस": "pus", "हैवी": "heavy", "हेवी": "heavy", "कॉर्ड": "cord", "डिस्ट्रेस": "distress",
})) DEV_EN[normalise(d)] = e;
// a word list keeps both the Devanagari spelling and the English word it is read as
const devEn = (w) => DEV_EN[w];

/** Split into tokens with character offsets into the original string. */
export function tokenize(raw) {
  const s = normalise(raw);
  const out = [];
  // "2,400 grams" is 2400: a comma before exactly three digits groups thousands
  // "doesn t" is "doesn't" with the apostrophe lost (speech engines and punctuation-free text)
  const re = /[0-9]{1,3}(?:,[0-9]{3})+(?![0-9])|[0-9]+(?:\.[0-9]+)?|[a-zA-Z]+n't|(?:does|do|did|is|are|was|were|has|have|had|could|would|should|ca|wo)n t(?![a-zA-Z])|[a-zA-Z]+|[ऀ-ॣ०-ॿ]+|\/|\+|°|[.,;!?।॥|]/g;
  let m;
  while ((m = re.exec(s))) out.push({ t: m[0], lo: /^[a-zA-Z]+n't$|^[a-zA-Z]+n t$/.test(m[0]) ? "not" : DEV_EN[m[0]] || (/^[0-9]/.test(m[0]) ? m[0].replace(/,/g, "") : m[0]).toLowerCase(), start: m.index, end: m.index + m[0].length });
  return out;
}
const BREAK = new Set([".", ",", ";", "!", "?", "।", "॥", "|"]);

/* ------------------------------------------------------------------ */
/* Numbers in three languages                                          */
/* ------------------------------------------------------------------ */

const HI = "शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानबे बानबे तिरानबे चौरानबे पंचानबे छियानबे सत्तानबे अट्ठानबे निन्यानबे".split(" ");
const MR = "शून्य एक दोन तीन चार पाच सहा सात आठ नऊ दहा अकरा बारा तेरा चौदा पंधरा सोळा सतरा अठरा एकोणीस वीस एकवीस बावीस तेवीस चोवीस पंचवीस सव्वीस सत्तावीस अठ्ठावीस एकोणतीस तीस एकतीस बत्तीस तेहतीस चौतीस पस्तीस छत्तीस सदतीस अडतीस एकोणचाळीस चाळीस एक्केचाळीस बेचाळीस त्रेचाळीस चव्वेचाळीस पंचेचाळीस सेहेचाळीस सत्तेचाळीस अठ्ठेचाळीस एकोणपन्नास पन्नास एक्कावन्न बावन्न त्रेपन्न चोपन्न पंचावन्न छप्पन्न सत्तावन्न अठ्ठावन्न एकोणसाठ साठ एकसष्ट बासष्ट त्रेसष्ट चौसष्ट पासष्ट सहासष्ट सदुसष्ट अडुसष्ट एकोणसत्तर सत्तर एक्काहत्तर बहात्तर त्र्याहत्तर चौऱ्याहत्तर पंच्याहत्तर शहात्तर सत्त्याहत्तर अठ्ठ्याहत्तर एकोणऐंशी ऐंशी एक्याऐंशी ब्याऐंशी त्र्याऐंशी चौऱ्याऐंशी पंच्याऐंशी शहाऐंशी सत्त्याऐंशी अठ्ठ्याऐंशी एकोणनव्वद नव्वद एक्याण्णव ब्याण्णव त्र्याण्णव चौऱ्याण्णव पंच्याण्णव शहाण्णव सत्त्याण्णव अठ्ठ्याण्णव नव्याण्णव".split(" ");
const K = (w) => normalise(w).toLowerCase();
// loose form for spelling drift: long and short i/u, nasal marks
const LOOSE = (w) => K(w).replace(/\u0940/g, "\u093f").replace(/\u0942/g, "\u0941").replace(/\u0908/g, "\u0907").replace(/\u090a/g, "\u0909").replace(/\u0902/g, "").replace(/\u093c/g, "");
const WORD = new Map(), WORD_LOOSE = new Map();
const addWord = (w, v) => { if (!WORD.has(K(w))) WORD.set(K(w), v); if (!WORD_LOOSE.has(LOOSE(w))) WORD_LOOSE.set(LOOSE(w), v); };
HI.forEach((w, i) => addWord(w, i));
MR.forEach((w, i) => addWord(w, i));
// common spelling variants from speech engines
for (const [w, v] of Object.entries({
  "पांच": 5, "छः": 6, "छे": 6, "सहा": 6, "नव": 9, "पन्द्रह": 15, "सत्तर": 70, "अस्सी": 80, "उन्नीस": 19, "पच्चीस": 25, "चालीस": 40, "पैंतालिस": 45,
  "बयालिस": 42, "चवालिस": 44, "छियालिस": 46, "सैंतालिस": 47, "अड़तालिस": 48, "बहात्तर": 72, "चौऱ्याहत्तर": 74, "पंचाहत्तर": 75, "एकशे": 100,
  "दहा": 10, "अठ्ठावन": 58, "चोपन": 54, "सव्वीस": 26,
})) addWord(w, v);
const EN = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const EN_TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const ROMAN = {
  sattrah: 17, sattarah: 17, satrah: 17, attharah: 18, atthara: 18, unnees: 19, chaudah: 14,
  chauda: 14, choudah: 14, sola: 16, satra: 17, athra: 18, ekonis: 19, ekvees: 21, paach: 5, pach: 5, saha: 6, aath: 8, ek: 1, do: 2, don: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, pach: 5, chhe: 6, che: 6, chhah: 6, saha: 6, saat: 7, sat: 7, aath: 8, aat: 8, nau: 9, nav: 9,
  das: 10, daha: 10, gyarah: 11, gyara: 11, barah: 12, bara: 12, terah: 13, tera: 13, chaudah: 14, choda: 14, pandrah: 15, pandhra: 15, solah: 16, sola: 16, satrah: 17, satra: 17,
  atharah: 18, athara: 18, unnis: 19, bees: 20, bis: 20, vees: 20, pachees: 25, pachchis: 25, pachis: 25, tees: 30, tis: 30, battis: 32, battees: 32, paintis: 35, chalis: 40, chaalis: 40,
  aishi: 80, aishee: 80, aaishi: 80, ainshi: 80, pachas: 50, pachaas: 50, pannas: 50, saath: 60, sath: 60, sattar: 70, assi: 80, aissi: 80, nabbe: 90, navvad: 90,
  ikkis: 21, ekvis: 21, bais: 22, baais: 22, bavis: 22, teis: 23, tevis: 23, chaubis: 24, chovis: 24, chhabbis: 26, savvis: 26, sattais: 27, sattavis: 27, atthais: 28, aththavis: 28, untis: 29,
  ikattis: 31, ektis: 31, chhattis: 36, adtis: 38, chalees: 40, battis: 32, tetis: 33, chautis: 34, pentis: 35, saintis: 37, adtis2: 38, untalis: 39, shambhar: 100, ekshe: 100, didshe: 150,
  // Roman spellings speech engines write for 11-19 and the temperature tens (35-40)
  baarah: 12, baara: 12, gyaarah: 11, teraah: 13, chaudha: 14, pandra: 15, pandhrah: 15, solaah: 16, satraah: 17, athaarah: 18, unees: 19, unnees: 19,
  paintees: 35, pantis: 35, chhattees: 36, chattis: 36, chhatis: 36, saintees: 37, sentis: 37, sainthees: 37, adtees: 38, artees: 38, artis: 38, adhtis: 38, athtis: 38,
  iktalis: 41, bayalis: 42, bayalees: 42, taintalis: 43, chawalis: 44, chavalis: 44, chauvalis: 44, paintalis: 45, chhiyalis: 46, saintalis: 47, adtalis: 48, artalis: 48, unchas: 49,
  ikyavan: 51, bavan: 52, tirpan: 53, chauvan: 54, chhappan: 56, sattavan: 57, atthavan: 58, unsath: 59, iksath: 61, basath: 62, tirsath: 63, chaunsath: 64, painsath: 65,
  chhiyasath: 66, chhiyaasath: 66, sarsath: 67, adsath: 68, arsath: 68, unhattar: 69, ikhattar: 71, bahattar: 72, tihattar: 73, chauhattar: 74, pachhattar: 75, chhihattar: 76,
  sathattar: 77, athhattar: 78, unasi: 79, ikyasi: 81, bayasi: 82, tirasi: 83, chaurasi: 84, pachasi: 85, chhiyasi: 86, sattasi: 87, atthasi: 88, athasi: 88, navasi: 89,
  ikyanve: 91, banve: 92, tiranve: 93, chauranve: 94, pachanve: 95, chhiyanve: 96, chaubees: 24, chaubbis: 24, vis: 20, ekvisa: 21,
  eksau: 100, eksho: 100, ekso: 100,
  untaalis: 39, untalees: 39, unchalis: 39, unchaalis: 39, chaalees: 40, pachpan: 55, navve: 90, satyanve: 97, athanve: 98, ninyanve: 99, nirnyanve: 99,
};
const KS = (list) => new Set(list.flatMap((w) => (devEn(K(w)) ? [K(w), devEn(K(w))] : [K(w)])));
const HUNDRED = KS(["सौ", "sau", "hundred", "शंभर", "shambhar", "शेकडा", "she", "शे"]); // "teen she" = 300
const THOUSAND = KS(["हज़ार", "हजार", "hazar", "hajar", "hazaar", "thousand"]);
const POINT = KS(["दशांश", "dashansh", "dashaansh", "point", "pt", "पॉइंट", "पॉईंट", "पोइंट", "दशमलव", "पाइंट", "पॉंइट", "पूर्णांक", "purnank", "poornank"]);
const HALFWORD = { "डेढ़": 1.5, "डेढ": 1.5, "dedh": 1.5, "dhedh": 1.5, "ढाई": 2.5, "dhai": 2.5, "दीड": 1.5, "did": 1.5, "deed": 1.5, "deedh": 1.5, "didh": 1.5, "deeD": 1.5, "अडीच": 2.5, "adich": 2.5, "adeech": 2.5, "aadich": 2.5 };
const MOD = { "सवा": 0.25, "sava": 0.25, "sawa": 0.25, "सव्वा": 0.25, "savva": 0.25, "साढ़े": 0.5, "साढे": 0.5, "sadhe": 0.5, "saadhe": 0.5, "saade": 0.5, "saadey": 0.5, "sadhey": 0.5, "saadhey": 0.5, "साडे": 0.5, "sade": 0.5, "पौने": -0.25, "paune": -0.25, "पावणे": -0.25, "pavne": -0.25, "paavne": -0.25, "pavane": -0.25, "paavane": -0.25, "paone": -0.25, "pone": -0.25 };

function unitWord(lo) {
  if (lo == null) return null;
  if (WORD.has(lo)) return WORD.get(lo);
  if (lo in EN) return EN[lo];
  if (lo in ROMAN) return ROMAN[lo];
  if (/[\u0900-\u097f]/.test(lo) && WORD_LOOSE.has(LOOSE(lo))) return WORD_LOOSE.get(LOOSE(lo));
  return null;
}
// Marathi "दीडशे" (150), "एकशे" (100), "दोनशे" (200), "सव्वाशे" (125)
const ROMAN_SHE = { ek: 100, don: 200, teen: 300, tin: 300, char: 400, chaar: 400, paach: 500, panch: 500, saha: 600, saat: 700, aath: 800, nau: 900, did: 150, deed: 150, deedh: 150, didh: 150, adich: 250, savva: 125, sava: 125 };
function sheWord(lo) {
  const rm = lo.match(/^([a-z]+)she$/);
  if (rm && ROMAN_SHE[rm[1]]) return ROMAN_SHE[rm[1]];
  if (!lo.endsWith("शे") || lo.length < 3) return null;
  const stem = lo.slice(0, -2);
  if (stem in HALFWORD) return HALFWORD[stem] * 100;
  if (stem === "सव्वा") return 125;
  const v = unitWord(stem);
  return v != null && v > 0 && v < 20 ? v * 100 : null; // "अठराशे" = 1800
}

// "two and a half kilo", "2 and a quarter kg", "1 and three quarters": English fractions after a whole number
function andFraction(tok, n) {
  if (!n || !Number.isInteger(n.value)) return n;
  const t = (k) => tok[k]?.lo;
  let j = n.i1;
  if (t(j) !== "and" && t(j) !== "aur") return n;
  j++;
  if (t(j) === "a" || t(j) === "one" || t(j) === "ek") j++;
  let f = null;
  if (/^(half|aadha|aadhaa|adha)$/.test(t(j) || "")) f = 0.5;
  else if (/^(quarter|pav|paav)$/.test(t(j) || "")) f = 0.25;
  else if (t(j) === "three" && /^quarters?$/.test(t(j + 1) || "")) { f = 0.75; j++; }
  if (f == null) return n;
  return { value: n.value + f, i0: n.i0, i1: j + 1 };
}
/** Try to read a number starting at token i. Returns { value, i0, i1 } (i1 exclusive) or null. */
export function readNumber(tok, i) { return andFraction(tok, readNumber0(tok, i)); }
function readNumber0(tok, i) {
  const start = i;
  let total = 0, cur = null, mod = 0, seen = false, decimals = null;
  const t = (k) => tok[k]?.lo;
  // digits first
  if (/^[0-9]/.test(t(i) || "")) {
    let v = parseFloat(t(i).replace(",", "."));
    let j = i + 1;
    if (POINT.has(t(j)) && /^[0-9]+$/.test(t(j + 1) || "")) { v = parseFloat(`${Math.trunc(v)}.${t(j + 1)}`); j += 2; }
    else if (POINT.has(t(j)) && unitWord(t(j + 1)) != null && unitWord(t(j + 1)) < 10) { v = Math.trunc(v) + unitWord(t(j + 1)) / 10; j += 2; }
    if (HUNDRED.has(t(j)) && t(j) !== "she") { v *= 100; j++; if (/^[0-9]+$/.test(t(j) || "") && +t(j) < 100) { v += +t(j); j++; } else { const u = unitWord(t(j)); if (u != null && u < 100) { v += u; j++; } } }
    if (THOUSAND.has(t(j))) { v *= 1000; j++; }
    return { value: v, i0: start, i1: j };
  }
  while (i < tok.length) {
    const lo = t(i);
    if (lo in MOD && !seen) { mod = MOD[lo]; i++; continue; }
    // glued Marathi "साडेआठ", "सव्वादोन"
    const glued = !seen && Object.keys(MOD).find((m) => /[ऀ-ॿ]/.test(m) && lo.startsWith(m) && lo.length > m.length && unitWord(lo.slice(m.length)) != null);
    if (glued) { cur = unitWord(lo.slice(glued.length)) + MOD[glued]; seen = true; i++; continue; }
    if (lo in HALFWORD) { cur = (cur || 0) + HALFWORD[lo]; seen = true; i++; continue; }
    const she = sheWord(lo);
    if (she != null) { cur = (cur || 0) + she; seen = true; i++; continue; }
    if (lo in EN_TENS) {
      // "one forty" = 140 in Indian English
      if (cur != null && cur >= 1 && cur < 10 && (t(i - 1) in EN)) cur = cur * 100 + EN_TENS[lo];
      else if (cur == null || cur >= 100) cur = (cur || 0) + EN_TENS[lo];
      else break;
      seen = true; i++; continue;
    }
    const u = unitWord(lo);
    // "one twelve" (112), "one oh two" (102) in Indian English
    if (cur != null && cur >= 1 && cur < 10 && (t(i - 1) in EN) && u != null && u >= 10 && u < 20 && (lo in EN)) { cur = cur * 100 + u; i++; continue; }
    if (cur != null && cur >= 1 && cur < 10 && (t(i - 1) in EN) && (lo === "oh" || lo === "o") && (t(i + 1) in EN) && EN[t(i + 1)] < 10) { cur = cur * 100 + EN[t(i + 1)]; i += 2; continue; }
    if (u != null) {
      // English "twenty five", Hindi words are whole numbers already
      if (cur != null && cur % 10 === 0 && cur >= 20 && u < 10 && (lo in EN)) cur += u;
      else if (cur != null && cur >= 100 && cur % 100 === 0 && u < 100) cur += u;
      else if (cur == null) cur = u;
      else break;
      seen = true; i++; continue;
    }
    if (HUNDRED.has(lo)) { if (cur != null && cur >= 100) break; if (lo === "she" && (t(i - 1) in EN || cur == null)) break; /* English "she" */ cur = ((cur ?? 1) + mod) * 100; mod = 0; seen = true; i++; continue; }
    if (THOUSAND.has(lo) && seen) { total += ((cur ?? 1) + mod) * 1000; cur = null; mod = 0; i++; continue; }
    if (POINT.has(lo) && seen && cur != null) {
      const next = t(i + 1);
      const d = /^[0-9]$/.test(next || "") ? +next : unitWord(next);
      if (d != null && d < 10) { decimals = d; i += 2; }
      break;
    }
    if ((lo === "and" || lo === "aur") && seen && cur != null && cur >= 100) { i++; continue; }
    break;
  }
  if (!seen) return null;
  let value = total + (cur ?? 0) + mod;
  if (decimals != null) value = Math.trunc(value) + decimals / 10;
  return { value, i0: start, i1: i };
}

// "chaar se paanch pad", "4 ya 5", "4 to 5", "चार ते पाच", "4-5": one number with two ends
const RANGE = KS(["se", "से", "ya", "या", "to", "or", "ते", "किंवा", "kinva"]);
/**
 * Every number in the utterance, in order. A range becomes one number whose
 * value is the higher end, with { range: true, lo, hi } so a field can take the
 * more dangerous end (higher pads or temperature, lower weight or Hb).
 */
export function allNumbers(tok, raw) {
  const out = [];
  for (let i = 0; i < tok.length;) {
    const n = readNumber(tok, i);
    if (n) { out.push(n); i = Math.max(n.i1, i + 1); } else i++;
  }
  for (let k = 0; k < out.length - 1; k++) {
    const a = out[k], b = out[k + 1];
    const between = tok.slice(a.i1, b.i0);
    const hyphen = between.length === 0 && raw != null && /^\s*[-–]\s*$/.test(raw.slice(tok[a.i1 - 1].end, tok[b.i0].start));
    const word = between.length === 1 && RANGE.has(between[0].lo);
    const pair = between.length === 0 && !/^[0-9]/.test(tok[a.i0].lo) && !/^[0-9]/.test(tok[b.i0].lo) && a.i1 - a.i0 === 1 && b.i1 - b.i0 === 1 && b.value === a.value + 1 && a.value < 10;
    if ((hyphen || word || pair) && a.value > 0 && b.value > a.value && b.value <= a.value * 2 + 1) {
      out.splice(k, 2, { value: b.value, lo: a.value, hi: b.value, range: true, i0: a.i0, i1: b.i1 });
    }
  }
  return out;
}
const lowEnd = (n) => (n && n.range ? { ...n, value: n.lo } : n);

/* ------------------------------------------------------------------ */
/* Word lists. Each entry is a list of token sequences.                */
/* ------------------------------------------------------------------ */

const P = (list) => list.flatMap((p) => {
  const seq = normalise(p).toLowerCase().split(/\s+/);
  // "खून नॉर्मल" is read as ["खून", "normal"]: keep that form too
  return seq.some((w) => devEn(w)) ? [seq, seq.map((w) => devEn(w) || w)] : [seq];
});
const NEG = KS(["doesnt", "dont", "isnt", "cant", "cannot", "wont", "didnt", "wasnt", "arent", "couldnt", "hasnt", "havent", "nahit", "nahiye", "nahin.", "naahi", "नाहीये", "नसतो", "नसते", "नहीँ", "नहीं", "नही", "nahi", "nahin", "nai", "nahee", "naheen", "नाही", "nahi.", "no", "not", "never", "नको", "न", "नहीं.", "नव्हता", "नव्हती", "नाहीत", "none", "denies", "absent", "नसते", "नव्हते"]);
const NEG_BEFORE = KS(["na", "न", "no", "not", "without", "koi", "कोई", "कुठलाही", "कुठलीही", "never", "बिना", "bina"]);
const CORRECTION = KS(["sorry", "गलत", "galat", "माफ", "chuk", "चूक", "correction", "nahi-nahi"]);

const SYMPTOMS = {
  anc: {
    bleeding: P(["dhabbe aa", "dhabbe lag", "धब्बे आ", "धब्बे लग", "daag aa", "दाग आ", "डाग पड", "passing clots", "clots", "thakke", "थक्के", "raktasrav", "raktsrav", "raktasrao", "raktsrao", "lal daag", "laal daag", "खून गया", "खून गई", "खून नहीं गया", "khoon gaya", "रक्त गेले", "रक्त गेलं", "bleeding", "bleed", "खून जा", "खून आ", "खून गिर", "ब्लीडिंग", "रक्तस्राव", "रक्त जा", "रक्त येत", "khoon ja", "khoon aa", "khoon gir", "spotting", "स्पॉटिंग", "रक्तस्त्राव", "khoon ke dhabbe", "khoon ke daag", "खून के धब्बे", "खून के दाग", "रक्ताचे डाग"]),
    leaking_fluid: P(["neeche se paani", "niche se paani", "neeche se pani", "niche se pani", "नीचे से पानी", "paani aa raha", "pani aa raha", "paani aa rahi", "paani nikal raha", "paani gir", "pani gir", "पानी गिर", "पाणी पडल", "pani padla", "paani toot", "pani toot", "पानी टूट", "पानी जा", "पानी निकल", "पानी आ रहा", "थैली फट", "पानी की थैली", "पाणी जा", "पाणी येत", "पाणी गेल", "पाण्याची पिशवी", "पिशवी फुट", "paani ja", "pani ja", "paani gel", "pani gel", "paani nikal", "pani nikal", "water leaking", "leaking", "waters broke", "water broke", "water bag", "bag burst", "thaili fat", "thaili phat", "thaili phut", "paani ki thaili", "pani ki thaili", "theli phat", "theli fat", "theli phut", "paani ki theli", "pani ki theli", "थेली फट"]),
    convulsions: P(["akad gaye", "akad gayi", "akad jaata", "haath pair akad", "aankhen upar chadh", "aankh upar chadh", "aankhen palat", "आँखें ऊपर चढ़", "दाँत भींच", "dant bheench", "झटके", "झटका", "दौरा", "दौरे", "मिर्गी", "आकडी", "फिट", "jhatke", "jhatka", "daura", "daure", "fits", "fit", "convulsion", "convulsions", "convulsing", "seizure", "seizures", "aakdi"]),
    severe_headache: P(["sar phat", "sir phat", "sar fat", "sir fat", "सिर फट", "सर फट", "doka phut", "डोकं फुट", "head is bursting", "head bursting", "सिरदर्द", "सिर दर्द", "सर दर्द", "सिर में दर्द", "सर में दर्द", "डोकेदुखी", "डोकं दुख", "डोके दुख", "sirdard", "sir dard", "sar dard", "sar mein dard", "sir mein dard", "sir me dard", "sar me dard", "sir mein tez dard", "headache", "head ache", "dokedukhi",
      "sar dukh", "sir dukh", "सिर दुख", "सर दुख", "doke dukh", "doka dukh", "dokha dukh", "head pain", "head paining", "head hurt", "head is hurting", "pain in head", "pain in the head", "head is aching"]),
    blurred_vision: P(["tare dikh", "taare dikh", "taare nazar", "तारे दिख", "तारे नज़र", "चांदण्या दिस", "sees stars", "seeing stars", "blurred vision", "blurring of vision", "blurry vision", "vision blurred", "vision is blurred", "vision blurry", "spots", "sees spots", "seeing spots", "dhusar", "dhabbe", "धब्बे", "blurry", "धुंधला", "धुँधला", "धूसर", "धूसर दिस", "dhundhla", "dhundla", "blurred", "blurring", "blurry", "vision", "dikhai nahi", "धुरकट", "अंधुक"]),
    swelling_face_hands: P(["चेहरे पर सूजन", "चेहरे पे सूजन", "चेहरे में सूजन", "हाथों में सूजन", "हाथ में सूजन", "पूरे शरीर में सूजन", "शरीर पर सूजन", "पूरे बदन", "चेहऱ्यावर सूज", "हातांना सूज", "हातावर सूज", "अंगावर सूज", "chehre par sujan", "chehre pe sujan", "chehre pe soojan", "haath mein sujan", "face swelling", "swelling on face", "face swollen", "puffy face", "swelling of face", "swelling in hands", "hands swollen", "body swelling", "whole body swelling", "facial puffiness"]),
    swelling_feet: P(["पैरों में सूजन", "पैर में सूजन", "पैरों पर सूजन", "पायांना सूज", "पायावर सूज", "पाय सुज", "pairon mein sujan", "pairon me sujan", "pair mein sujan", "pairo me soojan", "feet swelling", "swelling in feet", "swollen feet", "leg swelling", "swelling of feet", "pedal"]),
    fever: P(["बुखार", "ताप", "बदन गरम", "अंग गरम", "bukhar", "bukhaar", "fever", "taap", "tap aahe"]),
    // "tez bukhar": MCP card "high fever ... immediately"
    high_fever: P(["bahut bukhar", "bahut tez bukhar", "बहुत बुखार", "khup tap", "khup taap", "tez bukhar", "tej bukhar", "tez bukhaar", "bahut tez bukhar", "तेज़ बुखार", "तेज बुखार", "बहुत तेज़ बुखार", "खूप ताप", "जोराचा ताप", "joracha tap", "khup tap", "high fever", "very high fever"]),
    labour_pain: P(["pains", "jaise delivery", "delivery jaise", "delivery jaisa", "jaisa delivery", "delivery jaisi", "जैसे डिलीवरी", "डिलीवरी जैसा", "delivery wale dard", "delivery wala dard", "delivery ke dard", "delivery ka dard", "dard uth rahe", "dard uth raha", "dard uthna", "kamar se pet tak", "labour wala", "labour vala", "labour waala", "labour pain", "labor pain", "labour pains", "labour shuru", "labor shuru", "labour start", "in labour", "dard shuru", "प्रसव पीड़ा", "प्रसव पीडा", "prasav peeda", "prasav pida", "दर्द शुरू", "कळा", "kalaa yet", "kala yet", "kala suru", "contractions"]),
    breathless: P(["breathing problem", "breathing difficulty", "difficulty in breathing", "साँस की तकलीफ", "साँस फूल", "सांस फूल", "साँस लेने में", "सांस लेने में", "दम लाग", "धाप लाग", "श्वास घ्यायला", "saans phool", "sans phool", "saans lene mein", "saans lene takl", "saans lene dikk", "saans lene pare", "sans lene takl", "sans lene dikk", "saans ki takl", "saans mein takl", "saans me takl", "breathless", "breathlessness", "short of breath", "difficulty breathing", "dum lag"]),
    abdominal_pain: P(["पोटदुखी", "पेट में तेज़ दर्द", "पेट में तेज दर्द", "पेट में बहुत दर्द", "पेट दर्द", "पोटात दुख", "पोटदुखी", "पोटात खूप दुख", "pet mein dard", "pet me dard", "pet dard", "abdominal pain", "stomach pain", "tummy pain", "pain in abdomen", "pottat dukh"]),
    vomiting: P(["उल्टी", "उलटी", "ulti", "vomiting", "vomit", "omit", "उलट्या"]),
    dizziness: P(["fainted", "faint", "fainting", "fainted twice", "gir gayi", "gir padi", "गिर गई", "गिर पड़ी", "giddy", "feels giddy", "डोळ्यासमोर अंधारी", "डोळ्यांसमोर अंधार", "dolyasamor andhari", "चक्कर", "आँखों के आगे अंधेरा", "आंखों के आगे अंधेरा", "आँखों के सामने अंधेरा", "आंखों के सामने अंधेरा", "कमज़ोरी", "कमजोरी", "अशक्तपणा", "डोळ्यांसमोर अंधारी", "chakkar", "kamzori", "kamjori", "dizzy", "dizziness", "giddiness", "weakness", "aankh ke aage andhera", "aankhon ke aage andhera", "ankhon ke aage andhera", "aankh ke saamne andhera", "aankhon ke saamne andhera", "andhera chha", "andhera aa"]),
    burning_urine: P(["laghvila jaljal", "laghvi la jaljal", "laghvi kartana jal", "peshab me jalan", "peshab karte jalan", "jalan peshab", "पेशाब में जलन", "पेशाब करते समय जलन", "लघवीला जळजळ", "लघवी करताना जळ", "peshab mein jalan", "burning urine", "burning urination", "burning while urinating"]),
    foul_discharge: P(["badbu wala", "badbu", "badbuwala", "badbudaar", "badbudar", "badboodar", "bad smelling", "smelly", "वास येणारा", "वास येणारा स्राव", "vas yenara", "vaas yenara", "foul smell", "बदबू", "बदबूदार", "दुर्गंध", "वास येत", "badboo", "foul", "smelly discharge", "bad smell", "घाण वास", "घाणेरडा वास", "ghaan vas", "ghan vas", "ghaan vaas", "ghan vaas"]),
  },
  pnc: {},
  newborn: {
    convulsions: P(["झटके", "झटका", "दौरा", "दौरे", "आकडी", "फिट", "jhatke", "jhatka", "daura", "daure", "dore", "fits", "fit", "convulsion", "convulsions", "seizure", "aakdi",
      // a fit described in words: "akad jaata hai, aankhen upar chadh jaati hain"
      "akad", "akadta", "akadti", "akad jaata", "अकड़", "अकड", "aankhen upar", "aankh upar", "ankhen upar", "ankh upar", "aankhen palat", "aankh palat", "आँखें ऊपर", "आंखें ऊपर", "आँख ऊपर", "आँख पलट", "डोळे वर", "dole var", "eyes roll", "eyes rolling", "body stiff", "jerking",
      // "baby is convulsing", "mirgi aayi", "stiff ho jata hai", "बाळ आखडते" / "bal athadte" (stiffens)
      "convulsing", "seizures", "mirgi", "मिर्गी", "stiff", "आखडत", "आखडल", "आखडतं", "अखडत", "अखडल", "aakhad", "akhad", "athad", "aathad", "अंग ताठ", "ang taath", "ang tath"]),
    chest_indrawing: P(["chest andar", "chest ander", "chhati aat", "chati aat", "chhati andar", "chhaati andar", "chhati dhans", "pasli andar", "छाती आत", "पसली चल", "पसलियां चल", "पसली धंस", "छाती अंदर", "छाती आत", "छाती आत ओढ", "pasli chal", "pasliyan chal", "pasli dhans", "छाती धंस", "छाती अंदर धंस", "छाती आत जा", "chhaati dhans", "chati dhans", "chest indrawing", "chest in-drawing", "chest going in", "chest goes in", "chest pulling in", "chhati andar"]),
    lethargy: P(["pada rehta", "pada rahta", "padi rehti", "padi rahti", "pada rehti", "पड़ा रहता", "पड़ी रहती", "पडा रहता", "lethargy", "dheela pad", "dhila pad", "sleepy", "very sleepy", "drowsy", "hard to wake", "difficult to wake", "unconscious", "behosh", "बेहोश", "बेशुद्ध", "सुस्त", "ढीला", "हिल नहीं रहा", "हिलता नहीं", "हलचल नहीं", "छूने पर ही", "शिथिल", "हालचाल करत नाही", "हलत नाही", "सुस्तावले", "sust", "dheela", "dhila", "lethargic", "limp", "floppy", "not moving", "moves only when", "only when touched", "hil nahi raha", "hilta nahi", "halchal karat nahi", "halchal nahi karat", "halchal nahi", "halat nahi", "hall nahi"]),
    jaundice_palms_soles: P(["हात पाय पिवळे", "हातपाय पिवळे", "हात पिवळे", "पाय पिवळे", "तळपाय पिवळे", "हाताचे तळवे", "पायाचे तळवे", "हाथ पैर पीले", "हाथ-पैर पीले", "hath pay pivle", "haat paay pivle", "hat pay pivle", "haath pair peele", "hath pair peele", "talpay pivle", "हथेली पीली", "हथेलियां पीली", "तलवे पीले", "तलवे भी पीले", "पैर के तलवे", "तळवे पिवळे", "तळहात पिवळे", "hatheli peeli", "hatheliyan peeli", "talve peele", "palms yellow", "yellow palms", "soles yellow", "yellow soles", "palms and soles", "talve pivle", "talhat pivl", "talhaat pivl", "talpay pivl", "talpaay pivl", "talve pivl", "talvhe pivl", "hatpay pivl", "haatpay pivl", "hat pay pivl"]),
    jaundice: P(["pivl", "pivale", "pivlepana", "पिवळेपणा", "पीलिया", "पीला", "पीली", "पीले", "कावीळ", "पिवळ", "peeliya", "piliya", "peela", "peeli", "jaundice", "yellow", "kavil", "pivla"]),
    blood_stool: P(["शौचात रक्त", "शीमध्ये रक्त", "शी मध्ये रक्त", "संडासमध्ये रक्त", "पॉटी में खून", "potty mein khoon", "मल में खून", "टट्टी में खून", "पॉटी में खून", "शौच में खून", "संडास में रक्त", "शी मध्ये रक्त", "mal mein khoon", "tatti mein khoon", "potty mein khoon", "blood in stool", "blood in potty", "bloody stool"]),
    cord_pus: P(["naabhi lal", "nabhi lal", "naabhi laal", "nabhi laal", "naabhi se pus", "nabhi se pus", "naabhi mein pus", "naabhi se mawad", "naal lal", "naal laal", "नाभि से पस", "नाभी लाल", "नाभी से मवाद", "नाभि से मवाद", "नाभि में मवाद", "नाभि से पानी", "नाभि लाल", "नाल से", "नाल में", "नाळेतून पू", "नाळ लाल", "नाळेला पू", "नाळेतून", "nabhi se mawad", "nabhi mein mawad", "naal se", "naal mein", "cord pus", "pus from cord", "cord red", "cord bleeding", "umbilical"]),
    skin_pustules: P(["त्वचेवर पू", "त्वचेवर फोड", "twachevar pu", "tvachevar pu", "त्वचा पर मवाद", "त्वचा पर फुंसी", "skin par pus", "daane", "dane", "pus wale daane", "phunsiyan", "funsiyan", "फुंसी", "फुंसियां", "दाने", "पुटकुळ्या", "फोड", "funsi", "phunsi", "pustules", "boils", "pus spots", "skin spots"]),
    eye_discharge: P(["dolyatun pu", "dolyatun pani", "dolyat pu", "dolyatun ghaan", "aankh se pus", "aankh mein keechad", "aankh se paani", "ankh se pani", "aankh se pani", "आंख से पानी", "डोळ्यांतून पाणी", "डोळ्यातून", "आँख से कीचड़", "आंख से कीचड़", "आँख से पानी", "आंख से मवाद", "आंख से पीप", "आंखों से पीप", "aankh se peep", "ankh se peep", "डोळ्यातून पाणी", "डोळ्यातून पू", "aankh se keechad", "eye discharge", "sticky eyes", "pus from eyes", "eyes swollen"]),
    cold_to_touch: P(["ang thand", "thand", "cold", "ठंड", "थंड", "बदन ठंडा", "शरीर ठंडा", "ठंडा है", "ठंडा लग", "ठंडे", "ठंडा", "हाथ पैर ठंडे", "अंग थंड", "थंड लाग", "badan thanda", "thanda", "thande", "haath pair thande", "cold to touch", "feels cold", "body cold"]),
    hot_to_touch: P(["गरम", "गर्म", "garam", "garm", "hot", "बदन गरम", "बदन गर्म", "शरीर गरम", "शरीर गर्म", "बुखार", "अंग गरम", "ताप", "badan garam", "bukhar", "fever", "hot to touch", "feels hot", "taap", "garam"]),
    weak_cry: P(["cry weak", "cry is weak", "rona weak", "रडणे कमी", "कमी रडत", "रडत नाही", "रोना कमज़ोर", "रोना कमजोर", "कम रो", "धीरे रो", "रडणे कमी", "कमी रडत", "rona kamzor", "weak cry", "cry is weak", "cries weakly", "बारीक आवाज", "barik aavaj", "barik awaj", "barik avaj", "baarik aavaj", "बारीक रड", "barik rad"]),
    vomiting: P(["उल्टी", "उलटी", "ulti", "vomiting", "vomit", "उलट्या"]),
    diarrhoea: P(["patli potty", "patli tatti", "patli latrine", "पतली पॉटी", "loose stool", "loose stools", "watery stool", "julab", "julaab", "patle dast", "दस्त", "जुलाब", "पतली टट्टी", "जुलाब होत", "dast", "loose motion", "loose motions", "diarrhoea", "diarrhea"]),
    // SSBSK Table 3.3 "difficulty in breathing" (fast breathing and chest indrawing have their own codes)
    difficulty_breathing: P(["kharr kharr", "khar khar", "kharr", "ghurr ghurr", "ghur ghur", "ghurr", "खर्र खर्र", "खर खर", "घुर्र घुर्र", "घुर घुर", "naak phool", "nak phool", "naak ke nathune phool", "nathune phool", "नाक फूल", "नथुने फूल", "fast breathing", "breathing fast", "breathes fast", "rapid breathing", "breathing rapidly", "saans tez", "tez saans", "tez tez saans", "saans jaldi", "grunting", "grunts", "grunt", "ghurghur", "घुरघुर", "kharkhar", "nostrils flaring", "nose flaring", "saans lene takl", "saans lene taql", "saans lene dikk", "saans lene pare", "sans lene takl", "sans lene dikk", "sans lene pare", "saans takl", "saans dikk", "saans lene mein takleef", "saans lene me takleef", "saans lene mein dikkat", "saans lene me dikkat", "sans lene mein takleef", "sans lene me takleef", "saans lene mein pareshani", "saans mein takleef", "saans ki takleef", "साँस लेने में तकलीफ", "सांस लेने में तकलीफ", "साँस लेने में दिक्कत", "सांस लेने में दिक्कत", "साँस लेने में परेशानी", "साँस में तकलीफ", "सांस में तकलीफ", "साँस की तकलीफ", "श्वास घ्यायला त्रास", "श्वास घेताना त्रास", "श्वास घेण्यास त्रास", "श्वासाचा त्रास", "shwas ghyayla tras", "shvas ghyayla tras", "shwas ghetana tras", "difficulty breathing", "difficulty in breathing", "trouble breathing", "breathing difficulty", "breathing problem", "struggling to breathe", "hard to breathe",
      // "bal jor jorat shwas gheto", "पटापट श्वास घेतं": hard or fast breathing (Marathi)
      "jor jorat shwas", "jorjorat shwas", "jorat shwas", "jorat shvas", "jorat swas", "shwas jorat", "patapat shwas", "shwas patapat", "जोर जोरात श्वास", "जोरजोरात श्वास", "जोरात श्वास", "श्वास जोरात", "पटापट श्वास", "श्वास पटापट", "जलद श्वास", "jalad shwas"]),
    // SBA 2010 p.64: central cyanosis (blue tongue and lips)
    cyanosis: P(["hoth neele", "hoth neela", "hont neele", "hoth nile", "होठ नीले", "neela sa pad", "neela sa ho", "neeli si pad", "neela sa", "neeli si", "rang neela", "rang nila", "नीला सा", "नीली सी", "रंग नीला", "lips blue", "lips are blue", "blue lips", "lips turning blue", "tongue blue", "blue tongue", "neele honth", "honth neele", "neele hont", "होंठ नीले", "नीले होंठ", "ओठ निळे", "निळे ओठ", "neela pad", "neela pada", "neela ho", "नीला पड़", "नीला हो", "bluish", "cyanosis", "cyanosed", "turned blue", "turning blue", "turns blue", "gone blue", "went blue", "is blue", "looks blue", "body blue", "blue ho", "neela ho gaya", "नीला हो गया", "निळा पड", "निळी पड", "निळे पड", "निळं पड", "nila padla", "nila pad", "nilu pad"]),
    // HBNC 2014 sepsis checklist "distended abdomen"
    abdominal_distension: P(["pot phugl", "pot fugl", "pot phug", "पोट फुग", "pet phula", "pet phool", "pet fula", "pet ful", "pet phul", "pet tight", "पेट फूला", "पेट फूल", "पेट फुला", "पेट कड़ा", "पोट फुगल", "पोट फुगलं", "पोट फुगले", "pot fugla", "pot fuglay", "swollen belly", "belly swollen", "belly is swollen", "tummy swollen", "abdomen swollen", "distended"]),
  },
};
// darkness before the eyes, palpitations (anc and pnc; read beside dizziness)
const VISION_DARK = P(["aankh ke aage andhera", "aankhon ke aage andhera", "ankhon ke aage andhera", "ankh ke aage andhera", "aankh ke saamne andhera", "aankhon ke saamne andhera", "ankhon ke samne andhera", "aankh ke samne andhera", "aankhon ke samne andhera", "andhera chha", "andhera chhaa", "andhera aa", "andhera chhata", "andhera chha jata",
  "आँखों के आगे अंधेरा", "आंखों के आगे अंधेरा", "आँखों के सामने अंधेरा", "आंखों के सामने अंधेरा", "आँख के सामने अंधेरा", "आंख के सामने अंधेरा", "अंधेरा छा", "अंधेरा आ",
  "डोळ्यासमोर अंधारी", "डोळ्यांसमोर अंधारी", "डोळ्यांसमोर अंधार", "डोळ्यासमोर अंधार", "dolyasamor andhari", "dolyansamor andhari", "andhari yete", "andhari yet", "अंधारी येते", "अंधारी येत", "blackout", "blacking out", "vision goes dark", "vision going dark", "everything goes dark", "darkness before the eyes"]);
const PALPITATIONS = P(["dil zor se dhadak", "dil jor se dhadak", "dil tez dhadak", "dil bahut dhadak", "dil ki dhadkan tez", "dhadkan tez", "dhadkan badh", "dhak dhak", "dhakdhak", "ghabrahat", "ghabrahat", "ghabraahat", "ghabrat", "chhati dhadak", "chhati dhadhad", "chhati dhaddhad", "dhadhad", "dhaddhad",
  "दिल ज़ोर से धड़क", "दिल जोर से धड़क", "दिल तेज़ धड़क", "दिल तेज धड़क", "धड़कन तेज़", "धड़कन तेज", "धड़कन बढ़", "धक धक", "धक-धक", "घबराहट", "घबराट", "छाती धडधड", "छातीत धडधड", "धडधड", "धडधडते", "धडधडतं",
  "palpitation", "palpitations", "heart racing", "heart is racing", "heart pounding", "heart is pounding", "heart beating fast", "heartbeat fast", "fast heartbeat"]);
// upper stomach (epigastric) pain: with high BP a sign of severe pre-eclampsia (CHO p.30, SBA p.52)
const EPIGASTRIC_WORDS = ["upper stomach", "upper abdomen", "upper abdominal", "epigastric", "pet ke upar", "pet ke upar dard", "upar pet", "seene ke neeche", "chhati ke neeche dard", "पेट के ऊपर", "ऊपरी पेट", "सीने के नीचे", "छाती के नीचे दर्द", "पोटाच्या वरच्या"];
const PALLOR_WORDS = ["pale eyelids", "pale nails", "pale palms", "eyelids pale", "nails pale", "palms pale", "palak safed", "palkein safed", "nakhun safed", "hatheli safed", "पलकें सफेद", "पलकें सफ़ेद", "नाखून सफेद", "नाखून सफ़ेद", "हथेली सफेद", "पांढरा पड", "pandhra pad", "pandhari padli", "फीका", "pheeka", "fika", "सफ़ेद पड़", "सफेद पड़", "फीकी", "पांढरी पड", "फिकट", "safed pad", "pheeki", "fiki", "pandhari pad", "fikat", "pale", "paleness", "pallor", "looks pale", "aankhen safed", "ankhen safed", "aankh safed", "aankhein safed", "आँखें सफेद", "आंखें सफेद", "आँखें सफ़ेद", "nakhun peele", "palkein peeli"];
// the app's own pregnancy question calls paleness "पीलापन": said back, it is pallor (pregnancy has no jaundice sign)
SYMPTOMS.anc.pallor = P([...PALLOR_WORDS, "पीलापन", "peelapan", "pilapan", "peelapan hai"]);
SYMPTOMS.anc.epigastric_pain = P(EPIGASTRIC_WORDS);
SYMPTOMS.anc.self_harm = null; // filled from the after-birth list below
SYMPTOMS.pnc = {
  // both word orders: "bahut khoon ja raha", "khoon zyada ja raha", "रक्त जास्त जातंय"
  heavy_bleeding: P(["thakke", "khoon ke thakke", "थक्के", "खून के थक्के", "clots", "blood clots", "गुठळ्या", "गाठी पडत", "khup raktasrav", "jast raktasrav", "jaast raktasrav", "raktasrav khup", "raktasrav jast", "बहुत खून", "ज़्यादा खून", "ज्यादा खून", "खूब खून", "खूप रक्तस्राव", "जास्त रक्तस्राव", "खूप रक्त", "जास्त रक्त", "bahut khoon", "zyada khoon", "jyada khoon", "khoob khoon", "khub khoon",
    "खून ज़्यादा", "खून ज्यादा", "खून बहुत", "खून खूब", "रक्त जास्त", "रक्त खूप", "रक्तस्राव जास्त", "रक्तस्त्राव जास्त", "रक्तस्राव खूप", "khoon zyada", "khoon jyada", "khoon bahut", "khoon khoob", "khoon khub", "rakt jaast", "rakt khup", "raktasrav jaast",
    "heavy bleeding", "excessive bleeding", "lot of bleeding", "too much bleeding", "bleeding a lot", "bleeding heavily", "bleeding is heavy",
    // English "bleeding" with a Hindi or Marathi intensity word: "bahut bleeding", "bleeding zyada hai", "खूप ब्लीडिंग"
    "bahut bleeding", "zyada bleeding", "jyada bleeding", "jaada bleeding", "khoob bleeding", "khup bleeding", "jast bleeding", "jaast bleeding", "more bleeding", "bleeding more", "bleeding bahut", "bleeding zyada", "bleeding jyada", "bleeding khup", "bleeding jast", "bleeding jaast",
    "बहुत ब्लीडिंग", "ज़्यादा ब्लीडिंग", "ज्यादा ब्लीडिंग", "खूब ब्लीडिंग", "खूप ब्लीडिंग", "जास्त ब्लीडिंग", "ब्लीडिंग बहुत", "ब्लीडिंग ज़्यादा", "ब्लीडिंग ज्यादा", "ब्लीडिंग खूप", "ब्लीडिंग जास्त", "हैवी ब्लीडिंग"]),
  severe_headache: SYMPTOMS.anc.severe_headache,
  high_fever: SYMPTOMS.anc.high_fever,
  epigastric_pain: P(EPIGASTRIC_WORDS),
  jaundice: P(["पीलिया", "कावीळ", "आँखें पीली", "आंखें पीली", "आँख पीली", "डोळे पिवळे", "त्वचा पिवळी", "peeliya", "piliya", "pilia", "jaundice", "kavil", "kaavil", "aankhein peeli", "ankhen peeli", "aankh peeli", "dole pivle", "yellow eyes", "eyes yellow", "eyes are yellow", "skin yellow", "skin is yellow"]),
  incontinence: P(["आपोआप लघवी", "अपने आप पेशाब", "apne aap peshab", "apne aap peshaab", "aapoaap laghvi", "apoaap laghvi", "apoap laghvi", "पेशाब अपने आप", "पेशाब अपने-आप", "पेशाब निकल जा", "मल अपने आप", "लघवी आपोआप", "शौच आपोआप", "peshab apne aap", "peshab apne-aap", "laghvi aapoaap", "laghvi apoaap", "laghvi aapoap", "urine leaks", "leaking urine", "urine leaking", "incontinence", "wets herself", "passes urine without", "cannot hold urine", "can't hold urine", "cannot hold her urine", "cannot control urine"]),
  // thoughts of harming herself or the baby (SSBSK Form 4 distress; Tele-MANAS 14416)
  self_harm: P(["khudko nuksan", "khudko nukasan", "khudko khatam", "khudko maar", "khudko mar", "खुदको नुकसान", "end her life", "end my life", "end her own life", "take her life", "take her own life", "wants to die", "want to die", "wish to die", "kill myself", "khud ko khatam", "khud ko maar", "khud ko mar", "apne aap ko khatam", "apne aap ko maar", "khudkushi", "khudkhushi", "khud khushi", "aatmahatya", "aatmhatya", "aatmahatye", "atmahatye", "आत्महत्य", "marne ki baat", "marne ki baatein", "marne ka", "mar jaun", "mar jaaun", "mar jaungi", "mar jaaungi", "mar jau", "jaan de", "jaan dene", "jaan degi", "jaan deni", "फाशी", "fashi", "faashi", "जीव देण", "जीव दे", "jeev den", "jeev de", "khud ko nuksan", "khud ko nukasan", "apne aap ko nuksan", "apne ko nuksan", "marna chahti", "mar jaana chahti", "mar jana chahti", "jaan dena chahti", "jeev dyaycha", "jeev dyayacha", "जीव द्यायचा", "मरना चाहती", "मर जाना चाहती", "जान देना चाहती", "खुद को नुकसान", "baby ko nuksan", "bachche ko nuksan", "बच्चे को नुकसान", "बाळाला इजा", "suicide", "suicidal", "self harm", "self-harm", "संपवून टाक", "sampavun tak", "sab khatam kar", "sab khatm kar", "सब खत्म कर", "सब ख़त्म कर", "jeev sampav", "जीव संपव", "खुद को खत्म", "खुद को ख़त्म", "खुद को मार", "अपने आप को खत्म", "अपने आप को ख़त्म", "अपने आप को मार", "khud ko khatm", "khud ko khtam", "apne aap ko khatm", "apne ko khatam", "स्वतःला संपव", "स्वतः ला संपव", "स्वतःचा जीव", "swatahla sampav", "svatahla sampav", "swatah la sampav", "जीव द्या", "jeev dya", "jeev dyava", "jiv dya", "जान दे", "जान देने", "kill herself", "hurt herself", "harm herself", "hurt the baby", "harm the baby", "aatmhatya", "atmahatya", "आत्महत्या"]),
  // stitches: "tanke mein pus"
  wound_infection: P(["tanke mein pus", "tanke me pus", "taanke mein pus", "tanke pak", "taanke pak", "tanko mein pus", "टांके में मवाद", "टाँके में मवाद", "टांके पक", "टाक्यांना पू", "टाके पिकले", "stitches pus", "pus from stitches", "stitch infection", "wound infection", "wound pus"]),
  // calf pain or swelling (SSBSK Form 4 oedema of legs; a clot needs a doctor)
  calf_pain: P(["ek taraf sujan", "ek taraf soojan", "ek pair mein sujan", "ek pair me sujan", "ek pair sooja", "एक पैर में सूजन", "एक तरफ सूजन", "एक पाय सुज", "one leg swollen", "one leg is swollen", "one leg swelling", "pindli mein dard", "pindli dard", "pindli sujan", "pindli mein sujan", "पिंडली में दर्द", "पिंडली में सूजन", "पोटरीत दुख", "पोटरी सुज", "potrit dukh", "calf pain", "calf swelling", "calf swollen", "pain in calf", "pain in the calf"]),
  // SSBSK Form 4 psychological distress
  low_mood: P(["feels low", "feeling low", "crying all the time", "cries all the time", "keeps crying", "udaas", "udas", "उदास", "nirash", "निराश", "dukhi rehti", "दुखी रहती", "roti rehti", "रोती रहती", "रडत असते", "man nahi lagta", "मन नहीं लगता", "मन लागत नाही", "sad", "depressed", "hopeless", "low mood", "no interest"]),
  pallor: P(["pale eyelids", "pale nails", "pale palms", "eyelids pale", "nails pale", "palms pale", "palak safed", "palkein safed", "nakhun safed", "hatheli safed", "पलकें सफेद", "पलकें सफ़ेद", "नाखून सफेद", "नाखून सफ़ेद", "हथेली सफेद", "पांढरा पड", "pandhra pad", "pandhari padli", "फीका", "pheeka", "fika", "सफ़ेद पड़", "सफेद पड़", "फीकी", "पांढरी पड", "फिकट", "safed pad", "pheeki", "fiki", "pandhari pad", "fikat", "pale", "paleness", "pallor", "looks pale"]),
  fever: SYMPTOMS.anc.fever,
  foul_discharge: SYMPTOMS.anc.foul_discharge,
  convulsions: SYMPTOMS.anc.convulsions,
  blurred_vision: SYMPTOMS.anc.blurred_vision,
  abnormal_speech: P(["bolne mein dikkat", "bolne me dikkat", "बोलने में दिक्कत", "zubaan ladkhada", "jubaan ladkhada", "zuban ladkhada", "ज़ुबान लड़खड़ा", "जुबान लड़खड़ा", "slurred", "slurring", "talking irrelevant", "irrelevant talk", "talks irrelevant", "not making sense", "talks nonsense", "talking nonsense", "behki behki", "बहकी बहकी", "बकवास कर", "bakwas kar", "उल्टा सीधा बोल", "उल्टा-सीधा", "बोलने में अटक", "अटक रही", "अडखळ", "बडबड", "बड़बड़", "ulta seedha bol", "atak ke bol", "अजीब बातें", "बहकी बातें", "अटपटा बोल", "बेतुका बोल", "विचित्र बोल", "असंबद्ध बोल", "ajeeb baatein", "behki baatein", "talking strangely", "abnormal speech", "speaking abnormally", "confused talk", "not talking properly"]),
  breathless: SYMPTOMS.anc.breathless,
  abdominal_pain: SYMPTOMS.anc.abdominal_pain,
  burning_urine: SYMPTOMS.anc.burning_urine,
  swelling_face_hands: SYMPTOMS.anc.swelling_face_hands,
  breast_problem: P(["breast pain", "breast swelling", "breast lump", "pain in breast", "pain in the breast", "stan bhaari", "stan bhari", "stan bhaari aur dard", "nipple fat", "nipple phat", "nipple fat gaye", "nipples cracked", "nipple cracked", "निप्पल फट", "स्तन भारी", "स्तन", "स्तनाला सूज", "स्तनाला", "स्तनात", "breast problem", "breast", "स्तन में दर्द", "स्तन में सूजन", "स्तनात सूज", "स्तन में गांठ", "दूध नहीं उतर", "छाती में दर्द", "स्तनात दुख", "स्तनात गाठ", "stan mein dard", "stan dard", "stan sujan", "stan soojan", "stan mein sujan", "stan me sujan", "stan mein gaanth", "breast pain", "breast lump", "breast swelling", "cracked nipple", "nipple cracked", "engorged"]),
  dizziness: SYMPTOMS.anc.dizziness,
};
SYMPTOMS.anc.self_harm = SYMPTOMS.pnc.self_harm;
// calf pain or swelling in pregnancy too (a clot needs a doctor)
SYMPTOMS.anc.calf_pain = SYMPTOMS.pnc.calf_pain;
// a cough or a common cold: noted, never "not understood" (no danger rule of its own)
SYMPTOMS.newborn.cough = SYMPTOMS.anc.cough = SYMPTOMS.pnc.cough = P(["cough", "coughing", "khansi", "khaansi", "खांसी", "खाँसी", "खोकला", "khokla", "sardi", "सर्दी", "zukaam", "zukam", "jukam", "जुकाम", "ज़ुकाम", "runny nose", "naak beh", "नाक बह"]);
// unconsciousness in the mother ("Fits or unconsciousness"); a faint alone stays dizziness
SYMPTOMS.anc.unconscious = SYMPTOMS.pnc.unconscious = P(["behosh", "बेहोश", "बेशुद्ध", "beshuddh", "beshudh", "unconscious", "unconsciousness", "passed out", "hosh kho", "होश खो", "शुद्ध हरप", "shuddh harap"]);

// "not waking up", "hosh nahi", "शुद्ध नाही": the negation is the sign (the mother is unconscious)
const UNCONSCIOUS_NEG = P(["not waking up", "not waking", "is not waking", "does not wake", "doesnt wake", "not responding", "not conscious", "not responsive", "unresponsive", "hosh nahi", "hosh nahin", "hosh mein nahi", "hosh me nahi", "होश नहीं", "होश में नहीं", "होश नही", "uth nahi rahi", "uth nahin rahi", "utth nahi rahi", "jaag nahi rahi", "उठ नहीं रही", "जाग नहीं रही", "shuddh nahi", "shudh nahi", "shuddhivar nahi", "शुद्ध नाही", "शुद्धीवर नाही", "शुद्धीवर येत नाही", "उठत नाही", "uthat nahi"]);
// Phrases whose meaning is fixed: [code, phrases, value]
const ABSENT = {
  newborn: [
    // "हात लावल्यावरच हालचाल करतं" (moves only when touched), "bal hatpay halvat nahi": the sign, before the "moves" phrases below
    ["weak_cry", P(["जोरात रडत नाही", "जोरात रडतं नाही", "जोरात रडत नाहीये", "ज़ोर से नहीं रो", "जोर से नहीं रो", "ज़ोर से रोता नहीं", "जोर से रोता नहीं", "jorat radat nahi", "zor se nahi ro", "jor se nahi ro", "zor se rota nahi", "jor se rota nahi", "not crying strongly", "does not cry strongly", "doesnt cry strongly", "not crying loudly"]), true],
    ["lethargy", P(["छूने पर ही हाथ-पैर चला", "छूने पर ही हाथ पैर चला", "छूने पर ही हाथ-पैर", "छूने पर ही हाथ पैर", "छूने पर ही हाथ", "chhune par hi haath", "हात लावल्यावरच हालचाल कर", "हात लावल्यावर हालचाल कर", "लावल्यावरच हालचाल कर", "स्पर्श केल्यावरच हालचाल कर", "हात लावल्यावरच हाल", "हात लावल्यावरच", "हात लावल्यावर", "लावल्यावरच हालचाल", "स्पर्श केल्यावरच", "स्पर्शानेच", "हात लावला तरच", "hat lavlyavarach", "haat lavlyavarach", "hat lavlyavar", "sparsh kelyavarach", "छूने पर ही", "छूने पर ही हि", "chhune par hi", "chune par hi", "only when touched", "moves only when",
      "hatpay halvat nahi", "haatpay halvat nahi", "hat pay halvat nahi", "haat paay halvat nahi", "हातपाय हलवत नाही", "हात पाय हलवत नाही", "हातपाय हलवत नाहीये", "हात पाय हलवत नाहीये", "halvat nahi", "हलवत नाही"]), true],
    ["lethargy", P(["not active", "inactive", "less active", "not very active", "na active", "active nahi", "active nahin", "hilta dulta nahi", "hilta-dulta nahi", "hil dul nahi", "hilta dulta nahin", "हिलता डुलता नहीं", "हलचाल नाही", "hilna dulna band", "not responding", "doesnt respond"]), true],
    ["cord_pus", P(["naabhi sookhi", "naabhi sukhi", "naabhi saaf", "nabhi saaf", "नाभि सूखी", "नाभि साफ़", "नाभि साफ", "नाळ सुकली", "नाळ कोरडी", "नाळ स्वच्छ", "naal sookh", "naal sukh", "naal sukl", "naal sukal", "naal sukali", "naal suklee", "nabhi sookhi", "cord clean", "cord is clean", "cord dry", "cord is dry", "कोई मवाद नहीं", "मवाद नहीं", "पू नाही", "pus nahi", "no pus"]), false],
    ["weak_cry", P(["रोती ज़ोर", "रोती जोर", "रोता ज़ोर", "रोता जोर", "रोते ज़ोर", "ज़ोर से रोती", "ज़ोर से रोता", "जोरात रडतं", "जोरात रडते", "ज़ोर से रो", "जोर से रो", "रोता भी ज़ोर", "रोता भी जोर", "रोती भी ज़ोर", "जोरात रडत", "जोरात रडतं", "zor se ro", "jor se ro", "cries loudly", "crying loudly", "strong cry", "cries well", "crying well", "good cry"]), false],
    ["lethargy", P(["हातपाय हलवत", "हात पाय हलवत", "हाथ पैर चला", "हाथ-पैर चला", "haath pair chala", "active", "moving well", "moves well", "खूप हालचाल", "हालचाल चांगली",
      "halchal karta", "halchal karte", "halchal karto", "halchal kartay", "haalchaal karta", "हालचाल करतं", "हालचाल करते", "हालचाल करतो",
      "theek se hil raha", "theek se hil rahi", "theek se hilta", "achhe se hil raha", "achhe se hilta", "ठीक से हिल रहा", "ठीक से हिल रही", "ठीक से हिलता", "अच्छे से हिल रहा", "अच्छे से हिलता"]), false],
    // "bilkul nahi hil raha": the negation is the sign
    ["lethargy", P(["bilkul nahi hil", "bilkul nahin hil", "hil hi nahi", "hilta hi nahi", "hilti hi nahi", "nahi hil raha", "nahi hil rahi", "nahi hilta", "बिल्कुल नहीं हिल", "हिल ही नहीं", "नहीं हिल रहा", "नहीं हिल रही", "हलतच नाही", "अजिबात हलत नाही", "not moving at all", "does not move", "doesn't move"]), true],
    ["weak_cry", P(["रोना तेज़", "रोना तेज", "rona tez", "rona tej", "cry is strong", "strong cry", "loud cry", "रडणं जोरात", "radna jorat"]), false],
    ["lethargy", P(["uthat nahi", "uthavla tari uthat nahi", "उठवलं तरी उठत नाही", "उठत नाही", "not waking", "does not wake", "doesnt wake", "not waking up", "uthta nahi", "uth nahi raha", "uth nahi rahi", "uthti nahi", "jaagta nahi", "jaag nahi raha", "जागत नाही", "उठता नहीं", "उठ नहीं रहा", "जाग नहीं रहा",
      // "bachcha sust hai jagata nahi": the "nahi" is part of the sign
      "jagta nahi", "jagti nahi", "jagata nahi", "jagati nahi", "jaagata nahi", "jaagti nahi", "jaagati nahi", "jag nahi raha", "jag nahi rahi", "jaag nahi rahi", "uthata nahi", "uthati nahi", "uth nahi pata", "uth nahi paata",
      "jagta nahin", "jaagta nahin", "uthta nahin", "जागता नहीं", "जागती नहीं", "जगता नहीं", "जगती नहीं", "जागता नही", "उठता नही", "उठती नहीं", "उठती नही", "जाग नहीं रही", "उठ नहीं रही", "जागी नहीं होती", "जागे होत नाही", "जागा होत नाही", "उठत नाहीये"]), true],
    // the baby not breathing, gasping, breathing that stops: the danger itself ("saans nahi le raha" is not "no breathing problem")
    ["difficulty_breathing", P(["saans nahi le", "saans nahin le", "saans nhi le", "sans nahi le", "sans nahin le", "saans ruk", "sans ruk", "saans band", "sans band", "saans atak", "sans atak", "saans tham", "saans thum",
      "shwas ghet nahi", "shvas ghet nahi", "swas ghet nahi", "shwas ghet nahiye", "shwas thamb", "shvas thamb", "shwas band", "shvas band", "shwas ruk",
      "not breathing", "no breathing", "stopped breathing", "stops breathing", "stop breathing", "breathing stopped", "breathing stops", "breathing has stopped", "breathing pauses", "pauses in breathing", "apnoea", "apnea",
      "breathing with pauses", "pauses while breathing", "pauses in his breathing", "pauses in her breathing", "breathing stops and starts", "ruk ruk ke saans", "ruk ruk kar saans", "saans ruk ruk", "रुक रुक के साँस", "रुक रुक कर साँस", "साँस रुक रुक", "सांस रुक रुक",
      "gasping", "gasps", "gasp", "haanf", "hanf", "haamf", "hamf",
      "साँस नहीं ले", "सांस नहीं ले", "साँस नही ले", "सांस नही ले", "साँस रुक", "सांस रुक", "साँस बंद", "सांस बंद", "साँस अटक", "सांस अटक", "साँस थम", "सांस थम", "हाँफ", "हांफ",
      "श्वास घेत नाही", "श्वास घेत नाहीये", "श्वास थांब", "श्वास बंद", "श्वास अडक", "धाप लाग"]), true],
    ["lethargy", P(["not wake the", "not wake him", "not wake her", "not wake up", "cant wake", "cannot wake", "can not wake", "unable to wake", "not able to wake", "jagaana mushkil", "jagana mushkil", "jagaane mein mushkil", "jagane mein mushkil", "jagana muskil", "uthana mushkil", "uthaana mushkil", "जगाना मुश्किल", "जगाने में मुश्किल", "उठाना मुश्किल", "जागवणं कठीण", "जागवणे कठीण", "उठवणं कठीण", "jagvan kathin"]), true],
    ["eye_discharge", P(["डोळे स्वच्छ", "आँखें साफ़", "आँखें साफ", "आंखें साफ", "eyes clean", "eyes are clean"]), false],
  ],
  anc: [
    ["unconscious", UNCONSCIOUS_NEG, true],
    // "she can't see properly", "saaf nahi dikhta": the negation is the sign (before "saaf dikhta", which it contains)
    ["blurred_vision", P(["not see properly", "not see clearly", "not see well", "cant see", "cannot see", "can not see", "not able to see", "unable to see", "not seeing clearly", "saaf nahi dikh", "saaf nahin dikh", "theek se nahi dikh", "theek se dikhai nahi", "dikhai nahi de", "dikh nahi raha", "dikh nahi rahi", "साफ़ नहीं दिख", "साफ नहीं दिख", "ठीक से नहीं दिख", "दिखाई नहीं दे", "नीट दिसत नाही", "स्पष्ट दिसत नाही", "neet disat nahi", "nit disat nahi"]), true],
    ["blurred_vision", P(["saaf dikhta", "saaf dikh", "साफ़ दिखता", "साफ दिखता", "clear vision", "vision is clear", "vision clear", "स्पष्ट दिसत", "नीट दिसत"]), false],
    ["breathless", P(["saans theek", "saans normal", "sans theek", "साँस ठीक", "सांस ठीक", "breathing normal", "breathing is normal", "breathing fine", "श्वास नीट"]), false],
  ],
  pnc: [
    // "she can't see properly", "saaf nahi dikhta": the negation is the sign (before "saaf dikhta", which it contains)
    ["blurred_vision", P(["not see properly", "not see clearly", "not see well", "cant see", "cannot see", "can not see", "not able to see", "unable to see", "not seeing clearly", "saaf nahi dikh", "saaf nahin dikh", "theek se nahi dikh", "theek se dikhai nahi", "dikhai nahi de", "dikh nahi raha", "dikh nahi rahi", "साफ़ नहीं दिख", "साफ नहीं दिख", "ठीक से नहीं दिख", "दिखाई नहीं दे", "नीट दिसत नाही", "स्पष्ट दिसत नाही", "neet disat nahi", "nit disat nahi"]), true],
    ["blurred_vision", P(["saaf dikhta", "saaf dikh", "साफ़ दिखता", "साफ दिखता", "clear vision", "vision is clear", "vision clear", "स्पष्ट दिसत", "नीट दिसत"]), false],
    ["breathless", P(["saans theek", "saans normal", "sans theek", "साँस ठीक", "सांस ठीक", "breathing normal", "breathing is normal", "breathing fine", "श्वास नीट"]), false],
    ["breast_problem", P(["breasts soft", "breast soft", "breasts are soft", "स्तन नरम", "stan naram", "स्तन मऊ"]), false],
    ["heavy_bleeding", P(["खून नॉर्मल", "नॉर्मल खून", "bleeding normal", "bleeding is normal", "bleeding kam", "bleeding is less", "रक्तस्राव कमी", "रक्तस्राव नॉर्मल", "थोडा रक्तस्राव", "रक्तस्त्राव कमी", "khoon normal", "bleeding theek"]), false],
    ["breast_problem", P(["स्तन ठीक", "स्तन नॉर्मल", "breasts are fine", "breasts fine", "breast is fine", "breasts normal", "breast fine", "स्तनात काही त्रास नाही", "स्तन में कोई दिक्कत नहीं"]), false],
    ["abnormal_speech", P(["बोलणं नीट नाही", "बोलणे नीट नाही", "ठीक से बोल नहीं", "ठीक से नहीं बोल", "theek se bol nahi", "not talking properly", "not speaking properly"]), true],
    // the negation word is part of the sign: "she cannot hold her urine"
    ["abnormal_speech", P(["bol nahi pa rahi", "bol nahin pa rahi", "बोल नहीं पा रही", "बोलता येत नाही", "bolta yet nahi"]), true],
    ["low_mood", P(["no interest", "lost interest", "koi dilchaspi nahi", "dil nahi lagta", "man nahi lagta", "मन नहीं लगता"]), true],
    ["unconscious", UNCONSCIOUS_NEG, true],
    ["self_harm", P(["jagaycha nahi", "जगायचं नाही", "jeena nahi chahti", "jina nahi chahti", "जीना नहीं चाहती", "jagaycha nahi", "जगायचं नाही"]), true],
    ["incontinence", P(["पेशाब रुकता नहीं", "पेशाब रुक नहीं", "पेशाब पर कंट्रोल नहीं", "लघवी थांबत नाही", "लघवी आवरत नाही", "लघवीवर ताबा नाही", "peshab rukta nahi", "peshab ruk nahi", "laghvi thambat nahi", "laghvi aavrat nahi", "can not hold urine", "cannot hold her urine", "no control over urine", "peshab rok nahi", "peshab rok nahin", "peshab rok na", "laghvi thambavta yet nahi", "laghvi thambavta", "लघवी थांबवता येत नाही", "thambavta yet nahi", "पेशाब रोक नहीं", "पेशाब रोक न", "latrine rok nahi", "potty rok nahi", "लघवी रोखता येत नाही", "laghvi rokhta yet nahi"]), true],
  ],
};

const ANCHOR = {
  bp: P(["bp", "बीपी", "बी पी", "blood pressure", "ब्लड प्रेशर", "ब्लडप्रेशर", "रक्तदाब", "pressure", "प्रेशर"]),
  // bare "khoon" (blood) is not Hb: "khoon aa raha" is bleeding
  hb: P(["hb", "एचबी", "hemoglobin", "haemoglobin", "हीमोग्लोबिन", "हिमोग्लोबिन", "हिमोग्लोबीन", "हीमोग्लोबीन", "खून की मात्रा", "खून की कमी", "खून की जांच", "खून की जाँच", "रक्ताचे प्रमाण", "रक्त तपासणी", "khoon ki matra", "khoon ki kami", "khoon ki jaanch", "khoon ki janch", "blood level", "blood test"]),
  weight: P(["wt", "wajan", "wazan", "vajan", "vazan", "वजन", "वज़न", "weight", "weighs", "वजन"]),
  temp: P(["tapman", "taapmaan", "tapmaan", "temprature", "टेम्परेचर", "टेंपरेचर", "टेम्प्रेचर", "तपमान", "temp", "temperature", "तापमान", "तापमान", "बुखार", "bukhar", "ताप", "taap", "degree", "डिग्री", "fever", "थर्मामीटर", "thermometer"]),
  resp: P(["rr", "resp", "shwas", "shvas", "swas", "श्वासोच्छवास", "saans", "sans", "सांस", "साँस", "श्वास", "श्वासोच्छ्वास", "breath", "breaths", "breathing", "respiratory", "rr", "breathing rate"]),
  pads: P(["pad", "pads", "पैड", "पॅड", "पैड्स", "पॅड्स", "कपड़ा", "कपडे"]),
  albumin: P(["albumin", "एल्ब्यूमिन", "अल्ब्यूमिन", "अल्ब्युमिन", "एल्बुमिन", "अल्बुमिन", "protein", "प्रोटीन", "urine protein"]),
  ifa: P(["ifa", "iron", "आयरन", "आइरन", "लोह", "लोहाच्या", "folic", "फोलिक"]),
};
const UNIT_KG = KS(["kgs", "kilo", "kg", "kgs", "किलो", "kilogram", "किलोग्राम", "kilos"]);
const UNIT_G = KS(["gram", "grams", "g", "gm", "gms", "ग्राम", "ग्रॅम", "gram."]);
const UNIT_F = KS(["f", "fahrenheit", "फ़ारेनहाइट", "फारेनहाइट", "फॅरेनहाइट"]);
const UNIT_C = KS(["c", "celsius", "सेल्सियस", "सेल्सिअस", "centigrade"]);
// What Chrome writes for a spoken "by" ("बीपी 160 बात 110", "bp 160 bye 110") or an "and" between the two
// numbers: read as a BP only right after the BP word and when the numbers fit a BP (160/110, not 60/110)
const SEP_BP_WEAK = KS(["बात", "bye", "bai", "baai", "बाई", "बाइ", "बाय़", "buy", "bhai", "बट", "but", "और", "aur", "and", "va", "व", "आणि", "ani", "aani"]);
const SEP_BP = KS(["baay", "baaye", "by", "/", "बटा", "बाय", "over", "पर", "on", "ऑन", "बटे", "upon", "bata", "batta", "baata", "bataa", "bate", "slash", "bay", "बट्टा", "ओवर", "स्लॅश", "स्लैश"]);
const WEEKS = KS(["wks", "wk", "hafte", "hafta", "hafton", "हफ्ते", "हफ़्ते", "हफ्ता", "हफ़्ता", "सप्ताह", "आठवडे", "आठवड्यांची", "आठवड्यांचा", "आठवडे.", "weeks", "week", "wks", "आठवड्याची", "आठवड्यांची"]);
const MONTH = KS(["mahina", "mahine", "mahinay", "महीना", "महीने", "महिना", "महिने", "month", "months", "महिन्याची", "महिन्यांची", "महिन्याचा", "मास"]);
const DAY = KS(["din", "दिन", "दिवस", "दिवसांचे", "दिवसाचे", "दिवसांचा", "दिवसांची", "दिवशी", "day", "days", "दिनों", "दिवसांनी"]);
const TABLET = KS(["tabs", "tab", "goli", "goliyan", "goliyaan", "गोली", "गोलियां", "गोलियाँ", "गोळ्या", "गोळी", "tablet", "tablets", "टैबलेट", "टॅबलेट", "टेबलेट"]);
const PLUS = KS(["plus", "+", "प्लस", "प्लस."]);
const MINUTE = KS(["minute", "min", "मिनट", "मिनिट", "मिनिटाला", "मिनट"]);

// Ordinals: "teesra din", "सातवें दिन", "सातवा महिना"
const ORD = {
  "pehla": 1, "pahla": 1, "pehle": 1, "pahle": 1, "pehli": 1, "पहला": 1, "पहले": 1, "पहिला": 1, "पहिल्या": 1, "first": 1, "dusra": 2, "doosra": 2, "दूसरा": 2, "दूसरे": 2, "दुसरा": 2, "दुसऱ्या": 2, "second": 2,
  "teesra": 3, "tisra": 3, "तीसरा": 3, "तीसरे": 3, "तिसरा": 3, "तिसऱ्या": 3, "third": 3, "chautha": 4, "चौथा": 4, "चौथे": 4, "चौथ्या": 4, "fourth": 4,
  "paanchva": 5, "पांचवां": 5, "पाँचवाँ": 5, "पाँचवें": 5, "पांचवें": 5, "पाचवा": 5, "पाचव्या": 5, "fifth": 5, "chhatha": 6, "chhathe": 6, "chhate": 6, "teesre": 3, "tisre": 3, "chauthe": 4, "doosre": 2, "dusre": 2, "doosri": 2, "छठा": 6, "छठे": 6, "सहावा": 6, "सहाव्या": 6, "sixth": 6,
  "saatva": 7, "satva": 7, "सातवां": 7, "सातवाँ": 7, "सातवें": 7, "सातवा": 7, "सातव्या": 7, "seventh": 7, "aathva": 8, "आठवां": 8, "आठवाँ": 8, "आठवें": 8, "आठवा": 8, "आठव्या": 8, "eighth": 8,
  "pahila": 1, "pahilya": 1, "dusrya": 2, "tisrya": 3, "chauthya": 4, "chautha": 4, "pachva": 5, "pachvya": 5, "sahava": 6, "sahavya": 6, "satvya": 7, "athva": 8, "athvya": 8, "nava": 9, "navvya": 9, "navva": 9, "dahava": 10, "dahavya": 10, "dasva": 10, "chhatha": 6,
  "saatwa": 7, "satwa": 7, "saatwan": 7, "aathwa": 8, "athwa": 8, "aathwan": 8, "chhatwa": 6, "chhatva": 6, "chhatwan": 6, "chhathwa": 6, "nauwa": 9, "nauwan": 9, "navwa": 9, "paanchwa": 5, "panchwa": 5, "panchva": 5, "daswa": 10, "dasvan": 10, "chauthwa": 4,
  "nauva": 9, "naveva": 9, "navava": 9, "nauvan": 9, "nauvaan": 9, "नववां": 9, "नौवां": 9, "नौवाँ": 9, "नौवें": 9, "नववा": 9, "नवव्या": 9, "ninth": 9, "दसवां": 10, "दहावा": 10, "tenth": 10,
};

// "एकविसावा", "अठ्ठाविसावा", "बेचाळिसावा": Marathi ordinals of 20-59 add -आवा to the number
const ORD_SUFFIX = ["\u093e\u0935\u093e", "\u093e\u0935\u094d\u092f\u093e", "ava", "avya", "\u0935\u093e\u0902", "\u0935\u0947\u0902", "\u0935\u0940\u0902", "\u0935\u093e", "\u0935\u0947", "\u0935\u0940", "\u0935\u094d\u092f\u093e", "va", "vaan", "van", "vein", "ve", "vi", "wa", "waan", "wan", "wein", "we", "wi", "th", "st", "nd", "rd"];
const ORDK = {};
for (const [k, v] of Object.entries(ORD)) ORDK[K(k)] = v;
function ordinalOf(lo) {
  if (lo == null) return null;
  if (ORDK[lo] != null) return ORDK[lo];
  for (const suf of ORD_SUFFIX) if (lo.endsWith(suf) && lo.length > suf.length + 1) { const v = unitWord(lo.slice(0, -suf.length)) ?? (/^[0-9]+$/.test(lo.slice(0, -suf.length)) ? +lo.slice(0, -suf.length) : null); if (v != null && v >= 1 && v <= 60) return v; }
  return null;
}

SYMPTOMS.anc.jaundice = SYMPTOMS.pnc.jaundice;

/* ------------------------------------------------------------------ */
/* Matching helpers                                                    */
/* ------------------------------------------------------------------ */

// Match a phrase at token i. A negation ("खून नहीं जा रहा") and up to two filler
// words ("सिर में बहुत तेज़ दर्द", "rona bhi kamzor") may sit inside it.
// "बिल्कुल" (absolutely) is an intensifier: "बिल्कुल ठीक हिल रहा है" is fine, "बिल्कुल नहीं हिल रहा" is the नहीं
const FILLER = KS(["bilkul", "बिल्कुल", "बिलकुल", "hi", "ही", "toh", "तो", "bas", "बस", "aaj", "आज", "bhi", "भी", "pan", "पण", "bahut", "बहुत", "खूप", "khup", "thoda", "थोड़ा", "थोडा", "हल्की", "हल्का", "halki", "halka", "zyada", "ज़्यादा", "ज्यादा", "very", "really", "too", "so", "तेज़", "तेज", "tez", "jor", "जोरात", "is", "are", "a", "the", "से", "se", "में", "me", "mein", "पे", "pe", "पर", "ki", "की", "का", "ka", "थोड़ी", "kaafi", "काफी", "जरा", "zara", "koi", "कोई", "kuch", "कुछ", "any", "kahi", "काही"]);
// a short word matches only itself when the phrase is one word, or when it is a negation ("no breathing" is not "normal breathing")
const eq = (a, b, single) => (b.length <= 3 && (single || b === "no" || b === "not" || b === "na" || b === "न") ? a === b : a.startsWith(b));
function matchAt(tok, i, seq) {
  let j = i, neg = false, skipped = 0;
  for (let k = 0; k < seq.length; k++) {
    let a = tok[j]?.lo; if (a == null) return null;
    const single = seq.length === 1;
    while (k > 0 && !eq(a, seq[k], single) && (NEG.has(a) || FILLER.has(a)) && skipped < 2) {
      if (NEG.has(a)) neg = true;
      skipped++; j++; a = tok[j]?.lo; if (a == null) return null;
    }
    if (!eq(a, seq[k], single)) return null;
    j++;
  }
  return { i1: j, neg };
}
function findAll(tok, list) {
  const hits = [];
  for (let i = 0; i < tok.length; i++) for (const seq of list) { const m = matchAt(tok, i, seq); if (m) { hits.push({ i0: i, i1: m.i1, neg: m.neg }); break; } }
  return hits;
}
/** Clause boundaries: punctuation and joining words. */
const JOIN = KS(["aur", "और", "and", "आणि", "पण", "लेकिन", "but", "magar", "मगर", "lekin", "tatha", "तथा", "व", "also", "भी"]);
// Speech engines often write no punctuation at all ("mother has fever 101F baby temp 36.2C").
// A person word that is not owned by the word before it ("Sunita ka baby", "Meena's baby")
// starts a new clause, so one person's words do not spill onto the next.
const SUBJ_START = /^(baby|babies|bal|baal|बाळ|bachha|bachhe|bachcha|bachche|bacha|bache|bacche|shishu|बच्चा|बच्चे|बच्ची|बेबी|शिशु|mother|maa|mummy|माँ|मां|saas|sasur|pati|nani|naani|dadi|daadi|behen|bahen|सास|पति|नानी|दादी|बहन|padosi|padosan|padoshi|पड़ोसी|पड़ोसन|पडोसी|शेजारी|neighbour|neighbor)$/;
const OWNER = new Set(["ka", "ki", "ke", "का", "की", "के", "s", "chi", "che", "cha", "ची", "चे", "चा", "of", "the", "her", "his", "my", "uska", "uski", "uske", "उसका", "उसकी", "उसके", "naya", "naye", "nayi", "badi", "bada", "chhota", "chhoti", "new"]);
// ("baby 6 din ka maa keh rahi hai ...": a "ka" after an age owns nothing, so "maa" still starts a clause)
const softStart = (tok, k) => k > 0 && SUBJ_START.test(tok[k].lo) && (!OWNER.has(tok[k - 1].lo) || (/^(ka|ki|ke|का|की|के)$/.test(tok[k - 1].lo) && /^(din|दिन|divas|दिवस|day|days|mahina|mahine|महीने|saal|साल|hafte|हफ्ते)$/.test(tok[k - 2]?.lo || ""))) && !SUBJ_START.test(tok[k - 1].lo);
function clauseOf(tok, i) {
  let a = i, b = i;
  while (a > 0 && !BREAK.has(tok[a - 1].t) && !JOIN.has(tok[a - 1].lo) && !softStart(tok, a)) a--;
  while (b < tok.length - 1 && !BREAK.has(tok[b + 1].t) && !JOIN.has(tok[b + 1].lo) && !softStart(tok, b + 1)) b++;
  return [a, b];
}
/** The clause around token i, cut to `before` tokens before and `after` tokens after it. */
function nearOf(tok, i, before, after) {
  const [a, b] = clauseOf(tok, i);
  return [Math.max(a, i - before), Math.min(b, i + after)];
}
// "cant keep food down", "can't stop vomiting": describing the sign, not denying it
// The negation describes the sign, it does not deny it:
//   "can't stop vomiting", "kuch nahi tikta" (nothing stays down), "bahut khoon band nahi ho raha" / "कम नहीं हुआ" /
//   "बंद होत नाही" (not stopping), "not getting better", "ठीक नहीं हो रही", "उतर नहीं रहा" (fever not coming down)
const keepsSign = (tok, k) => /^(keep|hold|stop|control|rok|रोक|thamb|थांब|tik|टिक|ruk|रुक|better|improv|theek|thik|ठीक|fark|farak|फर्क|utar|उतर)/.test(tok[k + 1]?.lo || "") || /^(keep|hold|stop|control|better|improv)/.test(tok[k + 2]?.lo || "") || /^(band|बंद|kam|कम|kami|कमी|ruk|रुक|rukta|रुकता|thamb|थांब|utar|उतर|theek|ठीक)/.test(tok[k - 1]?.lo || "") || (/^(getting|becoming)$/.test(tok[k + 1]?.lo || "") && /^(better|well|fine)$/.test(tok[k + 2]?.lo || ""));
// First words of every sign phrase and field word: where one sign's words end and the next begin
const SIGN_START = new Set();
function fillSignStart() {
  if (SIGN_START.size) return;
  for (const t of Object.values(SYMPTOMS)) for (const list of Object.values(t)) for (const seq of list) if (seq[0].length > 2 && !FILLER.has(seq[0]) && !NEG.has(seq[0])) SIGN_START.add(seq[0]);
  for (const list of Object.values(ANCHOR)) for (const seq of list) if (seq[0].length > 1) SIGN_START.add(seq[0]);
  for (const w of ["water", "pani", "paani", "पानी", "पाणी"]) SIGN_START.add(w);
}
// Negated lists. "no fever, fits, or chest indrawing", "koi bukhar, jhatke ya ulti nahi",
// "बुखार, झटके, उल्टी कुछ नहीं": one negation covers every sign in the list. An item of the list is a
// sign phrase on its own (every word belongs to a sign phrase); the list stops at the first item that
// says more ("fits since morning", "jhatke aaye"), at a full stop, or at "but".
let SIGN_LISTS = null;
const LIST_JOIN = new Set([",", "or", "ya", "aur", "and", "nor", "kiva", "kinva", "किंवा", "ani", "आणि", "या", "और", "/", "&", "va", "व"]);
const LIST_LEAD = new Set(["no", "koi", "कोई", "bina", "बिना", "without", "denies", "denied", "deny", "nil", "na", "न", "कुठलाही", "कुठलीही", "कसलाही", "kasla", "kuthlahi"]);
const LIST_FILL = new Set(["any", "the", "a", "of", "koi", "कोई", "or", "h", "o", "c", "complaints", "complaint", "history"]);
const LIST_TAIL = [["kuch", "nahi"], ["kuch", "nahin"], ["कुछ", "नहीं"], ["कुछ", "नही"], ["काही", "नाही"], ["kahi", "nahi"], ["kaahi", "nahi"], ["koi", "nahi"], ["कोई", "नहीं"], ["kuthlahi", "nahi"], ["none"], ["nil"], ["nahi"], ["nahin"], ["नहीं"], ["नही"], ["नाही"], ["absent"]];
const SENT_END = new Set([".", "।", "?", "!", ";", "॥"]);
const LIST_STOP = /^(but|lekin|लेकिन|magar|मगर|par|पण|however|except|sirf|सिर्फ|only|फक्त|fakt)$/;
const negListCache = new WeakMap();
function listNegated(tok) {
  if (negListCache.has(tok)) return negListCache.get(tok);
  if (!SIGN_LISTS) { SIGN_LISTS = []; for (const t of Object.values(SYMPTOMS)) for (const list of Object.values(t)) SIGN_LISTS.push(list); }
  const cov = new Array(tok.length).fill(false);
  for (const list of SIGN_LISTS) for (const h of findAll(tok, list)) for (let k = h.i0; k < h.i1; k++) cov[k] = true;
  const mask = new Set();
  // "neither hot nor cold", "ना गरम ना ठंडा", "na bukhar na jhatke", "न सूजन न सिरदर्द", "not hot nor cold": every item is denied.
  // A "na" right after a verb ("bukhar hai na") is the question tag, not a list.
  {
    const covAll = cov.slice(); for (const h of phraseHits(tok)) for (let k = h.i0; k < h.i1; k++) covAll[k] = true;
    const NA = (k) => k < tok.length && /^(na|ना|न|neither|nor)$/.test(tok[k].lo);
    const TAGGY = /^(hai|है|hain|हैं|aahe|आहे|ahe|raha|rahi|rahe|रहा|रही|रहे|tha|thi|था|थी|aaye|aaya|aayi|आए|आया|आई|hua|hui|हुआ|हुई|kya|क्या|ka|का|na|ना)$/;
    for (let k = 0; k < tok.length; k++) {
      const start = NA(k) || (/^(not|no)$/.test(tok[k].lo) && tok.slice(k + 2, k + 6).some((x) => x.lo === "nor"));
      if (!start || (k > 0 && (NA(k - 1) || TAGGY.test(tok[k - 1].lo)))) continue;
      // One item is one sign phrase (with fillers); it ends at the first word that is not a sign's, and at
      // bas/sirf/lekin/par/aur/but/पण/बस/फक्त/लेकिन/पर ("ना बुखार ना झटके बस साँस तेज़ है": the breathing is said, not denied)
      const STOPW = /^(bas|बस|sirf|सिर्फ|fakt|फक्त|lekin|लेकिन|par|पर|aur|और|but|pan|पण|magar|मगर|ani|आणि)$/;
      const items = []; let j = k, nors = 0;
      while (j < tok.length && (j === k || NA(j))) {
        if (tok[j].lo === "nor") nors++;
        let s = j + 1; while (s < tok.length && (FILLER.has(tok[s].lo) || LIST_FILL.has(tok[s].lo)) && !covAll[s] && s - j <= 2) s++;
        if (s >= tok.length || STOPW.test(tok[s].lo) || NA(s)) break;
        // the phrase that starts here (the longest), else a run of sign words
        const h = phraseHits(tok).concat(SIGN_LISTS.flatMap((l) => findAll(tok, l))).filter((x) => x.i0 === s).sort((x, y) => y.i1 - x.i1)[0];
        let e;
        if (h) e = h.i1 - 1;
        else if (covAll[s]) { e = s; while (e + 1 < tok.length && covAll[e + 1] && !NA(e + 1) && !STOPW.test(tok[e + 1].lo) && !phraseHits(tok).some((x) => x.i0 === e + 1)) e++; }
        else break;
        // a short verb or copula right after the item is the item's ("na doodh peeta hai na rota hai")
        while (e + 1 < tok.length && /^(hai|है|hain|हैं|aahe|आहे|is|peeta|peeti|pita|पीता|पीती|rota|roti|रोता|रोती|aata|aati|आता|आती)$/.test(tok[e + 1].lo) && !NA(e + 1)) e++;
        items.push([j + 1, e]); j = e + 1;
        if (tok[j]?.t === "," && NA(j + 1)) j++;
      }
      if (items.length < 2 || (/^(not|no)$/.test(tok[k].lo) && !nors)) continue;
      for (const [s, e] of items) for (let q = s; q <= e; q++) if (!/^(hai|है|aahe|आहे|is)$/.test(tok[q].lo)) mask.add(q);
      k = j - 1;
    }
  }
  const isJoin = (k) => LIST_JOIN.has(tok[k].t) || LIST_JOIN.has(tok[k].lo);
  // one item: tokens [s, e] are all sign words (or list fillers) and at least one is a sign word
  // an item that says "is/are" ("no fever and chest is going in") is a statement of its own, not a listed sign
  const itemOk = (s, e) => e >= s && e - s < 5 && tok.slice(s, e + 1).every((x, q) => cov[s + q] || LIST_FILL.has(x.lo) || LIST_LEAD.has(x.lo)) && tok.slice(s, e + 1).some((x, q) => cov[s + q]) && !tok.slice(s + 1, e).some((x) => /^(is|are|was|were)$/.test(x.lo)) && !/(तंय|तोय|तेय|ताय|tay|toy)$/.test(tok[e].lo);
  const collect = (from, dir) => { // walk items from `from` in direction dir (+1 forward, -1 back)
    const items = []; let k = from;
    while (k >= 0 && k < tok.length) {
      while (k >= 0 && k < tok.length && isJoin(k)) k += dir;
      if (k < 0 || k >= tok.length || SENT_END.has(tok[k].t) || LIST_STOP.test(tok[k].lo)) break;
      // walking back from a trailing "kuch nahi", an item also ends at the first word that is not a sign word:
      // "naal sukhi hai dast ulti kuch nahi" (no commas) lists only "dast ulti"
      let e = k; while (e + dir >= 0 && e + dir < tok.length && !isJoin(e + dir) && !SENT_END.has(tok[e + dir].t) && !LIST_STOP.test(tok[e + dir].lo) && !(dir > 0 && NEG.has(tok[e + dir].lo)) && !(dir < 0 && cov[k] && !cov[e + dir] && !LIST_FILL.has(tok[e + dir].lo) && !LIST_LEAD.has(tok[e + dir].lo))) e += dir;
      const [s, t] = dir > 0 ? [k, e] : [e, k];
      if (!itemOk(s, t)) break;
      items.push([s, t]); k = e + dir;
    }
    return items;
  };
  for (let k = 0; k < tok.length; k++) {
    // a leading negation: "no fever, fits, or chest indrawing", "bina bukhar aur jhatke ke"
    if (LIST_LEAD.has(tok[k].lo) && !(tok[k].lo === "na" && !cov[k + 1])) {
      const items = collect(k + 1, 1);
      if (items.length >= 2) for (const [s, e] of items) for (let q = s; q <= e; q++) mask.add(q);
    }
    // a trailing negation: "bukhar, jhatke, ulti, kuch nahi"
    for (const seq of LIST_TAIL) {
      if (!seq.every((w, q) => tok[k + q]?.lo === w)) continue;
      if (keepsSign(tok, k + seq.length - 1)) continue; // "bahut ulti kuch nahi tikta": nothing stays down, not "no vomiting"
      const after = tok[k + seq.length];
      const closes = !after || SENT_END.has(after.t) || after.t === "," || /^(hai|hain|है|हैं|आहे|aahe|ahe|aahet|आहेत|hota|hoti|होता|होती|tha|thi|था|थी)$/.test(after.lo);
      const strong = seq.length > 1 || ["none", "nil"].includes(seq[0]);
      if (!closes && !strong) continue;
      const items = collect(k - 1, -1);
      // a bare "nahi" covers the list only when it is a list of alternatives: "bukhar ya jhatke nahi",
      // "koi bukhar, jhatke ya ulti nahi" ("जळजळ, आणि दम लागतो, ताप नाही" denies only the fever)
      const alt = items.length && (tok.slice(items[items.length - 1][0], items[0][1] + 1).some((x) => /^(ya|or|nor|kiva|kinva|किंवा|या)$/.test(x.lo)) || /^(koi|कोई)$/.test(tok[items[items.length - 1][0]].lo));
      if ((strong && items.length) || (items.length >= 2 && alt)) for (const [s, e] of items) for (let q = s; q <= e; q++) mask.add(q);
      break;
    }
  }
  negListCache.set(tok, mask);
  return mask;
}
// Every sign phrase said in the utterance, of any visit type (and the words that mean "absent" or
// "present"), plus the words for feeding, movement and pain. A negation said after a sign belongs to
// the nearest of these before it: "pani jaatay kal paasun dukhat nahi" denies the pain, not the water,
// "jhatke nahi breathing theek hai" denies the fits. Speech engines write no commas, so this cannot
// rest on punctuation.
let PHRASE_LISTS = null;
const OTHER_PHRASES = P(["doodh", "dudh", "दूध", "feeding", "feeds", "feed", "breastfeeding", "स्तनपान", "stanpan", "pee raha", "pee rahi", "pi raha", "pi rahi", "peeta", "peeti", "pita", "pito", "pitay", "pitoy", "पितं", "पीता", "पीती", "पी रहा", "पी रही",
  "dukhat", "dukhtay", "dukhte", "dukhta", "दुखत", "दुखतं", "दुखतंय", "दुखते", "dard", "दर्द", "pain", "halchal", "हालचाल", "हलचल", "movement", "moving", "kicking", "hil raha", "hil rahi", "हिल रहा", "हिल रही", "हलत", "halat",
  "saans", "sans", "साँस", "सांस", "श्वास", "shwas", "breathing", "breath", "naal", "नाळ", "नाल", "nabhi", "naabhi", "नाभि", "cord", "weight", "wajan", "vajan", "वजन", "temperature", "तापमान", "bp", "बीपी",
  // "धोक्याचं लक्षण नाही", "koi khatra nahi", "no danger signs": its negation is its own, never a sign's before it
  "danger sign", "danger signs", "danger", "धोक्याचं लक्षण", "धोक्याची लक्षणं", "धोक्याची लक्षणे", "धोक्याचे लक्षण", "धोक्याचा", "धोक्याचं", "धोक्याची", "धोका", "khatre ka lakshan", "khatre ke lakshan", "khatre ki", "koi khatra", "khatra", "khatre", "खतरे का लक्षण", "खतरे के लक्षण", "कोई खतरा", "खतरा", "खतरे", "ख़तरा", "lakshan", "लक्षण", "लक्षणं",
  // (bare blood, water and trouble words are WEAK_PHRASES, below)
  "cry", "cries", "crying", "rona", "रोना", "rota", "roti", "रोता", "रोती", "radat", "रडत", "khana", "khaana", "खाना", "food", "jevan", "जेवण", "sujan", "soojan", "सूजन", "सूज", "swelling", "thambat", "थांबत", "rukta", "rukti", "रुकता", "रुकती", "ruk raha", "ruk rahi", "रुक रहा", "रुक रही"]);
// bare blood, water, trouble words: "bachcha hil raha hai khoon nahi" denies blood, not the movement. They are weak:
// right after a sign ("बदबू वाला पानी नहीं", "स्तन में कोई परेशानी नहीं", "पू किंवा रक्त नाही") they belong to it
const WEAK_PHRASES = P(["khoon", "खून", "रक्त", "rakt", "blood", "paani", "pani", "पानी", "पाणी", "water", "takleef", "taklif", "तकलीफ", "तकलीफ़", "dikkat", "दिक्कत", "pareshani", "परेशानी", "tras", "त्रास", "problem", "problems"]);
const phraseCache = new WeakMap();
function phraseHits(tok) {
  if (phraseCache.has(tok)) return phraseCache.get(tok);
  if (!PHRASE_LISTS) {
    PHRASE_LISTS = [OTHER_PHRASES];
    for (const t of Object.values(SYMPTOMS)) for (const list of Object.values(t)) if (list) PHRASE_LISTS.push(list);
    for (const t of Object.values(ABSENT)) for (const [, list] of t) PHRASE_LISTS.push(list);
  }
  const hits = [];
  for (const list of PHRASE_LISTS) for (const h of findAll(tok, list)) hits.push(h);
  for (const h of findAll(tok, WEAK_PHRASES)) if (!hits.some((x) => x.i0 <= h.i0 && h.i1 <= x.i1)) hits.push({ ...h, weak: true });
  phraseCache.set(tok, hits);
  return hits;
}
// English negators come before what they deny ("no fits", "not feeding", "doesn't feed"); Hindi and
// Marathi ones after it ("jhatke nahi", "पाणी जात नाही").
const NEG_LEADING = KS(["no", "not", "never", "none", "doesnt", "dont", "isnt", "cant", "cannot", "wont", "didnt", "wasnt", "arent", "couldnt", "hasnt", "havent", "denies", "absent"]);
/** A sign phrase (other than the hit) starts between the hit's end and token k: the negation at k is that phrase's. */
const nearerPhrase = (tok, hit, k) => phraseHits(tok).some((h) => h.i0 >= hit.i1 && h.i0 < k && !(h.weak && tok.slice(hit.i1, h.i0).every((x) => FILLER.has(x.lo) || /^(wala|wali|wale|वाला|वाली|वाले|ya|or|किंवा|kinva|या|nor|,)$/.test(x.lo) || x.t === ",")));
/** An English negator at k with a phrase right after it ("cold not hot", "no chest indrawing feeding good"): it denies that phrase. */
const phraseAfter = (tok, k) => phraseHits(tok).some((h) => h.i0 > k && h.i0 <= k + 2 && tok.slice(k + 1, h.i0).every((x) => FILLER.has(x.lo) || /^(the|a|any|is|are|was)$/.test(x.lo)));
/**
 * Whose is the negation at token k? A Hindi or Marathi one after a phrase is that phrase's; an English
 * one before a phrase is that phrase's. Returns the owning phrase hit, or null.
 */
function negOwner(tok, k) {
  const hits = phraseHits(tok);
  const inside = hits.find((h) => h.i0 < k && k < h.i1);
  if (inside) return inside;
  if (NEG_LEADING.has(tok[k].lo)) {
    // "not taking the breast", "no chest indrawing": the next phrase within three words
    const next = hits.filter((h) => h.i0 > k && h.i0 <= k + 3 && !tok.slice(k + 1, h.i0).some((x) => SENT_END.has(x.t))).sort((x, y) => x.i0 - y.i0)[0];
    if (next) return next;
    // "fits: no." / "fever not" at the end: the phrase before it
    if (tok[k + 1] && !BREAK.has(tok[k + 1].t)) return null;
  }
  let best = null;
  for (const h of hits) if (h.i1 <= k && k - h.i1 <= 4 && !tok.slice(h.i1, k).some((x) => SENT_END.has(x.t)) && (!best || h.i1 > best.i1 || (h.i1 === best.i1 && h.i0 < best.i0))) best = h;
  return best;
}
function negated(tok, hit, keep) {
  // keep: token indices of negation words that are part of a sign phrase ("jagta nahi"): they deny nothing
  fillSignStart();
  if (hit.neg) return true;
  { const m = listNegated(tok); for (let k = hit.i0; k < hit.i1; k++) if (m.has(k)) return true; }
  // the clause runs from the sign's first word to the end of its last ("तळवे पण पिवळे नाहीत": पण inside the phrase ends nothing)
  const [a] = clauseOf(tok, hit.i0), [, b] = clauseOf(tok, Math.max(hit.i0, hit.i1 - 1));
  // "झटके भी नहीं आए", "गरम पण नाही", "bukhar bhi nahi": X also not
  if (/^(bhi|भी|pan|पण|bi)$/.test(tok[hit.i1]?.lo || "") && NEG.has(tok[hit.i1 + 1]?.lo || "") && !NEG_LEADING.has(tok[hit.i1 + 1].lo)) return true;
  // "Any fits no", "koi jhatke nahi": a question about the sign answered right after it
  if (/^(any|koi|कोई)$/.test(tok[hit.i0 - 1]?.lo || "") && /^(no|nahi|nahin|नहीं|नाही|none|nil)$/.test(tok[hit.i1]?.lo || "")) return true;
  // "Maine poocha jhatke aate hain bola nahi": asked, and the answer was no (no question mark from speech)
  {
    const askedAt = tok.slice(Math.max(0, hit.i0 - 4), hit.i0).some((x) => /^(poocha|pucha|puchha|poochha|पूछा|पुछा|asked|vicharla|विचारलं|विचारले)$/.test(x.lo));
    for (let k = hit.i1; askedAt && k < Math.min(tok.length - 1, hit.i1 + 5); k++) {
      if (SENT_END.has(tok[k].t)) break;
      if (/^(bola|boli|bole|kaha|said|says|answer|jawab|उत्तर|बोली|बोला|कहा|म्हणाली|sangitla|bolli)$/.test(tok[k].lo) && NEG.has(tok[k + 1]?.lo || "")) return true;
    }
  }
  for (let k = hit.i1; k <= Math.min(b, hit.i1 + 4); k++) {
    if (/^(denies|denied|deny|denying|without)$/.test(tok[k].lo)) break; // "denies" negates what follows it
    // "चक्कर येते बाकी नाही", "baaki kuch nahi", "nothing else": nothing else, which denies nothing said before
    if (/^(baaki|baki|बाकी|बाक़ी|else|otherwise|itar|इतर|aur|और|kuch|कुछ|kahi|काही|anything)$/.test(tok[k].lo) && tok.slice(k, k + 3).some((x) => NEG.has(x.lo)) && /^(baaki|baki|बाकी|बाक़ी|else|otherwise|itar|इतर)$/.test([tok[k].lo, tok[k + 1]?.lo, tok[k - 1]?.lo].find((x) => /^(baaki|baki|बाकी|बाक़ी|else|otherwise|itar|इतर)$/.test(x || "")) || "")) break;
    // "झटके भी नहीं आए", "गरम पण नाही", "bukhar bhi nahi": X also not
    if (k === hit.i1 && /^(bhi|भी|pan|पण|bi)$/.test(tok[k].lo) && NEG.has(tok[k + 1]?.lo || "") && !NEG_LEADING.has(tok[k + 1].lo)) return true;
    // "झटके आए कुछ समझ नहीं आया", "jhatke aaye doctor ko nahi dikhaya", "झटके आले काही कळलं नाही": the sign was said with
    // its own verb, then something else was said and denied. ("jhatke aaye nahi": the verb, then the negation, denies it)
    if (NEG.has(tok[k].lo) && k > hit.i1) {
      const AFF = /^(aaye|aaya|aayi|aate|aata|aati|aya|aye|आए|आये|आया|आई|आते|आता|आती|आले|आला|आली|येतात|येतो|येते|yetat|yeto|hai|है|hain|हैं|aahe|आहे|ahe|aahet|आहेत|hua|hue|hui|हुआ|हुए|हुई|zala|zale|jhala|jhale|झाला|झाले|jaatay|जातंय|hotoy|होतोय|yetay|येतंय|pade|pada|पड़े|पड़ा|padle|पडले|chadh|चढ़|gaya|gaye|gayi|गया|गए|गई)$/;
      const AUX = /^(hai|है|hain|हैं|ho|हो|raha|rahi|rahe|रहा|रही|रहे|tha|thi|the|था|थी|थे|aahe|आहे|ji|जी|bhi|भी|to|तो|kya|क्या|ka|kay|काय|ki|na|ना|ya|या|ki nahi)$/;
      const v = tok.slice(hit.i1, Math.min(k, hit.i1 + 2)).findIndex((x) => AFF.test(x.lo));
      if (v >= 0 && tok.slice(hit.i1 + v + 1, k).some((x) => !AUX.test(x.lo) && !AFF.test(x.lo) && !FILLER.has(x.lo) && !BREAK.has(x.t))) break;
    }
    if (NEG.has(tok[k].lo) && (nearerPhrase(tok, hit, k) || (NEG_LEADING.has(tok[k].lo) && phraseAfter(tok, k)))) break;
    // "pallor present hb not done", "jaundice hai weight nahi liya": present / hai / aahe closes the sign; a later "not" is another item's
    if (/^(present|yes|positive|seen|hai|है|hain|हैं|aahe|आहे|aahet|आहेत|ahe)$/.test(tok[k].lo) && tok[k + 1] && !NEG.has(tok[k + 1].lo) && !BREAK.has(tok[k + 1].t) && !/^(kya|क्या|ka|का|ki|ya|या|to|तो|na|ना|kay|काय)$/.test(tok[k + 1].lo)) break;
    if (tok[k].lo === "no" && tok[k + 1] && !BREAK.has(tok[k + 1].t) && !NEG.has(tok[k + 1].lo) && k >= hit.i1) break; // English "no X" starts the next item
    if (k > hit.i1 + 1 && SIGN_START.has(tok[k].lo) && !/^(ya|or|nor|na|aur|और|या|kinva|किंवा|ani|आणि|,)$/.test(tok[k - 1].lo)) break;
    // "not taking the breast" is about feeding; a Hindi "nahi" there is the sign's own: "jhatke nahi breathing theek hai"
    if (NEG_LEADING.has(tok[k].lo) && /^(taking|feeding|sucking|drinking|breathing|moving|passing|eating|sleeping|waking|crying)$/.test(tok[k + 1]?.lo || "")) continue;
    if (!NEG.has(tok[k].lo) || keepsSign(tok, k) || keep?.has(k)) continue;
    // "bukhar 101 nahi nahi 102.4": a correction of the number, not "no fever"
    let j = k + 1; while (tok[j] && (NEG.has(tok[j].lo) || tok[j].t === ",")) j++;
    let q = k - 1; while (q >= hit.i1 && (NEG.has(tok[q].lo) || tok[q].t === ",")) q--;
    if (q >= hit.i1 && readNumber(tok, q) && tok[j] && readNumber(tok, j)) continue;
    return true;
  }
  // up to three words before the sign; "h/o", "c/o", "history of", "complaints of" do not count as words
  for (let k = hit.i0 - 1, n = 0; k >= a && n < 3; k--) {
    // English "no"/"not" negates only the next word or phrase: "baby not crying cold" is cold, not "not cold"
    // ("not having fits", "not getting fever": having/getting/showing pass the "not" on to the sign)
    if (/^(no|not)$/.test(tok[k].lo) && tok.slice(k + 1, hit.i0).some((x) => (/[a-z]{3,}ing$/.test(x.lo) && !/^(having|getting|showing|experiencing|seeing|noticing|feeling|any|anything)$/.test(x.lo)) || (SIGN_START.has(x.lo) && !FILLER.has(x.lo)))) { n++; continue; }
    // ... unless another sign phrase sits between it and this sign: "na jhatke bas chhati andar" denies the fits only
    if ((NEG_BEFORE.has(tok[k].lo) || tok[k].lo === "no" || tok[k].lo === "not") && !keep?.has(k)) { if (phraseHits(tok).some((h) => h.i0 > k && h.i1 <= hit.i0)) break; return true; }
    if (!/^(h|o|\/|of|history|complaints?|any|c|the|a)$/.test(tok[k].lo)) n++;
  }
  // "सूजन और बुखार नहीं है": a bare symptom clause followed by a negated clause
  if (b - a + 1 <= 3 && b + 2 < tok.length && JOIN.has(tok[b + 1]?.lo)) {
    const [a2, b2] = clauseOf(tok, b + 2);
    const tail = tok.slice(a2, b2 + 1).map((x) => x.lo);
    if (tail.length <= 5 && tail.some((w, q) => NEG.has(w) && !keep?.has(a2 + q))) return true;
  }
  // "she denies bleeding", "no complaints of headache or blurring of vision": the whole list is negated
  for (let k = hit.i0 - 1, n = 0; k >= 0 && n < 14; k--, n++) {
    const t = tok[k];
    if ([".", "।", "?", "!", ";", "॥"].includes(t.t)) break;
    if (/^(but|lekin|लेकिन|magar|पण|par|however|complains|complaining|complaint|reports|has|c|o|having)$/.test(t.lo) && !/^(no|not|nil|any)$/.test(tok[k - 1]?.lo || "")) break;
    if (/^(denies|denied|deny|denying|without)$/.test(t.lo)) return true;
    if (/^(complaints?|history|c)$/.test(t.lo) && ["no", "not", "nil", "any"].includes(tok[k - 1]?.lo)) return true;
  }
  // "jhatke aate hain kya? nahi": a question answered with a bare no
  const asked = tok[b + 1]?.t === "?" || (QWORD.has(tok[b]?.lo) && BREAK.has(tok[b + 1]?.t ?? ""));
  if (asked) {
    let k = b + 2;
    while (tok[k] && (FILLER.has(tok[k].lo) || /^(bola|boli|bole|kaha|said|says|answer|jawab|उत्तर|बोली|बोला|कहा|म्हणाली|sangitla|she|he|matlab|मतलब|yaani|यानी)$/.test(tok[k].lo))) k++;
    if (tok[k] && NEG.has(tok[k].lo) && (!tok[k + 1] || BREAK.has(tok[k + 1].t) || NEG.has(tok[k + 1].lo) || ["hai", "है", "आहे", "aaye", "aate", "aaya"].includes(tok[k + 1].lo))) return true;
  }
  return false;
}
const QWORD = KS(["kya", "क्या", "ka", "का", "kay", "काय", "na", "ना"]);
const span = (tok, i0, i1) => ({ start: tok[i0].start, end: tok[i1 - 1].end });

/** The nearest number after an anchor (within `ahead` tokens), else just before it. */
function numberNear(tok, nums, anchor, { ahead = 7, behind = 4 } = {}) {
  const after = nums.find((n) => n.i0 >= anchor.i1 && n.i0 - anchor.i1 <= ahead && !crossesBreak(tok, anchor.i1, n.i0));
  if (after) return after;
  const before = [...nums].reverse().find((n) => n.i1 <= anchor.i0 && anchor.i0 - n.i1 <= behind && !crossesBreak(tok, n.i1, anchor.i0));
  return before || null;
}
function crossesBreak(tok, a, b) { for (let k = a; k < b; k++) if (BREAK.has(tok[k].t) && tok[k].t !== ".") return true; return false; }

/* ------------------------------------------------------------------ */
/* Visit type                                                          */
/* ------------------------------------------------------------------ */

const TYPE_WORDS = {
  newborn: P(["baby", "bachcha", "bachha", "bacha", "बच्चा", "बच्चे", "बच्ची", "बाळ", "बाळाचे", "बाळाचा", "बाळाला", "नवजात", "newborn", "new born", "shishu", "शिशु", "infant", "दिन का", "दिन की", "din ka", "din ki", "दिवसांचे", "दिवसांचा", "नाल", "नाळ", "naal", "cord", "पसली", "pasli", "दूध पी", "doodh pee", "दूध पित", "दूध पीत"]),
  pnc: P(["delivery", "डिलीवरी", "डिलिवरी", "प्रसूती", "प्रसूतीनंतर", "प्रसव", "जचगी", "jachgi", "prasav", "after delivery", "postnatal", "pnc", "पैड", "पॅड", "pad", "pads", "बाळंतपण", "बाळंतीण", "जच्चा"]),
  anc: P(["pregnant", "pregnancy", "garbhwati", "गर्भवती", "गरोदर", "गर्भ", "hafte", "हफ्ते", "हफ़्ते", "सप्ताह", "आठवडे", "weeks", "mahina", "महीना", "महिना", "महीने", "bp", "बीपी", "hb", "हीमोग्लोबिन", "हिमोग्लोबिन", "अल्ब्युमिन", "albumin", "पेट में", "pet mein", "पोटात", "हलचल", "हालचाल", "movement"]),
};
export function detectType(text, hint) {
  const tok = tokenize(text);
  const score = { anc: 0, pnc: 0, newborn: 0 };
  for (const k of Object.keys(score)) score[k] = findAll(tok, TYPE_WORDS[k]).length;
  // "the baby is moving less" in pregnancy talks about the foetus
  if (/(हलचल|हालचाल|movement|hil\s|हिल\s|हिल रहा|pet mein|पेट में|पोटात)/i.test(normalise(text)) && !/(दिन का|din ka|दिवसांचे|नाळ|naal|नाल|पसली|pasli|जन्म)/i.test(normalise(text))) score.newborn -= 2;
  if (score.pnc > 0 && /(delivery|डिलीवरी|प्रसूती|प्रसव|जचगी|pnc|बाळंत)/i.test(normalise(text))) score.pnc += 1;
  // a baby's age said ("बाळ 5 दिवसांचं", "baby 5 din ka", "day 7"): a newborn visit, whatever the mother's BP words
  // "Mother Gauri, day 5, ...": a visit that opens by naming the mother is hers (after birth unless pregnancy words say so)
  if (/^\s*([Mm]other|मदर)\s+[A-Z\u0900-\u097f]/.test(normalise(text)) && score.anc <= score.pnc) score.pnc += 3;
  // (the age said of the baby itself, and no delivery word: "delivery ko 6 din, baby ..." stays after-birth)
  { const nt = normalise(text); if (!/(delivery|डिलीवरी|डिलिवरी|डिलिव्हरी|प्रसूत|प्रसव|prasav|बाळंत|baalant|jachgi|जचगी)/i.test(nt) && /(बाळ|बच्च|बेबी|baby|bachch|bacch|शिशु|newborn)\S*\s+(\S+\s+)?\S+\s+(दिवसांच|दिवसाच|दिन का|दिन की|din ka|din ki|days old|day old)/i.test(nt)) score.newborn += 2; }
  const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  if (best[1] <= 0) return hint || null;
  if (hint && score[hint] === best[1]) return hint;
  return best[0];
}

/* ------------------------------------------------------------------ */
/* Names, shown in Roman letters                                       */
/* ------------------------------------------------------------------ */

const V = { "अ": "a", "आ": "a", "इ": "i", "ई": "i", "उ": "u", "ऊ": "u", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऋ": "ri", "ऑ": "o", "ऍ": "e", "ॲ": "a" };
// ॅ is Marathi's English "a" (पॅड pad, ग्रॅम gram)
const M = { "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ृ": "ri", "ॉ": "o", "ॅ": "a" };
const C = { "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n", "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n", "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "ळ": "l", "ऱ": "r", "ऴ": "l", "व": "v", "श": "sh", "ष": "sh", "स": "s", "ह": "h" };
// ड़ and ढ़ as Roman Hindi writes them: thoda, padh, kapda
const NUKTA = { "क": "q", "ख": "kh", "ग": "g", "ज": "z", "ड": "d", "ढ": "dh", "फ": "f" };
// English loanwords and short forms that letter rules spell badly ("imrajensi", "piechsi").
// They keep a Marathi ending: "PHC la", "doctoranna", "cardvar".
const RO_LOAN = {
  "बीपी": "BP", "पीएचसी": "PHC", "सीएचसी": "CHC", "एएनएम": "ANM", "एमसीपी": "MCP", "ओआरएस": "ORS", "जेएसएसके": "JSSK", "जेएसवाई": "JSY", "एसएनसीयू": "SNCU",
  "एनबीएसयू": "NBSU", "एफआरयू": "FRU", "सीएचओ": "CHO", "एचबी": "Hb", "आईएफए": "IFA", "टीटी": "TT", "एसएमएस": "SMS", "ओटीपी": "OTP", "एचआईवी": "HIV", "यूटीआई": "UTI",
  "इमरजेंसी": "emergency", "इमर्जेंसी": "emergency", "इमर्जन्सी": "emergency", "एमरजेंसी": "emergency", "एमर्जन्सी": "emergency",
  "एम्बुलेंस": "ambulance", "एंबुलेंस": "ambulance", "एम्बुलैंस": "ambulance", "ॲम्ब्युलन्स": "ambulance", "अॅम्ब्युलन्स": "ambulance", "एम्ब्युलन्स": "ambulance", "अँब्युलन्स": "ambulance",
  "हॉस्पिटल": "hospital", "हास्पिटल": "hospital", "डॉक्टर": "doctor", "डाक्टर": "doctor", "नर्स": "nurse", "चेक": "check", "चेकअप": "checkup", "शुगर": "sugar",
  "इंजेक्शन": "injection", "इन्जेक्शन": "injection", "टैबलेट": "tablet", "टॅबलेट": "tablet", "टेबलेट": "tablet", "सेंटर": "centre", "सेन्टर": "centre", "रिपोर्ट": "report",
  "फोन": "phone", "फ़ोन": "phone", "रेफर": "refer", "रेफ़र": "refer", "रेफरल": "referral", "रेफ़रल": "referral", "विज़िट": "visit", "विजिट": "visit",
  "डिलीवरी": "delivery", "डिलिवरी": "delivery", "डिलिव्हरी": "delivery", "सेव": "save", "सेव्ह": "save", "सेव्ड": "saved", "माइक": "mic", "कार्ड": "card", "टाइप": "type",
  "कीबोर्ड": "keyboard", "इन्फ़ेक्शन": "infection", "इन्फेक्शन": "infection", "इंफेक्शन": "infection", "आयरन": "iron", "पॅड": "pad", "ग्राम": "gram", "ग्रॅम": "gram",
  "डिग्री": "degree", "मिनट": "minute", "मिनिट": "minute", "सेकंड": "second", "बोर्ड": "board", "रजिस्टर": "register", "पॉइंट": "point", "इंटरनेट": "internet",
  "ब्राउज़र": "browser", "ब्राउझर": "browser", "स्क्रीन": "screen", "मशीन": "machine", "सिग्नल": "signal", "इंग्लिश": "English", "येस": "yes", "यस": "yes",
  "सबमिट": "submit", "सब्मिट": "submit", "रिकॉर्ड": "record", "स्टॉप": "stop", "डन": "done", "बैक": "back", "बॅक": "back", "नेक्स्ट": "next", "थर्मामीटर": "thermometer",
  "कैंसल": "cancel", "कॅन्सल": "cancel", "सॉरी": "sorry", "स्किप": "skip", "रीड": "read", "सेफ": "safe", "वर्क": "work", "नंबर": "number", "ऑपरेशन": "operation",
  "मैडम": "madam", "पेशंट": "patient", "अल्ट्रासाउंड": "ultrasound", "सोनोग्राफी": "sonography", "वीडियो": "video", "व्हिडिओ": "video", "मैसेज": "message", "मेसेज": "message",
  "बटन": "button", "ड्रिप": "drip", "ग्लूकोज": "glucose", "पॉटी": "potty", "एल्ब्यूमिन": "albumin", "अल्ब्युमिन": "albumin", "एल्बुमिन": "albumin", "अल्ब्यूमिन": "albumin",
  "एक्लेम्पसिया": "eclampsia", "एक्लॅम्पसिया": "eclampsia", "एक्लेम्प्सिया": "eclampsia", "प्लस": "plus",
};
// Whole words whose letter-by-letter Roman reads oddly: long aa ("baad", not "bad"), Hindi nasals ("mein", "haan")
const RO_WORD = {
  "इनमें": "inmein", "उनमें": "unmein", "किसमें": "kismein", "पीला": "peela", "पीले": "peele", "पीली": "peeli", "पीलिया": "peeliya", "तलवों": "talvon", "सिर्फ़": "sirf", "सिर्फ": "sirf",
  "नहीं": "nahi", "में": "mein", "हाँ": "haan", "हां": "haan", "माँ": "maa", "मां": "maa", "यह": "yeh", "वह": "woh", "हूँ": "hoon", "हूं": "hoon",
  "बाद": "baad", "बाकी": "baaki", "पास": "paas", "साथ": "saath", "नाम": "naam", "नाव": "naav", "हाथ": "haath", "हात": "haat", "ताप": "taap", "पानी": "paani", "पाणी": "paani",
  "साँस": "saans", "सांस": "saans", "साँसें": "saansen", "काम": "kaam", "जाना": "jaana", "बार": "baar", "रात": "raat", "सात": "saat", "बाळ": "baal", "आशा": "asha",
  "पहले": "pehle", "कहाँ": "kahaan", "यहाँ": "yahaan", "वहाँ": "wahaan", "जाँच": "jaanch", "जांच": "jaanch", "ठीक": "theek", "खून": "khoon", "दूध": "doodh", "तीन": "teen",
  "कोणतंही": "kontahi", "शेवटच्या": "shevatchya", "शेवटची": "shevatchi", "शेवटचा": "shevatcha", "गंभीर": "gambhir", "तापमान": "taapmaan", "अस्पताल": "aspataal",
};
const RO = {}, RO_LOAN_N = {};
for (const [d, r] of Object.entries(RO_WORD)) RO[normalise(d)] = r;
for (const [d, r] of Object.entries(RO_LOAN)) RO[normalise(d)] = RO_LOAN_N[normalise(d)] = r;
const RO_LOAN_KEYS = Object.keys(RO_LOAN_N).sort((a, b) => b.length - a.length);
// Marathi endings after a loanword (PHCला, डॉक्टरांना, कार्डवर)
const RO_SUFFIX = /^(ला|ची|चा|चे|च्या|चं|मध्ये|मधे|मधून|वर|वरून|ने|ना|नी|ही|शी|कडे|कडून|साठी|पर्यंत|पेक्षा|च|ां(?:ना|नी|ची|चा|चे|च्या|चं|कडे|साठी)|ा(?:ला|ने|ची|चा|चे|च्या|चं|त|तून|वर))$/;
/** One Devanagari word to Roman letters. */
function romanWord(w) {
  if (RO[w]) return RO[w];
  if (DEV_EN[w]) return DEV_EN[w];
  for (const k of RO_LOAN_KEYS) {
    if (w.length > k.length && w.startsWith(k) && RO_SUFFIX.test(w.slice(k.length))) {
      const rest = w.slice(k.length), base = RO_LOAN_N[k];
      if ((M[rest[0]] || rest[0] === "ं") && /e$/.test(base)) break; // मिनिटाला: "minitala", not "minuteala"
      return base + (/[A-Z]{2}/.test(base) || rest === "ही" ? " " : "") + (M[rest[0]] || rest[0] === "ं" ? letters("क" + rest).slice(1) : letters(rest));
    }
  }
  return letters(w);
}
function letters(w) {
  const chars = [...w];
  const word = []; // syllables: { c, v, inh, n }
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (C[ch]) {
      let base = C[ch];
      if (chars[i + 1] === "़") { base = NUKTA[ch] || base; i++; }
      const after = chars[i + 1];
      if (after === "्") { word.push({ c: base, v: "", inh: false }); i++; continue; }
      if (M[after]) { word.push({ c: base, v: M[after], inh: false }); i++; continue; }
      word.push({ c: base, v: "a", inh: true });
      continue;
    }
    if (V[ch]) {
      const prev = word[word.length - 1];
      // a word that opens with आ: aaj, aahe, aai (a matra आ inside a word stays "a": ka, sunita)
      if (ch === "आ" && !word.length) { word.push({ c: "", v: "aa", inh: false }); continue; }
      // ए after a vowel glides: gaye, liye, jaiye, boliye
      if (ch === "ए" && prev && !prev.n && /[ai]$/.test(prev.v)) { word.push({ c: "y", v: "e", inh: false, glide: true }); continue; }
      word.push({ c: "", v: V[ch], inh: false });
      continue;
    }
    if (ch === "ं") { if (word.length) { const s = word[word.length - 1]; s.wasInh = s.inh; s.n = (s.n || "") + "n"; s.inh = false; } continue; }
    if (ch === "ः") { if (word.length) word[word.length - 1].n = "h"; continue; }
  }
  // Hindi schwa deletion: drop the inherent "a" at the end of a word, and in V C(a) C V
  for (let k = 0; k < word.length; k++) {
    const syl = word[k];
    if (!syl.inh) continue;
    const last = k === word.length - 1;
    if (last && k > 0) { syl.v = ""; continue; }
    const prev = word[k - 1], next = word[k + 1];
    if (k > 0 && prev && prev.v && next && next.c && !next.glide && (next.v || next.inh) && k + 1 < word.length - 1 + (next.inh ? 0 : 1)) syl.v = "";
  }
  const L = word.length - 1, end = word[L], pen = word[L - 1];
  // Marathi neuter ending: केलं kela, थोडं thoda, चं cha (the dot is a nasal "a", not "n")
  if (end && end.wasInh && end.n === "n") end.n = "";
  // Hindi long nasal "oo" at the end: hoon, karoon, bhejoon
  else if (end && L > 0 && end.v === "u" && end.n === "n" && chars.includes("ू")) end.v = "oo";
  // Marathi -तंय: vadhtay, dukhtay
  if (pen && pen.wasInh && pen.n === "n" && end.c === "y" && !end.v) pen.n = "";
  return word.map((x) => x.c + x.v + (x.n || "")).join("");
}
/** Devanagari to plain Roman letters, so any reader can follow (sunita, pasli chal rahi hai, BP, emergency). */
export function romanize(s) {
  // precomposed nukta letters, Devanagari digits and joiners first (normalise keeps offsets aside)
  return normalise(s)
    .replace(/[\u0900-\u0963\u0971-\u097f]+/g, (w) => {
      const letters0 = w.replace(/^[^\u0905-\u0939\u0958-\u0961\u0972-\u097f]+/, ""); // a stray sign before any letter is dropped
      const out = w.includes("ॐ") ? w.split("ॐ").map((x) => (x ? romanWord(x) : "")).join("om") : letters0 ? romanWord(letters0) : "";
      return out;
    })
    .replace(/[।॥]/g, ".");
}

const NOT_NAMES = KS(["fine", "good", "tired", "had", "sick", "better", "worse", "danger", "dangerous", "signs", "sign", "symptoms", "symptom", "lakshan", "khatre", "khatra", "unconscious", "fainted", "हैवी", "त्वचा", "tvacha", "twacha", "मदर", "मम्मी", "भाई", "bhai", "भैया", "bhaiya", "भाऊ", "bhau", "खुद", "ख़ुद", "khud", "स्वतः", "स्वतःला", "swatah", "svatah", "देवरानी", "devrani", "जेठानी", "दीर", "bahan", "बेटे", "bete", "मोठा", "मोठी", "बड़ा", "बड़े", "बड़ी", "bada", "bade", "badi", "chhota", "chhoti", "छोटा", "छोटी", "saasu", "saas", "sasur", "nani", "naani", "dadi", "daadi", "behen", "bahen", "pati", "सासू", "ससुर", "नानी", "दादी", "बहन", "feels", "looks", "seems", "sorry", "that", "this", "karanya", "करण्या", "atmahatye", "aatmahatye", "आत्महत्येचे", "आत्महत्या", "khudkushi", "pulse", "nadi", "sole", "soles", "palm", "palms", "hands", "feet", "eyes", "lips", "nails", "दुखते", "दुखतंय", "दुखतं", "dukhte", "dukhtay", "registration", "called", "from", "home", "says", "said", "told", "reports", "asks", "mahila", "वर्षे", "वर्ष", "varshe", "varsh", "झाग", "jhag", "td", "tt", "rh", "hiv", "vdrl", "gdm", "lscs", "pph", "aph", "sugar", "धुंधला", "धुंध", "dhundhla", "dhundla", "हाताला", "हाता", "हात", "हाथ", "haat", "haath", "hath", "पायाला", "पाया", "डोक्याला", "पोटाला", "pindli", "tanke", "taanke", "daure", "akad", "navel", "umbilicus", "ulta", "judwa", "in", "law", "of", "on", "at", "to", "for", "with", "आहेत", "आहे", "आहेस", "नाहीत", "होऊन", "झाले", "झाली", "झाला", "होते", "होती", "होता", "आता", "आणि", "पण", "तर", "मग", "काय", "ahet", "aahet", "aahe", "ahe", "hoon", "houn", "zale", "jhale", "hote", "hoti", "hota", "ata", "aata", "ani", "aani", "kay", "takleef", "taklif", "dikkat", "pareshani", "tras", "judwa", "jule", "twins", "operation", "umar", "umra", "age", "saal", "varsh", "ghante", "taas", "kal", "kaal", "pichli", "pehle", "janam", "baar", "lekin", "magar", "saas", "sasur", "pati", "devar", "jethani", "nanad", "padosan", "sasu", "navra", "सासू", "सासरे", "देवर", "ननद", "जेठानी", "पड़ोसन", "घंटे", "तास", "उम्र", "वय", "साल", "वर्ष", "जुड़वा", "जुळी", "ऑपरेशन", "पिछली", "मागच्या", "जन्म", "तकलीफ", "त्रास", "दिक्कत", "paani", "pani", "thaili", "chest", "stan", "stanpan", "naabhi", "laghvi", "peshab", "taapmaan", "tapmaan", "thanda", "garam", "doodh", "dudh", "wajan", "vajan", "wazan", "pasli", "saans", "sans", "shwas", "bukhar", "taap", "tapman", "temperature", "naal", "nabhi", "aaj", "kal", "abhi", "bacha", "baccha", "bachha", "bilkul", "thoda", "bahut", "khoon", "sar", "sir", "pet", "pair", "chehra", "albumin", "hemoglobin", "breathing", "weight", "cord", "eyes", "aankh", "umm", "um", "uh", "hmm", "haan", "han", "achha", "accha", "okay", "ok", "arre", "अं", "हम्म", "है", "हैं", "था", "थी", "थे", "हुए", "हुई", "हुआ", "आहे", "होते", "झाले", "आली", "आला", "hai", "hain", "tha", "thi", "hue", "hua", "ahe", "aahe", "ला", "ने", "को", "से", "में", "पर", "plus", "प्लस", "plas", "बाद", "baad", "uska", "uski", "unka", "उसका", "उसकी", "इनका", "तिला", "त्याला", "heavy", "water", "seventh", "sixth", "eighth", "ninth", "fifth", "hemoglobin", "baaki", "बाकी", "sab", "सब", "सब नॉर्मल", "normal", "नॉर्मल", "बच्चा", "बच्चे", "बच्ची", "बच्चों", "बेटा", "बेटी", "बेटे", "बाळ", "बाळा", "बाळाचं", "बाळाचे", "बाळाची", "बाळाचा", "बाळाला", "बेबी", "मुलगा", "मुलगी", "आँखों", "आंखों", "पानी", "वजन", "वज़न", "तापमान", "टेम्परेचर", "माँ", "मां", "आई", "सास", "पति", "नवरा", "नाभि", "नाळ", "नाल", "बदन", "शरीर", "दूध", "पेट", "सिर", "पैर", "पैरों", "हाथ", "चेहरे", "हीमोग्लोबिन", "बीपी", "साँस", "सांस", "श्वास", "पॉटी", "मल", "शौच", "उल्टी", "दीदी", "ताई", "हो", "हाँ", "हां", "अरे", "अच्छा", "डिलीवरी", "प्रसूती", "भाभी", "बहू", "सून", "बहन", "दवाई", "गोली", "मैडम", "baby", "bachcha", "bachche", "bacche", "beta", "beti", "bal", "bala", "balacha", "balachi", "mother", "mummy", "maa", "aai", "bebi", "ho", "arre", "are", "okay", "so", "delivery", "pregnancy", "pregnant", "temperature", "weight", "fever", "bleeding", "yesterday", "tomorrow", "morning", "evening", "breathing", "feeding", "child", "kid", "girl", "boy", "beta", "beti", "bhabhi", "aunty", "anc", "pnc", "visit", "checkup", "check", "please", "note", "write", "record", "first", "second", "third", "day", "week", "month", "blood", "urine", "albumin", "iron", "hemoglobin", "haemoglobin", "swelling", "headache", "pain", "jaundice", "cord", "skin", "eyes", "she's", "it's", "there", "they", "we", "i", "my", "our", "your", "his", "doctor", "anm", "asha", "nurse", "village", "baby", "bachcha", "bachha", "aaj", "today", "didi", "ji", "haan", "han", "ha", "accha", "achha", "matlab", "the", "she", "her", "mother", "mummy", "maa", "bp", "hb", "and", "aur", "visit", "pregnant", "patient", "woman", "lady", "bai", "tai", "ka", "ki", "ke", "ko", "is", "has", "ok", "okay", "sir", "madam", "hello", "namaste", "now", "baby's", "new", "this", "here", "so", "yes", "no", "दीदी", "आज", "हाँ", "हां", "अच्छा", "मतलब", "जी", "ताई", "बाई", "ये", "यह", "इनका", "इसका", "हे", "ही", "आता", "मग", "तर", "बाळ", "बच्चा", "बच्चे", "माँ", "मां", "आई", "नमस्ते", "नमस्कार", "मैडम", "ठीक", "तो", "ओके", "हा", "नंतर", "पेशंट", "गर्भवती", "गरोदर", "महिला"]);
const POSS = KS(["यांचं", "यांची", "यांच्या", "यांचे", "यांचा", "ताईंचं", "ताईचं", "ताईंची", "ताईची", "ताईंच्या", "ताईच्या", "ताईंचे", "दीदी", "didi", "yancha", "yanchi", "yanche", "yanchya", "wala", "wali", "vala", "vali", "वाला", "वाली", "वाले", "ka", "ki", "ke", "ko", "chi", "che", "cha", "chya", "chi", "का", "की", "के", "को", "ची", "चे", "चा", "च्या", "चं", "s", "ji", "जी", "tai", "ताई", "bai", "बाई", "बेन", "devi", "देवी", "ला", "ला.", "ना", "ने", "ne"]);
const BABY_WORDS = KS(["लड़का", "लड़की", "लडका", "लडकी", "ladka", "ladki", "larka", "larki", "baccha", "baby", "bachcha", "bachha", "bacha", "bachche", "bacche", "बच्चा", "बच्चे", "बच्ची", "बेटा", "बेटी", "बेटे", "बाळ", "बाळाचं", "बेबी", "beta", "beti", "bal", "balacha", "मुलगा", "मुलगी", "son", "daughter", "newborn"]);
const NAME_CUE = KS(["naam", "nam", "नाम", "नाव", "naav", "naw", "name", "named", "called", "mrs", "smt", "श्रीमती", "mother", "visiting"]);
function nameCase(w) { const r = /[ऀ-ॿ]/.test(w) ? romanize(w) : w; return r ? r[0].toUpperCase() + r.slice(1).toLowerCase() : null; }

function isLexicon(lo) {
  if (UNIT_KG.has(lo) || UNIT_G.has(lo) || UNIT_F.has(lo) || UNIT_C.has(lo) || TABLET.has(lo) || MINUTE.has(lo) || PLUS.has(lo)) return true;
  if (unitWord(lo) != null || DAY.has(lo) || WEEKS.has(lo) || MONTH.has(lo) || NEG.has(lo) || JOIN.has(lo) || ORD[lo] != null) return true;
  for (const list of Object.values(ANCHOR)) if (list.some((sq) => sq.length === 1 && sq[0] === lo)) return true;
  return false;
}
const LEXSTART = /^(नाळ|नाभ|डोळ|पोट|छात|दिवस|दिन|महीन|महिन|आठवड|हफ|बाळ|बच्च|बाळंत|प्रसूत|डिलीव|डिलिव|delivery|तापमान|टेम्प|हीमो|हिमो|वजन|वज़न|अल्ब्य|एल्ब)/;
// A word that is a sign on its own ("झटके", "ulti", "jaundice"), a time word or a pronoun is never a name
let SIGN_WORD = null;
// Family names said after the first name ("Sunita Sharma ka baby")
const SURNAME = /^(sharma|patil|yadav|devi|kumari|singh|jadhav|pawar|more|shinde|gupta|verma|shaikh|khan|pathan|kamble|gaikwad|chavan|deshmukh|kulkarni|joshi|mishra|tiwari|pandey|chauhan|thakur|rathod|bhosale|bhosle|kale|salunkhe|waghmare|bai|bee|begum|शर्मा|पाटील|यादव|देवी|कुमारी|सिंह|जाधव|पवार|मोरे|शिंदे|गुप्ता|वर्मा|शेख|खान|कांबळे|गायकवाड|चव्हाण|देशमुख|भोसले|काळे|साळुंखे|वाघमारे|बाई|बेगम)$/;
// Honorifics and polite possessives said after a name ("रेखा ताईंचं बाळ", "सुनीता पवार यांचं बाळ", "सुनीता दीदी का बच्चा")
const HONORIFIC = /^(यांच|यांना|यांनी|ताई|दीदी|बाई|आक्का|अक्का|मावशी|काकू|जी$|tai$|taai$|didi$|didee$|bai$|ji$|akka|aakka|mavshi|maushi|kaku$|yanch|yanna)/;
// the same said glued to the name: "शांताबाईंचं", "कमलआक्कांचं" (the name is what comes before)
const HONOR_GLUED = /(बाईं|बाई|ताईं|ताई|आक्कां|आक्का|अक्कां|अक्का|मावशीं|मावशी|काकूं|काकू|दीदीं|दीदी)$/;
// words that start like these are never names (dates, verbs, honorifics, places around the cord)
const NOT_NAME_PREFIX = /^(स्पर्श|sparsh|लघवी|laghvi|laghavi|स्तना|स्तन$|stana$|stanach|वासा?$|वासाच|vasa$|vaasa$|तलव|talvon|talvo|तळहात|तळपाय|talhat|talpay|नीचे$|niche$|neeche$|सूज|sujan|soojan|अंग$|ang$|कार्ड|card|kard|घेत|ghet|तपास|tapas|जन्म|janm|janam|डिस्चार्ज|discharg|हॉस्पिटल|hospital|नंतर|nantar|सांगत|sangat|batati|batata|बताती|बताता|तारख|तारीख|tarikh|tareekh|tarakh|lihil|लिहिल|यांच|यांना|ताईं|ताईच|आक्क|अक्क|मावश|काकू|बाईं|बाईच|खून|रक्त|आजूबाजू|aajubaaju|ajubaju|भोवत|bhovat)/;
const NOT_NAME_RE = /^(देखा|dekha|देखी|dekhi|देखे|dekhe|सुना|suna|raat|rat|रात|subah|सुबह|shaam|sham|शाम|dopahar|दोपहर|parso|परसों|sakal|सकाळ|ratri|रात्री|wale|wali|waale|waali|vale|vali|वाले|वाली|log|लोग|sab|ghar|घर|gaon|gaanv|गाँव|गांव|hamara|hamare|hamari|हमारा|हमारे|apna|apne|अपना|अपने|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|monday|tuesday|wednesday|thursday|friday|saturday|sunday|जनवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार|क्यों|क्यूं|kyon|kyun|kyu|पता|pata|डॉक्टर|डाक्टर|doctor|doktar|daktar|किसी|kisi|पड़ा|पडा|पड़ी|para|pada|padi|समझ|samajh|samjh|फर्क|fark|farak|मुझे|mujhe|हमें|hame|basa|बसा|बस|baitho|बैठो|baitha|बैठा|chala|चला|chalo|चलो|thamba|थांबा|ruko|रुको|रुका|ya|या|aao|आओ|aaiye|आइए|ये|ye|thik|theek|thick|achha|accha|acha|haan|han|haa|doing|does|giving|taking|kmc|kangaroo|pichh?l[aeiy]|पिछल[ाीे]|pehl[aei]|पहल[ाीे]|jeen[ae]|jine|जीने|जीना|jeev|जीव|chukl|चुकल|ti|ती|तिचा|तिची|तिचे|तिला|tichi|ticha|tila|usko|usse|unko|inko|wo|woh|vo|ye|yeh|वो|ये|वह|यह|उसको|उनको|kal|कल|aaj|आज|ab|अब|mahine|महीने|baar|बार|galat|गलत|galti|गलती|dobara|दोबारा|recount|matlab|मतलब)$/;
function okName(w) {
  const lo = K(w);
  if (!SIGN_WORD) { SIGN_WORD = new Set(); for (const t of Object.values(SYMPTOMS)) for (const list of Object.values(t)) for (const sq of list) if (sq.length === 1 && sq[0].length >= 3) SIGN_WORD.add(sq[0]); }
  if (SIGN_WORD.has(lo) || NOT_NAME_RE.test(lo) || NOT_NAME_PREFIX.test(lo) || /^(चुकल|chukl|गलत|galat|aatmahat|आत्महत|khudkush|जगाय|jagay|घरवा|gharwa|gharva|संपव|sampav|बहिण|बहीण|बहन|सास|ससुर|नणंद|नवर|भाऊ|आजी|शेजार|bahin|behen|bahen|nanad|navr|aaji|shejar|pados|पड़ोस|पडोस|bagal|बगल|khatr|खतर|ख़तर|धोक|dhok|लक्षण|lakshan)/.test(lo)) return false;
  return w && lo.length >= 2 && !NOT_NAMES.has(lo) && !POSS.has(lo) && !FILLER.has(lo) && !NAME_CUE.has(lo) && !/^[0-9]/.test(w) && !isLexicon(lo) && !BABY_WORDS.has(lo) && !LEXSTART.test(lo) && !findAll([{ lo }], TYPE_WORDS.anc.concat(TYPE_WORDS.pnc, TYPE_WORDS.newborn)).length;
}
// Common names that end in -la / -ला (compared by sound, so Kamla = Kamala, Sheela = Shila)
const nameSound = (x) => String(x).toLowerCase().replace(/ee|ii/g, "i").replace(/oo|uu/g, "u").replace(/w/g, "v").replace(/ph/g, "f").replace(/([kgcjtdpb])h/g, "$1").replace(/(.)\1+/g, "$1").replace(/(?!^)a/g, "");
const LA_NAMES = new Set(["kamla", "vimla", "bimla", "nirmala", "sheela", "sushila", "leela", "shakuntala", "pramila", "premila", "urmila", "sharmila", "jamila", "ujjwala", "mangala", "shyamala", "sarla", "chanchala", "chandrakala", "shashikala", "kala", "shaila", "neela", "kokila", "manjula", "sunila", "anila", "shakila", "nabila", "kamila", "sahila", "rahila", "fazila", "adila", "mala", "hemla", "nirmla", "kusla", "komala", "vimala", "bimala", "parmila", "kaushala", "pushpala", "rajkala", "suvarnala"].map(nameSound));
const MR_POSS = /^([\u0900-\u097f]{2,}?)(\u091a\u0902|\u091a\u0947|\u091a\u0940|\u091a\u093e|\u091a\u094d\u092f\u093e|\u0932\u093e)$/; // -चं -चे -ची -चा -च्या -ला

function findName(tok) {
  const cands = [];
  for (let i = 0; i < tok.length; i++) {
    const w = tok[i].t, lo = tok[i].lo;
    // "naam Sunita hai", "नाव सुनीता", "Mother Nandini"
    if (NAME_CUE.has(lo)) {
      let j = i + 1;
      while (j < tok.length && (["is", "hai", "है", "आहे", "ka", "का", "की", "ki", ":", ","].includes(tok[j].lo) || NAME_CUE.has(tok[j].lo))) j++;
      if (tok[j] && okName(tok[j].t) && /^[A-Za-z\u0900-\u097f]/.test(tok[j].t)) cands.push({ i: j, score: 5 });
    }
    // "kavitas baby" (speech engines drop the apostrophe)
    { const ms = w.match(/^([A-Za-z]{3,}?)s$/); if (ms && /^(baby|child|daughter|son|bachcha|beti|beta)$/.test(tok[i + 1]?.lo || "") && okName(ms[1]) && !NOT_NAMES.has(lo) && !/(ss|us|is)$/.test(lo)) cands.push({ i, score: 5.5, stem: ms[1] }); }
    // "baby of Geeta", "mother of Rani"
    if ((lo === "of" && /^(baby|child|daughter|son|mother|wife)$/.test(tok[i - 1]?.lo || "")) || (lo === "for" && /^(visit|anc|pnc|checkup|registration)$/.test(tok[i - 1]?.lo || "")) && tok[i + 1] && okName(tok[i + 1].t) && /^[A-Z]/.test(tok[i + 1].t)) cands.push({ i: i + 1, score: 5.5 });
    // "Asha naam ki mahila", "Sunita naav aahe"
    if (NAME_CUE.has(tok[i + 1]?.lo) && /^(naam|नाम|नाव|naav|name)$/.test(tok[i + 1].lo) && ["ki", "ka", "ke", "की", "का", "के", "chi", "ची", "che", "चे", "of", "hai", "है", "आहे"].includes(tok[i + 2]?.lo || "") && (okName(w) || lo === "asha") && /^[A-Z\u0900-\u097f]/.test(w)) cands.push({ i, score: 5.5 });
    // "Sunita ka baby", "सुनीता का बच्चा", "Rukhsana's baby"
    if (POSS.has(tok[i + 1]?.lo) && okName(w)) {
      const babyNext = BABY_WORDS.has(tok[i + 2]?.lo) || BABY_WORDS.has(tok[i + 3]?.lo);
      const proper = /^[A-Z\u0900-\u097f]/.test(w);
      if (proper) cands.push({ i, score: babyNext ? 6 : 3 });
      // "sunita ka baby" said in lower case (speech engines do): a name before "ka baby"
      else if (babyNext && /^[a-z]{3,}$/.test(w)) cands.push({ i, score: 4.5 });
      // "aur sunita ko jhatke aaye": a lower-case name with "ko" and a sign right after it
      else if (/^[a-z]{3,}$/.test(w) && /^(ko|को|la|ला)$/.test(tok[i + 1]?.lo || "") && SIGN_START.has(tok[i + 2]?.lo || "")) cands.push({ i, score: 2 });
    }
    // Roman Marathi "Rekhache baal", "Sarikachya"
    // "Meena nahi, Reena hai", "नाम मीना नहीं रीना है": the corrected name is a strong signal
    {
      let j = i + 1;
      if (NEG.has(tok[j]?.lo) && !["no", "not"].includes(tok[j].lo)) {
        j++;
        while (tok[j] && ([",", "।", "."].includes(tok[j].t) || NEG.has(tok[j].lo) || ["naam", "नाम", "नाव", "name"].includes(tok[j].lo))) j++;
        const named = NAME_CUE.has(tok[i - 1]?.lo) || NAME_CUE.has(tok[i - 2]?.lo);
        if (tok[j] && okName(w) && okName(tok[j].t) && /^[A-Zऀ-ॿ]/.test(tok[j].t) && (named || (/^[A-Z][a-z]/.test(w) && /^[A-Z][a-z]/.test(tok[j].t))) && readNumber(tok, j) == null) cands.push({ i: j, score: named ? 6.5 : 5 });
      }
    }
    const rmp = w.match(/^([A-Z][a-z]{2,}?)(che|chi|cha|chya|chan|chaa)$/);
    if (rmp && okName(rmp[1]) && okName(w)) cands.push({ i, score: BABY_WORDS.has(tok[i + 1]?.lo) || /^(baal|bal|baby)/.test(tok[i + 1]?.lo || "") ? 6 : 3, stem: rmp[1] });
    // Marathi "सुरेखाचं बाळ", "प्रतिभाचं"
    const m = w.match(MR_POSS);
    // "निर्मला", "विमला", "शकुंतला" are names that end in -ला, not a name with the Marathi "to her" ending
    if (m && m[1].length >= 3 && okName(m[1]) && okName(w) && !/(ायला|यला|ण्याला|ताना)$/.test(w) && !/(ण्या|त्ये|ल्या)$/.test(m[1]) && !(m[2] === "ला" && LA_NAMES.has(nameSound(romanize(w))))) cands.push({ i, score: BABY_WORDS.has(tok[i + 1]?.lo) ? 6 : 3, stem: m[1] });
    // "पूनम, 34 हफ्ते" / "Archana, 30 hafte" / "सुनीता सातवें महीने"
    const nxt = tok[i + 1]?.t === "," ? i + 2 : i + 1;
    if (okName(w) && /^[A-Z\u0900-\u097f]/.test(w) && (i === 0 || BREAK.has(tok[i - 1].t) || JOIN.has(tok[i - 1].lo)) && tok[nxt] && (readNumber(tok, nxt) || ORD[tok[nxt].lo] != null || ordinalOf(tok[nxt].lo) != null)) {
      const after = readNumber(tok, nxt);
      const unit = after ? tok[after.i1]?.lo : tok[nxt + 1]?.lo;
      if (WEEKS.has(unit) || MONTH.has(unit) || DAY.has(unit)) cands.push({ i, score: 4 });
    }
  }
  // A name said on its own at the end of a clause: "… दिन में छह पैड। सुधा।", "Day 9, Rubina."
  for (let i = 0; i < tok.length; i++) {
    const w = tok[i].t;
    const before = tok[i - 1], after = tok[i + 1];
    const alone = (!before || BREAK.has(before.t)) && (!after || BREAK.has(after.t));
    if (alone && okName(w) && /^[A-Z\u0900-\u097f]/.test(w) && readNumber(tok, i) == null) cands.push({ i, score: 4.5 - (i < 2 ? 1 : 0) + i / 1000 });
    // the last word, with no punctuation from the speech engine: "... bukhar nahi Vimla", "... tisra divas Archana", "Day 5 Jamuna"
    else if (i > 1 && (!after || (BREAK.has(after.t) && i === tok.length - 2)) && before && !BREAK.has(before.t) && (NEG.has(before.lo) || DAY.has(before.lo) || /^[0-9]/.test(before.lo) || unitWord(before.lo) != null) && okName(w) && nameCase(w).length >= 4 && !/^(आए|आये|आया|आई|हुआ|हुए|हुई|गया|गई|गए|रहा|रही|रहे|आला|आली|आले|झाला|झाली|झाले|होता|होती|होते|दिया|दिए|किया|लिया|ghetla|aaye|aaya|aayi|hua|hue|gaya|gayi|raha|rahi|rahe|diya|kiya|liya|hota|hoti)$/i.test(w) && !/(ाया|ाये|ाए|ेगा|ेगी|ूंगी|ूँगी|ाते|ायी|ाई)$/.test(w) && !/^(dikhaya|bataya|dekha|suna|kaha|socha|samjha|pucha|poocha|gaye|gayi|diya|liya|kiya)$/i.test(w) && /^[A-Z\u0900-\u097f]/.test(w) && readNumber(tok, i) == null) cands.push({ i, score: 3 });
  }
  // A capitalised Roman word near the start
  for (let i = 0; i < Math.min(tok.length, 5); i++) {
    const w = tok[i].t;
    if (/^[A-Z][a-z]{2,}$/.test(w) && okName(w) && !(K(w) in ROMAN) && !(K(w) in EN_TENS)) { cands.push({ i, score: 1 }); break; }
  }
  // "सविता गायकवाड ...", "Sunita Pawar": a first name said with a family name
  for (let i = 0; i < tok.length - 1; i++) if (SURNAME.test(tok[i + 1].lo) && !SURNAME.test(tok[i].lo) && okName(tok[i].t) && /^[A-Z\u0900-\u097f]/.test(tok[i].t) && (i === 0 || BREAK.has(tok[i - 1].t) || !okName(tok[i - 1].t))) cands.push({ i, score: 4 });
  // "रेखा ताईंचं बाळ", "सुनीता दीदी का बच्चा": the name before an honorific
  for (let i = 0; i < tok.length - 1; i++) if (HONORIFIC.test(tok[i + 1].lo) && okName(tok[i].t) && /^[A-Z\u0900-\u097f]/.test(tok[i].t)) cands.push({ i, score: BABY_WORDS.has(tok[i + 2]?.lo) || BABY_WORDS.has(tok[i + 3]?.lo) ? 6 : 4 });
  // "Danger signs not checked": a word before "sign(s)" / "lakshan" is never a name
  for (let q = cands.length - 1; q >= 0; q--) if (/^(signs?|symptoms?|lakshan|लक्षण|लक्षणं|लक्षणे)$/.test(tok[cands[q].i + 1]?.lo || "")) cands.splice(q, 1);
  // "papa ka naam Ramesh", "pati ka naam ...": a relative's name is not the patient's
  for (let q = cands.length - 1; q >= 0; q--) { const k = cands[q].i; const cue = [k - 1, k - 2, k - 3].find((x) => /^(naam|नाम|नाव|naav|name)$/.test(tok[x]?.lo || "")); if (cue != null && /^(ka|ki|ke|का|की|के|chi|cha|che|ची|चा|चे|chya|च्या|s|'s)$/.test(tok[cue - 1]?.lo || "") && /^(papa|पापा|pati|पति|saas|सास|sasur|ससुर|husband|father|baap|बाप|navra|नवरा|navryache|navryacha|sasu|सासू|devar|देवर|bhai|भाई|bhau|भाऊ|baba|बाबा|vadil|वडील)/.test(tok[cue - 2]?.lo || "")) cands.splice(q, 1); }
  if (!cands.length) return null;
  cands.sort((a, b) => b.score - a.score || a.i - b.i);
  const c = cands[0];
  // "Sunita Sharma ka baby": a surname after the first name; the first name is hers
  let ci = c.i;
  if (!c.stem && (SURNAME.test(tok[ci].lo) || HONORIFIC.test(tok[ci].lo)) && tok[ci - 1] && okName(tok[ci - 1].t) && /^[A-Z\u0900-\u097f]/.test(tok[ci - 1].t) && !SURNAME.test(tok[ci - 1].lo)) ci--;
  let raw = ci === c.i ? c.stem || tok[c.i].t : tok[ci].t;
  // "शांताबाईंचं बाळ": the honorific glued to the name is not part of it
  { const m = raw.match(HONOR_GLUED); if (m && raw.length - m[0].length >= 2) raw = raw.slice(0, -m[0].length); }
  return { value: nameCase(raw), at: span(tok, ci, ci + 1), score: c.score };
}

/* ------------------------------------------------------------------ */
/* The extractor                                                       */
/* ------------------------------------------------------------------ */

const round1 = (x) => Math.round(x * 10) / 10;
const LAST = (arr) => arr[arr.length - 1];

// Past and present: "pichli baar 120 by 80 tha, aaj 140 by 90" keeps 140/90
const PAST = KS(["pichli", "pichhli", "pichle", "pichhle", "पिछली", "पिछले", "pehle", "pahle", "पहले", "kal", "कल", "kaal", "काल", "janam", "janm", "जन्म", "जन्माच्या", "जन्माला", "birth", "born", "tha", "thi", "था", "थी", "थे", "was", "were", "earlier", "previous", "last", "मागच्या", "मागील", "मागे", "आधी", "aadhi", "होता", "होती", "hota", "hoti"]);
const NOW = KS(["aaj", "आज", "ab", "अब", "abhi", "अभी", "now", "today", "currently", "आता", "ata", "aata", "atta", "आत्ता"]);
const BIRTH = KS(["janam", "janm", "जन्म", "जन्माच्या", "जन्माला", "birth", "born", "पैदा", "paida", "जन्मतः"]);
const SINCE = KS(["se", "से", "पासून", "pasun", "since", "from"]);

// Fields each visit type may carry (SPEC.md v2). Anything else is dropped.
export const FIELDS = {
  anc: ["name", "weeks", "month", "bp_sys", "bp_dia", "hb", "weight_kg", "albumin", "fetal_movement", "ifa_tablets", "age", "height_cm", "labour_hours", "twins", "prev_caesarean", "prev_pph", "prev_aph", "prev_eclampsia",
    "temp_c", "temp_f", "prev_stillbirth", "prev_preterm", "diabetes", "heart_disease", "rh_negative", "hiv_syphilis", "previous_births", "malpresentation", "td_doses",
    "pulse", "bp_source", "bp_date", "hb_source", "hb_date", "pain_severe", "epilepsy"],
  pnc: ["name", "day", "pads", "temp_c", "temp_f", "bp_sys", "bp_dia", "hb", "bp_source", "bp_date", "hb_source", "hb_date"],
  newborn: ["name", "day", "weight_g", "birth_weight_g", "temp_c", "temp_f", "resp_rate", "feeding", "weeks_at_birth", "preterm", "birth_place", "prev_weight_g"],
};

/**
 * Read a visit from one utterance.
 * Returns { type, record, evidence, tokens, nameScore, doubts } where evidence maps
 * each field (and each symptom as "symptoms.code") to { start, end } in the original
 * text, and doubts lists values heard but not filled because they look wrong:
 * [{ field, heard, say_en, say_hi, say_mr }]. The app should ask these back aloud.
 * cleared is null, or { codes, at } when she said "no danger signs" / "sab normal hai": the visit
 * type's main danger signs (the ones the app's danger question asks) that were not said either way.
 * The app may record them as absent; the reader's record leaves them unsaid.
 */
export function understand(text, hint) {
  const raw = String(text || "");
  text = raw;
  const tok = tokenize(raw);
  fillSignStart();
  // When the ASHA has picked the visit, trust her; otherwise guess from the words.
  const type = hint || detectType(raw) || "newborn";
  const nums = allNumbers(tok, raw);
  const rec = { type };
  let nameScore = 0;
  const ev = {};
  const doubts = [];
  const newAfterPast = {}; // "pehle 150/100 tha ... bp 120 by 80": a plain reading after an earlier one is today's
  const past = {}; // fields whose chosen value was said for the past (merge() keeps an earlier present value)
  const set = (k, v, sp) => { rec[k] = v; ev[k] = sp; };
  const doubt = (field, heard, say) => { if (!doubts.some((d) => d.field === field && d.code === say.code)) doubts.push({ field, heard: heard == null ? null : String(heard), ...say }); };

  // A reading (tokens i..i1-1) is "past" when its own part of the clause has a past marker and no now
  // marker. With two numbers in one clause ("hb 11 pichhli baar 6 tha", "6 tha, aaj 11") each number
  // owns the words before it back to the previous number, and the trailing tha/was after it; a
  // leading marker after it ("pichhli baar") belongs to the next number.
  const TRAIL_PAST = /^(tha|thi|the|था|थी|थे|was|were|होता|होती|होते|hota|hoti|hote|hotan|होतं|ago)$/;
  const pastAt = (i, i1 = i + 1) => {
    const [ca, cb] = clauseOf(tok, i);
    const a0 = Math.max(ca, i - 5), b0 = Math.min(cb, i1 - 1 + 4);
    const prevN = [...nums].reverse().find((n) => n.i1 <= i && n.i1 > a0);
    const nextN = nums.find((n) => n.i0 >= i1 && n.i0 <= b0);
    const a = prevN ? prevN.i1 : a0, b = nextN ? nextN.i0 - 1 : b0;
    let past = false, now = false;
    for (let k = a; k <= b; k++) {
      if (k >= i && k < i1) continue;
      const lo = tok[k].lo, before = k < i;
      // "BP 140 by 90 pehle tha, ab normal hai": a now-marker after the reading's own "tha" starts a new statement
      if (NOW.has(lo)) { if (before || (!nextN && !tok.slice(i1, k).some((x) => TRAIL_PAST.test(x.lo)))) now = true; continue; }
      if (!PAST.has(lo)) continue;
      if ((lo === "kal" || lo === "कल" || lo === "kaal" || lo === "काल") && SINCE.has(tok[k + 1]?.lo)) continue; // "kal se" = since yesterday, still going on
      if ((lo === "pehle" || lo === "pahle" || lo === "पहले") && (DAY.has(tok[k + 1]?.lo) || /^(din|दिन|day|दिवस)/.test(tok[k + 1]?.lo || ""))) continue; // "pehle din" = first day
      if (before && prevN && TRAIL_PAST.test(lo)) continue; // "6 tha aaj 11": the "tha" is the 6's
      if (!before && nextN && !TRAIL_PAST.test(lo)) continue; // "11 pichhli baar 6": the 6's
      past = true;
    }
    return past && !now;
  };
  // Whose words are these? The person said right before ko/ki/-ला/has is the subject of the clause.
  // A newborn visit drops the mother's and relatives' complaints; a pregnancy or after-birth visit
  // drops the baby's and relatives' ("bachche ko bukhar hai", "uski behen ko jhatke").
  const RELATIVE = /^(devrani|devraani|dewrani|देवरानी|दीर|दिराला|bhau|भाऊ|भावाला|bhaiya|भैया|sister|bhai|भाई|बहन|bahan|saas|sas|sasu|sasur|pati|navra|navryala|devar|jeth|jethani|nanad|padosan|dadi|daadi|nani|naani|aaji|behen|bahen|behan|bahan|sister|brother|bhai|papa|father|सास|सासू|सासूला|सासूबाई|सासूबाईंना|ससुर|सासरे|सासऱ्यांना|पति|नवरा|नवऱ्याला|देवर|जेठ|जेठानी|ननद|पड़ोसन|पडोसन|शेजारी|शेजारणीला|दादी|नानी|आजी|आजीला|बहन|बहीण|बहिणीला|भाई|भाऊ|पापा|husband|neighbour|neighbor|padosi|padosan|padoshi|padosin|padoson|padosiyon|padosiyo|padosi.|pados|पड़ोसी|पड़ोसन|पड़ोसिन|पड़ोसियों|पड़ोस|पडोसी|पडोसन|पडोसिन|shejari|shejarin|shejarchya|shejarcha|shejarchi|शेजारी|शेजारच्या|शेजारचा|शेजारची|शेजारचे|शेजारीण|neighbours|neighbors)$/;
  const MOTHERW = /^(मदर|madar|maa|mummy|mother|mom|aai|aaila|aaichya|aaiche|aaichi|माँ|मां|मम्मी|आई|आईला|आईच्या|आईचे|आईची|आईचं)$/;
  const BABYP = /^(bete|बेटे|मुलगा|मुलाला|mulga|mulala|baby|babies|bachhe|bachha|bachhi|bache|bachcha|bachche|bachchi|bacche|bacha|beta|beti|बच्चा|बच्चे|बच्ची|बेबी|बेटा|बेटी|बाळ|बाळाला|बाळाचा|बाळाचं|बाळाचे|बाळाची|बाळाच्या|balala|balacha|balache|bal|bebi|infant|newborn)$/;
  const EXP_W = new Set(["ko", "को", "la", "ला", "ना", "has", "had", "is", "ne"]);
  const POSS_W = new Set(["ka", "ki", "ke", "का", "की", "के", "chi", "ची", "चा", "चे", "cha", "che", "'s", "s"]);
  const isOtherPerson = (lo) => RELATIVE.test(lo) || (type === "newborn" && MOTHERW.test(lo)) || (type !== "newborn" && BABYP.test(lo));
  const SPEECH = /^(keh|kehti|kehta|kahti|kah|kaha|bol|boli|bola|bolti|bata|batati|bataya|batay|कह|कहती|कहा|बोल|बोली|बताती|बताया|sangte|sangitla|sangat|सांगते|सांगत|सांगितलं|mhanali|mhante|म्हणाली|म्हणते|says|said|told|tells)/;
  const FIRST_PERSON = /^(hoon|hun|हूं|हूँ|हू|mujhe|मुझे|main|मैं|mai|mi|मी|mala|मला|mera|meri|मेरा|मेरी|maza|majha|माझा|माझी)$/;
  const SIBLING = /^(badi|bada|bade|badey|bde|elder|older|बड़ी|बड़ा|बड़े|बडी|बडा|बडे|मोठी|मोठा|मोठ्या|पहली|pehli)$/;
  // Many names end in -la themselves (Kamla, Sheela, Nirmala, शकुंतला): the Marathi "to her" -ला / -la is an
  // ending only when the word is longer than the name and what is left is the name ("Jyotila", "कमलाला").
  const nameStem = (w) => w.replace(/(ला|ना|la|ko)$/i, "");
  const isPatientName = (k) => {
    if (!rec.name) return false;
    const w = tok[k].t;
    if (nameCase(w) === rec.name) return true;
    const st = nameStem(w);
    return st.length >= 2 && st.length < w.length && nameCase(st) === rec.name;
  };
  // "Jyotila taap ahe", "कमलाला ताप": the name with the "to her" ending (never the bare name "Kamla")
  const nameToHer = (k) => rec.name && nameCase(tok[k].t) !== rec.name && /(ला|la)$/i.test(tok[k].t) && nameCase(tok[k].t.slice(0, -2)) === rec.name;
  // "bagal wale", "bagal wali" (the people next door); a bare "bagal" is the armpit
  const neighbourAt = (k) => /^(wale|wali|vale|vali|waale|waali|वाले|वाली)$/.test(tok[k]?.lo || "") && /^(bagal|बगल|baju|बाजू|baaju)$/.test(tok[k - 1]?.lo || "");
  // "padosi ke bachche", "bagal wale ghar ke baby", "behen ka baby": a baby who belongs to someone else
  const ownedByOther = (k) => POSS_W.has(tok[k - 1]?.lo) && tok.slice(Math.max(0, k - 5), k - 1).some((x, q) => RELATIVE.test(x.lo) || neighbourAt(Math.max(0, k - 5) + q));
  const subjectOf = (a, b) => {
    let res = null;
    for (let k = a; k <= b; k++) {
      const lo = tok[k].lo, next = tok[k + 1]?.lo;
      const glued = /(ला|ना)$/.test(lo) && lo.length > 3;
      const gluedPoss = /(चं|चे|ची|चा|च्या)$/.test(lo);
      if (["ne", "ने", "said", "says", "told", "bataya", "बताया", "सांगितलं", "म्हणाली"].includes(next)) continue;
      if (isPatientName(k) && (EXP_W.has(next) || nameToHer(k))) { res = { other: type === "newborn", strong: true }; continue; } // the named woman: the mother in a newborn visit
      const person = RELATIVE.test(lo) || MOTHERW.test(lo) || BABYP.test(lo) || (lo === "law" && tok[k - 1]?.lo === "in") || neighbourAt(k);
      if (!person) continue;
      if (POSS_W.has(next) && (RELATIVE.test(tok[k + 2]?.lo || "") || MOTHERW.test(tok[k + 2]?.lo || "") || BABYP.test(tok[k + 2]?.lo || ""))) continue;
      const exp = EXP_W.has(next) || glued;
      const poss = POSS_W.has(next) || gluedPoss;
      // the foetus: "the baby is kicking", "bachcha hil raha" (an "is" makes no other patient in pregnancy)
      if (type === "anc" && BABYP.test(lo) && (!exp || next === "is") && !SIBLING.test(tok[k - 1]?.lo || "")) continue;
      if (exp || poss) res = { other: isOtherPerson(lo) || (BABYP.test(lo) && (SIBLING.test(tok[k - 1]?.lo || "") || ownedByOther(k))) || lo === "law" || neighbourAt(k), strong: exp };
    }
    return res;
  };
  const otherAt = (i) => {
    const [a, b] = clauseOf(tok, i);
    // the person said before the sign is its subject ("आईला ताप नाही बाळाला थोडा ताप आहे": the second fever
    // is the baby's); speech engines write no full stops, so a clause can hold several people
    const own = subjectOf(Math.max(a, i - 8), i);
    if (own != null) return own.other;
    // "uski badi beti ko teen din se bukhar aur ulti hai": a clause with no subject of its own
    // takes the one said with ko/को/-ला just before it, in the same sentence
    if (a >= 2 && (JOIN.has(tok[a - 1].lo) || tok[a - 1].t === ",")) { const [a2, b2] = clauseOf(tok, a - 2); const prev = subjectOf(a2, b2); if (prev != null && prev.strong) return prev.other; }
    const after = subjectOf(i + 1, Math.min(b, i + 4));
    if (after != null) return after.other;
    return false;
  };
  const otherAtOld = (i) => {
    const [a, b] = clauseOf(tok, i);
    let subj = null;
    for (let k = a; k <= b; k++) {
      const lo = tok[k].lo, next = tok[k + 1]?.lo;
      const person = RELATIVE.test(lo) || MOTHERW.test(lo) || BABYP.test(lo) || (lo === "law" && tok[k - 1]?.lo === "in");
      if (!person) continue;
      if (["ne", "ने", "said", "says", "told", "bataya", "बताया", "सांगितलं", "म्हणाली"].includes(next)) continue;
      const glued = /(ला|ना)$/.test(lo) && lo.length > 3;
      // "baby ki maa ko": the possessor is not the subject when another person follows
      if (POSS_W.has(next) && (RELATIVE.test(tok[k + 2]?.lo || "") || MOTHERW.test(tok[k + 2]?.lo || "") || BABYP.test(tok[k + 2]?.lo || ""))) continue;
      if (EXP_W.has(next) || POSS_W.has(next) || glued || k === b) subj = lo === "law" ? "saas" : lo;
    }
    return subj != null && isOtherPerson(subj);
  };
  const birthAt = (i) => { const [a, b] = nearOf(tok, i, 5, 1); for (let k = a; k <= b; k++) if (BIRTH.has(tok[k].lo)) return true; return false; };
  // last candidate said for now; if all are past, the last one
  const endOf = (c) => c.end ?? c.n?.i1 ?? c.i1 ?? c.i0 + 1;
  const seen = []; // readings understood but not kept (an earlier or past value): never "unread"
  const preferNow = (cands) => {
    const live = cands.filter((c) => !pastAt(c.i0, endOf(c)));
    const pick = LAST(live.length ? live : cands) || null;
    for (const c of cands) if (c !== pick) seen.push(span(tok, Math.min(c.i0, endOf(c) - 1), endOf(c)));
    return pick;
  };
  // "…, aaj 99" / "ab 2600 hai": a number right after a now-marker restates the field named just before
  const restated = (anchors, ok) => nums.filter((n) => NOW.has(tok[n.i0 - 1]?.lo) && ok(n) && anchors.some((an) => an.i1 <= n.i0 && n.i0 - an.i1 <= 12 && !tok.slice(an.i1, n.i0).some((x) => x.t === "।" || x.t === "." || x.t === "?")));

  const name = findName(tok);
  if (name) { set("name", name.value, name.at); nameScore = name.score; }

  // Blood pressure: "BP 150 by 100", "150 bata 100", "बीपी एक सौ पचास बटा सौ", a bare "150/100",
  // "upar 150 neeche 100" or "150 upar 100 neeche"
  if (type === "anc" || type === "pnc") {
    const anchors = findAll(tok, ANCHOR.bp);
    const okSys = (n) => n.value >= 70 && n.value <= 260, okDia = (n) => n.value >= 40 && n.value <= 170;
    const pairs = [];
    for (let k = 0; k < nums.length - 1; k++) {
      const a = nums[k], b = nums[k + 1];
      if (a.range || b.range) continue;
      const between = tok.slice(a.i1, b.i0).map((x) => x.lo);
      const sep = between.length <= 2 && between.some((w) => SEP_BP.has(w));
      // "कार्ड पे लिखा है 130 बाई 90": "bai"/"bye" (what speech writes for "by") between two numbers that fit a BP is a BP, BP word or not
      const byLike = between.length === 1 && /^(बाई|bai|baai|bye|बाइ|बाय़)$/.test(between[0]) && a.value >= 70 && a.value <= 220 && b.value >= 40 && b.value <= 140 && a.value > b.value && Number.isInteger(a.value) && Number.isInteger(b.value);
      const weak = !sep && between.length === 1 && SEP_BP_WEAK.has(between[0]) && a.value >= 70 && a.value <= 250 && b.value >= 40 && b.value <= 150 && a.value > b.value && (byLike || anchors.some((an) => an.i1 <= a.i0 && a.i0 - an.i1 <= 3));
      if (weak) { pairs.push({ a, b, i0: a.i0, end: b.i1 }); continue; }
      // "BP 140 90": no separator, right after the BP word
      const bare = between.length === 0 && a.value > b.value && anchors.some((an) => an.i1 <= a.i0 && a.i0 - an.i1 <= 2);
      if ((sep || bare) && okSys(a) && okDia(b) && a.value > b.value) pairs.push({ a, b, i0: a.i0, end: b.i1 });
      // "BP 300 by 200": numbers said with "by" that cannot be a BP are asked back as she said them (never "no number")
      else if (sep && a.value > b.value && Number.isInteger(a.value) && Number.isInteger(b.value) && a.value >= 20 && a.value <= 999 && (!okSys(a) || !okDia(b))) doubt("bp", `${a.value}/${b.value}`, { say_en: `Did you say BP ${a.value} by ${b.value}?`, say_hi: `क्या बीपी ${a.value} बटा ${b.value} है?`, say_mr: `बीपी ${a.value} बाय ${b.value} आहे का?` });
      else if (sep && a.value >= 40 && b.value <= 260 && a.value <= b.value && b.value >= 70) doubt("bp", `${a.value}/${b.value}`, { say_en: `Did you say BP ${b.value} by ${a.value}?`, say_hi: `क्या बीपी ${b.value} बटा ${a.value} है?`, say_mr: `बीपी ${b.value} बाय ${a.value} आहे का?` });
    }
    const up = tok.findIndex((x) => ["upar", "ऊपर", "उपर", "oopar", "वरचा", "वरचं", "varcha", "systolic", "upper"].includes(x.lo));
    const dn = tok.findIndex((x) => ["neeche", "niche", "नीचे", "निचे", "खालचा", "खालचं", "khalcha", "diastolic", "lower"].includes(x.lo));
    const numAfter = (m) => nums.find((n) => n.i0 > m && n.i0 - m <= 3);
    const numBefore = (m) => [...nums].reverse().find((n) => n.i1 <= m && m - n.i1 <= 1);
    let ud = null;
    if (up >= 0 && dn >= 0) for (const f of [numBefore, numAfter]) {
      const s = f(up), d = f(dn);
      if (s && d && s !== d && okSys(s) && okDia(d) && s.value > d.value) { ud = { a: s, b: d, i0: Math.min(s.i0, d.i0), end: Math.max(s.i1, d.i1) }; break; }
    }
    // later mentions correct earlier ones ("140 by 90, nahi nahi, 150 by 100"); past ones lose
    const bpCands = (ud ? [...pairs, ud].sort((x, y) => x.i0 - y.i0) : pairs).filter((x) => !otherAt(x.a.i0));
    const pick = preferNow(bpCands);
    if (pick && pastAt(pick.i0, pick.end)) past.bp = true;
    else if (pick && bpCands.some((x) => x !== pick && x.i0 < pick.i0 && pastAt(x.i0, x.end) && tok.slice(x.end, pick.i0).some((y) => SENT_END.has(y.t)))) newAfterPast.bp = true;
    if (pick) { set("bp_sys", Math.round(pick.a.value), span(tok, pick.a.i0, pick.a.i1)); set("bp_dia", Math.round(pick.b.value), span(tok, pick.b.i0, pick.b.i1)); }
    else if (anchors.length && !pairs.length && !ud) {
      const [a, b] = clauseOf(tok, anchors[0].i0);
      const cw = tok.slice(a, b + 1);
      // "bp not taken", "BP nahi liya": nothing was measured, so nothing to say again
      const fine = cw.some((x) => /^(normal|नॉर्मल|नार्मल|theek|thik|ठीक|sahi|सही|fine|ok|okay|चांगला|चांगलं|barobar|बरोबर|goli|गोली|गोळी|tablet)/.test(x.lo)) || (cw.some((x) => NEG.has(x.lo)) && cw.some((x) => /^(taken|done|checked|measured|liya|लिया|naapa|napa|नापा|kiya|किया|ghetla|घेतला|ghetle|घेतले|mapla|मापला)$/.test(x.lo)));
      // "BP high hai", "BP jast ahe", "her BP is very high": no reading, but a high BP was said. The doubt carries
      // saidHigh, so the app keeps "BP said to be high, not measured" for the nurse even when the number is skipped
      const highSaid = !fine && cw.some((x) => /^(high|hi|हाई|हाय|jast|jaast|जास्त|zyada|jyada|jada|ज़्यादा|ज्यादा|badh|बढ़|बढ|wadh|vadh|वाढ|raised|elevated|up|upar|ऊपर|tez|तेज़|तेज)/.test(x.lo)) && !cw.some((x) => NEG.has(x.lo) || /^(low|लो|kam|कम|kami|कमी)$/.test(x.lo)) && !otherAt(anchors[0].i0);
      if (highSaid) doubt("bp", null, { saidHigh: true, say_en: "She said the BP is high. What is the number?", say_hi: "बीपी ज़्यादा बताया। कितना है, नंबर बताइए।", say_mr: "बीपी जास्त सांगितला. किती आहे, आकडा सांगा." });
      if (!fine) doubt("bp", null, { say_en: "I heard BP but not the numbers. Say it again.", say_hi: "बीपी सुना, पर नंबर नहीं। फिर से बताइए।", say_mr: "बीपी ऐकलं, पण आकडे नाही. पुन्हा सांगा." });
    }
  }

  // Haemoglobin (pregnancy and after delivery). A range takes its lower end.
  if (type === "anc" || type === "pnc") {
    const UNITISH = (lo) => lo != null && (WEEKS.has(lo) || MONTH.has(lo) || DAY.has(lo) || UNIT_KG.has(lo) || UNIT_G.has(lo) || TABLET.has(lo) || ["by", "/", "बटा", "बाय"].includes(lo) || /^(हफ|आठवड|haft|week|महीन|महिन|mahin|गोळ|गोल|tablet|kilo|किलो)/.test(lo));
    const cands = [];
    for (const an of findAll(tok, ANCHOR.hb)) {
      const after = nums.filter((n) => n.i0 >= an.i1 && n.i0 - an.i1 <= 12 && n.value >= 3 && n.value <= 18 && !UNITISH(tok[n.i1]?.lo) && !tok.slice(an.i1, n.i0).some((x) => x.t === "।" || (x.t === "." && n.i0 - an.i1 > 6)));
      if (after.length) { for (const x of after) if (!cands.some((c) => c.i0 === x.i0)) cands.push(lowEnd(x)); continue; }
      const n = numberNear(tok, nums, an, { ahead: 5, behind: 3 });
      // "Asha 7 mahine khoon ki kami": a number with its own unit (months, weeks, kilos) is not the Hb
      if (n && n.value >= 3 && n.value <= 18 && !UNITISH(tok[n.i1]?.lo)) cands.push(lowEnd(n));
      else {
        // "Hb 65": the speech engine dropped the point
        const g = nums.find((x) => x.i0 >= an.i1 && x.i0 - an.i1 <= 2 && Number.isInteger(x.value) && x.value >= 30 && x.value <= 180);
        if (g) doubt("hb", g.value, { say_en: `Did you say Hb ${g.value / 10}?`, say_hi: `क्या हीमोग्लोबिन ${g.value / 10} है?`, say_mr: `हिमोग्लोबिन ${g.value / 10} आहे का?` });
      }
    }
    // Bare "khoon"/"खून" counts only with a reading-like number: "khoon saadhe das", "खून ग्यारह पॉइंट दो",
    // "khoon 9 gram". "khoon aa raha hai, teen pad" is bleeding, never Hb.
    for (let i = 0; i < tok.length; i++) {
      if (!/^(khoon|khun|खून|रक्त)$/.test(tok[i].lo)) continue;
      const [a, b0] = clauseOf(tok, i);
      // the verb must be the blood's: before the reading ("खून साढ़े आठ है चक्कर आते हैं": the आते is the giddiness's)
      const n0 = nums.find((x) => x.i0 > i && x.i0 - i <= 3);
      const b = n0 ? Math.min(b0, n0.i0 - 1) : b0;
      if (tok.slice(a, b + 1).some((x) => /^(jaa?|jata|jati|jate|aa|aaya|aayi|aata|aati|aate|gir|gira|giri|gaya|gayi|bah|beh|bahna|जा|जाता|जाती|जाते|आ|आया|आई|आता|आती|आते|गिर|गिरा|गिरी|गया|गई|बह|जात|जातंय|जातो|येत|येतंय|येतो|गेल|गेलं|गेले|zyada|ज़्यादा|ज्यादा|bahut|बहुत|jaast|जास्त|khoob|खूब)$/.test(x.lo))) continue; // a bleeding verb
      const n = nums.find((x) => x.i0 > i && x.i0 - i <= 8 && !tok.slice(i, x.i0).some((y) => y.t === "।"));
      if (!n || n.value < 3 || n.value > 18) continue;
      const unit = tok[n.i1]?.lo;
      if (n.value % 1 !== 0 || UNIT_G.has(unit) || ["dl", "gm%", "gram%"].includes(unit)) cands.push(lowEnd(n));
    }
    cands.sort((a, b) => a.i0 - b.i0);
    const hb = preferNow(cands.filter((c) => !otherAt(c.i0)));
    if (hb && pastAt(hb.i0, hb.i1)) past.hb = true;
    if (hb) set("hb", round1(hb.value), span(tok, hb.i0, hb.i1));
  }

  // Weight: newborn in grams, mother in kilos. "1 किलो 700 ग्राम", "1.6 kilo", "1700 gram", "2,400 grams", "डेढ़ किलो"
  {
    const anchors = findAll(tok, ANCHOR.weight);
    const tryAt = (n0) => {
      const n = lowEnd(n0);
      let j = n.i1, grams = null;
      const unit = tok[j]?.lo;
      // "2 5 lbs" (the point lost): a pounds word just after is the unit of these numbers too
      if (!/^(pounds?|lbs?|पाउंड)$/.test(unit || "") && /^(pounds?|lbs?|पाउंड)$/.test(tok[j + 1]?.lo || "") && readNumber(tok, j)) return null;
      // pounds are not read as kilos or grams: ask again
      if (/^(pounds?|lbs?|पाउंड)$/.test(unit || "")) { doubt("weight", `${n.value} ${tok[j].t}`, { say_en: `I heard ${n.value} pounds. Say the weight in kilos or grams.`, say_hi: `${n.value} पाउंड सुना। वजन किलो या ग्राम में बताइए।`, say_mr: `${n.value} पाउंड ऐकलं. वजन किलो किंवा ग्रॅममध्ये सांगा.` }); return null; }
      if (UNIT_KG.has(unit)) {
        grams = n.value * 1000; j++;
        // "ek kilo and a half", "2 kilo aur aadha"
        if (/^(and|aur)$/.test(tok[j]?.lo || "")) { let q = j + 1; if (/^(a|ek|one)$/.test(tok[q]?.lo || "")) q++; if (/^(half|aadha|adha|aadhaa)$/.test(tok[q]?.lo || "")) { grams += 500; j = q + 1; return { grams, i0: n.i0, i1: j }; } }
        const m = readNumber(tok, j);
        // "1 किलो 900 सांस 65" (speech, no commas): 1-999 right after "kilo" is the grams unless a unit
        // after it claims it ("2 kilo 7 din ka"); the next field's number comes after its own word
        const after = tok[m?.i1]?.lo;
        const claimed = after != null && (UNIT_KG.has(after) || DAY.has(after) || WEEKS.has(after) || MONTH.has(after) || MINUTE.has(after) || UNIT_F.has(after) || UNIT_C.has(after) || TABLET.has(after) || SEP_BP.has(after) || RANGE.has(after) || POINT.has(after) || tok[m.i1].t === "°" || /^[0-9]/.test(after) || /^(degree|डिग्री|din|dinon|divas|दिवस|दिन|ghant|घंट|hour|hrs?|saal|साल|year|baar|बार|times|pad|पैड|पॅड|per|प्रति|%|percent)/.test(after));
        const bare = type === "newborn" && m && Number.isInteger(m.value) && m.value >= 10 && !claimed;
        if (m && m.value < 1000 && (UNIT_G.has(tok[m.i1]?.lo) || !tok[m.i1] || BREAK.has(tok[m.i1].t) || bare || ["है", "hai", "आहे", "ahe", "aaya", "आया", "आलं", "होतं", "होता", "होती", "होते", "tha", "था", "थी", "hota", "hoti", "hotan"].includes(tok[m.i1].lo))) { grams += m.value; j = m.i1 + (UNIT_G.has(tok[m.i1]?.lo) ? 1 : 0); }
      } else if (UNIT_G.has(unit)) { grams = n.value; j++; }
      else grams = n.value < 10 ? n.value * 1000 : n.value >= 400 ? n.value : null;
      // the unit she used, so a doubt is asked back in it ("15 किलो?", not "15000 ग्राम?")
      return grams != null ? { grams, i0: n.i0, i1: j, kilo: UNIT_KG.has(unit) || (!UNIT_G.has(unit) && n.value < 10) } : null;
    };
    const fits = (w) => w.grams >= 800 && w.grams <= 6000;
    // asked back in the unit she said: "15 kilo?" for "wajan 15 kilo", "50 gram?" for "50 g"
    const weightAsk = (w) => { const g = Math.round(w.grams), kg = Math.round(w.grams / 100) / 10; return w.kilo ? { say_en: `Did you say ${kg} kilos?`, say_hi: `क्या वज़न ${kg} किलो है?`, say_mr: `वजन ${kg} किलो आहे का?` } : { say_en: `Did you say ${g} grams?`, say_hi: `क्या वज़न ${g} ग्राम है?`, say_mr: `वजन ${g} ग्रॅम आहे का?` }; };
    const plausible = (w) => (type === "anc" ? w.grams >= 25000 && w.grams <= 150000 : w.grams >= 100 && w.grams <= 60000);
    const cands = [];
    let tiny = null; // "weight 50 g": a gram reading too small for any baby, asked back below
    const add = (w) => { // "2 kilo 300 gram" is one weight: keep the wider reading
      if (w && type === "newborn" && w.grams > 0 && w.grams < 100 && UNIT_G.has(tok[w.i1 - 1]?.lo)) tiny = tiny || w;
      if (!w || !plausible(w)) return;
      const k = cands.findIndex((c) => w.i0 < c.i1 && c.i0 < w.i1);
      if (k < 0) cands.push(w); else if (w.i0 <= cands[k].i0 && w.i1 >= cands[k].i1) cands[k] = w;
    };
    for (const an of anchors) { const n = numberNear(tok, nums, an, { ahead: 5, behind: 4 }); if (n) add(tryAt(n)); }
    // "wajan kilo and a half", "a kilo and a half": one and a half kilos with no number word before "kilo"
    for (let k = 0; k < tok.length; k++) if (UNIT_KG.has(tok[k].lo) && /^(and|aur)$/.test(tok[k + 1]?.lo || "") && /^(half|aadha|adha)$/.test((/^(a|ek|one)$/.test(tok[k + 2]?.lo || "") ? tok[k + 3] : tok[k + 2])?.lo || "") && !nums.some((n) => n.i1 === k)) {
      const i0 = /^(a|ek|one)$/.test(tok[k - 1]?.lo || "") && !nums.some((n) => n.i0 === k - 1) ? k - 1 : k;
      add({ grams: 1500, i0, i1: k + (/^(a|ek|one)$/.test(tok[k + 2]?.lo || "") ? 4 : 3) });
    }
    // any later "N kilo ..." replaces it (corrections, "janam pe 2 kilo tha, aaj 1 kilo 750")
    for (const n of nums) { const u = tok[n.i1]?.lo; if (UNIT_KG.has(u) || (UNIT_G.has(u) && n.value >= 100)) add(tryAt(n)); }
    for (const n of restated(anchors, (x) => x.value >= 400 || x.value < 10)) add(tryAt(n));
    // twins: "pehle ka wajan 2500 doosre ka 1600": every weight said after the weight word
    if (type === "newborn" && tok.some((x) => /^(judwa|judwaa|judva|judvaa|jodva|जुड़वा|जुड़वां|जुडवा|जुडवां|जुळी|जुळे|जुळ्या|twin|twins)$/.test(x.lo))) for (const n of nums) {
      const u = tok[n.i1]?.lo;
      const unitOk = u == null || UNIT_G.has(u) || !(DAY.has(u) || WEEKS.has(u) || MONTH.has(u) || MINUTE.has(u) || TABLET.has(u) || UNIT_F.has(u) || UNIT_C.has(u) || UNIT_KG.has(u) || /^(degree|डिग्री|°|ghant|घंट|hour|saal|साल|baar|बार|times|din|दिन|divas|दिवस)/.test(u));
      if (n.value >= 400 && unitOk && anchors.some((an) => an.i1 <= n.i0 && n.i0 - an.i1 <= 14 && !tok.slice(an.i1, n.i0).some((x) => x.t === "।" || x.t === "." || x.t === "?"))) add(tryAt(n));
    }
    // where a birth weight is said: "जन्माचं वजन", "जन्मतः", "janam ke samay", "डिस्चार्ज कार्ड वर", "discharge card pe",
    // "हॉस्पिटल मध्ये वजन" (said for the hospital, not today: no now-word just before it)
    const birthW = (k) => BIRTH.has(tok[k].lo) || /^(जन्माच|जन्मत|जन्मावेळ|janmach|janma$|janmat|janmaveli)/.test(tok[k].lo) || (/^(discharge|डिस्चार्ज|डिस्चार्जच्या)$/.test(tok[k].lo) && /^(card|कार्ड|कार्डवर|kard|slip|paper|पेपर|summary|समरी|पत्र)/.test(tok[k + 1]?.lo || "")) || (/^(hospital|हॉस्पिटल|हॉस्पिटलमध्ये|अस्पताल|aspatal|दवाखान|davakhan)/.test(tok[k].lo) && !tok.slice(Math.max(0, k - 3), k).some((x) => NOW.has(x.lo)));
    if (type === "newborn") for (const n of nums) if ((n.value >= 400 || n.value < 10) && tok.slice(Math.max(0, n.i0 - 4), n.i0).some((x, q) => birthW(Math.max(0, n.i0 - 4) + q)) && (anchors.some((an) => Math.abs(an.i0 - n.i0) <= 14) || UNIT_KG.has(tok[n.i1]?.lo) || UNIT_G.has(tok[n.i1]?.lo))) add(tryAt(n));
    cands.sort((a, b) => a.i0 - b.i0);
    if (type === "newborn") {
      // "janam ke samay vajan 1700 tha, ab 2600 hai": birth weight and weight now
      // "birth weight 2.8 today 2.5": a now-word or another number after the birth word starts today's weight
      const birthBefore = (c) => { const from = Math.max(0, c.i0 - 4); const at = tok.slice(from, c.i0).map((x, q) => birthW(from + q)).lastIndexOf(true); return at >= 0 && !tok.slice(from + at + 1, c.i0).some((x, q) => NOW.has(x.lo) || readNumber(tok, from + at + 1 + q)); };
      const atBirth = cands.filter((c) => birthBefore(c) || (birthAt(c.i0) && pastAt(c.i0) && !NOW.has(tok[c.i0 - 1]?.lo)));
      const now = cands.filter((c) => !atBirth.includes(c));
      // twins ("judwa", "जुड़वा", "जुळी", "twins"): one record holds one baby; keep the lower weight
      // (the dangerous end, as with a range) and ask for a separate visit for each baby
      const twinAt = tok.findIndex((x, k) => /^(judwa|judwaa|judva|judvaa|jodva|जुड़वा|जुड़वां|जुडवा|जुडवां|जुळी|जुळे|जुळ्या|twin|twins)$/.test(x.lo) && !tok.slice(k + 1, k + 3).some((y) => NEG.has(y.lo)));
      let best = now.length ? preferNow(now.filter((c) => !otherAt(c.i0))) : null;
      if (twinAt >= 0) {
        const both = now.filter((c) => fits(c) && !otherAt(c.i0));
        if (both.length >= 2) best = both.reduce((x, y) => (y.grams < x.grams ? y : x));
        const g = best && fits(best) ? Math.round(best.grams) : null;
        doubt("weight_g", g, g != null
          ? { code: "twins", say_en: `Twins: make a separate visit for each baby. I kept the lower weight, ${g} grams. Say this baby's weight.`, say_hi: `जुड़वा बच्चे हैं: हर बच्चे की अलग विज़िट बनाइए। मैंने कम वज़न ${g} ग्राम रखा है। इस बच्चे का वज़न बताइए।`, say_mr: `जुळी बाळं आहेत: प्रत्येक बाळाची वेगळी भेट नोंदवा. कमी वजन ${g} ग्रॅम ठेवलं आहे. या बाळाचं वजन सांगा.` }
          : { code: "twins", say_en: "Twins: make a separate visit for each baby. Say this baby's weight.", say_hi: "जुड़वा बच्चे हैं: हर बच्चे की अलग विज़िट बनाइए। इस बच्चे का वज़न बताइए।", say_mr: "जुळी बाळं आहेत: प्रत्येक बाळाची वेगळी भेट नोंदवा. या बाळाचं वजन सांगा." });
      }
      const bw = LAST(atBirth);
      if (best) {
        if (fits(best)) set("weight_g", Math.round(best.grams), span(tok, best.i0, best.i1));
        else doubt("weight_g", Math.round(best.grams), weightAsk(best));
      }
      if (bw && fits(bw)) set("birth_weight_g", Math.round(bw.grams), span(tok, bw.i0, bw.i1));
      else if (bw && !best) doubt("weight_g", Math.round(bw.grams), weightAsk(bw));
      if (!best && !bw && tiny) doubt("weight_g", Math.round(tiny.grams), { impossible: true, ...weightAsk(tiny) });
    }
    if (type === "anc") { const best = preferNow(cands); if (best) set("weight_kg", round1(best.grams / 1000), span(tok, best.i0, best.i1)); }
  }

  // Temperature: °F if the value is above 45 or a Fahrenheit word follows. temp_f keeps the
  // Fahrenheit value as said, so 102 °F compares as 102 °F in the rules.
  {
    const okT = (n) => (n.value >= 30 && n.value <= 45) || (n.value >= 86 && n.value <= 110);
    const anchors = findAll(tok, ANCHOR.temp);
    // "bukhar nahi", "no fever", "temp normal": a fever word that says there is none is no place for a reading
    // ("bukhar nahi saans 40" is no fever and 40 breaths, never 40 °C)
    const TEMP_OK = /^(normal|नॉर्मल|नार्मल|theek|thik|ठीक|sahi|सही|ok|okay|fine|नीट|neet|barobar|बरोबर|achha|accha|अच्छा|changla|चांगला|चांगलं)$/;
    const noValue = (an) => {
      let k = an.i1; while (tok[k] && /^(hai|है|hain|हैं|aahe|आहे|is|bhi|भी|to|तो|koi|कोई|ekdam|एकदम|bilkul|बिल्कुल)$/.test(tok[k].lo)) k++;
      if (tok[k] && (NEG.has(tok[k].lo) || TEMP_OK.test(tok[k].lo))) return true;
      return /^(no|not|na|न|without|bina|बिना|nil)$/.test(tok[an.i0 - 1]?.lo || "");
    };
    // the reading's search stops at the next field's word ("bukhar nahi saans 40", "no fever pulse 88", "bukhar nahi din 38")
    const FIELD_W = /^(saans|sans|साँस|सांस|श्वास|shwas|shvas|swas|breath|breaths|breathing|rr|resp|respiratory|pulse|nadi|naadi|नाड़ी|नाडी|din|दिन|दिवस|day|days|wajan|wazan|vajan|vazan|wt|वजन|वज़न|weight|bp|बीपी|pressure|प्रेशर|hb|एचबी|hemoglobin|haemoglobin|pad|pads|पैड|पॅड|albumin|wks?|weeks?|hafte|हफ्ते|mahina|mahine|महीना|महीने|महिना)$/;
    const fieldBetween = (a, b) => tok.slice(a, b).some((x) => FIELD_W.test(x.lo));
    const tempNear = (an) => {
      const after = nums.find((n) => n.i0 >= an.i1 && n.i0 - an.i1 <= 4 && !crossesBreak(tok, an.i1, n.i0) && !fieldBetween(an.i1, n.i0));
      if (after) return after;
      return [...nums].reverse().find((n) => n.i1 <= an.i0 && an.i0 - n.i1 <= 3 && !crossesBreak(tok, n.i1, an.i0) && !fieldBetween(n.i1, an.i0) && !fieldBetween(Math.max(0, n.i0 - 2), n.i0)) || null;
    };
    // "तापमान छत्तीस सात", "temperature thirty six seven": 36.7 said as two numbers. Only a whole 34-42 then one
    // digit 0-9 right after it, with no unit or field word after the digit ("temperature 37 7 din ka" stays 37)
    const withTenth = (n) => {
      if (!n || n.range || !Number.isInteger(n.value) || n.value < 34 || n.value > 42) return n;
      const m = nums.find((x) => x.i0 === n.i1);
      if (!m || m.range || !Number.isInteger(m.value) || m.value < 0 || m.value > 9 || m.i1 - m.i0 !== 1) return n;
      const u = tok[m.i1];
      if (u && !BREAK.has(u.t) && (UNIT_KG.has(u.lo) || UNIT_G.has(u.lo) || UNIT_F.has(u.lo) || UNIT_C.has(u.lo) || DAY.has(u.lo) || WEEKS.has(u.lo) || MONTH.has(u.lo) || MINUTE.has(u.lo) || TABLET.has(u.lo) || FIELD_W.test(u.lo) || /^(din|दिन|दिवस|divas|ghant|घंट|hour|saal|साल|baar|बार|times|pad|पैड|पॅड|tarikh|तारख|degree|डिग्री)/.test(u.lo))) return n;
      return { value: n.value + m.value / 10, i0: n.i0, i1: m.i1 };
    };
    const cands = [];
    for (const an of anchors) {
      if (otherAt(an.i0)) continue; // "baby ka temperature 38" in a mother's visit
      // "ताप नाही 36.7": no fever, and a reading said right after it (a decimal, or with its unit)
      if (noValue(an)) {
        let k = an.i1; while (tok[k] && !NEG.has(tok[k].lo) && !TEMP_OK.test(tok[k].lo) && k < an.i1 + 3) k++;
        const n = nums.find((x) => x.i0 === k + 1 || (x.i0 === k + 2 && /^(hai|है|aahe|आहे)$/.test(tok[k + 1]?.lo || "")));
        if (n && okT(n) && (n.value % 1 !== 0 || UNIT_F.has(tok[n.i1]?.lo) || UNIT_C.has(tok[n.i1]?.lo) || /^(degree|डिग्री|°)$/.test(tok[n.i1]?.lo || tok[n.i1]?.t || "")) && !otherAt(an.i0) && !cands.includes(n)) cands.push(n);
        continue;
      }
      const n = withTenth(tempNear(an));
      if (n && okT(n) && !cands.includes(n)) cands.push(n);
      // a number after "temperature/bukhar/taap" that is not a temperature is asked back, never dropped
      else if (n && !okT(n) && n.i0 >= an.i1 && !DAY.has(tok[n.i1]?.lo) && !WEEKS.has(tok[n.i1]?.lo) && !MONTH.has(tok[n.i1]?.lo) && !/^(ghant|घंट|hour|din|दिन|दिवस|pad|पैड|पॅड|minute|मिनट|saal|साल|tablet|goli|गोली)/.test(tok[n.i1]?.lo || "") && !SINCE.has(tok[n.i1]?.lo)) doubt("temp", n.value, { say_en: `Did you say temperature ${n.value}?`, say_hi: `क्या तापमान ${n.value} है?`, say_mr: `तापमान ${n.value} आहे का?` });
    }
    for (const n of restated(anchors, okT)) if (!cands.includes(n) && !otherAt(n.i0)) cands.push(n);
    if (!cands.length) { const n = nums.find((x) => (UNIT_F.has(tok[x.i1]?.lo) || UNIT_C.has(tok[x.i1]?.lo) || tok[x.i1]?.t === "°")); if (n) cands.push(n); }
    cands.sort((a, b) => a.i0 - b.i0);
    // "kal raat se tez bukhar, 103": a 95-107 number right after the fever word, even across a comma
    for (const an of anchors) {
      if (noValue(an)) continue;
      const n = nums.find((x) => x.i0 >= an.i1 && x.i0 - an.i1 <= 3 && x.value >= 95 && x.value <= 107 && !fieldBetween(an.i1, x.i0));
      if (n && !cands.includes(n) && !otherAt(an.i0)) cands.push(n);
    }
    // "bukhar hai kya? haan, 101": the answer to the question
    for (const n of nums) if (okT(n) && (/^(haan|han|हाँ|हां|yes|ho|होय|ji|जी)$/.test(tok[n.i0 - 1]?.lo || "") || (tok[n.i0 - 1]?.t === "," && /^(haan|han|हाँ|हां|yes|ho|होय|ji|जी)$/.test(tok[n.i0 - 2]?.lo || ""))) && anchors.some((an) => an.i0 < n.i0 && n.i0 - an.i0 <= 8) && !cands.includes(n)) cands.push(n);
    // "maa ka temperature 38.5 hai, baby ka 37": in a newborn visit the baby's own number
    if (type === "newborn") for (const n of nums) if (okT(n) && /^(ka|ki|ke|का|की|के|cha|chi|che)$/.test(tok[n.i0 - 1]?.lo || "") && /^(baby|bachche|bachhe|bachcha|बच्चे|बच्चा|बाळ|bal)$/.test(tok[n.i0 - 2]?.lo || "") && anchors.some((an) => an.i0 < n.i0 && n.i0 - an.i0 <= 14) && !cands.includes(n)) cands.push(n);
    cands.sort((a, b) => a.i0 - b.i0);
    const t = preferNow(cands.filter((c) => !otherAt(c.i0) || (type === "newborn" && /^(baby|bachche|bachhe|bachcha|बच्चे|बच्चा|बाळ|bal)$/.test(tok[c.i0 - 2]?.lo || ""))));
    if (t && pastAt(t.i0, t.i1)) past.temp_c = true;
    if (t) {
      let i1 = t.i1; let unitF = t.value > 45;
      for (let k = t.i1; k < Math.min(t.i1 + 3, tok.length); k++) { if (UNIT_F.has(tok[k].lo)) { unitF = true; i1 = k + 1; } if (UNIT_C.has(tok[k].lo)) { unitF = false; i1 = k + 1; } if (tok[k].t === "°" || ["degree", "डिग्री", "डिग्री."].includes(tok[k].lo)) i1 = k + 1; }
      const c = unitF ? (t.value - 32) * 5 / 9 : t.value;
      if (c >= 30 && c <= 43) { set("temp_c", round1(c), span(tok, t.i0, i1)); if (unitF) set("temp_f", round1(t.value), span(tok, t.i0, i1)); }
      // "temp 45": read, but no body has it; asked back, never dropped
      else doubt("temp", round1(t.value), { impossible: true, say_en: `Did you say temperature ${round1(t.value)}?`, say_hi: `क्या तापमान ${round1(t.value)} है?`, say_mr: `तापमान ${round1(t.value)} आहे का?` });
    }
  }

  // Breaths per minute
  if (type === "newborn") {
    const cands = [];
    for (const an of findAll(tok, ANCHOR.resp)) {
      const inSentence = nums.filter((n) => n.i0 >= an.i1 && n.i0 - an.i1 <= 14 && !tok.slice(an.i1, n.i0).some((x) => x.t === "।" || x.t === "." || x.t === "?"));
      // a number right after another field's word belongs to that field, unless that field already got its own
      // number in between or the breathing word sits between them ("taapmaan 36.8 saans 48", no commas from speech)
      const claimed = (n) => [ANCHOR.temp, ANCHOR.weight, ANCHOR.hb, ANCHOR.bp].some((list) => findAll(tok, list).some((h) => n.i0 >= h.i1 && n.i0 - h.i1 <= 2 && !(an.i0 >= h.i1 && an.i1 <= n.i0) && !nums.some((m) => m !== n && m.i0 >= h.i1 && m.i1 <= n.i0))) || WEEKS.has(tok[n.i1]?.lo) || DAY.has(tok[n.i1]?.lo) || /^(aathavd|athavd|haft|week|wks?|din|divas|ghant|hour|hrs?)/.test(tok[n.i1]?.lo || "") || UNIT_KG.has(tok[n.i1]?.lo) || UNIT_G.has(tok[n.i1]?.lo) || tok[n.i1]?.t === "°" || ["degree", "डिग्री"].includes(tok[n.i1]?.lo);
      const ok = inSentence.filter((n) => n.value >= 15 && n.value <= 120 && !claimed(n));
      let r = null;
      if (ok.length) { r = LAST(ok); for (const x of ok) if (x !== r) seen.push(span(tok, x.i0, x.i1)); } else { const n = numberNear(tok, nums, an, { ahead: 6, behind: 4 }); if (n && n.value >= 15 && n.value <= 120 && !claimed(n)) r = n; }
      if (r && !cands.includes(r)) cands.push(r);
    }
    if (!cands.length) { const n = nums.find((x) => MINUTE.has(tok[x.i1]?.lo) || (["per", "प्रति", "पर"].includes(tok[x.i1]?.lo) && MINUTE.has(tok[x.i1 + 1]?.lo))); if (n && n.value >= 15 && n.value <= 120 && findAll(tok, ANCHOR.resp).length) cands.push(n); }
    cands.sort((a, b) => a.i0 - b.i0);
    const r = preferNow(cands);
    if (r) set("resp_rate", Math.round(r.value), span(tok, r.i0, r.i1));
    // "breathing 200", "saans 5": a count no baby has, said right after the breathing word: asked back, never dropped
    else for (const an of findAll(tok, ANCHOR.resp)) {
      const n = nums.find((x) => x.i0 >= an.i1 && x.i0 - an.i1 <= 2 && !crossesBreak(tok, an.i1, x.i0));
      const u = n && tok[n.i1]?.lo;
      if (n && Number.isInteger(n.value) && (n.value > 120 || (n.value > 0 && n.value < 15)) && n.value <= 999 && !(u && (DAY.has(u) || WEEKS.has(u) || MONTH.has(u) || UNIT_KG.has(u) || UNIT_G.has(u) || /^(ghant|घंट|hour|din|दिन|दिवस|second|sec|सेकंड|baar|बार|times)/.test(u)))) { doubt("resp_rate", n.value, { impossible: true, say_en: `Did you say ${n.value} breaths a minute?`, say_hi: `क्या साँस ${n.value} प्रति मिनट है?`, say_mr: `श्वास ${n.value} प्रति मिनिट आहे का?` }); break; }
    }
  }

  // Day of life / days since delivery: "7 din ka", "सात दिन का", "तीसरा दिन", "day 7".
  // "do din se dast" is how long, not which day.
  if (type === "newborn" || type === "pnc") {
    let d = null;
    const GOOD_W = /^(theek|thik|ठीक|achha|accha|अच्छा|normal|नॉर्मल|good|well|fine|ok|okay|नीट|neet|barobar|बरोबर|changla|चांगलं|चांगला)$/;
    const isDay = (lo) => lo != null && (DAY.has(lo) || /^(दिवस|दिन)/.test(lo) || /^(din|dinon|divas\w*|diwas\w*|divs\w*|days?)$/.test(lo));
    for (const n of nums) if (/^(va|vaa|vi|ve|vaan|th|st|nd|rd|वां|वा|वें|वी)$/.test(tok[n.i1]?.lo || "") && isDay(tok[n.i1 + 1]?.lo) && n.value <= 60 && Number.isInteger(n.value)) d = { v: n.value, i0: n.i0, i1: n.i1 + 2 };
    // "... nahi chaar Day 5": a "day" with its own number after it is "Day 5", not the unit of the number before it
    // "5 days since delivery", "3 days after the birth": the delivery word right after "since"/"after" makes it the day after birth
    const delivAfter = (n) => /^(since|after|from|से|पासून|pasun|बाद|baad)$/.test(tok[n.i1 + 1]?.lo || "") && /^(deliver|डिलीवरी|डिलिवरी|डिलिव्हरी|प्रसूत|prasav|प्रसव|birth|born|c-section|caesar|cesar|operation|सिजेरियन|ऑपरेशन|जन्म|janam|janm)/.test((tok[n.i1 + 2]?.lo === "the" || tok[n.i1 + 2]?.lo === "her" ? tok[n.i1 + 3]?.lo : tok[n.i1 + 2]?.lo) || "");
    for (const n of nums) if (isDay(tok[n.i1]?.lo) && n.value <= 60 && Number.isInteger(n.value) && !(tok[n.i1].lo === "day" && /^[0-9]/.test(tok[n.i1 + 1]?.lo || "")) && !/^(divsatun|dinbhar|daily)/.test(tok[n.i1]?.lo || "") && (!SINCE.has(tok[n.i1 + 1]?.lo) || delivAfter(n)) && !/^(since|for|past|last|pichle|pichhle|पिछले)$/.test(tok[n.i0 - 1]?.lo || "") && !/^(mein|me|में|madhe|मध्ये|per|a)$/.test(tok[n.i1 + 1]?.lo || "") && !/(पासून|पासून)$/.test(tok[n.i1]?.lo || "") && !(tok[n.i1]?.lo === "days" && ["after", "ago", "since", "from", "पहले", "बाद"].includes(tok[n.i1 + 1]?.lo) && !delivAfter(n) && !(tok.slice(Math.max(0, n.i0 - 4), n.i0).some((x) => /^(deliver|डिलीवरी|डिलिवरी|डिलिव्हरी|प्रसूत|prasav|birth|born|c-section|section|caesar|cesar|operation|सिजेरियन|ऑपरेशन)/.test(x.lo))))) d = { v: n.value, i0: n.i0, i1: n.i1 + 1 };
    for (let i = 0; i < tok.length; i++) {
      const o = ordinalOf(tok[i].lo);
      if (o && isDay(tok[i + 1]?.lo)) d = d || { v: o, i0: i, i1: i + 2 };
      // "born yesterday" (day 1), "born today" (day 0)
      if (/^(born|paida|पैदा|जन्म|janma|janam)$/.test(tok[i].lo)) {
        const WHEN = /^(yesterday|kal|कल|काल|today|aaj|आज)$/;
        const k = WHEN.test(tok[i + 1]?.lo || "") ? i + 1 : WHEN.test(tok[i - 1]?.lo || "") ? i - 1 : -1;
        if (k >= 0) d = d || { v: /^(today|aaj|आज)$/.test(tok[k].lo) ? 0 : 1, i0: Math.min(i, k), i1: Math.max(i, k) + 1 };
      }
      if (tok[i].lo === "day" || tok[i].lo === "pnc") { const n = readNumber(tok, i + 1 + (tok[i].lo === "pnc" && tok[i + 1]?.lo === "day" ? 1 : 0)); if (n && n.value >= 0 && n.value <= 60 && Number.isInteger(n.value)) d = d || { v: n.value, i0: i, i1: n.i1 }; else { const o2 = ordinalOf(tok[i + 1]?.lo); if (o2) d = d || { v: o2, i0: i, i1: i + 2 }; } }
      // "din paanch nahi chhe": the day word first, then the number (the correction is read below)
      // also after another field's words with no punctuation: "bukhar nahi din 38", "doodh theek din 5"
      if (/^(din|दिन|divas|दिवस)$/.test(tok[i].lo) && (i === 0 || BREAK.has(tok[i - 1].t) || BABY_WORDS.has(tok[i - 1].lo) || /^(ka|ki|ke|का|की|के|aaj|आज|chi|cha|che|ची|चा|चे|hai|है)$/.test(tok[i - 1].lo) || ((NEG.has(tok[i - 1].lo) || GOOD_W.test(tok[i - 1].lo)) && !NEG.has(tok[i + 2]?.lo || "")))) {
        const n = readNumber(tok, i + 1), u = n && tok[n.i1]?.lo;
        if (n && n.i0 === i + 1 && Number.isInteger(n.value) && n.value >= 0 && n.value <= 60 && (u == null || BREAK.has(tok[n.i1].t) || NEG.has(u) || /^(hai|है|आहे|ahe|ka|ki|का|की|chi|ची|cha|चा)$/.test(u))) d = d || { v: n.value, i0: i, i1: n.i1 };
      }
      // "7th day", "ikkisva din" handled above; "day one visit" too
    }
    // "baby 2 hafte ka hai" (14), "teen hafte ka bachcha" (21), "1 mahine ka" (30), "delivery ko ek hafta hua" (7)
    if (!d) for (const n of nums) {
      const u = tok[n.i1]?.lo, after = tok[n.i1 + 1]?.lo || "";
      const wk = WEEKS.has(u) || /^(haft|हफ|आठवड|week)/.test(u || ""), mo = MONTH.has(u) || /^(mahin|महीन|महिन|month)/.test(u || "");
      if ((!wk && !mo) || !Number.isInteger(n.value) || n.value < 1 || n.value > (wk ? 8 : 2)) continue;
      const old = /^(ka|ki|ke|का|की|के|chi|cha|che|ची|चा|चे|चं|old|hua|hui|huye|हुआ|हुई|हुए|ho|हो|gaya|gaye|गया|गए|zala|jhala|झाला|झाले|zale)$/.test(after) || /^(चा|ची|चे|चं)$/.test(after) || /(ांचे|ांचा|ांची|ाचे|ाचा|ाची)$/.test(u || "");
      const sinceDelivery = type === "pnc" && tok.slice(Math.max(0, n.i0 - 4), n.i0).some((x) => /^(delivery|deliveri|डिलीवरी|डिलिवरी|प्रसूत|बाळंत|prasav|प्रसव|jachgi|जचगी)/.test(x.lo));
      if (!old && !sinceDelivery) continue;
      if (/^(pehle|पहले|ago|back|se|से|पासून)$/.test(after)) continue;
      d = { v: n.value * (wk ? 7 : 30), i0: n.i0, i1: n.i1 + 1 };
      break;
    }
    if (d) set("day", Math.round(d.v), span(tok, d.i0, d.i1));
    // "day 400", "400 din ka": a day no newborn or after-birth visit has, asked back, never dropped
    else for (const n of nums) {
      if (!Number.isInteger(n.value) || n.value <= 60 || n.value > 999) continue;
      const before = tok[n.i0 - 1]?.lo || "", u = tok[n.i1]?.lo || "";
      if ((/^(day|din|दिन|divas|दिवस)$/.test(before) || (isDay(u) && !SINCE.has(tok[n.i1 + 1]?.lo) && !/^(since|for|past|last|pichle|pichhle|पिछले)$/.test(before))) && !/^(se|से|पासून|pasun|ago|pehle|पहले)$/.test(tok[n.i1 + (isDay(u) ? 1 : 0)]?.lo || "")) { doubt("day", n.value, { impossible: true, say_en: `Did you say day ${n.value}?`, say_hi: `क्या ${n.value} दिन है?`, say_mr: `${n.value} दिवस आहे का?` }); break; }
    }
  }

  // Newborn: weeks at birth and preterm (SSBSK at-risk), place of birth
  if (type === "newborn") {
    const BORN = /^(paida|पैदा|born|janam|janm|जन्म|जन्मलं|जन्मला|जन्मली|janmala|janmali|janmla|hua|hui|हुआ|हुई|delivery|डिलीवरी|झाली|झाला|zali|jhali|premature)$/;
    for (const n of nums) {
      if (n.value < 24 || n.value > 42 || !(WEEKS.has(tok[n.i1]?.lo) || /^(haft|hafte|हफ|आठवड|week|aathavd|athavd|wks?)/.test(tok[n.i1]?.lo || ""))) continue;
      if (tok.slice(Math.max(0, n.i0 - 6), n.i1 + 6).some((x) => BORN.test(x.lo))) { set("weeks_at_birth", Math.round(n.value), span(tok, n.i0, n.i1 + 1)); set("preterm", n.value < 37, span(tok, n.i0, n.i1 + 1)); }
    }
    const early = findAll(tok, P(["premature", "preterm", "pre term", "samay se pehle", "time se pehle", "samay se pahle", "समय से पहले", "टाइम से पहले", "वेळेआधी", "वेळेच्या आधी", "velea adhi", "aathve mahine mein", "aathve mahine me", "आठवें महीने में", "athvya mahinyat", "आठव्या महिन्यात", "saatve mahine mein", "सातवें महीने में", "born early"]));
    if (early.length && rec.preterm == null) { const h = early[early.length - 1]; set("preterm", !negated(tok, h), span(tok, h.i0, h.i1)); }
    const term = findAll(tok, P(["full term", "nau mahine poore", "नौ महीने पूरे", "पूरे दिन", "poore din", "पूर्ण दिवस", "on time", "samay par"]));
    if (term.length && rec.preterm == null) { const h = term[term.length - 1]; set("preterm", false, span(tok, h.i0, h.i1)); }
    // place of birth: "ghar par hua", "hospital mein hua", "घरीच झाली", "PHC mein delivery"
    for (let i = 0; i < tok.length; i++) {
      const lo = tok[i].lo;
      const home = /^(ghar|घर|घरी|घरीच|gharpe|ghari|home)$/.test(lo), fac = /^(hospital|अस्पताल|दवाखान्यात|दवाखाना|phc|chc|पीएचसी|सीएचसी|facility|sarkari|सरकारी|rugnalay|रुग्णालय|रुग्णालयात|aspatal|aspataal)$/.test(lo);
      if (!home && !fac) continue;
      const [a, b] = clauseOf(tok, i);
      if (tok.slice(a, b + 1).some((x) => BORN.test(x.lo) || /^(delivery|डिलीवरी|प्रसूती|prasuti)$/.test(x.lo))) set("birth_place", home ? "home" : "facility", span(tok, i, i + 1));
    }
  }

  // Pregnancy: weeks and months
  if (type === "anc") {
    for (const n of nums) if ((WEEKS.has(tok[n.i1]?.lo) || /^(athavd|aathavd|\u0939\u092b|\u0906\u0920\u0935\u0921|haft|week)/.test(tok[n.i1]?.lo || "")) && n.value >= 4 && n.value <= 42) set("weeks", Math.round(n.value), span(tok, n.i0, n.i1 + 1));
    for (let i = 0; i < tok.length; i++) {
      const o = ordinalOf(tok[i].lo);
      if (o && o <= 10 && (MONTH.has(tok[i + 1]?.lo) || /^(\u092e\u0939\u0940\u0928|\u092e\u0939\u093f\u0928|mahin|month)/.test(tok[i + 1]?.lo || ""))) set("month", o, span(tok, i, i + 2));
    }
    for (const n of nums) if (/^(st|nd|rd|th|va|vaa|ve|vi|वां|वा|वें)$/.test(tok[n.i1]?.lo || "") && MONTH.has(tok[n.i1 + 1]?.lo) && n.value >= 1 && n.value <= 10) set("month", Math.round(n.value), span(tok, n.i0, n.i1 + 2));
    // "teen mahine pehle caesarean hua tha": how long ago, not the month of pregnancy
    const AGO = /^(pehle|pahle|पहले|pehele|ago|back|before|पूर्वी|आधी|aadhi|adhi|purvi|pichhe|पीछे)$/;
    for (const n of nums) if (MONTH.has(tok[n.i1]?.lo) && n.value >= 1 && n.value <= 10 && rec.month == null && !AGO.test(tok[n.i1 + 1]?.lo || "")) set("month", Math.round(n.value), span(tok, n.i0, n.i1 + 1));
    // "month 7", "mahina 8": the month word first
    for (const n of nums) if (rec.month == null && /^(month|mahina|महीना|महिना)$/.test(tok[n.i0 - 1]?.lo || "") && Number.isInteger(n.value) && n.value >= 1 && n.value <= 10 && !readNumber(tok, n.i0 - 2) && !AGO.test(tok[n.i1]?.lo || "")) set("month", n.value, span(tok, n.i0 - 1, n.i1));
  }

  // "month 15", "15 mahina", "50 hafte": a month or week no pregnancy has, asked back, never dropped
  if (type === "anc" && rec.month == null && rec.weeks == null) for (const n of nums) {
    if (!Number.isInteger(n.value) || n.value > 99) continue;
    const before = tok[n.i0 - 1]?.lo || "", u = tok[n.i1]?.lo || "", after = tok[n.i1 + 1]?.lo || "";
    const mo = (MONTH.has(u) || /^(month|mahina|महीना|महिना)$/.test(before)) && n.value > 10;
    const wk = (WEEKS.has(u) || /^(week|weeks|hafte|हफ्ते)$/.test(before)) && n.value > 42;
    if ((mo || wk) && !/^(pehle|pahle|पहले|ago|back|before|से|se|since|पासून)$/.test(after) && !/^(pehle|ago|से|se|since)$/.test(u)) { doubt(mo ? "month" : "weeks", n.value, { impossible: true, say_en: mo ? `Did you say month ${n.value}?` : `Did you say ${n.value} weeks?`, say_hi: mo ? `क्या ${n.value}वाँ महीना है?` : `क्या ${n.value} हफ़्ते हैं?`, say_mr: mo ? `${n.value} वा महिना आहे का?` : `${n.value} आठवडे आहेत का?` }); break; }
  }

  // Pads per day after delivery
  if (type === "pnc") {
    // "pad 5 tha kal, aaj 2": today's count wins
    const anchors = findAll(tok, ANCHOR.pads), cands = [];
    const padOk = (n) => n && n.value >= 0 && n.value <= 30;
    for (const an of anchors) {
      // "6 pad. Bukhar 38.6": a number ahead that can't be a pad count gives way to the one just before
      let n = numberNear(tok, nums, an, { ahead: 3, behind: 3 });
      if (n && !padOk(n)) n = numberNear(tok, nums, an, { ahead: -1, behind: 3 });
      if (padOk(n) && !cands.some((c) => c.n === n)) cands.push({ n, an, i0: n.i0 });
    }
    for (const n of restated(anchors, (x) => x.value >= 0 && x.value <= 30)) if (!cands.some((c) => c.n === n)) cands.push({ n, an: n, i0: n.i0 });
    cands.sort((a, b) => a.i0 - b.i0);
    const c = preferNow(cands.filter((x) => !otherAt(x.i0)));
    if (c) { set("pads", Math.round(c.n.value), span(tok, Math.min(c.n.i0, c.an.i0), Math.max(c.n.i1, c.an.i1))); if (pastAt(c.i0, c.n.i1)) past.pads = true; }
  }

  // Urine albumin: "albumin 2 plus", "albumin nahi", "trace"
  if (type === "anc") {
    for (const an of findAll(tok, ANCHOR.albumin)) {
      const win = tok.slice(an.i1, an.i1 + 5);
      const n = numberNear(tok, nums, an, { ahead: 4, behind: 2 });
      // "albumin plus plus" = 2+
      let k = an.i1, plusRun = 0;
      while (tok[k] && ["is", "hai", "है", "आहे", ":"].includes(tok[k].lo)) k++;
      while (PLUS.has(tok[k]?.lo)) { plusRun++; k++; }
      if (plusRun) set("albumin", String(Math.min(plusRun, 4)), span(tok, an.i0, k));
      else if (n && n.value >= 1 && n.value <= 4 && (PLUS.has(tok[n.i1]?.lo) || n.i0 > an.i0)) set("albumin", String(Math.round(n.value)), span(tok, an.i0, Math.max(n.i1 + (PLUS.has(tok[n.i1]?.lo) ? 1 : 0), an.i1)));
      else if (win.some((x) => ["trace", "ट्रेस"].includes(x.lo))) set("albumin", "trace", span(tok, an.i0, an.i1));
      else if (win.some((x) => NEG.has(x.lo) || ["nil", "negative", "नेगेटिव", "निगेटिव"].includes(x.lo))) set("albumin", "nil", span(tok, an.i0, an.i1));
    }
  }

  // Iron tablets
  if (type === "anc") {
    for (const n of nums) {
      const near = tok.slice(Math.max(0, n.i0 - 3), n.i1 + 4).map((x) => x.lo);
      if (near.some((w) => TABLET.has(w) || /^(गोळ|गोल|tablet|goli)/.test(w)) && (near.some((w) => /^(iron|ifa|आयरन|आइरन|लोह|folic|फोलिक|आयर्न)/.test(w)) || (TABLET.has(tok[n.i1]?.lo) || /^(goli|गोली|गोळ)/.test(tok[n.i1]?.lo || "")) && tok.some((x) => /^(iron|ifa|आयरन|आइरन|लोह|आयर्न)/.test(x.lo))) && n.value >= 1 && n.value <= 400) set("ifa_tablets", Math.round(n.value), span(tok, n.i0, n.i1));
    }
  }

  // Where a BP or Hb came from: "aaj liya / ANM ne aaj naapa" = today; "card par / MCP card / pichli VHSND / ANM ne likha" = card
  for (const [kind, f] of [["bp", "bp_sys"], ["hb", "hb"]]) {
    if (rec[f] == null || !ev[f]) continue;
    const k0 = tok.findIndex((x) => x.start >= ev[f].start);
    if (k0 < 0) continue;
    // the words around the reading, across commas but not across a full stop
    let a = k0, b = k0;
    while (a > 0 && k0 - a < 8 && !/^[.।?!]$/.test(tok[a - 1].t)) a--;
    while (b < tok.length - 1 && b - k0 < 10 && !/^[.।?!]$/.test(tok[b + 1].t)) b++;
    const w = tok.slice(a, b + 1);
    const card = w.some((x) => /^(card|cards|कार्ड|mcp|एमसीपी|likha|likhi|लिखा|लिखी|written|लिहिल|vhsnd|vhnd|register|रजिस्टर)/.test(x.lo));
    const [ra, rb] = clauseOf(tok, k0);
    const own = tok.slice(Math.max(a, ra - 1), Math.min(b, rb + 3) + 1); // the reading's clause and the words just after it ("..., aaj liya")
    const today = own.some((x) => /^(aaj|आज|abhi|अभी|today|now|आता|naapa|napa|नापा|liya|लिया|checked|measured|taken)$/.test(x.lo)) && !(kind === "bp" ? past.bp : past.hb) && !own.some((x, q) => NEG.has(x.lo) && /^(liya|लिया|naapa|नापा|check|checked|kiya|किया|hua|हुआ)$/.test(own[q - 1]?.lo || own[q + 1]?.lo || ""));
    const earlier = kind === "bp" ? past.bp : past.hb;
    if (!card && earlier && !today) {
      // "BP kal 170/110 tha hospital mein": an earlier reading, not today's (the rules treat it like a card value)
      set(kind + "_source", "earlier", span(tok, a, b + 1));
      const pm = tok.slice(Math.max(a, ra), rb + 1).findIndex((x) => /^(kal|कल|काल|yesterday|pichli|pichhli|pichle|pichhle|पिछली|पिछले|last|मागच्या|मागील|परसों|parson)$/.test(x.lo));
      if (pm >= 0) { const at = Math.max(a, ra) + pm; const two = /^(kal|कल|काल|yesterday|परसों|parson)$/.test(tok[at].lo) ? [tok[at]] : tok.slice(at, at + 2); set(kind + "_date", two.map((x) => x.t).join(" "), span(tok, at, at + two.length)); }
      // "... pehle tha, ab normal hai": today's BP was not measured in numbers; ask for it
      const k1 = tok.findIndex((x) => x.start >= ev[f].end);
      if (kind === "bp" && k1 >= 0) {
        const rest = tok.slice(k1, b + 1).map((x) => x.lo);
        const nowAt = rest.findIndex((x) => NOW.has(x));
        if (nowAt >= 0 && rest.slice(nowAt + 1, nowAt + 4).some((x) => /^(normal|नॉर्मल|theek|thik|ठीक|sahi|सही|fine|ok|okay|kam|कम|barobar|बरोबर|चांगला|changla)$/.test(x)) && !nums.some((n) => n.i0 >= k1 + nowAt && n.i0 <= b)) doubt("bp", null, { say_en: `That BP (${rec.bp_sys}/${rec.bp_dia}) was an earlier reading. What is her BP today?`, say_hi: `यह बीपी (${rec.bp_sys}/${rec.bp_dia}) पहले का था। आज का बीपी कितना है?`, say_mr: `हा बीपी (${rec.bp_sys}/${rec.bp_dia}) आधीचा होता. आजचा बीपी किती आहे?` });
      }
      continue;
    }
    if (card && !(today && !w.some((x) => /^(card|कार्ड|mcp)/.test(x.lo)))) {
      set(kind + "_source", "card", span(tok, a, b + 1));
      const dk = w.findIndex((x) => /^(tarikh|tareekh|तारीख|तारीख़|tarik|तारखेला|date)$/.test(x.lo));
      let date = null;
      if (dk > 0) date = w.slice(Math.max(0, dk - 1), dk + 1).map((x) => x.t).join(" ");
      else { const m = normalise(raw.slice(tok[a].start, tok[b].end)).match(/(pichl[ie] (?:vhsnd|vhnd|hafte|mahine)|last (?:week|month|vhsnd)|पिछले (?:हफ्ते|महीने)|[0-9]{1,2} (?:nov|november|oct|october|dec|december|नवंबर|अक्टूबर))/i); if (m) date = m[1]; }
      if (date) set(kind + "_date", date, span(tok, a, b + 1));
    } else if (today || newAfterPast[kind]) set(kind + "_source", "today", span(tok, a, b + 1));
  }
  // Pulse (CHO manual p.27 limits): "pulse 96", "nadi 96"
  if (type === "anc") for (let i = 0; i < tok.length; i++) {
    if (!/^(pulse|nadi|naadi|नाड़ी|नाडी|धड़कन|heart|hr)$/.test(tok[i].lo)) continue;
    if (/^(heart|धड़कन)$/.test(tok[i].lo) && !/^(rate|beat)/.test(tok[i + 1]?.lo || "")) continue;
    const n = nums.find((x) => x.i0 > i && x.i0 - i <= 3 && x.value >= 30 && x.value <= 200);
    if (n && !otherAt(i)) set("pulse", Math.round(n.value), span(tok, i, n.i1));
  }

  // Pregnancy risk items from the MCP card and PMSMA: age, height, twins, labour hours,
  // previous caesarean, previous PPH / APH / eclampsia
  if (type === "anc") {
    const clauseNeg = (i) => { const [a, b] = nearOf(tok, i, 3, 4); for (let k = a; k <= b; k++) if (NEG.has(tok[k].lo) && !keepsSign(tok, k)) return true; return false; };
    // age: "umar 17 saal", "age 38", "17 saal ki", "उम्र 36 साल", "वय 19 वर्षे", "36 years old"
    const AGE_CUE = KS(["umar", "umr", "umra", "umer", "उम्र", "उमर", "age", "aged", "वय", "vay", "vaya"]);
    const YEARS = KS(["saal", "sal", "saal.", "साल", "varsh", "varsha", "varshe", "वर्ष", "वर्षे", "वर्षांची", "वर्षाची", "years", "year", "yrs", "baras", "बरस"]);
    for (const n of nums) {
      if (n.value < 12 || n.value > 55) continue;
      const before = tok.slice(Math.max(0, n.i0 - 3), n.i0).map((x) => x.lo);
      const unit = tok[n.i1]?.lo, unit2 = tok[n.i1 + 1]?.lo;
      const yrs = unit != null && (YEARS.has(unit) || /^(वर्ष|varsh)/.test(unit));
      const cue = before.some((w) => AGE_CUE.has(w));
      const old = yrs && (["ki", "की", "ka", "का", "old", "ची", "चा", "ke", "के"].includes(unit2) || /^(वर्षांच|वर्षाच)/.test(unit) || (/^(yrs|years|year|yr)$/.test(unit) && !SINCE.has(unit2) && !/^(ago|back|pehle|married|shaadi|se)$/.test(unit2 || "")));
      if ((cue && (yrs || !tok[n.i1] || BREAK.has(tok[n.i1].t) || ["hai", "है", "आहे", "ahe"].includes(unit))) || old) set("age", Math.round(n.value), span(tok, n.i0, n.i1 + (yrs ? 1 : 0)));
    }
    // height: "lambai 140 cm", "height 142 centimetre", "उंची 140 सेमी"
    const H_CUE = KS(["height", "lambai", "lambaai", "लंबाई", "ऊंचाई", "ऊँचाई", "उंचाई", "उंची", "unchai", "unchi", "kad", "कद"]);
    const CM = KS(["cm", "cms", "centimetre", "centimeter", "centimetres", "centimeters", "सेमी", "सेंटीमीटर", "सेंमी"]);
    for (const n of nums) {
      if (n.value < 110 || n.value > 200) continue;
      const cue = tok.slice(Math.max(0, n.i0 - 3), n.i0).some((x) => H_CUE.has(x.lo));
      if (cue || CM.has(tok[n.i1]?.lo)) set("height_cm", Math.round(n.value), span(tok, n.i0, n.i1 + (CM.has(tok[n.i1]?.lo) ? 1 : 0)));
    }
    for (const n of nums) {
      if (n.value < 3 || n.value > 6 || !/^(feet|foot|fut|ft|फुट|फूट|फीट)$/.test(tok[n.i1]?.lo || "")) continue;
      const m = readNumber(tok, n.i1 + 1);
      const inch = m && m.value < 12 && /^(inch|inches|in|इंच)$/.test(tok[m.i1]?.lo || "") ? m.value : 0;
      set("height_cm", Math.round((n.value * 12 + inch) * 2.54), span(tok, n.i0, inch ? m.i1 + 1 : n.i1 + 1));
    }
    // labour pain hours: "dard 14 ghante se", "चौदह घंटे हो गए" with a pain word nearby, "labour pain for 14 hours"
    const HOURS = /^(ghante|ghanta|ghanton|ghantey|घंटे|घंटा|घंटों|hours?|hrs?|taas|tas|तास)/;
    const PAIN = /^(dard|दर्द|pain|pains|labour|labor|कळा|kala|kalaa|kalaa|peeda|pida|पीड़ा|पीडा|vedna|वेदना|दुख|dukh|prasav|प्रसव)/;
    for (const n of nums) {
      if (n.value < 1 || n.value > 72 || !HOURS.test(tok[n.i1]?.lo || "")) continue;
      const win = tok.slice(Math.max(0, n.i0 - 12), n.i1 + 8);
      if (win.some((x) => PAIN.test(x.lo))) set("labour_hours", Math.round(n.value), span(tok, n.i0, n.i1 + 1));
    }
    // twins: "judwa bachche", "जुळी", "twins"
    const TWIN = /^(judwa|judwaa|judva|jodva|जुड़वा|जुड़वाँ|जुडवा|जुळी|जुळे|julee|juli|jule|twins?)$/;
    for (let i = 0; i < tok.length; i++) if (TWIN.test(tok[i].lo)) set("twins", !clauseNeg(i), span(tok, i, i + 1));
    // previous caesarean: "pichli delivery operation se hui thi", "पहले सिजेरियन हुआ था", "previous LSCS"
    const CS = /^(operation|operashan|ऑपरेशन|आपरेशन|ऑप्रेशन|सिजेरियन|सीजेरियन|सिझेरियन|सिजेरीयन|caesarean|cesarean|caesarian|cesarian|sizerian|sijerian|lscs|c-section|csection|सीझर|seezar)/;
    for (let i = 0; i < tok.length; i++) if (CS.test(tok[i].lo)) set("prev_caesarean", !clauseNeg(i), span(tok, i, i + 1));
    // previous complications, said in a clause about a past pregnancy or delivery
    const PREV = /^(pichli|pichhli|pichle|pichhle|पिछली|पिछले|pehli|pahli|पहली|previous|last|मागच्या|मागील|पहिल्या|पहिली|pahili|आधीच्या|aadhichya)$/;
    const PREG = /^(delivery|deliveri|डिलीवरी|डिलिवरी|प्रसूत|बाळंत|baalant|balant|pregnancy|प्रेगनेंसी|प्रेग्नेंसी|garbh|गर्भ|गरोदर|garodar|bachch|बच्च|baby|बाळ|jachgi|जचगी|prasav|प्रसव|baar|बार|वेळी|time)/;
    const AFTER_BIRTH = /^(delivery|deliveri|डिलीवरी|डिलिवरी|प्रसूत|बाळंत|baalant|balant|jachgi|जचगी|prasav|प्रसव|baad|बाद|नंतर|after)/;
    for (let i = 0; i < tok.length; i++) {
      if (!PREV.test(tok[i].lo) || !tok.slice(i + 1, i + 4).some((x) => PREG.test(x.lo))) continue;
      const [a, b0] = clauseOf(tok, i);
      // the past pregnancy's words end where today starts: "... झटके आए थे अभी कोई तकलीफ नहीं", "... no bleeding in this pregnancy"
      let b = b0;
      const COMP = /^(khoon|खून|रक्त|rakt|bleeding|bleed|ब्लीडिंग|रक्तस्|jhatke|jhatka|झटके|झटका|दौरा|दौरे|आकडी|fits?|convuls|eclampsia|एक्लेम्पसिया|aakdi|daura)/;
      let comp = false;
      for (let k = i + 1; k <= b0; k++) {
        if (NOW.has(tok[k].lo) || (/^(this|is|iss|इस|ह्या|hya|ya)$/.test(tok[k].lo) && PREG.test(tok[k + 1]?.lo || ""))) { b = k - 1; break; }
        // "... had heavy bleeding after the baby came, needed blood no bleeding in this pregnancy": a new "no X" item
        if (comp && tok[k].lo === "no" && COMP.test(tok[k + 1]?.lo || "")) { b = k - 1; break; }
        if (COMP.test(tok[k].lo)) comp = true;
      }
      const w = tok.slice(a, b + 1);
      const neg = w.some((x) => NEG.has(x.lo));
      if (w.some((x) => /^(khoon|खून|रक्त|rakt|bleeding|bleed|ब्लीडिंग|रक्तस्)/.test(x.lo))) set(w.some((x) => AFTER_BIRTH.test(x.lo)) ? "prev_pph" : "prev_aph", !neg, span(tok, a, b + 1));
      if (w.some((x) => /^(jhatke|jhatka|झटके|झटका|दौरा|दौरे|आकडी|fits?|convuls|eclampsia|एक्लेम्पसिया|aakdi|daura)/.test(x.lo))) set("prev_eclampsia", !neg, span(tok, a, b + 1));
    }
    // "khoon chadhaya tha" (a transfusion) and "khoon ki jaanch" are not a past bleed
    for (const k of ["prev_pph", "prev_aph"]) if (rec[k] === true && ev[k] && /(chadh|चढ़|चढ|jaanch|जांच|जाँच|transfusion|test)/i.test(normalise(raw.slice(ev[k].start, ev[k].end)))) { delete rec[k]; delete ev[k]; }
    const flag = (k, i, i1 = i + 1) => set(k, !clauseNeg(i), span(tok, i, i1));
    const at = (re) => { for (let i = 0; i < tok.length; i++) if (re.test(tok[i].lo)) return i; return -1; };
    const phrase = (list) => { const h = findAll(tok, P(list)); return h.length ? h[h.length - 1] : null; };
    // previous stillbirth or newborn death (CHO p.18, PMSMA)
    { const h = phrase(["mara hua", "mara hua paida", "मरा हुआ", "मरा हुआ पैदा", "मृत बच्चा", "मृत बाळ", "मेलेलं बाळ", "मेलेले बाळ", "still born", "stillborn", "stillbirth", "still birth", "bachcha mar gaya", "baby mar gaya", "बच्चा मर गया", "बाळ दगावलं", "बाळ गेलं", "baby died", "baby had died", "neonatal death"]); if (h) set("prev_stillbirth", !negated(tok, h), span(tok, h.i0, h.i1)); }
    // previous preterm or small baby, said about a past birth
    for (let i = 0; i < tok.length; i++) {
      if (!/^(pichl|pichhl|पिछल|pehl|पहल|previous|last|मागच|मागील|पहिल|आधीच)/.test(tok[i].lo)) continue;
      const [a, b] = clauseOf(tok, i);
      const w = tok.slice(a, b + 1).map((x) => x.lo).join(" ");
      if (/(premature|preterm|samay se pehle|time se pehle|समय से पहले|वेळेआधी|velea?adhi|aathve mahine|आठवें महीने|kam wajan|kam vajan|कम वजन|कम वज़न|low birth weight|lbw|chhota|छोटा|कमी वजन)/.test(w)) set("prev_preterm", !/ नहीं| नही| नाही| nahi | not /.test(" " + w + " "), span(tok, a, b + 1));
    }
    // diabetes / sugar, heart disease, Rh negative, HIV or syphilis
    { const i = at(/^(sugar|शुगर|diabetes|diabetic|मधुमेह|madhumeh|gdm|डायबिटीज|डायबिटीज़|डायबेटीस|insulin|इन्सुलिन)$/); if (i >= 0) flag("diabetes", i); }
    { const h = phrase(["mirgi", "मिर्गी", "epilepsy", "epileptic", "फिट्सचा आजार", "mirgi ki bimari"]); if (h && rec.epilepsy == null) set("epilepsy", !negated(tok, h), span(tok, h.i0, h.i1)); }
    { const h = phrase(["dil ki bimari", "dil ki beemari", "dil ka rog", "dil ki problem", "दिल की बीमारी", "दिल का रोग", "हृदयरोग", "हृदय रोग", "hriday rog", "हृदयाचा आजार", "heart disease", "heart problem", "heart ki bimari", "heart ka problem", "heart patient"]); if (h) set("heart_disease", !negated(tok, h), span(tok, h.i0, h.i1)); }
    for (let i = 0; i < tok.length; i++) {
      if (!/^(negative|नेगेटिव|निगेटिव|निगेटिव्ह|nigetiv|negetive)$/.test(tok[i].lo)) continue;
      const before = tok.slice(Math.max(0, i - 3), i).map((x) => x.lo);
      if (before.some((x) => /^(rh|आरएच|blood|ब्लड|group|ग्रुप|a|b|o|ab|ए|बी|ओ|एबी)$/.test(x)) && !before.some((x) => /^(hiv|एचआईवी|syphilis|vdrl|albumin|एल्ब|अल्ब|sugar|शुगर|test)/.test(x))) set("rh_negative", true, span(tok, Math.max(0, i - 2), i + 1));
    }
    for (let i = 0; i < tok.length; i++) {
      if (!/^(hiv|एचआईवी|syphilis|सिफलिस|vdrl|उपदंश)$/.test(tok[i].lo)) continue;
      const after = tok.slice(i + 1, i + 4).map((x) => x.lo);
      if (after.some((x) => /^(positive|पॉजिटिव|पॉज़िटिव|पॉझिटिव्ह|reactive|positiv)/.test(x))) set("hiv_syphilis", true, span(tok, i, i + 2));
      else if (after.some((x) => /^(negative|नेगेटिव|निगेटिव|non|nonreactive)/.test(x))) set("hiv_syphilis", false, span(tok, i, i + 2));
    }
    // number of births before this pregnancy: "4 bachche pehle se", "paanchvi delivery", "fifth pregnancy"
    for (const n of nums) {
      const u = tok[n.i1]?.lo;
      if (n.value >= 1 && n.value <= 15 && /^(bachche|bacche|बच्चे|children|kids|मुलं|मुले|mule|mula|deliveries|delivery|डिलीवरी|births)$/.test(u || "") && !/^(ko|को|ka|के|ke)$/.test(tok[n.i1 + 1]?.lo || "")) set("previous_births", Math.round(n.value), span(tok, n.i0, n.i1 + 1));
    }
    for (let i = 0; i < tok.length; i++) {
      const o = ordinalOf(tok[i].lo);
      if (o && o >= 2 && o <= 15 && /^(delivery|डिलीवरी|डिलिवरी|pregnancy|प्रेगनेंसी|garbh|गर्भ|bachcha|बच्चा|baby|बाळंतपण|गरोदरपण)/.test(tok[i + 1]?.lo || "")) set("previous_births", o - 1, span(tok, i, i + 2));
    }
    { const h = phrase(["pehla bacha", "pehla bachcha", "pehla bachha", "pehli pregnancy", "pehli baar pregnant", "pehli baar garbhvati", "first pregnancy", "first baby", "primi", "primigravida", "पहला बच्चा", "पहली बार", "pahila bal", "पहिलं बाळ", "पहिले बाळ", "पहिलीच वेळ"]); if (h && rec.previous_births == null) set("previous_births", 0, span(tok, h.i0, h.i1)); }
    // breech or transverse: "bachcha ulta hai", "breech"
    { const h = phrase(["bachha ulta", "bacha ulta", "bachcha ulta", "baby ulta", "बच्चा उल्टा", "बच्चा उलटा", "बाळ उलटं", "bal ulta", "ulta bachcha", "उल्टा बच्चा", "breech", "transverse", "tirchha", "तिरछा", "आड़ा बच्चा", "आडवं बाळ"]); if (h) set("malpresentation", !negated(tok, h), span(tok, h.i0, h.i1)); }
    // "पेट में बच्चे का सिर नीचे की तरफ़ नहीं है" (the app's own question, said back): the "not" is the sign
    { const h = phrase(["सिर नीचे की तरफ़ नहीं", "सिर नीचे की तरफ नहीं", "सिर नीचे नहीं", "sir neeche ki taraf nahi", "sir niche ki taraf nahi", "sar neeche ki taraf nahi", "sar niche ki taraf nahi", "sir neeche nahi", "sir niche nahi", "sar niche nahi", "sar neeche nahi", "डोकं खाली नाही", "डोके खाली नाही", "डोकं खालच्या बाजूला नाही", "doka khali nahi", "doke khali nahi", "head is not down", "head not down", "not head down"]); if (h && rec.malpresentation == null) set("malpresentation", true, span(tok, h.i0, h.i1)); }
    // Td/TT doses: "Td ke do teeke lag gaye", "TT dono lage", "टीडी का दूसरा टीका"
    for (let i = 0; i < tok.length; i++) {
      if (!/^(td|tt|टीडी|टीटी|tetanus)$/.test(tok[i].lo)) continue;
      const win = tok.slice(Math.max(0, i - 3), i + 5);
      if (!win.some((x) => /^(teek|टीक|injection|इंजेक्शन|dose|डोस|लस|las|shot|vaccine|lag|लग|done|given|taken)/.test(x.lo))) continue;
      let v = null, i1 = i + 1;
      for (let k = Math.max(0, i - 3); k < Math.min(tok.length, i + 5); k++) {
        const lo = tok[k].lo;
        if (/^(dono|दोनों|दोनो|both|दोन्ही|donhi)$/.test(lo)) { v = 2; i1 = Math.max(i1, k + 1); }
        const o = ordinalOf(lo); if (o && o <= 3) { v = o; i1 = Math.max(i1, k + 1); }
        const n = readNumber(tok, k); if (v == null && n && n.value >= 1 && n.value <= 3 && !/[.]/.test(String(n.value))) { v = n.value; i1 = Math.max(i1, n.i1); }
      }
      if (v != null) set("td_doses", v, span(tok, Math.min(i, i1 - 1), i1));
    }
    for (let i = 0; i < tok.length; i++) {
      const lo = tok[i].lo;
      if (lo === "pph") set("prev_pph", !clauseNeg(i), span(tok, i, i + 1));
      if (lo === "aph") set("prev_aph", !clauseNeg(i), span(tok, i, i + 1));
    }
  }

  // "paanch pad… nahi, chaar", "wajan 2500, galat bola, 1500", "saans 66. dobara gina, 48":
  // a bare number after a correction word replaces the one just said
  {
    const CORR = KS(["nahi", "nahin", "नहीं", "नाही", "no", "sorry", "wait", "गलत", "galat", "galti", "गलती", "थांबा", "matlab", "मतलब", "i", "mean", "actually", "dobara", "दोबारा", "phir", "फिर", "gina", "गिना", "gini", "recount", "recounted", "again", "चुकलं", "चुकले", "चुकला", "चुकली", "chukla", "chukle", "chukli", "chuklan", "punha", "पुन्हा", "correction"]);
    const used = new Set();
    for (const e of Object.values(ev)) if (e) for (let k = 0; k < tok.length; k++) if (tok[k].start >= e.start && tok[k].end <= e.end) used.add(k);
    for (const [field, e] of Object.entries({ ...ev })) {
      if (!e || typeof rec[field] !== "number" || field === "bp_sys" || field === "bp_dia" || field === "temp_f" || field === "birth_weight_g") continue;
      const nIdx = nums.findIndex((n) => tok[n.i0].start >= e.start && tok[n.i1 - 1].end <= e.end);
      if (nIdx < 0) continue;
      const n1 = nums[nIdx], n2 = nums[nIdx + 1];
      if (!n2 || n2.i0 - n1.i1 > 12) continue;
      const between = tok.slice(n1.i1, n2.i0).map((x) => x.lo);
      // the correction word must not be another phrase's negation ("no yellowness feeding every two hours"),
      // and a count of hours or times is not the reading again
      if (!between.some((w, q) => { if (!CORR.has(w)) return false; if (!NEG.has(w)) return true; const o = negOwner(tok, n1.i1 + q); return !o || o.i0 < n1.i1; })) continue;
      if (/^(hours?|hrs?|ghante|ghanta|घंटे|घंटा|tas|taas|तास|times|baar|बार|vela|वेळा|minutes?|mins?)$/.test(tok[n2.i1]?.lo || "")) continue;
      if ([...Array(n2.i1 - n2.i0).keys()].some((k) => used.has(n2.i0 + k))) continue;
      seen.push(span(tok, n1.i0, n2.i0));
      if (field === "weight_g") {
        // the corrected weight keeps the unit rules: "1.5 kilo", "1500", "1 kilo 500 gram"
        let g = UNIT_KG.has(tok[n2.i1]?.lo) || n2.value < 10 ? n2.value * 1000 : n2.value, end = n2.i1 + (UNIT_KG.has(tok[n2.i1]?.lo) || UNIT_G.has(tok[n2.i1]?.lo) ? 1 : 0);
        if (UNIT_KG.has(tok[n2.i1]?.lo)) { const m = readNumber(tok, n2.i1 + 1); if (m && m.value < 1000 && UNIT_G.has(tok[m.i1]?.lo)) { g += m.value; end = m.i1 + 1; } }
        if (g >= 800 && g <= 6000 && g < rec.weight_g * 3 && g > rec.weight_g / 3) { rec.weight_g = Math.round(g); ev.weight_g = span(tok, n2.i0, end); }
        continue;
      }
      if (field === "temp_c") {
        // the corrected number keeps the unit rule: above 45 is Fahrenheit
        const f = n2.value > 45 || (rec.temp_f != null && n2.value >= 86) ? n2.value : null;
        const c = f != null ? (f - 32) * 5 / 9 : n2.value;
        if (c >= 30 && c <= 43) {
          rec.temp_c = round1(c); ev.temp_c = span(tok, n2.i0, n2.i1);
          if (f != null) { rec.temp_f = round1(f); ev.temp_f = ev.temp_c; } else { delete rec.temp_f; delete ev.temp_f; }
        }
        continue;
      }
      const v = n2.value, old = rec[field];
      if (old != null && v > 0 && v < old * 3 && v > old / 3) { rec[field] = field === "hb" ? round1(v) : Math.round(v); ev[field] = span(tok, n2.i0, n2.i1); }
    }
  }

  // Feeding (newborn) and foetal movement (pregnancy): read the whole clause,
  // so "दूध नीट पितं", "doodh theek pee raha", "feeding okay" all count.
  const clauseWords = (i) => { const [a, b] = clauseOf(tok, i); return { a, b, w: tok.slice(a, b + 1).map((x) => x.lo) }; };
  const POOR = KS(["little", "very little", "only", "कम", "कमी", "थोड़ा", "थोडा", "थोडं", "थोड़ी", "less", "poor", "poorly", "weak", "kam", "kami", "thoda", "thodi", "slow", "reduced", "decreased", "fewer", "घट"]);
  const GOOD = KS(["changli", "changle", "chaangla", "present", "felt", "vyavasthit", "badhiya", "बढ़िया", "पूरा", "poora", "pura", "खूब", "khoob", "भरपूर", "अच्छा", "अच्छे", "अच्छी", "ठीक", "नीट", "छान", "चांगलं", "चांगला", "चांगली", "व्यवस्थित", "बरोबर", "changla", "chhan", "neet", "theek", "thik", "achha", "accha", "achhe", "acha", "okay", "ok", "fine", "good", "well", "properly", "normal", "normally", "नॉर्मल", "sahi"]);
  const STOP = KS(["बंद", "band", "stopped", "stop", "no", "none"]);
  if (type === "newborn") {
    const FEED = KS(["drinks", "drinking", "drink", "milk", "chusta", "chusti", "choosta", "choosti", "chus", "choos", "चूसता", "चूसती", "चोखत", "chokhat", "refuses", "refusing", "refused", "breast", "breastfed", "latch", "latching", "latches", "pito", "pitoy", "peeta", "peeti", "peete", "sucking", "sucks", "दूध", "doodh", "dudh", "doodh.", "feeding", "feed", "feeds", "breastfeeding", "breastfeed", "स्तनपान", "stanpan", "stanpaan", "stanpana", "स्तनपानं", "suck", "sucking", "पीता", "पी", "पितं", "पीत", "पित", "pitay", "pita", "pee", "pi"]);
    const picks = [];
    for (let i = 0; i < tok.length; i++) {
      if (!FEED.has(tok[i].lo)) continue;
      let [a, b0] = nearOf(tok, i, 3, 6);
      // "feeding well uh I mean not feeding at all": after a correction word only the later words count
      for (let k = i - 1; k >= a; k--) if ((tok[k].lo === "mean" && tok[k - 1]?.lo === "i") || /^(sorry|galat|गलत|matlab|मतलब|correction)$/.test(tok[k].lo)) { a = k + 1; break; }
      let b = b0;
      for (let k = i + 1; k <= b0; k++) {
        const isSign = (x) => x && SIGN_START.has(x.lo) && !FEED.has(x.lo) && !GOOD.has(x.lo) && !POOR.has(x.lo);
        if (isSign(tok[k])) { b = k - 1; break; }
        // "feeding good no fever", "na bukhar na ulti": a "no" said before the next sign starts that sign
        if (/^(no|na|न|never|nil|without)$/.test(tok[k].lo) && isSign(tok[k + 1])) { b = k - 1; break; }
        // "feeding well bas thoda jaundice hai": the "thoda" is the jaundice's
        if (/^(thoda|thodi|thode|halka|halki|bahut|zyada|jyada|थोड़ा|थोडा|थोड़ी|हल्का|हल्की|बहुत|ज़्यादा|ज्यादा|mild|slight|little|bas|बस)$/.test(tok[k].lo) && (isSign(tok[k + 1]) || (/^(sa|si|से|सा|सी)$/.test(tok[k + 1]?.lo || "") && isSign(tok[k + 2])))) { b = k - 1; break; }
      }
      // "sucking well, no problem", "koi dikkat nahi": nothing wrong, not "not feeding"
      const TROUBLE = /^(problem|problems|issue|issues|complaint|complaints|trouble|dikkat|dikkath|दिक्कत|takleef|taklif|तकलीफ|तकलीफ़|pareshani|परेशानी|samasya|समस्या|tras|त्रास|sign|signs|लक्षण|लक्षणं|lakshan|khatra|khatre|खतरा|खतरे|ख़तरा|dhoka|धोका|danger)$/;
      // "no danger sign", "Baby ko kuch nahi, doodh peeta hai": nothing wrong (a "kuch nahi" after the feeding word is about the feeding)
      const fineNeg = (k) => NEG.has(tok[k]?.lo) && (TROUBLE.test(tok[k + 1]?.lo || "") || TROUBLE.test(tok[k + 2]?.lo || "") || TROUBLE.test(tok[k - 1]?.lo || "") || (/^(koi|कोई|kahi|काही|any)$/.test(tok[k - 2]?.lo || "") && TROUBLE.test(tok[k - 1]?.lo || "")) || (k < i && /^(kuch|कुछ|kahi|काही|kaahi)$/.test(tok[k - 1]?.lo || "")));
      // a "nahi" right after another sign word belongs to that sign ("kavil nahi dudh ... pito")
      // ... and a negation that belongs to another phrase ("no chest indrawing feeding good", "jhatke kya nahi doodh theek") is not the feeding's
      const foreign = (k) => {
        // the tag "na" ("feeding well na, haan ...", "pee raha hai na") asks, it does not deny
        if (/^(na|ना|न)$/.test(tok[k].lo) && (GOOD.has(tok[k - 1]?.lo || "") || /^(hai|है|raha|rahi|रहा|रही|aahe|आहे|haan|ha|ji)$/.test(tok[k - 1]?.lo || "") || /^(haan|han|ha|ji|हाँ|हां|जी)$/.test(tok[k + 1]?.lo || ""))) return true;
        // "Chest indrawing no feeding well": nobody says "no feeding well"; the "no" answers what was said before it
        if (/^(no|nahi|nahin|नहीं|नाही)$/.test(tok[k].lo) && k + 1 === i && GOOD.has(tok[i + 1]?.lo || "") && k > 0 && !BREAK.has(tok[k - 1].t)) return true;
        // "feeding well no", "achha pee raha nahi?": a "no" after the feeding was said to be good does not reach back
        if (tok[k].lo === "no" && k > i && tok.slice(i + 1, k).some((x) => GOOD.has(x.lo)) && !tok.slice(i + 1, k).some((x) => NEG.has(x.lo) || /^(but|par|lekin|पर|लेकिन|पण)$/.test(x.lo)) && !tok.slice(k + 1, k + 3).some((x) => FEED.has(x.lo))) return true;
        const o = NEG.has(tok[k].lo) || /^(na|न)$/.test(tok[k].lo) ? negOwner(tok, k) : null; return !!o && !tok.slice(o.i0, o.i1).some((x) => FEED.has(x.lo));
      };
      const w = tok.slice(a, b + 1).filter((x, q) => { const prev = tok[a + q - 1]?.lo || ""; return !fineNeg(a + q) && !foreign(a + q) && !(a + q < i && NEG.has(x.lo) && SIGN_START.has(prev) && !FEED.has(prev) && !BABY_WORDS.has(prev) && !SUBJ_START.test(prev)); }).map((x) => x.lo);
      // the mother's milk coming in is not the baby feeding
      if (w.some((x) => ["उतर", "उतरत", "येतंय", "येत", "आई", "माँ", "मां", "mother"].includes(x)) && !w.some((x) => ["पी", "पीता", "पितं", "पीत", "पित", "pee", "pita", "feeding"].includes(x))) continue;
      let v;
      // "the baby refuses feeds", "दूध पीने से मना कर रहा है", "दूध प्यायला नकार देतंय": refusing the feed is not feeding
      if (tok.slice(Math.max(0, i - 4), i + 7).some((x) => /^(refus|mana$|मना$|नकार|nakar|inkar|inkaar|इनकार|इंकार)/.test(x.lo))) { picks.push({ v: "none", i0: a, i1: b + 1, past: pastAt(i) }); continue; }
      // "दूध पितं पण कमी": a short "but" clause right after (cut at the next phrase when nothing marks its end)
      let tail = (b + 2 < tok.length && JOIN.has(tok[b + 1]?.lo)) ? clauseWords(b + 2).w : [];
      if (tail.length > 3) { const nx = phraseHits(tok).filter((h) => h.i0 > b + 2).map((h) => h.i0).sort((x, y) => x - y)[0]; if (nx != null && nx - (b + 2) <= 3) tail = tail.slice(0, nx - (b + 2)); }
      if (tok.slice(Math.max(a, i - 3), i).some((x, q) => /^(na|न)$/.test(x.lo) && !foreign(Math.max(a, i - 3) + q)) ||(w.some((x) => /^(na|न|nahi|नहीं)$/.test(x)) && w.some((x) => /^(barabar|baraabar|बराबर|barobar)$/.test(x)))) { picks.push({ v: "none", i0: a, i1: b + 1, past: pastAt(i) }); continue; }
      if (w.some((x) => POOR.has(x)) || (tail.length <= 3 && tail.some((x) => POOR.has(x)))) v = "poor";
      else if (w.some((x) => NEG.has(x) || STOP.has(x) || x === "unable")) {
        const atAll = w.some((x) => /^(bilkul|बिल्कुल|ajibat|अजिबात|all|zara|ज़रा|jara)$/.test(x)) || STOP.has(w.find((x) => STOP.has(x)) || "");
        const softly = w.some((x) => /^(well|properly|theek|thik|ठीक|achha|accha|acha|अच्छा|अच्छे|nit|neet|नीट|changla|चांगलं|चांगला|barabar|barobar|बरोबर|enough|vyavasthit|व्यवस्थित)$/.test(x));
        v = softly && !atAll ? "poor" : "none";
      }
      else if (w.some((x) => GOOD.has(x)) || w.some((x) => ["पी", "पीता", "पितं", "पीत", "pitay", "pee", "पी.", "feeding", "पिते", "पितंय", "पितोय", "pita", "pitoy", "pitey", "peeta", "peeti", "peete", "sucking", "pito", "latching"].includes(x))) v = "good";
      // "I wouldn't say she is feeding well": a hedged "good" is not good
      if (v === "good" && tok.slice(Math.max(0, i - 6), i).some((x, q, arr) => /^(wouldn't|wouldnt|won't|wont|can't|cant|couldn't|couldnt)$/i.test(x.t) && /^(say|call)$/.test(arr[q + 1]?.lo || ""))) v = "poor";
      if (v && v === "good" && w.some((x) => /^(tha|thi|था|थी|होता|होती|hota|hoti)$/.test(x)) && w.some((x) => /^(kal|कल|काल|tak|तक|पर्यंत)$/.test(x))) continue;
      if (v) picks.push({ v, i0: a, i1: b + 1, past: pastAt(i) });
    }
    // "feeding well uh I mean not feeding at all": what was said before a correction word is replaced
    { const corr = tok.map((x, k) => ((x.lo === "mean" && tok[k - 1]?.lo === "i") || /^(sorry|galat|गलत|correction)$/.test(x.lo)) ? k : -1).filter((k) => k >= 0);
      const lastC = corr.length ? corr[corr.length - 1] : -1;
      if (lastC >= 0 && picks.some((p) => p.i0 > lastC)) for (let q = picks.length - 1; q >= 0; q--) if (picks[q].i0 <= lastC) picks.splice(q, 1); }
    // "doodh nahi pee raha, pehle peeta tha": the present beats the past
    const live = picks.filter((x) => !x.past);
    const pick = LAST(live.length ? live : picks);
    if (pick) { set("feeding", pick.v, span(tok, pick.i0, pick.i1)); if (pick.past) past.feeding = true; }
  }
  if (type === "anc") {
    const MOVE = /^(fm|ghoom|ghum|घूम|घुम|फिर रहा|हिल|हलचल|हालचाल|हलत|हलतं|हलते|hil|halchal|movement|movements|moving|moves|move$|kick|kicks|kicking|फड़क|halat|haltay|harkat|हरकत|harakat)/;
    // "pehle se kam", "pehle jaisa nahi hil raha", "पहिल्यापेक्षा कमी": less than before is reduced
    const lessThanBefore = (i) => {
      const [a, b] = nearOf(tok, i, 4, 8);
      for (let k = a; k <= b; k++) {
        const lo = tok[k].lo, nx = tok[k + 1]?.lo || "";
        const cmp = (/^(pehle|pahle|पहले|earlier|usual|pehele)$/.test(lo) && /^(se|से|jaisa|jaisi|jaise|जैसा|जैसी|जैसे|than)$/.test(nx)) || /^(पहिल्यापेक्षा|पूर्वीपेक्षा|आधीपेक्षा|pahilyapeksha|purvipeksha)$/.test(lo) || (lo === "than" && /^(before|usual|earlier)$/.test(nx));
        if (cmp && tok.slice(k, b + 1).some((x) => POOR.has(x.lo) || NEG.has(x.lo))) return true;
      }
      return false;
    };
    let pick = null;
    for (let i = 0; i < tok.length; i++) {
      if (!MOVE.test(tok[i].lo)) continue;
      const [a, b] = nearOf(tok, i, 2, 4);
      // a negation that belongs to another phrase ("बाळ नीट हालचाल करतं रक्तस्राव नाही") is not the movement's
      const foreign = (k) => { if (!NEG.has(tok[k].lo)) return false; const o = negOwner(tok, k); return !!o && !tok.slice(o.i0, o.i1).some((x) => MOVE.test(x.lo)) && !(o.i0 <= i && i < o.i1); };
      const w = tok.slice(a, b + 1).filter((x, q) => !foreign(a + q)).map((x) => x.lo);
      let v;
      // "hil raha hai lekin kam", "halchal hai but less": a short "but" clause right after says how much
      const butLess = (() => { let k = b + 1; while (k < tok.length && k <= b + 3 && !/^(lekin|लेकिन|magar|मगर|but|par|पर|pan|पण|parantu|परंतु)$/.test(tok[k].lo)) { if (SENT_END.has(tok[k].t)) return false; k++; } if (k > b + 3 || k >= tok.length) return false; return tok.slice(k + 1, k + 4).some((x) => POOR.has(x.lo)); })();
      // "she has not felt the baby move (yet)": the "not" goes with "felt", a few words before the movement word
      const notFelt = tok.slice(Math.max(0, i - 6), i).some((x, q, arr) => /^(felt|feel|feeling|mehsoos|महसूस|जाणव)/.test(x.lo) && arr.slice(Math.max(0, q - 3), q).some((y) => NEG.has(y.lo)));
      if (lessThanBefore(i) || butLess) v = "reduced";
      else if (notFelt) v = "absent";
      else if ((GOOD.has(tok[i + 1]?.lo || "") || /^(changl|chaang|achh)/.test(tok[i + 1]?.lo || "")) || (tok.slice(i + 1, b + 1).some((x) => GOOD.has(x.lo) || /^(changl|chaang|achh)/.test(x.lo)) && !tok.slice(i + 1, b + 1).some((x, q) => (NEG.has(x.lo) && !foreign(i + 1 + q)) || POOR.has(x.lo)))) v = "normal";
      else if (w.some((x) => POOR.has(x))) v = "reduced";
      else if (w.some((x) => NEG.has(x) || STOP.has(x))) v = "absent";
      else if (w.some((x) => GOOD.has(x)) || /^(हलतं|हलते|हिल रहा|moving|kicking)/.test(tok[i].lo) || w.includes("रहा") || w.includes("raha") || w.includes("rahi") || w.includes("आहे") || w.includes("lot")) v = "normal";
      if (v) pick = { v, i0: a, i1: b + 1 };
    }
    // "अजून हालचाल नाही जाणवत", "abhi tak harkat mehsoos nahi hui": not felt YET (early pregnancy), not movement
    // that stopped. "not_yet" is its own value; rules.js decides with the weeks. Movement that stopped stays absent.
    if (pick && pick.v === "absent") {
      const [na, nb] = nearOf(tok, pick.i0, 4, 6);
      const w = tok.slice(Math.max(0, na - 2), nb + 1).map((x) => x.lo);
      const yet = w.some((x, q) => /^(ajun|ajoon|अजून|yet|अजुन)$/.test(x) || ((x === "abhi" || x === "अभी" || x === "ab" || x === "अब") && /^(tak|तक)$/.test(w[q + 1] || "")));
      const feel = w.some((x) => /^(mehsoos|mahsoos|mehsus|महसूस|janavat|jaanavat|जाणवत|जाणवली|जाणवले|जाणवलं|felt|feel|feels|feeling)/.test(x));
      const stopped = w.some((x) => /^(band|बंद|stopped|stop|thambl|थांबल|pehle|पहले|pahle|आधी|aadhi|kal|कल|काल|since|se|से|पासून|pasun|subah|सुबह|सकाळ)$/.test(x));
      // "बच्चा अभी हिलता नहीं" early in pregnancy (5 months or less, 22 weeks or less) is not felt yet; later, or with no
      // month said, a "not moving now" stays absent (the safe reading)
      const early = (rec.month != null && rec.month <= 5) || (rec.weeks != null && rec.weeks <= 22);
      if (!stopped && (yet || (feel && w.some((x) => /^(abhi|अभी|ab|अब)$/.test(x))) || (early && w.some((x) => /^(abhi|अभी)$/.test(x))))) pick.v = "not_yet";
    }
    if (pick) set("fetal_movement", pick.v, span(tok, pick.i0, pick.i1));
  }

  // Symptoms, with negation. The last mention of each one wins.
  const sym = {}, sev = {};
  const table = SYMPTOMS[type] || {};
  const taken = []; // spans already used by a longer, more specific phrase
  // the word taken as her name is never also a sign ("Thandi ka baby" is not a cold baby)
  // (only a sign read from that one word alone: "Breasts soft" is still the breasts, and a weak first-word guess masks nothing)
  const nameTok = rec.name && ev.name && nameScore >= 2 ? tok.findIndex((x) => x.start === ev.name.start) : -1;
  const MOTHER = KS(["मदर", "खुद", "khud", "स्वतः", "स्वतःला", "herself", "माँ", "मां", "आई", "आईला", "आईच्या", "mother", "maa", "mummy", "मम्मी"]);
  const BABYW = KS(["बाळ", "बाळाला", "बाळाचं", "बाळाचे", "बाळाची", "बच्चा", "बच्चे", "बच्ची", "baby", "bachcha", "bachche", "bal", "balala"]);
  // Someone else's complaint: "saas ko sir dard hai", "her mother-in-law has a headache"
  const OTHER = /^(devrani|devraani|dewrani|देवरानी|दीर|दिराला|भाऊ|भावाला|भाई|bhai|saas|sas|sasu|sasur|pati|navra|navryala|devar|jeth|jethani|nanad|padosan|सास|सासू|सासूला|सासूबाई|सासूबाईंना|ससुर|सासरे|सासऱ्यांना|पति|नवरा|नवऱ्याला|देवर|जेठ|जेठानी|ननद|पड़ोसन|पडोसन|शेजारी|शेजारणीला|husband|neighbour|neighbor|padosi|padosan|padoshi|padosin|padoson|padosiyon|padosiyo|padosi.|pados|पड़ोसी|पड़ोसन|पड़ोसिन|पड़ोसियों|पड़ोस|पडोसी|पडोसन|पडोसिन|shejari|shejarin|shejarchya|shejarcha|shejarchi|शेजारी|शेजारच्या|शेजारचा|शेजारची|शेजारचे|शेजारीण|neighbours|neighbors)$/;
  const EXPER = KS(["ko", "को", "ka", "ki", "ke", "का", "की", "के", "la", "ला", "ना", "has", "had", "is", "chi", "ची", "चा", "चे", "ka.", "ji", "जी"]);
  const otherSubject = (hit) => {
    const { a, b } = clauseWords(hit.i0);
    for (let k = a; k <= b; k++) {
      const lo = tok[k].lo;
      const isOther = OTHER.test(lo) || (lo === "law" && tok[k - 1]?.lo === "in");
      if (!isOther) continue;
      const next = tok[k + 1]?.lo;
      if (["ne", "ने", "said", "says", "told", "bataya", "बताया", "सांगितलं", "म्हणाली"].includes(next)) continue;
      if (EXPER.has(next) || /(ला|ना|ला\.)$/.test(lo) || k === b) return true;
    }
    return false;
  };
  // A past pregnancy's complications are history, not today's danger sign
  const PREV_W = /^(pichli|pichhli|pichle|pichhle|पिछली|पिछले|pehli|pahli|पहली|previous|last|मागच्या|मागील|पहिल्या|पहिली|आधीच्या)$/;
  const PREG_W = /^(delivery|डिलीवरी|डिलिवरी|प्रसूत|बाळंत|pregnancy|प्रेगनेंसी|गर्भ|गरोदर|bachch|बच्च|baby|बाळ|jachgi|जचगी|prasav|प्रसव|baar|बार|वेळी|time)/;
  const historyAt = (i) => {
    for (let k = i - 1; k >= Math.max(0, i - 8); k--) { if (NEG.has(tok[k].lo)) return false; if (BREAK.has(tok[k].t)) break; } // "... previous pregnancy no bleeding": a new item
    const [a, b] = nearOf(tok, i, 8, 3); for (let k = a; k <= b; k++) if (PREV_W.test(tok[k].lo) && tok.slice(k + 1, k + 4).some((x) => PREG_W.test(x.lo))) return true; return false; };
  const wrongSubject = (hit) => {
    if (otherAt(hit.i0) || otherSubject(hit)) return true;
    if (type === "anc" && historyAt(hit.i0)) return true;
    // the other patient named as the one who has it: at the start of the clause or before ko/ka/has
    const { a, w } = clauseWords(hit.i0);
    // only a person said before the sign ("... no interest in the baby baby has jaundice": the jaundice is the baby's, the mood hers)
    const actor = (set) => w.some((x, k) => a + k < hit.i1 && set.has(x) && !SPEECH.test(w[k + 1] || "") && (k === 0 || EXP_W.has(w[k + 1]) || POSS_W.has(w[k + 1])));
    if (type === "pnc") return actor(BABYW) && !w.some((x) => MOTHER.has(x));
    if (type === "newborn") return actor(MOTHER) && !w.some((x) => BABYW.has(x));
    return false;
  };
  const MILD = /^(halka|halki|halke|हल्का|हल्की|हलका|हलकी|thoda|thodi|thoda|थोड़ा|थोड़ी|थोडा|थोडी|थोडं|mild|slight|slightly|little|जरासा|jarasa|zara|ज़रा)$/;
  const mildAt = (hit) => tok.slice(Math.max(0, hit.i0 - 3), hit.i1 + 2).some((x) => MILD.test(x.lo)) && !tok.slice(Math.max(0, hit.i0 - 3), hit.i1 + 2).some((x) => /^(tez|तेज़|तेज|bahut|बहुत|खूप|severe|very)$/.test(x.lo));
  const askSeverity = (code, hit) => {
    if (negated(tok, hit) || wrongSubject(hit)) return;
    const what = code === "severe_headache" ? ["headache", "सिरदर्द", "डोकेदुखी"] : ["stomach pain", "पेट का दर्द", "पोटदुखी"];
    doubt("severity", null, { code, say_en: `Is the ${what[0]} severe?`, say_hi: `क्या ${what[1]} बहुत तेज़ है?`, say_mr: `${what[2]} खूप आहे का?` });
  };
  // "bukhar tha kal, aaj nahi hai": said for the past and denied for today
  const deniedToday = (hit) => {
    if (!pastAt(hit.i0)) return false;
    const [, b] = clauseOf(tok, hit.i0);
    let k = b + 1; while (tok[k] && (BREAK.has(tok[k].t) || JOIN.has(tok[k].lo))) k++;
    const next = tok.slice(k, k + 5).map((x) => x.lo);
    return next.some((x) => NOW.has(x)) && next.some((x) => NEG.has(x));
  };
  // Signs that count even when they happened before today: "kal jhatke aaye the, aaj nahi" is still a fit
  // (SSBSK/HBNC: a convulsion, unconsciousness, blue lips, bleeding or self-harm thoughts since the last visit refer)
  const LASTING = new Set(["convulsions", "cyanosis", "bleeding", "heavy_bleeding", "self_harm", "unconscious"]);
  const lasting = (code, hit) => LASTING.has(code) || ((code === "lethargy" || code === "dizziness") && tok.slice(hit.i0, hit.i1).some((x) => /^(behosh|बेहोश|बेशुद्ध|beshuddh|unconscious|faint)/.test(x.lo)));
  // "<sign> kal aaye the, aaj nahi": no negation before the now-word, a past marker, then a "nahi" with the now-word
  const pastYesNowNo = (hit) => {
    let kn = -1;
    for (let k = hit.i1; k < Math.min(tok.length, hit.i1 + 8); k++) { if (SENT_END.has(tok[k].t)) break; if (NOW.has(tok[k].lo)) { kn = k; break; } }
    if (kn < 0) return false;
    const negAt = tok.slice(kn - 1, kn + 4).findIndex((x) => NEG.has(x.lo));
    if (negAt < 0 || tok.slice(hit.i1, kn - 1).some((x) => NEG.has(x.lo))) return false;
    return tok.slice(Math.max(0, hit.i0 - 4), kn).some((x, q) => { const k = Math.max(0, hit.i0 - 4) + q; return (k < hit.i0 || k >= hit.i1) && (PAST.has(x.lo) || TRAIL_PAST.test(x.lo) || /^(had|yesterday|subah|raat)$/.test(x.lo)); });
  };
  // After a sign: "<person> ko nahi[, <person> ko hai]". true / false for the patient, "skip" when only others are named, else null
  const personTail = (hit) => {
    const tuples = [];
    let k = hit.i1;
    for (let n = 0; n < 2 && tok[k]; n++) {
      const lo = tok[k].lo;
      const glued = /(ला|ना)$/.test(lo) && lo.length > 3;
      const base = glued ? lo.replace(/(ला|ना)$/, "") : lo;
      const person = MOTHERW.test(lo) || BABYP.test(lo) || RELATIVE.test(lo) || MOTHERW.test(base) || BABYP.test(base) || RELATIVE.test(base);
      if (!person) break;
      let j = k + 1;
      if (!glued) { if (!EXP_W.has(tok[j]?.lo)) break; j++; }
      const w = tok[j]?.lo;
      if (w == null) break;
      let neg;
      if (NEG.has(w)) neg = true; else if (/^(hai|है|hain|हैं|aahe|आहे|ahe|hota|hoti|होता|होती|aaya|aayi|आया|आई)$/.test(w)) neg = false; else break;
      tuples.push({ lo: base, neg });
      k = j + 1; while (tok[k] && (tok[k].t === "," || JOIN.has(tok[k].lo) || /^(par|पर|lekin|लेकिन|पण)$/.test(tok[k].lo))) k++;
    }
    if (!tuples.length || !tuples.some((t) => t.neg)) return null;
    const own = tuples.find((t) => !isOtherPerson(t.lo));
    return own ? !own.neg : "skip";
  };
  const said = {}; // every reading of each sign, in the order read: a later one after "no I mean" corrects an earlier one
  const HICCUP = /^(hichk|hichak|हिचकी|हिचक|hiccup|uchki|उचकी|ucchki)/;
  // "saas says baby had fits but I didn't see": a report the ASHA did not see is asked again, never recorded as absent
  const NOT_SEEN = (k) => (/^(not|didnt|nahi|nahin|नहीं|नाही)$/.test(tok[k]?.lo || "") && /^(see|seen|saw|dekha|dekhe|dekhi|देखा|देखे|देखी|पाहिलं|पाहिले|पाहिला|pahila|pahile)/.test(tok[k + 1]?.lo || "")) || (/^(see|seen|saw|dekha|देखा|पाहिलं|pahila)$/.test(tok[k]?.lo || "") && /^(not|nahi|nahin|नहीं|नाही)$/.test(tok[k + 1]?.lo || ""));
  const reportedUnseen = (hit) => { for (let k = hit.i1; k < Math.min(tok.length, hit.i1 + 9); k++) { if (SENT_END.has(tok[k].t)) return false; if (NOT_SEEN(k) && tok.slice(Math.max(0, k - 2), k).some((x) => /^(i|maine|मैंने|mi|मी|maine)$/.test(x.lo))) return true; } return false; };
  const record = (code, hit, value) => {
    if (taken.some((s) => hit.i0 < s.i1 && s.i0 < hit.i1)) return;
    if (nameTok >= 0 && hit.i0 === nameTok && hit.i1 === nameTok + 1) return;
    if (code !== "self_harm" && wrongSubject(hit)) return;
    // "jhatke jaisa laga par hichki thi": hiccups are not fits
    if (code === "convulsions" && tok.slice(Math.max(0, hit.i0 - 3), hit.i1 + 8).some((x) => HICCUP.test(x.lo))) {
      doubt("severity", null, { code: "convulsions", say_en: "Was it fits (stiffening or jerking) or only hiccups?", say_hi: "झटके थे (अकड़ना या हाथ-पैर झटकना) या सिर्फ़ हिचकी?", say_mr: "झटके होते (अंग ताठ होणं किंवा झटकणं) की फक्त उचकी?" });
      taken.push(hit); return;
    }
    if (/^(convulsions|unconscious|cyanosis)$/.test(code) && reportedUnseen(hit)) {
      doubt("severity", null, { code, say_en: "Someone said this happened but you did not see it. Ask the mother again: did it happen?", say_hi: "किसी ने बताया पर आपने नहीं देखा। माँ से फिर पूछिए: क्या ऐसा हुआ था?", say_mr: "कोणीतरी सांगितलं पण तुम्ही पाहिलं नाही. आईला पुन्हा विचारा: असं झालं होतं का?" });
      taken.push(hit); return;
    }
    (said[code] ||= []).push({ hit, value });
    if (value === true && deniedToday(hit) && !lasting(code, hit)) value = false;
    if (value === false && lasting(code, hit) && pastYesNowNo(hit)) value = true;
    sym[code] = value;
    sev["symptoms." + code] = span(tok, hit.i0, hit.i1);
    taken.push(hit);
  };
  // phrases that themselves mean "absent" or "present", whatever the negation words
  // "not breathing fast" is no fast breathing; "saans band nahi hui" is breathing that did not stop
  const notSign = (code, hit, value) => code === "difficulty_breathing" && value === true && (/^(fast|rapid|rapidly|quickly|quick|heavily|hard|tez|तेज़|तेज|jaldi|जल्दी)$/.test(tok[hit.i1]?.lo || "") || (!tok.slice(hit.i0, hit.i1).some((x) => NEG.has(x.lo)) && tok.slice(hit.i1, hit.i1 + 3).some((x) => NEG.has(x.lo))));
  const signNeg = new Set(); // "sust hai, jagta nahi": the "nahi" of a sign phrase denies no other sign
  for (const [code, list, value] of (ABSENT[type] || [])) if (value === true) for (const hit of findAll(tok, list)) if (!notSign(code, hit, value)) for (let k = hit.i0; k < hit.i1; k++) if (NEG.has(tok[k].lo)) signNeg.add(k);
  for (const [code, list, value] of (ABSENT[type] || [])) for (const hit of findAll(tok, list)) {
    if (code === "breast_problem" && /^(स्तनपान|stanpan)/.test(tok[hit.i0].lo)) continue; // "स्तनपान ठीक" is feeding
    if (code === "cord_pus" && tok.slice(hit.i0, hit.i1).some((x) => /^pustule/.test(x.lo))) continue; // "no pustules" is the skin
    if (notSign(code, hit, value)) continue;
    record(code, hit, value);
  }
  const codes = Object.keys(table).sort((a, b) => specificity(b) - specificity(a));
  for (const code of codes) {
    const codeHits = findAll(tok, table[code]);
    for (const [q, hit] of codeHits.entries()) {
      // "eyes look yellow palms are not yellow": "yellow palms" overlaps "palms ... not yellow", which says it outright
      const nx = codeHits[q + 1];
      if (nx && nx.i0 < hit.i1 && nx.neg && !hit.neg) continue;
      if (code === "lethargy" && ev.feeding && overlaps(ev.feeding, span(tok, hit.i0, hit.i1))) continue;
      // "garam rakha hai", "गरम रखिए", "उबदार ठेवा", "lapet ke garam rakha", "keep the baby warm": care advice, not a hot baby
      if (code === "hot_to_touch" && /^(garam|garm|गरम|गर्म|warm|warmly|उबदार|ubdar)$/.test(tok[hit.i0].lo) && (tok.slice(hit.i1, hit.i1 + 3).some((x) => /^(rakh|रख|रक्ख|thev|ठेव|lapet|लपेट|wrap|kapd|कपड|clothes|kambal|कंबल|blanket|chadar|चादर|godi|गोद)/.test(x.lo)) || tok.slice(Math.max(0, hit.i0 - 4), hit.i0).some((x) => /^(keep|kept|keeping|wrap|wrapped|lapet|लपेट|gundal|गुंडाळ|kangaroo|kmc|ढक|dhak)/.test(x.lo)))) { taken.push(hit); seen.push(span(tok, hit.i0, hit.i1)); continue; }
      // "haath pair garam hain": warm hands and feet are a well baby (the words near it, not a whole unpunctuated visit)
      if (code === "hot_to_touch" && /^(garam|garm|गरम|गर्म|warm|उबदार|ubdar)$/.test(tok[hit.i0].lo) && (() => { const [na, nb] = nearOf(tok, hit.i0, 4, 2); const nw = tok.slice(na, nb + 1).map((x) => x.lo); return nw.some((x) => /^(haath|hath|हाथ|हात|pair|paon|पैर|पाय|hands?|feet|foot|limbs?|haat|paay|hatpay|हातपाय)$/.test(x)) && !nw.some((x) => /^(badan|बदन|sharir|शरीर|body|pet|पेट|maatha|matha|माथा|kapal|अंग|ang|bukhar|बुखार|taap|ताप|fever)$/.test(x)); })()) continue;

      // a cold (the illness) or the weather is not a cold baby: "has a slight cold and cough", "caught a cold",
      // "thand lag gayi", "ठंड लग गई", "very cold outside", "cold weather"
      if (code === "cold_to_touch" && (/^(cold|thand|ठंड)$/.test(tok[hit.i0].lo) && (/^(a|caught|catch|slight|bad|common|has)$/.test(tok[hit.i0 - 1]?.lo || "") || /^(weather|outside|day|days|season|wind|hawa|mausam|मौसम|cough|and)$/.test(tok[hit.i1]?.lo || "") || (/^(lag|लग)$/.test(tok[hit.i1]?.lo || "") && /^(gayi|gaya|gai|गई|गया|गयी)$/.test(tok[hit.i1 + 1]?.lo || ""))) && !tok.slice(Math.max(0, hit.i0 - 3), hit.i1 + 3).some((x) => /^(touch|chhune|छूने|haath|हाथ|hands?|feet|pair|पैर|badan|बदन|body)$/.test(x.lo)))) { taken.push(hit); seen.push(span(tok, hit.i0, hit.i1)); continue; }
      if (code === "cold_to_touch" && ((/^(thandi|ठंडी)$/.test(tok[hit.i0].lo) && /^(lag|lagi|लग|लगी)/.test(tok[hit.i1]?.lo || "")) || clauseWords(hit.i0).w.some((x) => /^(sardi|सर्दी|zukaam|zukam|jukam|jukaam|जुकाम|ज़ुकाम|khansi|खांसी|खाँसी|naak|नाक|सर्दि)/.test(x)))) continue;
      if (code === "convulsions" && (type === "anc" || type === "pnc") && clauseWords(hit.i0).w.concat(tok.slice(hit.i1, hit.i1 + 6).map((x) => x.lo)).some((x) => /^(dawai|dawa|davai|दवाई|दवा|goli|गोली|medicine|tablet|tablets|mirgi|मिर्गी|epilepsy|epileptic|औषध|aushadh)/.test(x))) {
        if (type === "anc") set("epilepsy", true, span(tok, hit.i0, hit.i1));
        doubt("severity", null, { code: "convulsions", say_en: "She has fits (epilepsy) and takes medicine. Has she had a fit since the last visit?", say_hi: "उन्हें मिर्गी है और दवा चल रही है। क्या पिछली विज़िट के बाद झटका आया?", say_mr: "तिला फिट्सचा आजार आहे आणि औषध चालू आहे. मागच्या भेटीनंतर झटका आला का?" });
        taken.push(hit); continue;
      }
      // "taapmaan 35 degree" is a reading, not "hot to touch"
      if ((code === "hot_to_touch" || code === "fever") && /^(taapm|tapm|tapam|taapam|तापमान|तपमान)/.test(tok[hit.i0].lo)) continue;
      // "स्तनपान", "breastfeeding" is the baby feeding, not a breast problem
      if (code === "breast_problem" && (/^(स्तनपान|breastfeed|stanpan)/.test(tok[hit.i0].lo) || (tok[hit.i0].lo === "breast" && /^(milk|feed)/.test(tok[hit.i0 + 1]?.lo || "")))) continue;
      // "khoon ki jaanch", "khoon ki kami", "khoon chadhaya" are a test, a level, a transfusion: not bleeding
      if ((code === "bleeding" || code === "heavy_bleeding") && tok.slice(hit.i0, hit.i1 + 3).some((x) => /^(jaanch|janch|जांच|जाँच|test|टेस्ट|kami|कमी|matra|मात्रा|report|रिपोर्ट|chadh|चढ़|चढ|transfusion|group|ग्रुप|tapas|तपास)/.test(x.lo))) continue;
      // "sir mein halka dard": mild is not severe; ask instead of referring
      if ((code === "severe_headache" || (code === "abdominal_pain" && type === "anc")) && mildAt(hit)) { askSeverity(code, hit); continue; }
      if (code === "low_mood" && mildAt(hit) && !negated(tok, hit) && !wrongSubject(hit)) { doubt("severity", null, { code: "low_mood", say_en: "Has she felt down or hopeless, or lost interest in things, for most of the last two weeks?", say_hi: "क्या पिछले दो हफ़्तों से ज़्यादातर वह उदास या निराश रहती हैं, या किसी चीज़ में मन नहीं लगता?", say_mr: "गेल्या दोन आठवड्यांत बहुतेक वेळा ती उदास किंवा निराश असते का, किंवा कशातच रस वाटत नाही का?" }); taken.push(hit); continue; }
      // "kapdon par khoon ke dhabbe": spots on cloth are blood, not vision; "aankhon ke aage dhabbe", "sees spots" are vision
      if (code === "blurred_vision" && tok.slice(hit.i0, hit.i1).every((x) => /^(dhabb|धब्ब|daag|दाग|spots?)/.test(x.lo) || FILLER.has(x.lo)) && !clauseWords(hit.i0).w.some((x) => /^(aankh|ankh|आँख|आंख|डोळ|dol|eye|eyes|dikh|दिख|दिस|dis|vision|see|sees|seeing|saw|saamne|samne|सामने|aage|आगे|समोर|samor)/.test(x))) continue;
      // "पिवळे फोड" are pustules, not jaundice
      // "डोळ्यातून पिवळं पाणी": yellow fluid from the eye is eye discharge, not jaundice
      if (code === "jaundice" && (tok.slice(hit.i1, hit.i1 + 2).some((x) => /^(फोड|दाने|फुंस|pustule|boil|spot|पुटकुळ)/.test(x.lo)) || /^(chipchip|चिपचिप|paani|pani|पानी|पाणी|kichad|कीचड|discharge|pus|पू|पीप|peep|ghaan)/.test(tok[hit.i1]?.lo || ""))) continue;
      // "bukhar maa ko nahi baby ko hai": the sign, then whom it is and is not about
      const pt = personTail(hit);
      if (pt === "skip") continue;
      if (pt != null) { record(code, hit, pt); continue; }
      record(code, hit, !negated(tok, hit, signNeg));
    }
  }
  // A bare "दर्द"/"pain" in pregnancy, when nothing more specific took it
  if (type === "anc") {
    for (const hit of findAll(tok, P(["दर्द", "dard", "pain", "दुखत"]))) {
      const { w } = clauseWords(hit.i0);
      if (w.some((x) => /^(सिर|सर|sir|sar|head|डोक|स्तन|breast|पीठ|kamar|कमर|back|leg|पैर|पाय|calf|calves|pindl|पिंडल|पिंडरी|पोटर|potr)/.test(x))) continue;
      // "painful" on its own (said of a calf, a breast, a wound) is not stomach pain
      if (/^painful/.test(tok[hit.i0].lo) && !w.some((x) => /^(pet|पेट|pot|पोट|stomach|abdom|abd|tummy|belly)/.test(x))) continue;
      // labour pains with their hours are recorded as labour_hours, not as stomach pain
      if (rec.labour_hours != null && ev.labour_hours && Math.abs(tok[hit.i0].start - ev.labour_hours.start) < 80) continue;
      if (tok.slice(Math.max(0, hit.i0 - 6), hit.i1 + 4).some((x) => /^(labou?r|prasav|प्रसव|कळा|shuru|शुरू|wale|wala|uth|jaise|jaisa|जैसे|जैसा)$/.test(x.lo) || /^(labou?r|prasav|प्रसव|कळा|shuru|शुरू)/.test(x.lo))) continue; // labour pains
      if (mildAt(hit)) { askSeverity("abdominal_pain", hit); continue; }
      record("abdominal_pain", hit, !negated(tok, hit));
    }
  }
  // Swelling named by body part: "पायांना सूज आहे, चेहऱ्यावर नाही", "sujan kahin nahi"
  if (type === "anc" || type === "pnc") {
    const SWELL = /^(सूज|सुज|suj|sooj|swell|swoll|oedema|edema|puffy)/;
    const FACE = /^(चेहर|चेहऱ|हाथ|हात|face|hand|chehr|haath|hat|पूरे|पूर्ण|सारे|शरीर|अंग|body|whole)/;
    const FEET = /^(पैर|पाय|pair|pao|paon|feet|foot|leg|legs|टांग|paya|paa?y)/;
    const any = tok.some((x) => SWELL.test(x.lo));
    if (any) {
      for (let i = 0; i < tok.length; i++) {
        const lo = tok[i].lo;
        const part = FACE.test(lo) ? "swelling_face_hands" : FEET.test(lo) ? "swelling_feet" : null;
        if (!part || type === "pnc" && part === "swelling_feet") continue;
        const { a } = clauseWords(i);
        const isPart = (k) => k >= 0 && k < tok.length && (FACE.test(tok[k].lo) || FEET.test(tok[k].lo));
        // "haath pair mein sujan nahi", "hands and feet": body parts said together share the words around them
        const JOINP = /^(aur|और|and|va|व|ani|आणि|,|or|ya|या|किंवा)$/;
        let g0 = i, g1 = i;
        while (isPart(g0 - 1) || (JOINP.test(tok[g0 - 1]?.lo || tok[g0 - 1]?.t || "") && isPart(g0 - 2))) g0 -= isPart(g0 - 1) ? 1 : 2;
        while (isPart(g1 + 1) || (JOINP.test(tok[g1 + 1]?.lo || tok[g1 + 1]?.t || "") && isPart(g1 + 2))) g1 += isPart(g1 + 1) ? 1 : 2;
        const inGroup = (z) => z >= g0 && z <= g1;
        // the words near the body part (not a whole unpunctuated visit: "... sujan aa jaati hai subah utar jaati hai chehra theek hai")
        let [na, nb] = nearOf(tok, g0, 4, 4); nb = Math.max(nb, nearOf(tok, g1, 4, 4)[1]); na = Math.min(na, nearOf(tok, g1, 4, 4)[0]);
        const w = tok.slice(na, nb + 1).map((x) => x.lo);
        const swellHere = w.some((x) => SWELL.test(x));
        // "चेहरे पर नहीं" right after a swelling clause borrows its word
        // ... also with no punctuation: "पैरों में सूजन है दो-तीन दिन से चेहरे पे नहीं" (a body part then a "no" borrows the earlier swelling)
        const denyAfter = tok.slice(g1 + 1, g1 + 4).some((x) => NEG.has(x.lo));
        const prevSwell = (a > 1 && tok.slice(Math.max(0, a - 8), a).some((x) => SWELL.test(x.lo))) || (denyAfter && tok.slice(Math.max(0, i - 10), i).some((x) => SWELL.test(x.lo)));
        if (!swellHere && !prevSwell) continue;
        // a negation is this body part's only when no other body part sits between them
        // ("पायांना सूज आहे चेहऱ्यावर नाही": the नाही is the face's, the feet are swollen)
        const neg = tok.slice(na, nb + 1).some((x, q) => { const k = na + q; if (!NEG.has(x.lo) || k === i) return false; const [lo2, hi2] = k > i ? [i + 1, k] : [k + 1, i]; for (let z = lo2; z < hi2; z++) if (isPart(z) && !inGroup(z)) return false; return true; });
        const hit = { i0: i, i1: i + 1 };
        if (!(("symptoms." + part) in sev)) record(part, hit, !neg);
        else if (sym[part] !== undefined) { sym[part] = !neg; sev["symptoms." + part] = span(tok, i, i + 1); }
      }
      // "sujan kahin nahi", "no swelling anywhere", "कुठेही सूज नाही"
      for (let i = 0; i < tok.length; i++) {
        if (!SWELL.test(tok[i].lo)) continue;
        const { w } = clauseWords(i);
        if (w.some((x) => NEG.has(x)) && w.some((x) => ["kahin", "कहीं", "कहिं", "कुठेही", "कुठे", "anywhere", "कहीं.", "बिल्कुल"].includes(x) || x === "no")) {
          for (const part of type === "pnc" ? ["swelling_face_hands"] : ["swelling_face_hands", "swelling_feet"]) if (sym[part] === undefined) { sym[part] = false; sev["symptoms." + part] = span(tok, i, i + 1); }
        }
      }
      // "swelling present", "sujan hai" with no body part: record it on the feet and ask about the face and hands
      if (type === "anc" && sym.swelling_face_hands === undefined && sym.swelling_feet === undefined) for (let i = 0; i < tok.length; i++) {
        if (!SWELL.test(tok[i].lo) || /(ता|ata|ita)$/.test(tok[i].lo) || (rec.name && nameCase(tok[i].t) === rec.name)) continue; // "सुजाता", "Sujata" are names
        const { w } = clauseWords(i);
        // ... also said just before ("पिंडली में दर्द और सूजन": the swelling is the calf's)
        if (w.concat(tok.slice(Math.max(0, i - 5), i).map((x) => x.lo)).some((x) => /^(stan|स्तन|breast|pindl|पिंडल|पिंडर|calf|calves|pet|पेट|पोट|aankh|आंख|आँख|डोळ|naabhi|nabhi|नाभि|gala|गला|gal|गाल)/.test(x))) continue;
        const hit = { i0: i, i1: i + 1 };
        if (negated(tok, hit) || wrongSubject(hit)) continue;
        record("swelling_feet", hit, true);
        doubt("severity", null, { code: "swelling_face_hands", say_en: "Is there swelling on her face or hands too?", say_hi: "क्या चेहरे या हाथों पर भी सूजन है?", say_mr: "चेहऱ्यावर किंवा हातांवरही सूज आहे का?" });
        break;
      }
    }
  }
  // Two words in the same clause make a sign even when other words sit between them
  const COOC = {
    newborn: [
      ["blood_stool", /^(diarrh|diarrhoea|diarrhea|टट्टी|पॉटी|पोटी|मल|शौच|संडास|शी|stool|stools|potty|tatti|latrine|shauch|dast|दस्त|julab|julaab|jullab|जुलाब|loose|motion|motions)/, /^(खून|रक्त|blood|khoon|rakt)/],
      ["jaundice_palms_soles", /^(हथेल|तलव|तळव|तळहात|hathel|talw|talv|palm|sole|haath|hath|हाथ|हात|pair|paon|पैर|पाय|hands?|feet|foot)/, /^(पील|पिवळ|peel|pil|yellow|pivl)/],
      ["cyanosis", /^(honth|hont|होंठ|ओठ|lip|lips|tongue|जीभ|jeebh|jibh)$/, /^(neel|नील|निळ|blue|bluish)/],
      ["lethargy", /^(हात|हाथ|छू|छुने|छूने|touch|chhoo|chhune|haath|haat|stimul)/, /^(हलत|हलतं|हिल|हिलता|move|moves|moving|hilta|halat|halta)/],
      ["weak_cry", /^(रोना|रोता|रोती|रडणं|रडणे|रडत|रडतं|cry|cries|crying|rona|rota|roti|radna|radta|awaaz|awaz|aawaz|aawaaz|आवाज़|आवाज|voice)/, /^(कमजोर|कमज़ोर|कम|कमी|धीरे|धीमा|धीमी|dheema|dheemi|dhima|halu|हळू|weak|kamzor|kam|kami|feeble|low)$/],
      ["eye_discharge", /^(aankh|ankh|आँख|आंख|डोळ|dolyat|dolyatun|eye|eyes)/, /^(paani|pani|पानी|पाणी|kichad|keechad|कीचड़|कीचड|chipchip|चिपचिप|pus|पू|पीप|peep|pip$|मवाद|mawad|mavad|discharge|sticky|ghaan)/],
      ["cord_pus", /^(बेंब|bemb|bembi|नाभि|नाभी|नाळ|नाल|naal|nal$|nabh|nalechi|nalela|nalet|naabhi|naabi|nabi|cord|umbilic|navel|bellybutton|button$)/, /^(मवाद|पू|पीप|peep|pip$|pus|mawad|mavad|vas$|vaas$|लाली|लाल|लालसर|red|redness|bleed|lal|laal|swoll|swell|smell|smelly|ooz|discharg|सूज|sujan|soojan|वास|बदबू|badbu|badboo|khoon|खून|रक्त|rakt|blood)/],
      ["difficulty_breathing", /^(saans|sans|साँस|सांस|श्वास|shwas|breath|breathing|breathes)$/, /^(tez|तेज़|तेज|fast|rapid|jaldi|जल्दी|जलद|jalad|grunt|ghurghur|घुरघुर|phool|फूल|ukhad|उखड़|atak|अटक)/],
      ["abdominal_distension", /^(पेट|पोट|pet|pot|belly|tummy|abdomen|stomach)$/, /^(फूल|फुल|फुग|phul|phool|ful|fool|fug|swoll|swell|disten|tight|कड़|कडक|kada|kadak|bloat)/],
    ],
    anc: [
      ["abdominal_pain", /^(?!पोटर|potr)(पेट|पोट|pet|pot|stomach|abdomen|abd|abdo|abdominal|tummy|belly)/, /^(दर्द|दुख|dard|dukh|pain|ache)/], // "पोटरी" is the calf
      // "kapde par daag", "kapdon par khoon ke dhabbe": stains on her clothes
      ["bleeding", /^(kapd|कपड|chaddi|चड्डी|underwear|panty|panties|clothes)/, /^(dhabb|धब्ब|daag|दाग|डाग|khoon|खून|blood|rakt|रक्त|stain)/],
      ["burning_urine", /^(burn|burning|jalan|जलन|jaljal|jalajal|जळजळ)/, /^(urine|urinat|peshab|peshaab|पेशाब|laghvi|लघवी|pee|passing|micturi)/],
    ],
    pnc: [
      ["abnormal_speech", /^(बोल|bol|speech|speak|talk|baat|बात)/, /^(बदल|अजीब|अटक|अडखळ|विचित्र|strange|abnormal|slurr|ulta|उल्टा|badal|irrelevant|nonsense|bakwas|बकवास|बहकी|behki|ajeeb)/],
      ["burning_urine", /^(burn|burning|jalan|जलन|jaljal|jalajal|जळजळ)/, /^(urine|urinat|peshab|peshaab|पेशाब|laghvi|लघवी|pee|passing|micturi)/],
      ["abdominal_pain", /^(?!पोटर|potr)(पेट|पोट|pet|pot|stomach|abdomen|abd|abdo|abdominal|tummy|belly)/, /^(दर्द|दुख|dard|dukh|pain|ache)/], // "पोटरी" is the calf
      ["foul_discharge", /^(वास|बदबू|smell|smelling|badbu|दुर्गंध|odour|odor|vas|vaas|badboo|foul)$/, /^(स्राव|पाणी|पानी|discharge|srav|paani|pani|white|lochia)/],
      // "pad bheeg jaata hai ghante mein": a pad soaked within an hour
      ["heavy_bleeding", /^(pad|pads|पैड|पॅड|kapda|कपड़ा|कपडा)$/, /^(bheeg|bhig|भीग|भिज|bhij|soak|soaked|bhar|भर|full|tar)/],
      ["wound_infection", /^(tank|taank|टांक|टाँक|टाक|stitch|wound|zakhm|ज़ख्म|जख्म|जखम)/, /^(pus|पस|मवाद|mawad|mavad|पू|pak|पक|पिक|lal|laal|लाल|red|smell|बदबू|badbu|वास|vas$|vaas$|ooz|sujan|सूज|swoll|swell)/],
      ["breast_problem", /^(stan|स्तन|breast|breasts|chhati|chhaati|chati|छाती)$/, /^(sakht|सख्त|सख़्त|kada|kadak|कड़|कडक|कडा|hard|gaanth|गांठ|गाठ|gaath|lump|dard|दर्द|dukh|दुख|sujan|सूज|lal|laal|red|bhari|bhaari|भारी|painful|pain|swollen)/],
      ["calf_pain", /^(pindl|पिंडल|पोटर|potr|calf|calves)/, /^(dard|दर्द|dukh|दुख|pain|sujan|सूज|swell|swoll|ache|lal|red|garam)/],
    ],
  };
  for (const [code, A, B] of COOC[type] || []) {
    if (sym[code] !== undefined) continue;
    for (let i = 0; i < tok.length; i++) {
      if (!A.test(tok[i].lo)) continue;
      let { a, b } = clauseWords(i);
      if (/^(भी|bhi)$/.test(tok[b + 1]?.lo || "") && b + 2 < tok.length) b = clauseOf(tok, b + 2)[1]; // "rona bhi bahut dheema": bhi does not end the thought
      // "टांकों में दर्द है और मवाद है", "नाळ ओली आहे आणि वास येतो": a short "and" clause with no subject of its own says more about the same place
      else if (/^(wound_infection|cord_pus|eye_discharge)$/.test(code) && JOIN.has(tok[b + 1]?.lo || "") && !BREAK.has(tok[b + 1].t) && b + 2 < tok.length) {
        const [a2, b2] = clauseOf(tok, b + 2);
        // with no punctuation the next clause runs on: read its first words only
        const e2 = Math.min(b2, a2 + 3);
        if ((b2 - a2 < 4 || BREAK.has(tok[b2 + 1]?.t || "") === false) && !tok.slice(a2, e2 + 1).some((x) => SUBJ_START.test(x.lo) || A.test(x.lo))) b = e2;
      }
      // after birth "chhati mein dard" with a breathing word is the chest, not the breast
      if (code === "breast_problem" && /^(chhati|chhaati|chati|छाती)$/.test(tok[i].lo) && tok.slice(Math.max(0, i - 4), i + 7).some((x) => /^(saans|sans|साँस|सांस|श्वास|shwas|breath|breathing|breathless|dam|दम|dhaap|धाप)/.test(x.lo))) continue;
      for (let j = a; j <= b; j++) {
        if (j === i || !B.test(tok[j].lo)) continue;
        // another phrase between the two words means they are not about the same thing ("bal potat halat nahi ... Pot pan khup dukhtay")
        if (tok.slice(Math.min(i, j) + 1, Math.max(i, j)).some((x, q) => { if (!NEG.has(x.lo)) return false; const o = negOwner(tok, Math.min(i, j) + 1 + q); return o && o.i0 > Math.min(i, j) && o.i1 <= Math.max(i, j); })) continue;
        const hit = { i0: Math.min(i, j), i1: Math.max(i, j) + 1 };
        const [na, nb] = [Math.max(a, hit.i0 - 3), Math.min(b, hit.i1 + 3)];
        // a negation that belongs to another phrase ("halchal nahi Pot pan khup dukhtay") does not deny this one
        const neg = negated(tok, hit) || tok.slice(na, nb + 1).some((x, q) => { if (!NEG.has(x.lo) || keepsSign(tok, na + q)) return false; const o = negOwner(tok, na + q); return !o || (o.i0 < hit.i1 && hit.i0 < o.i1) || (na + q > hit.i0 && na + q < hit.i1); });
        if (code === "abdominal_pain" && type === "anc" && (sym.labour_pain === true || rec.labour_hours != null)) break;
        if (code === "abdominal_pain" && type === "anc" && !neg && mildAt(hit)) { askSeverity(code, hit); break; }
        if (!wrongSubject(hit)) { sym[code] = !neg; sev["symptoms." + code] = span(tok, hit.i0, hit.i1); }
        break;
      }
      if (sym[code] !== undefined) break;
    }
  }
  // Bleeding from the cord: "naal se khoon aa raha hai", "cord is bleeding", "नाल से खून". cord_bleeding is said
  // beside cord_pus (which the eval gold and today's rules use for it); rules.js decides what it refers.
  if (type === "newborn") {
    const CORD = /^(बेंब|bemb|नाभि|नाभी|नाळ|नाल|naal|nal$|nabh|nalechi|nalela|nalet|naabhi|naabi|nabi|cord|umbilic|navel|bellybutton|belly)/, BLOOD = /^(bleed|khoon|खून|रक्त|rakt|blood)/;
    for (let i = 0; i < tok.length && sym.cord_bleeding === undefined; i++) {
      if (!CORD.test(tok[i].lo) || (tok[i].lo === "belly" && !/^(button|buttons)$/.test(tok[i + 1]?.lo || ""))) continue;
      for (let j = Math.max(0, i - 5); j <= Math.min(tok.length - 1, i + 4); j++) {
        if (j === i || !BLOOD.test(tok[j].lo) || tok.slice(Math.min(i, j), Math.max(i, j)).some((x) => BREAK.has(x.t))) continue;
        // "khoon nahi naal sukhi hai": a negation between the two words is the blood's, so there is no bleeding cord
        if (tok.slice(Math.min(i, j) + 1, Math.max(i, j)).some((x) => NEG.has(x.lo))) break;
        const hit = { i0: Math.min(i, j), i1: Math.max(i, j) + 1 };
        if (wrongSubject(hit)) break;
        // only when said: a denial ("no cord bleeding") stays cord_pus: false, as the eval gold writes it
        if (!negated(tok, hit)) { sym.cord_bleeding = true; sev["symptoms.cord_bleeding"] = span(tok, hit.i0, hit.i1); }
        break;
      }
    }
  }
  // Blood alone from the cord is cord bleeding, not an infected cord: cord_pus stays only with pus, redness,
  // a smell, swelling or a wet/oozing cord said near it ("नाळेतून पू आणि रक्त", "cord is red and bleeding", "khoon aur paani")
  // Pus needs its own word: "naal se khoon nahi aa raha" (no bleeding) is not an infected cord either
  if (type === "newborn" && sym.cord_pus === true) {
    const e = sev["symptoms.cord_bleeding"] || sev["symptoms.cord_pus"];
    const k0 = tok.findIndex((x) => x.start >= e.start), k1 = tok.findIndex((x) => x.end >= e.end);
    const near = tok.slice(Math.max(0, k0 - 6), k1 + 7);
    if (!near.some((x) => /^(pus|पस|पू|पीप|peep|pip$|mawad|mavad|मवाद|lal|laal|लाल|लालसर|लाली|red|redness|smell|smelly|बदबू|badbu|badboo|वास|vas$|vaas$|discharg|ooz|पाणी|पानी|paani|pani|chipchip|चिपचिप|sticky|infect|sepsis|संक्रमण)/.test(x.lo))) { delete sym.cord_pus; delete sev["symptoms.cord_pus"]; }
  }
  // Signs read beside another one (the same words keep their first meaning too):
  //   vision_dark      "aankh ke saamne andhera", "डोळ्यासमोर अंधारी": darkness before the eyes (dizziness stays true)
  //   palpitations     "dil zor se dhadakta", "ghabrahat", "छाती धडधडते"
  //   breathless_rest  "aaram karte hue bhi saans phoolti", "baithe baithe saans": breathless at rest (breathless stays true)
  // The rules for them are rules.js's; the reader only says what was heard.
  if (type === "anc" || type === "pnc") {
    const put = (code, hit, also) => {
      if (sym[code] !== undefined || wrongSubject(hit)) return;
      const v = !negated(tok, hit);
      sym[code] = v; sev["symptoms." + code] = span(tok, hit.i0, hit.i1);
      if (also && sym[also] === undefined) { sym[also] = v; sev["symptoms." + also] = sev["symptoms." + code]; }
    };
    for (const hit of findAll(tok, VISION_DARK)) put("vision_dark", hit, "dizziness");
    for (const hit of findAll(tok, PALPITATIONS)) put("palpitations", hit);
    // at rest: a rest word and a breath word close together
    for (let i = 0; i < tok.length && sym.breathless_rest === undefined; i++) {
      if (!/^(aaram|araam|आराम|baithe|baith|बैठे|बैठ|lete|leti|लेटे|लेटी|basalya|बसल्या|zoplya|झोपल्या|rest|resting|sitting|lying)$/.test(tok[i].lo)) continue;
      for (let j = Math.max(0, i - 4); j <= Math.min(tok.length - 1, i + 5); j++) {
        if (!/^(saans|sans|साँस|सांस|श्वास|shwas|dam|दम|dhaap|धाप|breath|breathless|breathing)/.test(tok[j].lo)) continue;
        if (tok.slice(Math.min(i, j), Math.max(i, j)).some((x) => SENT_END.has(x.t))) continue;
        // "aaram se saans le rahi" is breathing easily; a breathless word must be there ("phoolti", "dam lagto", "short of breath")
        if (/^(aaram|araam|आराम)$/.test(tok[i].lo) && /^(se|से)$/.test(tok[i + 1]?.lo || "")) break;
        if (!tok.slice(Math.max(0, Math.min(i, j) - 2), Math.max(i, j) + 4).some((x) => /^(phool|fool|phul|फूल|फुल|lag|लाग|लग|breathless|short|takl|तकल|tras|त्रास|dikk|दिक्क|chadh|चढ़|chadt|uth|उठ|ukhad|उखड़|hanf|haanf|हाँफ|हांफ)/.test(x.lo))) continue;
        put("breathless_rest", { i0: Math.min(i, j), i1: Math.max(i, j) + 1 }, "breathless");
        if (sym.breathless_rest === true) sym.breathless = true;
        break;
      }
    }
  }
  // After birth, a bleeding word said as absent means no heavy bleeding
  if (type === "pnc" && sym.heavy_bleeding === undefined) for (const h of findAll(tok, P(["bleeding", "raktasrav", "रक्तस्राव", "रक्तस्त्राव", "khoon", "खून"]))) if (negated(tok, h) && !wrongSubject(h)) { sym.heavy_bleeding = false; sev["symptoms.heavy_bleeding"] = span(tok, h.i0, h.i1); }
  // "breathing fast, counted 72": the count is the sign; "fast" is not a second one
  if (type === "newborn" && rec.resp_rate != null && sym.difficulty_breathing === true && /(fast|tez|तेज|rapid|jaldi)/i.test(normalise(text.slice(sev["symptoms.difficulty_breathing"].start, sev["symptoms.difficulty_breathing"].end)))) { delete sym.difficulty_breathing; delete sev["symptoms.difficulty_breathing"]; }
  // Pregnancy: a bare "khoon"/"खून" is bleeding unless a test, Hb, a level or a transfusion is near.
  // After birth some bleeding is normal, so a bare "khoon" there asks whether it is heavy (5 or more pads).
  const bareBlood = (i) => /^(khoon|khun|खून|रक्त|rakt)$/.test(tok[i].lo) && !tok.slice(Math.max(0, i - 3), i + 4).some((x) => /^(jaanch|janch|जांच|जाँच|test|टेस्ट|kami|कमी|matra|मात्रा|chadh|चढ़|चढ|hb|एचबी|hemoglobin|report|group|ग्रुप|level|transfusion|tapas|तपास|dena|dene|donor)/.test(x.lo));
  // "bleeding ho rahi hai", "ब्लीडिंग हो रही है": the English word gets the same question as a bare "khoon"
  const bareBleed = (i) => /^(bleeding|bleed|raktasrav|raktsrav|रक्तस्राव|रक्तस्त्राव)$/.test(tok[i].lo) && !tok.slice(Math.max(0, i - 3), i + 4).some((x) => /^(jaanch|janch|जांच|जाँच|test|टेस्ट|report|normal|नॉर्मल|kam|कम|कमी|theek|ठीक)/.test(x.lo));
  if (type === "pnc" && sym.heavy_bleeding === undefined && rec.pads == null && rec.hb == null) for (let i = 0; i < tok.length; i++) {
    if (!bareBlood(i) && !bareBleed(i)) continue;
    const hit = { i0: i, i1: i + 1 };
    if (negated(tok, hit) || wrongSubject(hit) || historyAt(i)) continue;
    doubt("severity", null, { code: "heavy_bleeding", say_en: "Is the bleeding heavy (5 or more pads a day, or clots)?", say_hi: "क्या खून ज़्यादा जा रहा है (दिन में 5 या ज़्यादा पैड, या थक्के)?", say_mr: "रक्त जास्त जातंय का (दिवसाला 5 किंवा जास्त पॅड, किंवा गाठी)?" });
    break;
  }
  if (type === "anc" && sym.bleeding === undefined) for (let i = 0; i < tok.length; i++) {
    if (!bareBlood(i)) continue;
    // "khoon saadhe das", "खून ग्यारह पॉइंट दो": a reading, read as Hb
    if (ev.hb && tok[i].end <= ev.hb.start && ev.hb.start - tok[i].end < 40) continue;
    const nx = nums.find((x) => x.i0 > i && x.i0 - i <= 3);
    if (nx && nx.value >= 3 && nx.value <= 18 && nx.value % 1 !== 0) continue;
    if (tok.slice(i + 1, i + 4).some((x) => /^(सवा|sava|saade|saadhe|साढ़े|साढे|paune|पौने|pavne|paavne|pavane|पावणे)$/.test(x.lo))) continue;
    const hit = { i0: i, i1: i + 1 };
    if (wrongSubject(hit) || historyAt(i)) continue;
    sym.bleeding = !negated(tok, hit); sev["symptoms.bleeding"] = span(tok, i, i + 1); break;
  }
  // Pregnancy stomach pain said as severe ("tez", "bahut", "severe"): the urgent rule; plain "dard" refers today
  if (type === "anc" && sym.abdominal_pain === true && sev["symptoms.abdominal_pain"]) {
    const k0 = tok.findIndex((x) => x.start >= sev["symptoms.abdominal_pain"].start);
    const [a, b] = nearOf(tok, Math.max(0, k0), 4, 6);
    if (tok.slice(a, b + 1).some((x) => /^(tez|तेज़|तेज|tej|bahut|बहुत|khup|खूप|severe|very|bad|zor|zoron|jor|ज़ोर|जोर|joracha|असह्य|unbearable|sahan|सहन|bardasht|बर्दाश्त|kharab|bhayankar|भयंकर)$/.test(x.lo))) set("pain_severe", true, sev["symptoms.abdominal_pain"]);
  }
  if ((type === "pnc" || type === "anc") && sym.self_harm === undefined) {
    const DIE = /^(mar|marna|marne|marnaa|mar-jaun|maar|maarna|maarne|maar-dena|marjaun|मर|मरना|मरने|मार|मारने|मारना|मरूं|मरू|मरावं|मरायचं|maraycha|marava)$/;
    const WISH = /^(soch|sochti|sochta|soche|सोच|सोचती|khayal|khyal|khayaal|ख्याल|ख़याल|खयाल|vichar|vichaar|विचार|man|मन|lagta|lagti|लगता|लगती|chahti|chahiye|चाहती|चाहिए|ichha|iccha|इच्छा|baat|बात|baatein|vatte|वाटतं|वाटते|vatat)$/;
    const HARM = /^(nuksaan|nuksan|nukasan|nuksaan|नुकसान|नुक़सान|chot|चोट|harm|hurt|इजा|ija|maar|मार|maarne|मारने)$/;
    const WHOM = /^(khud|खुद|ख़ुद|apne|apni|apna|अपने|अपनी|swatah|स्वतः|स्वतःला|herself|bachche|bachcha|baby|bachchi|बच्चे|बच्चा|बच्ची|बाळ|बाळाला|bal|balala)$/;
    const MEANS = /^(soch|सोच|khayal|ख्याल|man|मन|degi|dungi|देगी|दूंगी|pahuchayegi|pahunchayegi|pahunchane|pahuchane|pahuchaane|पहुंचाएगी|पहुँचाने|karegi|करेगी|chahti|चाहती|kehti|कहती|kaha|कहा|bolti|बोलती|lagta|लगता|wants|want|thinks|vichar|विचार)/;
    const LIFE = /^(jeene|jine|jeena|jina|जीने|जीना|jagaves|jagavese|jagayche|jagaycha|जगावेसे|जगावंसं|जगायचं|जगण्याची|jagnyachi|live|living)$/;
    const NOWISH = /^(ichha|iccha|इच्छा|nahi|नहीं|नाही|man|मन|वाटत|vatat|mann)$/;
    for (let i = 0; i < tok.length && sym.self_harm === undefined; i++) {
      const { a, b, w } = clauseWords(i);
      const here = w.slice(i - a);
      let hit = false;
      if (DIE.test(tok[i].lo) && here.slice(1, 6).some((x) => WISH.test(x))) hit = true;
      if (HARM.test(tok[i].lo) && w.some((x) => WHOM.test(x)) && w.some((x) => MEANS.test(x))) hit = true;
      if (LIFE.test(tok[i].lo) && here.slice(1, 6).some((x) => NOWISH.test(x)) && here.slice(1, 6).some((x) => NEG.has(x) || /^(nahi|नहीं|नाही|not)$/.test(x))) hit = true;
      if (hit && !(tok[i].lo === "man" && false)) { sym.self_harm = true; sev["symptoms.self_harm"] = span(tok, a, b + 1); }
    }
  }
  // "sleeping a lot", "bahut so raha hai": a newborn sleeps most of the day; only "hard to wake", "moves only when
  // touched", "limp" make it lethargy. Ask instead of referring.
  if (type === "newborn" && sym.lethargy === undefined) for (const hit of findAll(tok, P(["sleeping a lot", "sleeps a lot", "sleeping all the time", "sleeps all the time", "sleeping too much", "sleeps too much", "bahut so raha", "bahut so rahi", "bahut sota", "bahut soti", "bahut sote", "sota bahut", "soti bahut", "so raha bahut", "zyada sota", "zyada soti", "zyada so raha", "jyada sota", "jyada so raha", "बहुत सो रहा", "बहुत सो रही", "बहुत सोता", "बहुत सोती", "ज़्यादा सोता", "ज्यादा सोता", "khup zopte", "khup zopto", "khup zopta", "zopun rahte", "zopun rahto", "खूप झोपते", "खूप झोपतो", "खूप झोपतं"]))) {
    if (negated(tok, hit) || wrongSubject(hit)) continue;
    doubt("severity", null, { code: "lethargy", say_en: "Does the baby wake up to feed, or move only when touched?", say_hi: "क्या बच्चा दूध पीने के लिए जागता है, या छूने पर ही हिलता है?", say_mr: "बाळ दूध पिण्यासाठी उठतं का, की हात लावल्यावरच हालचाल करतं?" });
    break;
  }
  // "bleeding bahut hai, no I mean bleeding is normal now", "jhatke aaye, matlab nahi aaye": the sign said again after
  // a correction word is the one meant, whichever was read first
  const CORR_W = (k) => CORRECTION.has(tok[k].lo) || /^(matlab|मतलब|yaani|यानी|mhanje|म्हणजे)$/.test(tok[k].lo) || (tok[k].lo === "mean" && tok[k - 1]?.lo === "i") || (tok[k].lo === "no" && tok[k + 1]?.lo === "i" && tok[k + 2]?.lo === "mean");
  for (const [code, list] of Object.entries(said)) {
    if (list.length < 2) continue;
    const byPos = [...list].sort((x, y) => x.hit.i0 - y.hit.i0);
    for (let q = 1; q < byPos.length; q++) {
      const e1 = byPos[q - 1], e2 = byPos[q];
      if (e1.value === e2.value || e2.hit.i0 < e1.hit.i1) continue;
      let corr = false; for (let k = e1.hit.i1; k < e2.hit.i0; k++) if (CORR_W(k)) corr = true;
      if (corr && sym[code] !== e2.value) { sym[code] = e2.value; sev["symptoms." + code] = span(tok, e2.hit.i0, e2.hit.i1); }
    }
  }
  // "changing pads every hour", "har ghante pad badalna": a pad an hour is heavy bleeding
  if (type === "pnc" && sym.heavy_bleeding === undefined) for (let i = 0; i < tok.length; i++) {
    if (!/^(pad|pads|पैड|पॅड|kapda|कपड़ा)$/.test(tok[i].lo)) continue;
    const [na, nb] = nearOf(tok, i, 5, 5);
    const w = tok.slice(na, nb + 1).map((x) => x.lo);
    const q = w.findIndex((x, k) => (/^(every|each|har|हर|dar|दर)$/.test(x) && /^(hour|ghante|ghanta|घंटे|घंटा|tasala|तासाला|tas|तास)/.test(w[k + 1] || "")) || /^(hourly|ghante-ghante|तासातासाला)$/.test(x) || (/^(ghante|घंटे)$/.test(x) && /^(ghante|घंटे)$/.test(w[k + 1] || "")));
    if (q < 0) continue;
    const hit = { i0: Math.min(i, na + q), i1: Math.max(i, na + q) + 1 };
    if (wrongSubject(hit)) continue;
    sym.heavy_bleeding = !negated(tok, hit); sev["symptoms.heavy_bleeding"] = span(tok, hit.i0, hit.i1);
    break;
  }
  // A high fever is a fever too
  if (sym.high_fever === true && sym.fever === undefined) { sym.fever = true; sev["symptoms.fever"] = sev["symptoms.high_fever"]; }
  // "peela pad gaya hai, haath pair tak": yellow reaching the hands and feet
  if (type === "newborn" && sym.jaundice_palms_soles === undefined && tok.some((x) => /^(पील|पिवळ|peel|yellow|pivl|jaund)/.test(x.lo))) {
    for (let k = 0; k < tok.length; k++) {
      if (/^(haath|hath|हाथ|हात|pair|paon|पैर|पाय|hands?|feet|palms?|soles?|hatheli|हथेली|talve|talwe|talwon|talvon|तलवे|तलवों|तळवे)$/.test(tok[k].lo) && (tok.slice(k + 1, k + 3).some((x) => /^(tak|तक|paryant|पर्यंत|till|until|upto|up)$/.test(x.lo)) || tok.slice(Math.max(0, k - 3), k).some((x) => /^(till|until|upto|up)$/.test(x.lo)))) {
        if (!negated(tok, { i0: k, i1: k + 1 })) { sym.jaundice_palms_soles = true; sev["symptoms.jaundice_palms_soles"] = span(tok, k, k + 1); }
        break;
      }
    }
  }
  // Yellow palms or soles are jaundice too
  if (sym.jaundice_palms_soles === true && sym.jaundice === undefined) { sym.jaundice = true; sev["symptoms.jaundice"] = sev["symptoms.jaundice_palms_soles"]; }
  // A temperature said with "bukhar"/"taap" is a reading. For the mother the fever she said stays
  // (so "bukhar hai, 100 degree" still refers); for the baby the reading decides hot/cold.
  if (rec.temp_c != null && ev.temp_c && type === "newborn") {
    if (sym.hot_to_touch === true && rec.temp_c < 37.5 && !(rec.temp_f != null && rec.temp_f > 99.4)) { delete sym.hot_to_touch; delete sev["symptoms.hot_to_touch"]; }
  }
  if (rec.temp_c != null && ev.temp_c) {
    for (const code of ["hot_to_touch", "cold_to_touch"]) {
      const sp = sev["symptoms." + code];
      const word = sp ? normalise(text.slice(sp.start, sp.end)).toLowerCase() : "";
      const bare = /^(बुखार|ताप|bukhar|bukhaar|taap|tap|fever|temperature)$/.test(word);
      if (sym[code] === true && sp && bare && Math.abs(sp.start - ev.temp_c.start) < 40) { delete sym[code]; delete sev["symptoms." + code]; }
    }
  }
  // Never both hot and cold: a reading decides, else the last one said
  if (sym.hot_to_touch === true && sym.cold_to_touch === true) {
    const t = rec.temp_c;
    const drop = t != null && t < 36.5 ? "hot_to_touch" : t != null && t >= 37.5 ? "cold_to_touch" : sev["symptoms.hot_to_touch"].start < sev["symptoms.cold_to_touch"].start ? "hot_to_touch" : "cold_to_touch";
    delete sym[drop]; delete sev["symptoms." + drop];
  }
  let cleared = null;
  // "no danger signs", "कोई खतरे का लक्षण नहीं", "कोणतंही धोक्याचं लक्षण नाही", "sab normal hai": the danger signs
  // the app asks about are absent, unless one of them was said (present or absent) in this visit
  {
    const MAIN = { newborn: ["convulsions", "chest_indrawing", "jaundice_palms_soles", "lethargy"], anc: ["bleeding", "convulsions", "severe_headache", "blurred_vision"], pnc: ["heavy_bleeding", "convulsions", "blurred_vision", "severe_headache", "foul_discharge"] }[type] || [];
    const DANGER = /^(danger|dangerous|warning|khatra|khatre|khatara|khatare|khatron|खतरा|खतरे|खतरों|ख़तरा|ख़तरे|ख़तरों|धोका|धोक्याचं|धोक्याची|धोक्याचे|धोक्याचा|धोक्याच्या|dhoka|dhokyacha|dhokyache|dhokyachi|dhokyacha)$/;
    const SIGNW = /^(sign|signs|symptom|symptoms|lakshan|lakshana|lakshane|लक्षण|लक्षणे|लक्षणं|लक्षणों)$/;
    const OK_ALL = /^(sab|सब|sagla|sagle|सगळं|सगळे|सगळ|everything|all|baaki|baki|बाकी|baby|bachcha|बच्चा|बाळ|बेबी|normal|नॉर्मल|theek|thik|ठीक|fine|ok|okay|hai|है|aahe|ahe|आहे|is|else|bilkul|बिल्कुल|ekdam|एकदम|ji|जी|haan|हां|हाँ)$/;
    let at = null;
    for (let i = 0; i < tok.length && !at; i++) {
      if (DANGER.test(tok[i].lo)) {
        const [a, b] = clauseOf(tok, i);
        const w = tok.slice(a, b + 1);
        const sign = w.some((x) => SIGNW.test(x.lo)) || tok[i].lo === "danger";
        // "koi khatre ka lakshan nahi", "no danger signs", "danger signs: none", "kuthlahi dhokyacha lakshan nahi"
        // "danger signs not checked", "khatre ke lakshan check nahi kiye", "धोक्याची लक्षणं तपासली नाहीत": not looked at, not absent
        const unchecked = w.some((x, q) => w.slice(Math.max(0, q - 2), q + 3).some((y) => NEG.has(y.lo)) && /^(check|checked|checking|chek|चेक|dekha|dekhe|dekhi|dekh|देखा|देखे|देखी|देख|kiya|kiye|kiyi|किया|किए|किये|jaancha|jaanche|jancha|jaanch|janch|जांच|जाँच|जांचा|जाँचा|जांचे|tapas|तपास|pahile|pahila|पाहिले|पाहिला|पाहिली|looked|seen|assessed|asked|poocha|पूछा|vicharl|विचारल)/.test(x.lo));
        if (sign && !unchecked && w.some((x) => NEG.has(x.lo) || /^(nil|none|koi|कोई|कोणतंही|कोणतेही|कुठलंही|कुठलेही|कुठलाही)$/.test(x.lo)) && w.some((x) => NEG.has(x.lo) || /^(nil|none)$/.test(x.lo)) && !otherAt(i)) at = span(tok, a, b + 1);
      }
      // "sab normal hai", "baaki sab theek hai": a clause that says nothing else
      if (/^(sab|सब|sagla|सगळं|सगळे|everything)$/.test(tok[i].lo)) {
        const [a, b] = clauseOf(tok, i);
        const w = tok.slice(a, b + 1);
        if (w.some((x) => /^(normal|नॉर्मल|theek|thik|ठीक|fine)$/.test(x.lo)) && w.every((x) => OK_ALL.test(x.lo)) && !otherAt(i)) at = span(tok, a, b + 1);
      }
    }
    // Returned beside the record, not in it: the app may fill these as "no" (the labelled sets do not
    // count "sab theek" as a no for each sign, so the reader's own record leaves them unsaid)
    if (at) { const codes = MAIN.filter((code) => sym[code] === undefined); if (codes.length) cleared = { codes, at }; }
  }
  if (Object.keys(sym).length) { rec.symptoms = sym; Object.assign(ev, sev); }
  // Jaundice needs the day of life to decide (day 1 or after day 14 refer)
  if (type === "newborn" && sym.jaundice === true && sym.jaundice_palms_soles !== true && rec.day == null) doubt("day", null, { say_en: "Which day of life is the baby?", say_hi: "बच्चा कितने दिन का है?", say_mr: "बाळ किती दिवसांचं आहे?" });
  // A record never carries another visit type's fields
  for (const k of Object.keys(rec)) if (k !== "type" && k !== "symptoms" && !FIELDS[type].includes(k)) { delete rec[k]; delete ev[k]; }
  // Never silent: a clause that names a body part or complaint but filled nothing is returned in
  // `unread`, so the app can show "Noted: words not understood, tell the nurse".
  const BODY = /^(chot|चोट|maar|मार|marn|मरन|मरने|nuksa|नुकस|jeen|jine|जीन|जगाव|kamzor|कमज़ोर|कमजोर|peel|पील|safed|सफेद|सफ़ेद|andher|अंधेर|thand|ठंड|sardi|सर्दी|zukaam|जुकाम|khansi|खांसी|awaaz|आवाज|doodh|दूध|mirgi|मिर्गी|dawai|दवाई|lips?|honth|होंठ|ओठ|blue|neel|grunt|behosh|बेहोश|unconscious|dhadkan|धड़कन|heartbeat|bolne|बोलने|zubaan|ज़ुबान|badbu|बदबू|saans|sans|साँस|सांस|श्वास|shwas|pet|पेट|पोट|khoon|खून|रक्त|rakt|peshab|पेशाब|लघवी|laghvi|nabhi|naabhi|नाभि|नाभी|नाळ|naal|aankh|आँख|आंख|डोळ|tanka|tanke|टांके|टाके|chhati|छाती|pasli|पसली|sir|सिर|सर|डोक|stan|स्तन|pindli|पिंडली|bukhar|बुखार|ताप|jhatk|झटक|daur|दौर|ulti|उल्टी|dast|दस्त|potty|tatti|chest|breath|breathing|stomach|belly|blood|urine|navel|eye|eyes|head|fits|pain|dard|दर्द|dukh|दुख|sujan|सूज|swelling)/;
  const used = Object.values(ev).filter(Boolean).concat(seen).concat(cleared ? [cleared.at] : []);
  const UNREAD_STOP = KS(["haan", "han", "ji", "जी", "हाँ", "हां", "didi", "दीदी", "tai", "ताई", "ok", "okay", "namaste", "नमस्ते", "नमस्कार", "hello", "accha", "achha", "अच्छा", "theek", "thik", "ठीक", "sab", "सब", "sagla", "सगळं", "barobar", "बरोबर", "normal", "नॉर्मल", "fine", "good", "well",
    "hai", "hain", "है", "हैं", "tha", "thi", "the", "था", "थी", "थे", "ho", "हो", "hua", "hui", "हुआ", "हुई", "raha", "rahi", "rahe", "रहा", "रही", "रहे", "aahe", "ahe", "आहे", "aahet", "आहेत", "hota", "hoti", "होता", "होती", "kar", "kari", "karti", "karta", "कर", "करती", "करता", "gaya", "gayi", "gayi", "गया", "गई", "gai", "aaya", "aayi", "आया", "आई", "aali", "आली", "zala", "jhala", "झाला", "झाली",
    "aaj", "आज", "kal", "कल", "abhi", "अभी", "ab", "अब", "subah", "सुबह", "shaam", "शाम", "raat", "रात", "aata", "आता", "today", "now", "yesterday", "morning", "night",
    "ghar", "घर", "gharी", "visit", "विज़िट", "bhet", "भेट", "check", "checkup", "gayi", "went", "came", "said", "says", "told", "bataya", "बताया", "bola", "boli", "kaha", "कहा", "sangitla", "सांगितलं",
    "the", "a", "an", "is", "are", "was", "were", "has", "have", "of", "in", "on", "at", "to", "for", "with", "and", "or", "but", "she", "he", "her", "his", "it", "this", "that", "there", "baby", "mother", "patient", "woman", "lady",
    "uska", "uski", "uske", "उसका", "उसकी", "उसके", "tichya", "तिच्या", "tyacha", "त्याचा", "iska", "iski", "इसका", "इसकी", "mera", "meri", "मेरा", "मेरी", "main", "मैं", "mi", "मी", "hum", "हम"]);
  const content = (x) => x.lo.length >= 3 && /[a-z\u0900-\u097f]/.test(x.lo) && !UNREAD_STOP.has(x.lo) && !FILLER.has(x.lo) && !JOIN.has(x.lo) && !NEG.has(x.lo) && !POSS.has(x.lo) && !NAME_CUE.has(x.lo) && !BABY_WORDS.has(x.lo) && !isLexicon(x.lo) && !(rec.name && nameCase(x.t) === rec.name) && readNumber([x], 0) == null && !MOTHERW.test(x.lo);
  const unread = [];
  for (let i = 0; i < tok.length;) {
    const [a, b] = clauseOf(tok, i);
    const ws = tok.slice(a, b + 1);
    const cs = tok[a].start, ce = tok[b].end;
    const filled = used.some((e) => e.start < ce && cs < e.end);
    const someoneElse = otherAt(a);
    if (!filled && !someoneElse && !doubts.some((d) => d.field === "severity") && (ws.some((x) => BODY.test(x.lo)) || ws.some(content))) unread.push({ text: raw.slice(cs, ce), start: cs, end: ce });
    i = b + 1;
    while (i < tok.length && (BREAK.has(tok[i].t) || JOIN.has(tok[i].lo))) i++;
  }
  // The date of the delivery, as said: "5 तारखेला झाली", "paanch tarikh ko hui", "delivered on the 5th". The reader does no
  // calendar maths; birthDate = { day: N } (the day of the month) is returned beside the record for the app to use.
  let birthDate = null;
  if (type === "newborn" || type === "pnc") for (let k = 0; k < tok.length && !birthDate; k++) {
    // ... and "born on 5th December", "5 December ko hui": a day number before a month's name
    const MONTH_NAME = /^(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|जनवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर|डिसेंबर|नोव्हेंबर|ऑक्टोबर)$/;
    if (!/^(तारखेला|तारखेस|तारीख|तारखेत|तारखेचा|तारखेची|तारखेला\.|tarikh|tareekh|tarik|tarkhela|tarakhela|tarikhela|date)$/.test(tok[k].lo) && !(/^(th|st|nd|rd)$/.test(tok[k].lo) && (tok[k - 2]?.lo === "the" || MONTH_NAME.test(tok[k + 1]?.lo || ""))) && !(MONTH_NAME.test(tok[k].lo) && nums.some((x) => x.i1 === k))) continue;
    const n = nums.find((x) => x.i1 === k) || (tok[k].lo === "date" ? nums.find((x) => x.i0 === k + 1) : null);
    if (!n || !Number.isInteger(n.value) || n.value < 1 || n.value > 31) continue;
    const near = tok.slice(Math.max(0, k - 6), k + 6).map((x) => x.lo);
    if (near.some((x) => /^(डिलिव्हरी|डिलीवरी|डिलिवरी|delivery|deliveri|delivered|प्रसूत|बाळंत|prasav|प्रसव|जन्म|janam|born|birth|झाली|झाला|हुई|हुआ|hui|hua|jhali|zali|paida|पैदा)/.test(x))) birthDate = { day: n.value };
  }
  // The other patient's words: the mother's in a newborn visit, the baby's in a pregnancy or after-birth visit.
  // They stay out of the record (as before) and are returned so the app can read them as that patient's visit:
  // others = [{ who: "mother" | "baby", text, start, end }] (start/end: offsets into the text). Other relatives are not listed.
  const others = [];
  {
    const whoAt = (a, b) => {
      let res = null;
      whoAt.at = a;
      for (let k = a; k <= b; k++) {
        const lo = tok[k].lo, next = tok[k + 1]?.lo;
        // "maa keh rahi hai ...": what she says is about her only in the first person ("mar jaana chahti hoon"),
        // else it is the baby's ("maa kehti hai raat ko jhatke aaye the")
        if (SPEECH.test(next || "") || ["ne", "ने", "said", "says", "told", "bataya", "बताया", "सांगितलं", "म्हणाली"].includes(next)) {
          if (MOTHERW.test(lo) && tok.slice(k + 1, b + 1).some((x) => FIRST_PERSON.test(x.lo))) { res = "mother"; whoAt.at = k; }
          continue;
        }
        if (isPatientName(k) && (EXP_W.has(next) || nameToHer(k))) { res = type === "newborn" ? "mother" : "self"; whoAt.at = k; continue; }
        // "सुनीता का बच्चा ... सुनीता बेहोश हो गई थी": the named woman said again with a sign of her own
        // (only a second mention, with the sign right after it, no punctuation between)
        if (type === "newborn" && isPatientName(k) && !POSS_W.has(next) && !BREAK.has(tok[k + 1]?.t || ".") && tok.slice(0, k).some((x, q) => isPatientName(q)) && phraseHits(tok).some((h) => h.i0 === k + 1 || (h.i0 === k + 2 && !BREAK.has(tok[k + 1].t)))) { res = "mother"; whoAt.at = k; continue; }
        const person = RELATIVE.test(lo) || (lo === "law" && tok[k - 1]?.lo === "in") || neighbourAt(k) ? "relative" : MOTHERW.test(lo) ? "mother" : BABYP.test(lo) ? "baby" : null;
        if (!person) continue;
        // "maa ki tabiyat kharab hai", "मां का बीपी 160 बाय 110", "आईचं बीपी": the mother's own (her milk is the baby's feeding)
        if (person === "mother" && (POSS_W.has(next) || /(चं|चे|ची|चा|च्या)$/.test(lo)) && !RELATIVE.test(tok[k + 2]?.lo || "") && !BABYP.test(tok[k + 2]?.lo || "") && !/^(doodh|dudh|दूध|milk)/.test((POSS_W.has(next) ? tok[k + 2] : tok[k + 1])?.lo || "")) { res = "mother"; whoAt.at = k; continue; }
        // "baby ki maa ko": the possessor is not the one who has it
        if (POSS_W.has(next) && (RELATIVE.test(tok[k + 2]?.lo || "") || MOTHERW.test(tok[k + 2]?.lo || "") || BABYP.test(tok[k + 2]?.lo || ""))) continue;
        const exp = EXP_W.has(next) || (/(ला|ना)$/.test(lo) && lo.length > 3);
        const subject = exp || (k === a && !POSS_W.has(next)); // "maa behosh ho gayi", "mom is bleeding"
        if (!subject) continue;
        // "badi beti ko", "uske chhote bachche ko": another child
        if (person === "baby" && (SIBLING.test(tok[k - 1]?.lo || "") || ownedByOther(k) || /^(uske|uski|uska|unke|unki|chhote|chhoti|chhota|छोटे|छोटी|छोटा|उसके|उसकी|उसका)$/.test(tok[k - 1]?.lo || ""))) { res = "relative"; whoAt.at = k; continue; }
        if (person === "baby" && type === "anc" && (!exp || /^(is|has|had)$/.test(next || ""))) continue; // the baby in the womb ("the baby is kicking")
        res = person; whoAt.at = k;
      }
      return res;
    };
    const otherWho = type === "newborn" ? "mother" : "baby";
    let a = 0, prevWho = null, prevJoined = false, last = null;
    while (a < tok.length) {
      if (BREAK.has(tok[a].t) || JOIN.has(tok[a].lo)) { if (SENT_END.has(tok[a].t)) prevJoined = false; a++; continue; }
      let [ca, cb] = clauseOf(tok, a);
      ca = Math.max(ca, a); // a clause cut short below goes on from where it was cut
      let who = whoAt(ca, cb), from = who == null ? ca : whoAt.at;
      // "Sunita ko bahut khoon aa raha hai, behosh si ho rahi hai" (a clause naming no one goes on with the last person;
      // "maa ka temperature 38.5 hai, baby ka 37": the baby named, so not the mother's)
      if (who == null && prevJoined && !tok.slice(ca, cb + 1).some((x, q) => BABYP.test(x.lo) || MOTHERW.test(x.lo) || RELATIVE.test(x.lo) || isPatientName(ca + q))) who = prevWho;
      // with no punctuation, the other patient's words end where another person is named
      // ("बाळाला थोडा ताप आहे आईच्या स्तनाला सूज आहे": the breast is the mother's again)
      if (who === otherWho) for (let z = from + 1; z <= cb; z++) {
        const lz = tok[z].lo;
        const other = who === "mother" ? (BABYP.test(lz) || RELATIVE.test(lz)) : (MOTHERW.test(lz) || RELATIVE.test(lz) || isPatientName(z) || /^(आईच्या|आईचे|आईची|आईचं|आईला)$/.test(lz));
        if (other && z > from + 1) { cb = z - 1; break; }
      }
      if (who === otherWho) {
        if (last && last.cb < ca && tok.slice(last.cb + 1, ca).every((x) => (BREAK.has(x.t) && !SENT_END.has(x.t)) || JOIN.has(x.lo)) && last.who === who) { last.cb = cb; last.end = tok[cb].end; }
        else { last = { who, ca: from, cb, start: tok[from].start, end: tok[cb].end }; others.push(last); }
      }
      prevWho = who; prevJoined = true;
      a = cb + 1;
    }
    // A newborn does not "bleed a lot after delivery": "सविता डिलिव्हरी होऊन पाच दिवस झाले खूप रक्त जातंय" in a newborn
    // visit is the mother's bleeding. The clause goes to `others` (the baby's day stays in the record).
    if (type === "newborn" && tok.some((x) => /^(डिलिव्हरी|डिलीवरी|डिलिवरी|डिलेवरी|delivery|deliveri|प्रसूत|प्रसुत|बाळंत|prasav|प्रसव|jachgi|जचगी|baalant|balant)/.test(x.lo))) {
      const heavy = findAll(tok, SYMPTOMS.pnc.heavy_bleeding).concat(findAll(tok, P(["रक्तस्राव", "रक्तस्त्राव", "raktasrav", "raktsrav", "bleeding", "ब्लीडिंग", "खून जा", "khoon ja", "रक्त जा", "rakt ja"])));
      for (const h of heavy.sort((x, y) => x.i0 - y.i0)) {
        if (negated(tok, h) || others.some((o) => o.start <= tok[h.i0].start && tok[h.i1 - 1].end <= o.end)) continue;
        if (tok.slice(Math.max(0, h.i0 - 4), h.i1 + 2).some((x) => BABYP.test(x.lo) || /^(naal|nal|नाळ|नाल|nabhi|naabhi|नाभि|नाभी|cord|बेंब|bemb|stool|potty|पॉटी|शी|dast|दस्त|tatti|टट्टी|mal|मल)/.test(x.lo))) continue; // the baby's cord or stool
        const [ca, cb] = clauseOf(tok, h.i0);
        others.push({ who: "mother", ca, cb, start: tok[ca].start, end: tok[cb].end, keepRecord: true });
        break;
      }
    }
    for (const o of others) { o.text = raw.slice(o.start, o.end); delete o.ca; delete o.cb; }
    // what was said about the other patient never stays in this one's record ("maa ki tabiyat kharab hai behosh jaisi",
    // "सुनीता बेहोश हो गई थी" in a newborn visit is not the baby's lethargy)
    for (const o of others) {
      if (o.keepRecord) continue;
      for (const k of Object.keys(ev)) {
        const e = ev[k]; if (!e || e.start < o.start || e.end > o.end) continue;
        if (k === "symptoms.self_harm") continue; // "baby ko nuksan pahuncha degi": the mother's thought, about the baby
        if (k.startsWith("symptoms.")) { if (rec.symptoms) delete rec.symptoms[k.slice(9)]; delete ev[k]; }
        else if (/^(bp_sys|bp_dia|bp_source|bp_date|temp_c|temp_f|hb|hb_source|hb_date|pulse)$/.test(k)) { delete rec[k]; delete ev[k]; }
      }
    }
    if (rec.symptoms && !Object.keys(rec.symptoms).length) delete rec.symptoms;
  }
  return { type, record: rec, evidence: ev, tokens: tok.length, nameScore, doubts, unread, past, cleared, others: others.map(({ who, text, start, end }) => ({ who, text, start, end })), birthDate };
}

function specificity(code) {
  const order = { unconscious: 4, epigastric_pain: 5, self_harm: 5, diarrhoea: 5, high_fever: 4, labour_pain: 3, wound_infection: 4, calf_pain: 4, abdominal_distension: 4, difficulty_breathing: 4, low_mood: 2, severe_headache: 4, jaundice_palms_soles: 5, swelling_face_hands: 5, swelling_feet: 5, heavy_bleeding: 4, chest_indrawing: 4, blood_stool: 4, cord_pus: 4, eye_discharge: 4, abnormal_speech: 4, burning_urine: 4, weak_cry: 4, breast_problem: 4, leaking_fluid: 3, lethargy: 3, cold_to_touch: 3, abdominal_pain: 3, dizziness: 3, blurred_vision: 3 };
  return order[code] || 1;
}
const overlaps = (a, b) => a && b && a.start < b.end && b.start < a.end;

/** Merge a new utterance into the visit so far. Later values replace earlier ones. */
export function merge(prev, next) {
  if (!prev) return next;
  const record = { ...prev.record, ...next.record, type: next.record.type || prev.record.type };
  // a value the new sentence said for the past ("pehle theek peeta tha") never replaces a present one
  const keep = { feeding: ["feeding"], pads: ["pads"], temp_c: ["temp_c", "temp_f"], bp: ["bp_sys", "bp_dia", "bp_source", "bp_date"], hb: ["hb", "hb_source", "hb_date"] };
  for (const [k, fields] of Object.entries(keep)) if (next.past?.[k] && prev.record[fields[0]] != null && !prev.past?.[k]) for (const f of fields) { if (prev.record[f] != null) record[f] = prev.record[f]; else delete record[f]; }

  // a new reading with no source of its own, said after an earlier one ("pehle 150/100 tha" then "bp 120 by 80"), is today's
  for (const [k, f] of [["bp", "bp_sys"], ["hb", "hb"]]) if (next.record[f] != null && next.record[k + "_source"] == null && !next.past?.[k] && prev.record[k + "_source"] === "earlier") { record[k + "_source"] = "today"; delete record[k + "_date"]; }
  if (prev.record.symptoms || next.record.symptoms) record.symptoms = { ...(prev.record.symptoms || {}), ...(next.record.symptoms || {}) };
  return { type: record.type, record, evidence: { ...prev.evidence, ...next.evidence }, doubts: next.doubts || [], unread: next.unread || [], past: { ...(prev.past || {}), ...(next.past || {}) }, cleared: next.cleared || prev.cleared || null, others: [...(prev.others || []), ...(next.others || [])], birthDate: next.birthDate || prev.birthDate || null };
}
