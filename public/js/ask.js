// The nurse asks the board out loud. A spoken question becomes one of a few
// answers, read from the same register the board shows. No model: fixed words.
import { normalise, romanize } from "./understand.js";

const has = (q, re) => re.test(q);
const SEEN = /dekh liya|dekh li\b|dekh lia|dekha hai|देख लिया|देख ली|देखा है|देख लिए|seen|mark (it |her |him )?as seen|पाहिलं|पाहिले|पाहिला|pahila|pahile|baghitla|baghitle|बघितलं|बघितले|बघितला/;
// what happened after a referral, said by the ASHA or the nurse: "Sunita PHC pahunchi", "gaye nahi"
const NEG = "(?:nahi|nahin|नहीं|नही|नाही)";
const WENT = "(?:gaye|gayi|gaya|gai|गए|गई|गया|गेले|गेली|gele|geli|pahunch\\S*|pahuch\\S*|पहुंच\\S*|पहुँच\\S*|पोहोच\\S*|pohoch\\S*)";
const OUTCOMES = [
  ["refused", new RegExp(`${WENT} ${NEG}|${NEG} ${WENT}|mana kar|मना कर|refus|नकार|nakar|did not go|didn't go`)],
  ["not_reachable", /not reachable|sampark nahi|संपर्क नहीं|संपर्क नाही|phone nahi lag|फोन नहीं लग|फ़ोन नहीं लग|mil nahi rahe|मिल नहीं रहे|सापडत नाही|sapdat nahi|could not reach|couldn't reach/],
  ["admitted", /admit|bharti|bhartee|भर्ती|दाखल|dakhal/],
  ["reached", new RegExp(`${WENT}|reached|gaye the|गए थे|गई थी|गेले होते`)],
];
const outcomeOf = (r) => (r.outcome ? (typeof r.outcome === "string" ? r.outcome : r.outcome.outcome) : null);
export const OUTCOME_LABEL = { reached: "reached the hospital", admitted: "admitted", refused: "did not go", not_reachable: "could not be reached" };
// said of her (respectful in Hindi) or of the baby: [hi her, mr her, hi baby, mr baby]
const OUTCOME_SAY = {
  reached: ["अस्पताल पहुँच गईं", "दवाखान्यात पोहोचली", "अस्पताल पहुँच गया", "दवाखान्यात पोहोचलं"],
  admitted: ["भर्ती हो गईं", "दाखल झाली", "भर्ती हो गया", "दाखल झालं"],
  refused: ["अस्पताल नहीं गईं", "दवाखान्यात गेली नाही", "अस्पताल नहीं ले जाया गया", "दवाखान्यात नेलं नाही"],
  not_reachable: ["संपर्क नहीं हो पाया", "संपर्क झाला नाही", "संपर्क नहीं हो पाया", "संपर्क झाला नाही"],
};
const PAST = /(^|\s)(kal|kalka|yesterday|last week|hafte|week|pichhle|pichle|कल|पिछले|हफ्ते|काल|आठवड्या)(\s|$|\?)/;
const INTENTS = [
  ["undo", /^(wapas|vapas|वापस|undo|परत|parat)(\s|$)/],
  ["seen", SEEN],
  ["referrals", /refer|referral|रेफर|रेफ़र|रेफरल|bheja|भेजा|भेजना|पाठव|paathav|hospital|अस्पताल|दवाखान/],
  ["risk", /risk|khatr|खतर|ख़तर|धोक|dhok|danger|serious|गंभीर|gambhir|watch|dhyan|ध्यान|लक्ष|laksh/],
  ["due", /due|baaki|baki|बाकी|बाक़ी|jaana|jana|जाना|जायचं|ghar|घर|visit|विज़िट|विजिट|भेट|bhet|today'?s? visits|kahan|कहाँ|कहां|कुठे|kuthe/],
];
const FIELD_Q = [
  ["bp", /\bbp\b|बीपी|blood pressure|दबाव|pressure/],
  ["weight", /vajan|wajan|vazan|वज़न|वजन|weight/],
  ["temp", /bukhar|बुखार|\btaap\b|ताप|तापमान|taapmaan|tapman|temperature|\btemp\b|fever/],
  ["hb", /\bhb\b|हीमोग्लोबिन|हिमोग्लोबिन|haemoglobin|hemoglobin|khoon ki/],
];

function plain(s) { return normalise(String(s || "")).toLowerCase(); }

function whoEn(p) { return p.kind === "baby" ? `${p.name}'s baby` : p.name; }
function whoHi(p) { return p.kind === "baby" ? `${p.name} का बच्चा` : p.name; }
function whoHiObl(p) { return p.kind === "baby" ? `${p.name} के बच्चे` : p.name; }
/** Marathi "whose": "Sunita च्या बाळाचा", "Laxmi चा" (the name stays as written, the ending after a space). */
function whoMrGen(p) { return p.kind === "baby" ? `${p.name} च्या बाळाचा` : `${p.name} चा`; }
function whoMr(p) { return p.kind === "baby" ? `${p.name} चं बाळ` : p.name; }
const refWho = (r, f) => f({ kind: r.type === "newborn" ? "baby" : "x", name: r.name });
/** The board's short status line for a person. */
export const statusEn = (p) => p.kind === "baby" ? `day ${p.dayOfLife ?? "?"}${p.atRisk ? ", at-risk baby (9-visit schedule)" : ""}` : p.kind === "pregnant" ? `${p.weeks ?? "?"} weeks pregnant` : `day ${p.dayAfter ?? "?"} after birth`;
const list = (xs, sep = ", ") => xs.join(sep);
// "A, B और C" / "A, B आणि C": a spoken list ends with "and"
const andList = (xs, and) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${and} ${xs[xs.length - 1]}`);

/** One definition, used by the board's tile and by the spoken answer: whose last visit found a sign to refer or watch. */
export const toWatch = (people) => (people || []).filter((p) => p.last && (p.last.refer || p.last.watch));
// "8 लोगों पर ध्यान रखना है। रेफर किए गए: A, B और C। नज़र रखनी है: D और E।" (one person: one sentence)
function riskSay(risk, who, and, [head, refH, watchH, end, one]) {
  if (risk.length === 1) return one(risk[0]);
  const ref = risk.filter((p) => p.last.refer).map(who), watch = risk.filter((p) => !p.last.refer).map(who);
  return [head(risk.length), ref.length ? `${refH} ${andList(ref, and)}${end}` : "", watch.length ? `${watchH} ${andList(watch, and)}${end}` : ""].filter(Boolean).join(" ");
}

// short reasons, said in Hindi and Marathi
const WHY = {
  anc_imminent_eclampsia: ["बहुत ज़्यादा बीपी", "खूप जास्त बीपी"], anc_preeclampsia: ["बीपी और एल्ब्यूमिन", "बीपी आणि अल्ब्युमिन"], anc_hypertension: ["बीपी ज़्यादा", "बीपी जास्त"],
  anc_headache_vision: ["तेज़ सिरदर्द या धुंधला दिखना", "खूप डोकेदुखी किंवा अंधुक दिसणे"], anc_vision_danger: ["आँखों के सामने अंधेरा और बीपी", "डोळ्यांसमोर अंधारी आणि बीपी"], pnc_vision_danger: ["आँखों के सामने अंधेरा और बीपी", "डोळ्यांसमोर अंधारी आणि बीपी"], anc_breathless_rest: ["आराम में भी साँस फूलना", "आराम करतानाही धाप लागणे"], nb_cord_bleeding: ["नाल से खून", "नाळेतून रक्त"], anc_calf_pain: ["पिंडली में दर्द या सूजन", "पोटरीत दुखणे किंवा सूज"], anc_low_bp: ["बीपी बहुत कम", "बीपी खूप कमी"], pnc_low_bp: ["बीपी बहुत कम", "बीपी खूप कमी"], anc_anaemia_near_term: ["डिलीवरी पास है और खून की कमी", "प्रसूती जवळ आणि रक्ताची कमतरता"], anc_severe_anaemia: ["खून की बहुत कमी", "रक्ताची खूप कमतरता"], anc_moderate_anaemia: ["खून की कमी", "रक्ताची कमतरता"],
  anc_mild_anaemia: ["खून की थोड़ी कमी", "रक्ताची थोडी कमतरता"], anc_bleeding: ["खून जाना", "रक्तस्राव"], anc_leaking: ["पानी जाना", "पाणी जाणे"], anc_convulsions: ["झटके", "झटके"],
  anc_fever: ["बुखार", "ताप"], anc_fetal_movement: ["पेट में बच्चे का कम हिलना", "पोटातल्या बाळाची हालचाल कमी"], anc_swelling: ["चेहरे या हाथ पर सूजन", "चेहऱ्यावर किंवा हातावर सूज"], anc_breathless: ["साँस फूलना", "धाप लागणे"],
  anc_abdominal_pain: ["तेज़ पेट दर्द", "खूप पोटदुखी"], pnc_heavy_bleeding: ["बहुत खून जाना", "जास्त रक्तस्राव"], pnc_high_fever: ["तेज़ बुखार", "जास्त ताप"], pnc_infection: ["इन्फ़ेक्शन", "संसर्ग"],
  pnc_fever: ["बुखार", "ताप"], pnc_convulsions: ["झटके", "झटके"], pnc_neuro: ["धुंधला दिखना या अजीब बोलना", "अंधुक दिसणे किंवा विचित्र बोलणे"], pnc_breathless: ["साँस की तकलीफ़", "श्वासाचा त्रास"],
  pnc_hypertension: ["बीपी ज़्यादा", "बीपी जास्त"], pnc_severe_anaemia: ["खून की बहुत कमी", "रक्ताची खूप कमतरता"], pnc_headache: ["तेज़ सिरदर्द", "खूप डोकेदुखी"],
  nb_not_feeding: ["दूध न पीना", "दूध न पिणे"], nb_poor_feeding: ["दूध कम पीना", "दूध कमी पिणे"], nb_convulsions: ["झटके", "झटके"], nb_fast_breathing: ["तेज़ साँस", "जलद श्वास"],
  nb_chest_indrawing: ["पसली चलना", "छाती आत ओढली जाणे"], nb_lethargy: ["छूने पर ही हिलना", "हात लावल्यावरच हालचाल"], nb_fever: ["बुखार", "ताप"], nb_hypothermia: ["शरीर बहुत ठंडा", "अंग खूप थंड"],
  nb_jaundice_palms: ["हथेली या तलवे पीले", "तळहात किंवा तळपाय पिवळे"], nb_jaundice_early: ["पहले दिन पीलिया", "पहिल्या दिवशी कावीळ"], nb_blood_stool: ["पॉटी में खून", "शीमध्ये रक्त"],
  nb_very_low_weight: ["वज़न बहुत कम", "वजन खूप कमी"], nb_low_weight: ["वज़न कम", "वजन कमी"], nb_cord_infection: ["नाल में इन्फ़ेक्शन", "नाळेला संसर्ग"], nb_skin_pustules: ["मवाद वाली फुंसियाँ", "पू भरलेले फोड"],
  nb_difficulty_breathing: ["साँस लेने में तकलीफ़", "श्वास घ्यायला त्रास"],
  // Dec 12: every rule has a short Hindi and Marathi reason, so a spoken alert never switches to English mid-sentence
  anc_severe_hypertension: ["बीपी बहुत ज़्यादा", "बीपी खूप जास्त"], anc_anaemia_breathless: ["पीलापन और साँस फूलना", "फिकटपणा आणि धाप"], anc_pallor: ["पीलापन", "फिकटपणा"],
  anc_high_fever: ["तेज़ बुखार", "जास्त ताप"], anc_low_fever: ["हल्का बुखार", "थोडा ताप"], anc_jaundice: ["पीलिया", "कावीळ"], anc_pulse: ["नब्ज़ बहुत तेज़ या धीमी", "नाडी खूप जलद किंवा मंद"],
  anc_burning_urine: ["पेशाब में जलन", "लघवीला जळजळ"], anc_discharge: ["बदबूदार पानी", "घाण वासाचा स्राव"], anc_labour_prolonged: ["बारह घंटे से ज़्यादा प्रसव पीड़ा", "बारा तासांपेक्षा जास्त कळा"],
  anc_preterm_labour: ["समय से पहले प्रसव पीड़ा", "वेळेआधी कळा"], anc_labour: ["प्रसव पीड़ा शुरू", "कळा सुरू"], anc_malpresentation: ["पेट में बच्चा उल्टा", "पोटातलं बाळ उलटं"],
  anc_multiple_pregnancy: ["जुड़वा बच्चे", "जुळी बाळं"], anc_vomiting: ["उल्टी", "उलट्या"], anc_dizziness: ["चक्कर या कमज़ोरी", "चक्कर किंवा अशक्तपणा"],
  anc_self_harm: ["मन की तकलीफ़", "मनाचा त्रास"], anc_high_risk: ["ज़्यादा जोखिम वाली गर्भावस्था", "जास्त जोखमीचं गरोदरपण"],
  pnc_severe_hypertension: ["बीपी बहुत ज़्यादा", "बीपी खूप जास्त"], pnc_low_hb: ["खून की कमी", "रक्ताची कमतरता"], pnc_anaemia_signs: ["खून की कमी के लक्षण", "रक्ताच्या कमतरतेची लक्षणं"],
  pnc_moderate_anaemia: ["खून की कमी", "रक्ताची कमतरता"], pnc_mild_anaemia: ["खून की थोड़ी कमी", "रक्ताची थोडी कमतरता"], pnc_uti: ["पेशाब में इन्फ़ेक्शन", "लघवीचा संसर्ग"],
  pnc_sepsis: ["बच्चेदानी में इन्फ़ेक्शन", "गर्भाशयात संसर्ग"], pnc_low_fever: ["हल्का बुखार", "थोडा ताप"], pnc_abdominal_pain: ["पेट दर्द", "पोटदुखी"],
  pnc_swelling: ["चेहरे या हाथ पर सूजन", "चेहऱ्यावर किंवा हातावर सूज"], pnc_jaundice: ["पीलिया", "कावीळ"], pnc_incontinence: ["पेशाब या मल न रोक पाना", "लघवी किंवा शौच आवरता न येणे"],
  pnc_wound_infection: ["टाँकों में इन्फ़ेक्शन", "टाक्यांना संसर्ग"], pnc_calf_pain: ["पिंडली में दर्द या सूजन", "पोटरीत दुखणे किंवा सूज"], pnc_low_mood: ["मन उदास", "मन उदास"],
  pnc_self_harm: ["मन की तकलीफ़", "मनाचा त्रास"], pnc_breast: ["स्तन में तकलीफ़", "स्तनाचा त्रास"],
  nb_cyanosis: ["होंठ या जीभ नीली", "ओठ किंवा जीभ निळी"], nb_cool: ["बच्चा थोड़ा ठंडा", "बाळ थोडं थंड"], nb_jaundice_late: ["दो हफ़्ते बाद भी पीलिया", "दोन आठवड्यांनंतरही कावीळ"],
  nb_very_low_weight_gaining: ["वज़न बहुत कम, पर बढ़ रहा है", "वजन खूप कमी, पण वाढतंय"], nb_weight_loss: ["वज़न बहुत घटा", "वजन खूप कमी झालं"], nb_not_regained: ["जन्म का वज़न वापस नहीं आया", "जन्माचं वजन परत आलं नाही"],
  nb_at_risk_birth_weight: ["जन्म का वज़न कम", "जन्माचं वजन कमी"], nb_preterm: ["समय से पहले जन्म", "वेळेआधी जन्म"], nb_abdominal_distension: ["पेट फूला हुआ", "पोट फुगलेलं"],
  nb_eye_discharge: ["आँख से पानी या मवाद", "डोळ्यांतून पाणी किंवा पू"], nb_sepsis_signs: ["इन्फ़ेक्शन के लक्षण", "संसर्गाची लक्षणं"], nb_weak_cry: ["कमज़ोर रोना", "क्षीण रडणे"],
  nb_vomiting: ["उल्टी", "उलट्या"], nb_diarrhoea: ["दस्त", "जुलाब"],
  anc_unconscious: ["बेहोशी", "बेशुद्धी"], pnc_unconscious: ["बेहोशी", "बेशुद्धी"],
};
/** A flag's reason in a language; English falls back to the rule's own title. */
/** The one big line a refer alert leads with, from the rule's own urgent field (never from its wording). */
const BIG = {
  newborn: ["Take the baby to the newborn care unit today.", "Take the baby to the newborn unit (SNCU) now. Call 108."],
  anc: ["Take her to the hospital today.", "Take her to the hospital now. Call 108."],
  pnc: ["Take her to the hospital today.", "Take her to the hospital now. Call 108."],
};
export const bigLine = (refer, type) => (BIG[type] || BIG.anc)[(refer || []).some((f) => f.severity !== "watch" && f.urgent === true) ? 1 : 0];
export const isUrgentRef = (r) => r.urgent === true || (r.flags || []).some((f) => f.urgent === true);

export function reason(f, lang = "en") {
  if (!f) return lang === "hi" ? "ख़तरे का लक्षण" : lang === "mr" ? "धोक्याचं लक्षण" : "danger sign";
  if (lang === "en") return lowerFirst(f.title || "danger sign");
  const w = WHY[f.code] || (f.title_hi || f.title_mr ? [f.title_hi, f.title_mr] : null);
  return (w && w[lang === "hi" ? 0 : 1]) || lowerFirst(f.title || "");
}
// "Very low BP" -> "very low BP" (never "bp"); "HIV ..." stays
function lowerFirst(t) { return /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t; }

const key = (s) => String(s || "").toLowerCase().replace(/aa/g, "a").replace(/ee/g, "i").replace(/oo/g, "u").replace(/w/g, "v").replace(/(.)\1/g, "$1");
// Marathi joins endings to names (Sunitacha, Sunitala): a short ending still counts
const nameIn = (words, name) => { const k = key(name); return k.length > 2 && words.some((w) => w === k || (w.startsWith(k) && w.length - k.length <= 4)); };
const wordsOf = (question) => (" " + romanize(plain(question)).toLowerCase().replace(/[^a-z ]/g, " ") + " ").split(/\s+/).filter(Boolean).map(key);
/** Which person, if any, the question names. Works on Devanagari or Roman speech. */
export function findPerson(question, people) {
  const words = wordsOf(question);
  const q = plain(question);
  const named = (people || []).filter((p) => nameIn(words, p.name));
  if (named.length < 2) return named[0] || null;
  // "Sunita ka baby" vs Sunita herself
  const baby = /baby|bachch|bacha|बच्च|बाळ|bal\b|baal/.test(q);
  return named.find((p) => (p.kind === "baby") === baby) || named[0];
}

// words that are never a person's name (question words, particles, the board's own vocabulary, greetings)
const NOT_NAME = new Set(("ka ki ke ko ne se me mein par pe aur ya kya kitna kitni kitne tha thi the hai hain ho hua hui hue kaisa kaisi kaise kab kahan kaun kon kis kiska kiski kiske aaj kal abhi " +
  "cha chi che chya la kiti hota hoti hote kasa kashi kase kay aahe ahe aani ani konacha konachi kuthe " +
  "what whats was were is are the a an of her his its how about tell me show give who whose when where which why did does do and or for with today last visit visits " +
  "bp hb weight vajan wajan vazan temp temperature taap tapman bukhar fever pressure blood sugar " +
  "baby bachcha bacha bachche bachhe baal bal mother maa aai pregnant garbhvati " +
  "mark seen dekh dekha dekhi liya lia li pahila pahile pahili baghitla baghitle phc chc sncu hospital clinic davakhana " +
  "pahunchi pahuncha pahunche pahuchi pahucha pohochli pohochla pohochle gayi gaye gaya gai gele geli bharti admit admitted reached refused mana phone lag raha rahe mil sampark " +
  "hello hi hey namaste namaskar ok okay haan han ha nahi nahin na theek thik achha accha thanks thank shukriya dhanyavad test help madad sorry please").split(" "));
const POSS = /^(ka|ki|ke|cha|chi|che|chya|s)$/;
const nameCase = (w) => w[0].toUpperCase() + w.slice(1);
/**
 * The name a question asks about when nobody on the board has it: "Priyanka ka BP?", "Priyankacha BP?",
 * "What was Priyanka's BP?", "Priyanka?". Returns the name in Roman letters, or null.
 */
export function askedName(question, { first = false } = {}) {
  const raw = String(question || "");
  const words = romanize(plain(raw)).toLowerCase().replace(/[^a-z' ]/g, " ").replace(/'/g, " ").split(/\s+/).filter(Boolean);
  const ok = (w) => w && /^[a-z]{3,20}$/.test(w) && !NOT_NAME.has(w);
  // "Priyanka dekh liya", "Priyanka PHC pahunchi": the caller knows a name leads the sentence
  if (first && ok(words[0])) return nameCase(words[0]);
  // "X ka / X ki / X's / X cha"
  for (let i = 0; i + 1 < words.length; i++) if (POSS.test(words[i + 1]) && ok(words[i])) return nameCase(words[i]);
  // Marathi joins the ending: "Priyankacha", "Priyankachi"
  for (const w of words) { const m = w.match(/^([a-z]{3,})(cha|chi|che|chya)$/); if (m && ok(m[1]) && ok(w)) return nameCase(m[1]); }
  // a capitalised word in typed or dictated English: "How is Priyanka?"
  const caps = (raw.match(/\b[A-Z][a-z]{2,}\b/g) || []).map((w) => w.toLowerCase()).filter(ok);
  if (caps.length === 1) return nameCase(caps[0]);
  // just a name: "Priyanka?"
  const left = words.filter((w) => !NOT_NAME.has(w));
  if (words.length <= 3 && left.length === 1 && ok(left[0])) return nameCase(left[0]);
  return null;
}
const nobody = (n, intent = "nobody") => ({ intent, name: n, en: `No one named ${n} on the board.`, hi: `बोर्ड पर ${n} नाम का कोई नहीं है।`, mr: `बोर्डवर ${n} नावाचं कोणी नाही.` });

/** A person's referrals, newest first (by id when the board has one, else by name and who it was for). */
function refsOf(p, refs) {
  const baby = p.kind === "baby";
  return refs.filter((r) => r.personId != null ? r.personId === p.id : key(r.name) === key(p.name) && (r.forWho ? r.forWho === "baby" : r.type === "newborn") === baby)
    .sort((a, b) => (b.at || 0) - (a.at || 0));
}

/** The last visit's values, if the board knows them (p.last.record). */
function values(p, want) {
  const r = p.last?.record;
  if (!r) return null;
  const en = [], hi = [], mr = [];
  const add = (k, e, h, m) => { if (!want || want === k) { en.push(e); hi.push(h); mr.push(m); } };
  if (r.bp_sys != null) add("bp", `BP ${r.bp_sys}/${r.bp_dia ?? "?"}`, r.bp_dia != null ? `बीपी ${r.bp_sys} बटा ${r.bp_dia}` : `ऊपर वाला बीपी ${r.bp_sys}`, r.bp_dia != null ? `बीपी ${r.bp_sys} बाय ${r.bp_dia}` : `वरचा बीपी ${r.bp_sys}`);
  if (r.weight_g != null) add("weight", `weight ${r.weight_g} g`, `वज़न ${r.weight_g} ग्राम`, `वजन ${r.weight_g} ग्रॅम`);
  if (r.weight_kg != null) add("weight", `weight ${r.weight_kg} kg`, `वज़न ${r.weight_kg} किलो`, `वजन ${r.weight_kg} किलो`);
  if (r.temp_c != null) add("temp", `temperature ${r.temp_c} °C`, `तापमान ${r.temp_c} डिग्री`, `तापमान ${r.temp_c} डिग्री`);
  if (r.hb != null) add("hb", `Hb ${r.hb}`, `हीमोग्लोबिन ${r.hb}`, `हिमोग्लोबिन ${r.hb}`);
  if (!want && r.resp_rate != null) add(null, `${r.resp_rate} breaths a minute`, `एक मिनट में ${r.resp_rate} साँस`, `मिनिटाला ${r.resp_rate} श्वास`);
  if (!want && r.pads != null) add(null, `${r.pads} pads a day`, `दिन में ${r.pads} पैड`, `दिवसाला ${r.pads} पॅड`);
  if (!en.length) return { en: want ? `no ${{ bp: "BP", weight: "weight", temp: "temperature", hb: "Hb" }[want]} at the last visit` : "", hi: want ? `पिछली विज़िट में ${{ bp: "बीपी", weight: "वज़न", temp: "तापमान", hb: "हीमोग्लोबिन" }[want]} नहीं लिखा गया` : "", mr: want ? `शेवटच्या भेटीत ${{ bp: "बीपी", weight: "वजन", temp: "तापमान", hb: "हिमोग्लोबिन" }[want]} नोंदवलं नाही` : "" };
  return { en: `last visit: ${en.join(", ")}`, hi: `पिछली बार: ${hi.join(", ")}`, mr: `मागच्या वेळी: ${mr.join(", ")}` };
}

/** Answer a spoken question from the register. Returns { intent, en, hi, mr, items?, id? }. */
export function answer(question, S) {
  const q = plain(question);
  const people = S.people || [];
  const person = findPerson(question, people);
  const intent = (INTENTS.find(([, re]) => has(q, re)) || [person ? "person" : "help"])[0];
  const refs = S.referrals || [];
  const open = refs.filter((r) => r.status === "open").sort((a, b) => (isUrgentRef(b) ? 1 : 0) - (isUrgentRef(a) ? 1 : 0));
  const outcome = (OUTCOMES.find(([, re]) => re.test(q)) || [null])[0];

  if (intent === "undo") return { intent: "undo", en: "Undone.", hi: "ठीक है, वापस ले लिया।", mr: "ठीक आहे, मागे घेतलं." };
  if (outcome && intent !== "seen") {
    const words = wordsOf(question);
    const mine = refs.filter((x) => nameIn(words, x.name) && (!person || x.personId == null || x.personId === person.id));
    const r = mine.find((x) => x.status === "open") || mine[0];
    if (!r && !person) { const n = askedName(question, { first: true }); if (n) return nobody(n, "outcome"); }
    if (!r) return { intent: "outcome", en: person ? `${whoEn(person)} has no referral to update.` : "Say whose referral, for example \"Sunita PHC pahunchi\".", hi: person ? `${whoHiObl(person)} का कोई रेफरल नहीं है।` : "किसका रेफरल, नाम बताइए।", mr: person ? `${whoMrGen(person)} कोणताही रेफरल नाही.` : "कोणाचा रेफरल, नाव सांगा." };
    const s = OUTCOME_SAY[outcome], b = r.type === "newborn" ? 2 : 0;
    return { intent: "outcome", id: r.id, outcome, en: `${refWho(r, whoEn)}: ${OUTCOME_LABEL[outcome]}. Noted.`, hi: `${refWho(r, whoHi)}: ${s[b]}। लिख लिया।`, mr: `${refWho(r, whoMr)}: ${s[b + 1]}. नोंद केली.` };
  }
  if ((intent === "due" || intent === "referrals") && PAST.test(q) && !person) {
    return { intent: "help", en: "The board answers about today: open referrals and visits due today. Older visits are in the register below.", hi: "बोर्ड आज के बारे में बताता है: बाकी रेफरल और आज की विज़िट। पुरानी विज़िट नीचे रजिस्टर में हैं।", mr: "बोर्ड आजचं सांगतो: बाकी रेफरल आणि आजच्या भेटी. जुन्या भेटी खाली रजिस्टरमध्ये आहेत." };
  }

  if (intent === "seen") {
    const words = wordsOf(question);
    const r = open.find((x) => nameIn(words, x.name) && (!person || x.personId == null || x.personId === person.id)) || open.find((x) => nameIn(words, x.name));
    if (!r) {
      const n = !person && askedName(question, { first: true });
      if (n) return nobody(n, "seen");
      const who = person ? whoEn(person) : null;
      return { intent: "seen", en: who ? `${who} has no open referral to mark as seen.` : "Say whose referral you saw, for example \"Sunita dekh liya\".",
        hi: who ? `${whoHiObl(person)} का कोई रेफरल बाकी नहीं है।` : "किसका रेफरल देखा, नाम बताइए।", mr: who ? `${whoMrGen(person)} कोणताही रेफरल बाकी नाही.` : "कोणाचा रेफरल पाहिला, नाव सांगा." };
    }
    return { intent: "seen", id: r.id, en: `Marked ${refWho(r, whoEn)} as seen.`, hi: `${refWho(r, whoHiObl)} का रेफरल देख लिया। लिख दिया।`, mr: `${refWho(r, whoMrGen)} रेफरल पाहिला. नोंद केली.` };
  }
  if (intent === "referrals" && !(person && !/aaj|today|आज|kaun|कौन|कोण|kon|who/.test(q))) {
    if (!open.length) return { intent, en: "No open referrals right now.", hi: "अभी कोई रेफरल बाकी नहीं है।", mr: "आत्ता कोणताही रेफरल बाकी नाही." };
    // urgent cases first, and said as urgent
    const nU = open.filter(isUrgentRef).length;
    const n = open.length, tagEn = (r) => (isUrgentRef(r) ? "go now, " : "");
    const lead = { en: nU ? `${nU} go now. ` : "" };
    // "3 रेफरल बाकी हैं, इनमें से 2 तुरंत भेजने हैं। Sudha, बहुत खून जाना, तुरंत। ..." : the count, then one short sentence a person
    const urgHi = !nU ? "" : n === 1 ? ", इसे तुरंत भेजना है" : nU === n ? ", सभी तुरंत भेजने हैं" : `, इनमें से ${nU} तुरंत ${nU > 1 ? "भेजने हैं" : "भेजना है"}`;
    const urgMr = !nU ? "" : n === 1 ? ", तातडीने पाठवायचा आहे" : nU === n ? ", सगळे तातडीने पाठवायचे आहेत" : `, त्यापैकी ${nU} तातडीने पाठवायचे आहेत`.replace(/^, त्यापैकी 1 तातडीने पाठवायचे आहेत$/, ", त्यापैकी 1 तातडीने पाठवायचा आहे");
    const tagHi = (r) => (isUrgentRef(r) && n > 1 && nU < n ? ", तुरंत" : ""), tagMr = (r) => (isUrgentRef(r) && n > 1 && nU < n ? ", तातडीने" : "");
    return {
      intent, items: open.map((r) => ({ id: r.id, text: `${isUrgentRef(r) ? "GO NOW · " : ""}${refWho(r, whoEn)}: ${r.flags[0]?.title || "danger sign"}` })),
      en: `${lead.en}${n} open referral${n > 1 ? "s" : ""}: ${list(open.map((r) => `${refWho(r, whoEn)}, ${tagEn(r)}${reason(r.flags[0], "en")}`), "; ")}.`,
      hi: `${n === 1 ? "एक" : n} रेफरल बाकी ${n > 1 ? "हैं" : "है"}${urgHi}। ${open.map((r) => `${refWho(r, whoHi)}, ${reason(r.flags[0], "hi")}${tagHi(r)}।`).join(" ")}`,
      mr: `${n === 1 ? "एक" : n} रेफरल बाकी ${n > 1 ? "आहेत" : "आहे"}${urgMr}. ${open.map((r) => `${refWho(r, whoMr)}, ${reason(r.flags[0], "mr")}${tagMr(r)}.`).join(" ")}`,
    };
  }
  if (intent === "risk") {
    const risk = toWatch(people);
    if (!risk.length) return { intent, en: "Nobody needs watching after their last visit.", hi: "पिछली विज़िट के बाद किसी पर ख़ास ध्यान की ज़रूरत नहीं है।", mr: "शेवटच्या भेटीनंतर कोणाकडेही विशेष लक्ष द्यायची गरज नाही." };
    const tag = (p) => (p.last.refer ? "referred" : "watch");
    return { intent, items: risk.map((p) => ({ text: `${whoEn(p)}: ${tag(p)} after the last visit` })),
      en: `${risk.length} to keep an eye on (${risk.filter((p) => p.last.refer).length} referred, ${risk.filter((p) => !p.last.refer).length} to watch): ${list(risk.map((p) => `${whoEn(p)} (${tag(p)})`))}.`,
      hi: riskSay(risk, whoHi, "और", [(k) => `${k} लोगों पर ध्यान रखना है।`, "रेफर किए गए:", "नज़र रखनी है:", "।", (p) => `${whoHiObl(p)} पर ध्यान रखना है${p.last.refer ? ", रेफर किया गया है" : ""}।`]),
      mr: riskSay(risk, whoMr, "आणि", [(k) => `${k} जणांकडे लक्ष ठेवायचं आहे.`, "रेफर केलेले:", "लक्ष ठेवायचं:", ".", (p) => `${p.kind === "baby" ? `${p.name} च्या बाळाकडे` : `${p.name} कडे`} लक्ष ठेवायचं आहे${p.last.refer ? ", रेफर केलं आहे" : ""}.`]) };
  }
  if (intent === "due" && !person) {
    const due = people.filter((p) => p.dueToday).sort((a, b) => (b.atRisk ? 1 : 0) - (a.atRisk ? 1 : 0));
    if (!due.length) return { intent, en: "No home visits are due today.", hi: "आज किसी घर की विज़िट बाकी नहीं है।", mr: "आज कोणतीही गृहभेट बाकी नाही." };
    return { intent, items: due.map((p) => ({ text: `${whoEn(p)}: ${statusEn(p)}` })),
      en: `${due.length} home visit${due.length > 1 ? "s" : ""} due today: ${list(due.map((p) => `${whoEn(p)}, ${statusEn(p)}`), "; ")}.`,
      hi: `आज ${due.length > 1 ? `${due.length} घरों` : "एक घर"} में विज़िट करनी है: ${andList(due.map(whoHi), "और")}।`, mr: `आज ${due.length > 1 ? `${due.length} घरी भेटी द्यायच्या आहेत` : "एका घरी भेट द्यायची आहे"}: ${andList(due.map(whoMr), "आणि")}.` };
  }
  if (person) {
    const p = person, l = p.last;
    const want = (FIELD_Q.find(([, re]) => re.test(q)) || [null])[0];
    const vals = values(p, want);
    const res = !l ? "no visit yet" : l.refer ? "referred after the last visit" : l.watch ? "to watch after the last visit" : "fine at the last visit";
    const resHi = !l ? "अभी कोई विज़िट नहीं हुई" : l.refer ? "पिछली विज़िट के बाद रेफर किया गया" : l.watch ? "पिछली विज़िट के बाद ध्यान रखना है" : p.kind === "baby" ? "पिछली विज़िट में ठीक था" : "पिछली विज़िट में ठीक थीं";
    const resMr = !l ? "अजून भेट झाली नाही" : l.refer ? "शेवटच्या भेटीनंतर रेफर केलं" : l.watch ? "शेवटच्या भेटीनंतर लक्ष ठेवायचं आहे" : p.kind === "baby" ? "शेवटच्या भेटीत ठीक होतं" : "शेवटच्या भेटीत ठीक होत्या";
    const v = (lang) => (vals && vals[lang] ? `, ${vals[lang]}` : "");
    // "Sudha?": her open referral (the danger sign, go now or today) and what happened after it, when that is known
    const mine = want ? [] : refsOf(p, refs), ro = mine.find((r) => r.status === "open") || mine.find((r) => outcomeOf(r));
    let rEn = "", rHi = "", rMr = "";
    if (ro) {
      const out = outcomeOf(ro), u = isUrgentRef(ro), f = ro.flags?.[0], b = p.kind === "baby" ? 2 : 0, said = out && OUTCOME_SAY[out];
      if (ro.status === "open") {
        rEn = ` Open referral${u ? ", go now" : ""}: ${reason(f, "en")}. ${out ? `After the referral: ${OUTCOME_LABEL[out]}.` : "No outcome yet."}`;
        rHi = ` रेफरल बाकी है: ${reason(f, "hi")}${u ? ", तुरंत भेजना है" : ""}।${said ? ` ${said[b]}।` : ""}`;
        rMr = ` रेफरल बाकी आहे: ${reason(f, "mr")}${u ? ", तातडीने पाठवायचा आहे" : ""}.${said ? ` ${said[b + 1]}.` : ""}`;
      } else {
        rEn = ` Referral for ${reason(f, "en")}: ${OUTCOME_LABEL[out]}.`;
        rHi = ` रेफरल, ${reason(f, "hi")}: ${said[b]}।`;
        rMr = ` रेफरल, ${reason(f, "mr")}: ${said[b + 1]}.`;
      }
    }
    return { intent: "person", person: p.id, wants: want, ...(ro ? { id: ro.id } : {}), items: [{ ...(ro ? { id: ro.id } : {}), text: `${whoEn(p)}: ${statusEn(p)}, ${res}${vals?.en ? `; ${vals.en}` : ""}${p.dueToday ? ", visit due today" : ""}` }],
      en: `${whoEn(p)}: ${statusEn(p)}, ${res}${v("en")}.${rEn}${p.dueToday ? " A visit is due today." : ""}`,
      hi: `${whoHi(p)}: ${resHi}${v("hi")}।${rHi}${p.dueToday ? " आज विज़िट बाकी है।" : ""}`,
      mr: `${whoMr(p)}: ${resMr}${v("mr")}.${rMr}${p.dueToday ? " आज भेट बाकी आहे." : ""}` };
  }
  const n = askedName(question);
  if (n) return nobody(n);
  return { intent: "help", en: "Ask who was referred, whose visits are due today, who to watch, or about one person by name. Say \"Sunita dekh liya\" to mark a referral seen.",
    hi: "ऐसे पूछिए: किसे रेफर किया, आज किसकी विज़िट बाकी है, किस पर ध्यान रखना है। या किसी का नाम लेकर पूछिए। रेफरल देख लिया हो तो बोलिए 'सुनीता देख लिया'।",
    mr: "असं विचारा: कोणाला रेफर केलं, आज कोणाची भेट बाकी आहे, कोणाकडे लक्ष ठेवायचं. किंवा कोणाचंही नाव घेऊन विचारा. रेफरल पाहिला असेल तर म्हणा 'सुनीताचा रेफरल पाहिला'." };
}

/* ---------- one action per alert: group danger signs by what to do ----------
   Uses rules.js groupFlags() when it exists; otherwise groups flags whose action
   starts with the same destination sentence. The highest level comes first and
   wins; lower groups are shown only as context under it. */
const sentencesOf = (s) => String(s || "").split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
const wordSet = (s) => new Set(String(s).toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2));
// "..., take a family member who can give blood, and the MCP card": an item without its own verb keeps "take"
const otwItems = (s) => String(s || "").replace(/\.\s*$/, "").split(/,\s*/).map((x) => x.replace(/^and\s+/i, "").trim()).filter(Boolean).map((x) => (/^the\s/i.test(x) ? "take " + x : x));
function splitAction(action) {
  const a = String(action || ""), i = a.search(/on the way:/i);
  return { main: (i >= 0 ? a.slice(0, i) : a).trim(), otw: i >= 0 ? a.slice(i).replace(/^on the way:\s*/i, "").trim() : "" };
}
/** The place and timing from the fired rule itself: its \`where\`, else the first sentence of its action. */
function whereOf(fl, type) {
  const sorted = [...fl].sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0));
  const w = sorted.map((f) => f.where).find(Boolean);
  if (w) return w;
  const first = sorted.map((f) => sentencesOf(splitAction(f.action).main)[0]).find(Boolean);
  return first ? (sorted[0]?.urgent && !/108/.test(first) ? first + " Call 108." : first) : bigLine(fl, type);
}
export function groupAlerts(flags, type, groupFlags) {
  const refer = (flags || []).filter((f) => f.severity === "refer_now");
  if (!refer.length) return [];
  if (typeof groupFlags === "function") {
    try {
      const g = groupFlags(refer);
      if (Array.isArray(g) && g.length) {
        return g.filter((x) => (x.flags || []).some((f) => f.severity !== "watch")).map((x) => ({
          where: x.where || whereOf(x.flags || [], type), urgent: !!x.urgent, flags: (x.flags || []).filter((f) => f.severity !== "watch"), extra: [],
          onTheWay: Array.isArray(x.onTheWay) ? x.onTheWay : x.onTheWay ? otwItems(x.onTheWay) : [],
        }));
      }
    } catch { /* fall back */ }
  }
  const sorted = [...refer].sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0));
  const groups = [];
  for (const f of sorted) {
    const { main, otw } = splitAction(f.action);
    const s = sentencesOf(main), head = f.where || s[0] || bigLine([f], type);
    const key = head.toLowerCase().replace(/[^a-z ]/g, "").trim();
    let g = groups.find((x) => x.key === key);
    if (!g) { g = { key, where: head, urgent: false, flags: [], onTheWay: [], extra: [] }; groups.push(g); }
    g.flags.push(f); g.urgent = g.urgent || !!f.urgent;
    const items = Array.isArray(f.onTheWay) ? f.onTheWay : otwItems(f.onTheWay || otw);
    for (const it of items) if (!g.onTheWay.some((x) => x.toLowerCase() === it.toLowerCase())) g.onTheWay.push(it);
    for (const x of f.where ? [] : s.slice(1)) g.extra.push(x);
  }
  for (const g of groups) {
    const otwW = wordSet(g.onTheWay.join(" ")), keep = [];
    for (const x of g.extra) {
      if (/^call (108|102)/i.test(x)) { if (!/108|102/.test(g.where)) g.where += " " + x; continue; }
      const w = [...wordSet(x)];
      if (w.length && w.filter((y) => otwW.has(y)).length / w.length >= 0.6) continue; // says the same as "on the way"
      if (!keep.some((k) => k.toLowerCase() === x.toLowerCase())) keep.push(x);
    }
    g.extra = keep;
    if (g.urgent && !/108/.test(g.where)) g.where += " Call 108.";
  }
  return groups;
}
