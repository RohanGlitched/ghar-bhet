// The ASHA's visit. She speaks; the reader fills the record; the rules check it;
// the phone says the danger out loud and asks for what is missing, and she
// answers by voice; "save karo" (confirmed with "haan") saves it to the register.
// Everything on screen is English or Roman letters; what the phone says is in
// her language.
import * as U from "./understand.js";
import * as R from "./rules.js";
import { dictate, speak, hush, micMeter, support, LANGS, micState, micOpenTone, micCloseTone, tickTone, echoTone, said as spokenNow, heardLog, logHeard, warmVoice, cloud, tone } from "./voice.js";
import { mountChrome, store, esc, api, glossaryHTML, referHTML, sessionId } from "./ui.js";
import { reason, bigLine, groupAlerts } from "./ask.js";

const { understand, romanize } = U;
const { checkRecord } = R;
mountChrome("/visit");
const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
// timings can be shortened by the test harness
// Android Chrome ends a continuous session after each phrase (and beeps on every restart):
// there the mic opens for one answer at a time, after each spoken question
const ANDROID = /Android/i.test(navigator.userAgent) && /Chrome\//.test(navigator.userAgent);
const REC_MODE = ANDROID || new URLSearchParams(location.search).get("recmode") === "single" ? "single" : "continuous";
const T = Object.assign({ first: 8000, pause: 4000, quiet: 30000, answerFirst: 8000, step: 650, count: 60000, tick: 15000, typed: 1500, hold: 120000, afterSave: 20000 }, window.__GB_TIMING || {});

let TYPE = ["newborn", "anc", "pnc"].includes(params.get("type")) ? params.get("type") : store.get("gb-type") || "newborn";
let LANG = ["hi", "mr", "en"].includes(params.get("lang")) ? params.get("lang") : store.get("gb-lang") || "hi";
let utter = [];          // [{ text, via, prefix, set, offset }]
let record = { type: TYPE };
let evidence = {};       // field -> { u, start, end }
let flags = [];
let doubts = {};         // key -> { field, heard, say_en, ... }
let unread = [];         // body-related words the reader could not place: [{ u, text }]
let refused = false;
let carryText = null;
let bpTop = null;         // the top BP number said on its own, waiting for the bottom one     // a sentence about the next visit, said while the phone asked to save this one      // the family said they will not go: saved with the referral, so the nurse follows up today
let corrected = new Set(); // fields she corrected by voice ("nahi nahi, 37"), sent so the server ignores the old value
let cross = [];          // the other patient's signs heard in this visit (the mother in a baby's visit, the baby after birth): [{ who, type, text, flags }]
let spoken = new Set();  // alert codes already said out loud
let asked = new Map();   // question key -> times spoken
let skipped = new Set(), notChecked = new Set();
let gaveUp = new Set();   // questions left after two replies the phone could not read ("not understood"), unlike her own "chhodo"
let asking = null;       // the question the phone is waiting on: { key, field, ... }
let followUp = null;     // "which one?" after a yes to the danger list
let retries = 0;
let pending = null;      // { kind: "save" | "clear" | "correct", ... } waiting for haan / nahi
let banner = null;       // { kind, ... } a one-line notice with an action
let lastCleared = null;  // the visit cleared by "naya", for "wapas"
let saved = null;        // the saved visit, or { queued: true }
let saving = false;
let playing = false;     // an example is being replayed
let session = null, stopMeter = null, lastFilled = new Set(), lastError = null;
let personId = params.get("person") || null, personLabel = null;
let offerSave = false, switchedNow = false, toldTapToAnswer = false;
let count = null;        // the timed breath count: { key, t0, timer, lastTick, done }
let hold = null;         // "ruko": the mic waits up to 2 minutes, then asks again
let stopAsking = false, lastBas = 0; // a second "bas" stops the questions for this visit
let shownRefer = new Set(); // refer codes already brought into view
let lastEchoSay = 0, lastNotAsked = [];
let bpSaidHigh = false;  // "BP high hai" with no number: kept for the nurse as "BP said to be high, not measured" until a reading is said
let keepName = null;     // "nahi" to "a new visit for Pooja?": her words are read into this visit, the name said before is kept

/* ---------- words the phone says, in her language ---------- */
const L = (o) => (o && (o[LANG] || o.en)) || "";
const LINES = {
  // a different person's name in an unsaved visit: never mix two people's signs
  newPerson: (to, from) => ({ en: `Start a new visit for ${to}? ${from}'s visit is not saved. Say yes or no.`, hi: `${to} की नई विज़िट शुरू करूँ? ${from} की विज़िट सेव नहीं हुई है। हाँ या नहीं बोलिए।`, mr: `${to} ची नवीन भेट सुरू करू? ${from} ची भेट जतन झालेली नाही. हो किंवा नाही सांगा.` }),
  newPersonStarted: (to, from) => ({ en: `New visit for ${to}. Say undo to bring back ${from}'s visit.`, hi: `${to} की नई विज़िट। ${from} की विज़िट वापस लाने के लिए 'वापस' बोलिए।`, mr: `${to} ची नवीन भेट. ${from} ची भेट परत आणण्यासाठी 'परत' म्हणा.` }),
  skipLater: { en: "Let's leave this for now.", hi: "इसे अभी छोड़ते हैं।", mr: "हे आत्ता सोडूया." },
  alreadySaved: { en: "This visit is already saved. Say new visit for the next one.", hi: "यह विज़िट सेव हो चुकी है। अगली विज़िट के लिए 'नया' बोलिए।", mr: "ही भेट आधीच जतन झाली आहे. पुढच्या भेटीसाठी 'नवीन' म्हणा." },
  draftBack: { en: "The last visit was not saved. Say undo to bring it back.", hi: "पिछली विज़िट सेव नहीं हुई थी। वापस लाने के लिए 'वापस' बोलिए।", mr: "मागची भेट जतन झाली नव्हती. परत आणण्यासाठी 'परत' म्हणा." },
  readScreen: { en: "Please read the screen now.", hi: "कृपया अभी स्क्रीन देखिए।", mr: "कृपया आत्ता स्क्रीन पाहा." },
  reprompt: { en: "Didn't catch that, say it again.", hi: "समझ नहीं आया, फिर से बताइए।", mr: "समजलं नाही, पुन्हा सांगा." },
  which: { en: "Which one?", hi: "कौन सा?", mr: "कोणतं?" },
  number: { en: "Tell me the number.", hi: "कितना है, बताइए।", mr: "किती आहे, सांगा." },
  confirmSave: { en: "Save? Say yes or no.", hi: "सेव करूँ? हाँ या नहीं बोलिए।", mr: "जतन करू? हो किंवा नाही सांगा." },
  noName: { en: "The name is missing. Say the name, or say yes to save without it.", hi: "नाम नहीं बताया। नाम बताइए, या बिना नाम के सेव करने के लिए हाँ बोलिए।", mr: "नाव सांगितलं नाही. नाव सांगा, किंवा नावाशिवाय जतन करायला हो म्हणा." },
  notSaved: { en: "OK, not saved.", hi: "ठीक है, सेव नहीं किया।", mr: "ठीक आहे, जतन केलं नाही." },
  confirmClear: { en: "This visit is not saved. Clear it? Say yes or no.", hi: "यह विज़िट सेव नहीं हुई। मिटा दूँ? हाँ या नहीं बोलिए।", mr: "ही भेट अजून जतन झालेली नाही. काढून टाकू का? हो किंवा नाही सांगा." },
  kept: { en: "OK, the visit is kept.", hi: "ठीक है, विज़िट रखी है।", mr: "ठीक आहे, भेट ठेवली आहे." },
  cleared: { en: "Cleared. Say undo to bring it back.", hi: "विज़िट मिटा दी। वापस लाने के लिए 'वापस' बोलिए।", mr: "भेट काढून टाकली. परत आणण्यासाठी 'परत' म्हणा." },
  notSavedYet: { en: "All right, not saved yet.", hi: "ठीक है, अभी सेव नहीं किया।", mr: "ठीक आहे, अजून जतन केलं नाही." },
  urgentSaveTip: { en: "If you need to leave now, say save; the other questions can wait.", hi: "अभी जाना हो तो 'सेव करो' बोलिए, बाकी सवाल बाद में।", mr: "आत्ता निघायचं असेल तर 'जतन करा' म्हणा, बाकी प्रश्न नंतर." },
  refusedSay: { en: "Tell the family: the 108 ambulance is free, and this sign can take the baby's or mother's life. Please go today. I am telling the nurse now.", hi: "परिवार को बताइए: 108 एम्बुलेंस मुफ़्त है, और इस लक्षण से बच्चे या माँ की जान जा सकती है। आज ही अस्पताल जाइए। मैं नर्स को अभी बता रही हूँ।", mr: "घरच्यांना सांगा: 108 रुग्णवाहिका मोफत आहे, आणि या लक्षणामुळे बाळाचा किंवा आईचा जीव जाऊ शकतो. आजच दवाखान्यात जा. मी नर्सला आत्ता कळवते." },
  emptyVisit: { en: "Nothing is recorded yet. First say the weight, a reading or a sign.", hi: "अभी कुछ दर्ज नहीं हुआ। पहले वज़न, कोई माप या लक्षण बोलिए।", mr: "अजून काहीच नोंदलं नाही. आधी वजन, एखादं माप किंवा लक्षण सांगा." },
  refusedToday: { en: "Tell the family: the PHC visit today is free under the government scheme (JSSK), and the nurse can see the baby or mother early. I am telling the nurse now.", hi: "परिवार को बताइए: आज पीएचसी जाना मुफ़्त है (सरकारी योजना, जेएसएसके), और नर्स जल्दी देख लेंगी। मैं नर्स को अभी बता रही हूँ।", mr: "घरच्यांना सांगा: आज पीएचसीला जाणं मोफत आहे (सरकारी योजना, जेएसएसके), आणि नर्स लवकर तपासतील. मी नर्सला आत्ता कळवते." },
  urgentSave: { en: "The other questions can wait. Save and send to the nurse now?", hi: "बाकी सवाल बाद में। अभी सेव करके नर्स को भेजूँ?", mr: "बाकी प्रश्न नंतर. आत्ता जतन करून नर्सला पाठवू का?" },
  restored: { en: "The visit is back.", hi: "विज़िट वापस आ गई।", mr: "भेट परत आली." },
  savedRefer: { en: "Visit saved. Referral sent to the nurse.", hi: "विज़िट सेव हो गई। नर्स को रेफरल भेज दिया।", mr: "भेट जतन झाली. नर्सला रेफरल पाठवला." },
  saved: { en: "Visit saved.", hi: "विज़िट सेव हो गई।", mr: "भेट जतन झाली." },
  queued: { en: "Saved on this phone. It will be sent to the nurse when there is signal.", hi: "फ़ोन में सेव हो गई। सिग्नल आते ही नर्स को भेज दूँगी।", mr: "फोनमध्ये जतन झाली. सिग्नल आल्यावर नर्सला पाठवते." },
  allDone: { en: "All filled. Say save to save the visit.", hi: "सब भर गया। सेव करने के लिए 'सेव करो' बोलिए।", mr: "सगळं भरलं. जतन करण्यासाठी 'जतन करा' म्हणा." },
  nothing: { en: "Didn't hear anything. Tap the mic and try again.", hi: "कुछ सुनाई नहीं दिया। माइक दबाकर फिर से बोलिए।", mr: "काही ऐकू आलं नाही. माइक दाबून पुन्हा बोला." },
  tapToAnswer: { en: "Tap the mic to answer.", hi: "जवाब के लिए माइक दबाइए।", mr: "उत्तरासाठी माइक दाबा." },
  blocked: { en: "The microphone is blocked. Tap your keyboard's mic and speak, or type.", hi: "माइक बंद है। कीबोर्ड का माइक दबाकर बोलिए, या टाइप कीजिए।", mr: "माइक बंद आहे. कीबोर्डचा माइक दाबून बोला, किंवा टाइप करा." },
  unsupported: { en: "This browser can't listen. Tap your keyboard's mic and speak, or type.", hi: "यह ब्राउज़र सुन नहीं सकता। कीबोर्ड का माइक दबाकर बोलिए, या टाइप कीजिए।", mr: "हा ब्राउझर ऐकू शकत नाही. कीबोर्डचा माइक दाबून बोला, किंवा टाइप करा." },
  offline: { en: "No internet. Tap your keyboard's mic and speak.", hi: "इंटरनेट नहीं है। कीबोर्ड का माइक दबाकर बोलिए।", mr: "इंटरनेट नाही. कीबोर्डचा माइक दाबून बोला." },
  noMic: { en: "No microphone found. Tap your keyboard's mic and speak, or type.", hi: "माइक नहीं मिला। कीबोर्ड का माइक दबाकर बोलिए, या टाइप कीजिए।", mr: "माइक सापडला नाही. कीबोर्डचा माइक दाबून बोला, किंवा टाइप करा." },
  skipped: { en: "Skipped.", hi: "छोड़ दिया।", mr: "सोडलं." },
  notChecked: { en: "Marked not checked.", hi: "नहीं देखा, लिख लिया।", mr: "तपासलं नाही, लिहून घेतलं." },
  langNot: { en: "This browser can't listen in this language. Choose Hindi or English, or type below.", hi: "यह ब्राउज़र इस भाषा में नहीं सुन सकता। इंग्लिश चुनिए, या नीचे टाइप कीजिए।", mr: "हा ब्राउझर या भाषेत ऐकू शकत नाही. हिंदी किंवा इंग्लिश निवडा, किंवा खाली टाइप करा." },
  helpQ: { en: "Say the answer. Or say: skip, not checked, wait, or say again.", hi: "जवाब बोलिए। या बोलिए: 'छोड़ो', 'पता नहीं', 'रुको', या 'फिर से बोलो'।", mr: "उत्तर सांगा. किंवा म्हणा: 'सोडा', 'माहीत नाही', 'थांबा', किंवा 'पुन्हा सांगा'." },
  helpVisit: { en: "Say the visit. Then say save, read back, or bas to stop the mic.", hi: "विज़िट बोलिए। फिर 'सेव करो', 'पढ़ के सुनाओ', या माइक बंद करने के लिए 'बस' बोलिए।", mr: "भेट सांगा. मग 'जतन करा', 'वाचून दाखवा', किंवा माइक बंद करायला 'बस' म्हणा." },
  backToQ: { en: "OK, back to the questions.", hi: "ठीक है, बाकी सवाल पूछती हूँ।", mr: "ठीक आहे, बाकी प्रश्न विचारते." },
  yesNo: { en: "Please say yes or no.", hi: "हाँ या नहीं बोलिए।", mr: "हो किंवा नाही सांगा." },
  badName: { en: "That name doesn't look right. Say her name again.", hi: "यह नाम ठीक नहीं लगा। नाम फिर से बताइए।", mr: "हे नाव बरोबर वाटत नाही. नाव पुन्हा सांगा." },
  timeUp: { en: "Time up. How many breaths?", hi: "समय पूरा। कितनी साँसें?", mr: "वेळ संपली. किती श्वास?" },
  micOff: { en: "OK, mic off.", hi: "ठीक है, माइक बंद।", mr: "ठीक आहे, माइक बंद." },
  stopAsking: { en: "OK, no more questions for this visit.", hi: "ठीक है, इस विज़िट में अब और नहीं पूछूँगी।", mr: "ठीक आहे, या भेटीत आता आणखी विचारणार नाही." },
  waiting: { en: "OK, I'll wait. Tell me when you are ready.", hi: "ठीक है, मैं रुकती हूँ। तैयार हों तो बताइए।", mr: "ठीक आहे, मी थांबते. तयार झालात की सांगा." },
  nextVisit: { en: "Say new for the next visit.", hi: "अगली विज़िट के लिए 'नया' बोलिए।", mr: "पुढच्या भेटीसाठी 'नवीन' म्हणा." },
  newVisit: { en: "New visit. Go ahead.", hi: "नई विज़िट। बोलिए।", mr: "नवीन भेट. बोला." },
  ok: { en: "OK?", hi: "ठीक?", mr: "बरोबर?" },
  also: { en: "Also: ", hi: "साथ में: ", mr: "शिवाय: " },
  noRecent: { en: "Say the field too, for example temperature 37.", hi: "किसका नंबर है, वह भी बोलिए, जैसे तापमान 37।", mr: "कशाचा आकडा आहे तेही सांगा, जसं तापमान 37." },
};
const TYPE_SAY = {
  anc: { en: "This sounds like a pregnancy visit; switched.", hi: "यह गर्भवती की विज़िट लगती है, बदल दिया।", mr: "ही गरोदरपणाची भेट वाटते, बदलली." },
  newborn: { en: "This sounds like a newborn visit; switched.", hi: "यह नवजात बच्चे की विज़िट लगती है, बदल दिया।", mr: "ही नवजात बाळाची भेट वाटते, बदलली." },
  pnc: { en: "This sounds like a visit to a mother after birth; switched.", hi: "यह डिलीवरी के बाद माँ की विज़िट लगती है, बदल दिया।", mr: "ही प्रसूतीनंतर आईची भेट वाटते, बदलली." },
};
const TYPE_SET = {
  anc: { en: "Pregnancy visit.", hi: "गर्भवती की विज़िट।", mr: "गरोदरपणाची भेट." },
  newborn: { en: "Newborn visit.", hi: "नवजात बच्चे की विज़िट।", mr: "नवजात बाळाची भेट." },
  pnc: { en: "Visit to a mother after birth.", hi: "डिलीवरी के बाद माँ की विज़िट।", mr: "प्रसूतीनंतर आईची भेट." },
};
// a one-line spoken tip the first time the mic opens (it can be turned off)
const GUIDE = {
  newborn: { en: "Say the mother's name, the baby's age, weight, temperature and any danger sign.", hi: "माँ का नाम, बच्चे की उम्र, वज़न, तापमान, और ख़तरे का कोई लक्षण हो तो वह भी बोलिए।", mr: "आईचं नाव, बाळाचं वय, वजन, तापमान, आणि धोक्याचं काही लक्षण असेल तर तेही सांगा." },
  anc: { en: "Say her name, how many weeks, BP, Hb and any danger sign.", hi: "नाम, कितने हफ्ते, बीपी, हीमोग्लोबिन, और ख़तरे का कोई लक्षण हो तो वह भी बोलिए।", mr: "नाव, किती आठवडे, बीपी, हिमोग्लोबिन, आणि धोक्याचं काही लक्षण असेल तर तेही सांगा." },
  pnc: { en: "Say her name, days since delivery, pads a day, temperature and any danger sign.", hi: "नाम, डिलीवरी को कितने दिन, दिन में कितने पैड, तापमान, और ख़तरे का कोई लक्षण हो तो वह भी बोलिए।", mr: "नाव, प्रसूतीला किती दिवस, दिवसाला किती पॅड, तापमान, आणि धोक्याचं काही लक्षण असेल तर तेही सांगा." },
};
/* the screen's own words follow the language she picks: Roman letters only */
const UI = {
  en: { who: "Who you visited", lang: "Language", newborn: "Newborn", anc: "Pregnant", pnc: "After birth", tap: "Tap to speak", tapStop: "Tap to stop", said: "Heard", save: "Save visit", saveCmd: "save", read: "Read back", readCmd: "read back", fresh: "New visit", freshCmd: "new visit", hearQ: "Hear the question", answer: "Answer", skip: "Skip", skipCmd: "skip", unchecked: "Not checked", uncheckedCmd: "not checked", wait: "wait", hearAgain: "Hear it again", yesSave: "Yes, save", no: "No", missing: "Missing", of: "of", check: "Check this", howTo: "How to speak", typeBox: "Type instead of speaking", saved: "Saved", saving: "Saving…",
    idle: "Tap the mic and say the visit, the way you would tell the nurse.", listening: (l) => `Listening in ${l}. Say the visit; say "bas" when you are done.`, answering: "Listening for your answer…", paused: "The phone is speaking. The mic waits…", closed: "Mic off. Tap the mic to add more, or tap Save visit.", savedClosed: "Mic off. Tap the mic to start the next visit.", answerClosed: "Mic off. Tap Answer or the mic to reply.", nothing: "Didn't hear anything. Tap the mic and try again.", counting: "Counting. The mic stays on; say the number when the minute is up.", holding: "Waiting. The mic stays on; say the answer when you are ready.",
    nextVisitLine: 'Saved. Say "new" for the next visit.',
    titles: { newborn: "Newborn visit", anc: "Pregnancy visit", pnc: "Mother after birth" } },
  hi: { who: "Kiske ghar gaye", lang: "Bhasha", newborn: "Navjaat", anc: "Garbhavati", pnc: "Prasav ke baad", tap: "Mic dabaiye", tapStop: "Rokne ke liye dabaiye", said: "Aapne kya kaha", save: "Visit save karo", saveCmd: "save karo", read: "Padh ke sunao", readCmd: "padh ke sunao", fresh: "Nayi visit", freshCmd: "naya", hearQ: "Sawaal suno", answer: "Jawab do", skip: "Chhodo", skipCmd: "chhodo", unchecked: "Pata nahi", uncheckedCmd: "pata nahi", wait: "ruko", hearAgain: "Phir se suno", yesSave: "Haan, save karo", no: "Nahi", missing: "Baaki", of: "mein se", check: "Yeh dekhiye", howTo: "Kaise bolein", typeBox: "Bolne ki jagah type kijiye", saved: "Save ho gaya", saving: "Save ho raha hai…",
    idle: "Mic dabaiye aur visit boliye, jaise nurse ko batati hain.", listening: () => `Sun rahi hoon. Visit boliye; ho jaye to "bas" boliye.`, answering: "Jawab sun rahi hoon…", paused: "Phone bol raha hai. Mic ruka hai…", closed: "Mic band. Aur bolne ke liye mic dabaiye, ya Visit save karo dabaiye.", savedClosed: "Mic band. Agli visit ke liye mic dabaiye.", answerClosed: "Mic band. Jawab ke liye Jawab do ya mic dabaiye.", nothing: "Kuch sunai nahi diya. Mic dabakar phir se boliye.", counting: "Gin rahi hain. Mic chalu hai; minute pura hone par number boliye.", holding: "Ruki hoon. Mic chalu hai; tayyar hon to jawab boliye.",
    nextVisitLine: 'Save ho gaya. Agli visit ke liye "naya" boliye.',
    titles: { newborn: "Navjaat ki visit", anc: "Garbhavati ki visit", pnc: "Prasav ke baad maa" } },
  mr: { who: "Konakade gelat", lang: "Bhasha", newborn: "Navjaat bal", anc: "Garodar", pnc: "Prasutinantar", tap: "Mic daba", tapStop: "Thambavnyasathi daba", said: "Tumhi kay sangitla", save: "Bhet jatan kara", saveCmd: "jatan kara", read: "Vachun dakhva", readCmd: "vachun dakhva", fresh: "Navin bhet", freshCmd: "navin", hearQ: "Prashna aika", answer: "Uttar dya", skip: "Soda", skipCmd: "soda", unchecked: "Mahit nahi", uncheckedCmd: "mahit nahi", wait: "thamba", hearAgain: "Punha aika", yesSave: "Ho, jatan kara", no: "Nahi", missing: "Baki", of: "paiki", check: "He tapasa", howTo: "Kasa bolaycha", typeBox: "Bolnyaaivaji type kara", saved: "Jatan zali", saving: "Jatan hot aahe…",
    idle: "Mic daba ani bhet sanga, jasa nurse la sangta.", listening: () => `Aikte aahe. Bhet sanga; zala ki "bas" mhana.`, answering: "Uttar aikte aahe…", paused: "Phone bolto aahe. Mic thambla aahe…", closed: "Mic band. Aankhi bolayla mic daba, kiva Bhet jatan kara daba.", savedClosed: "Mic band. Pudhchya bhetisathi mic daba.", answerClosed: "Mic band. Uttarasathi Uttar dya kiva mic daba.", nothing: "Kahi aiku aala nahi. Mic dabun punha bola.", counting: "Mojat aahat. Mic chalu aahe; minit sampla ki aakda sanga.", holding: "Thamble aahe. Mic chalu aahe; tayar zalat ki uttar sanga.",
    nextVisitLine: 'Jatan zali. Pudhchya bhetisathi "navin" mhana.',
    titles: { newborn: "Navjaat balachi bhet", anc: "Garodar bhet", pnc: "Prasutinantar aai" } },
};
const t = (k) => (UI[LANG] && UI[LANG][k] !== undefined ? UI[LANG][k] : UI.en[k]);
const LANG_SET = { hi: "ठीक है, अब हिंदी में।", mr: "ठीक आहे, आता मराठीत.", en: "OK, English now." };

/* ---------- spoken commands ----------
   The phrase is normalised (no punctuation, no nukta, one kind of nasal mark),
   polite fillers are stripped from both ends ("theek hai", "ji", "kar dijiye",
   "karna hai", "please"), and then the command must be the whole phrase, or
   end a short phrase. Commands are checked before anything else, so a command
   word never becomes a field value or a name. */
const norm = (t) => String(t || "").normalize("NFD").replace(/़/g, "").replace(/ँ/g, "ं").normalize("NFC").toLowerCase()
  .replace(/[.,!?।;:"'()]/g, " ").replace(/\s+/g, " ").trim();
const FILL_START = /^(theek hai|thik hai|ठीक है|ठीक आहे|ok|okay|ji|jee|जी|accha|achha|अच्छा|हां तो|haan to|बरं|bara|please|अब|ab|aata|आता|to|तो)\s+/;
const FILL_END = /\s+(please|ji|जी|na|ना|kar dijiye|kar dijie|kar dijiyega|kar do|karo|karna hai|karna|kijiye|kijie|कर दीजिए|कर दीजिये|कर दो|करो|करना है|करना|कीजिए|कीजिये|करा|कर|करून टाका|kara|kar|de|दे|द्या|dya|hai|है|aahe|आहे)$/;
function strip(k) {
  let prev;
  do { prev = k; k = k.replace(FILL_START, "").replace(FILL_END, ""); } while (k !== prev && k);
  return k;
}
const W = (s) => new RegExp(`^(?:${s})$`);
const CORE = {
  // Chrome's Hindi recogniser writes a spoken "save karo" as "से करो", "से वर्क करो", "सेफ करो" or spells it out; "submit karo" is what people say next
  save: W("नर्सला कळवा|नर्सला सांगा|narsala kalva|nursela kalva|नर्स को बता दो|नर्स को बताओ|नर्स को बताइए|nurse ko bata do|nurse ko batao|tell the nurse|send to the nurse|save|save it|save the visit|sev|seva|सेव|सेव्ह|जतन|jatan|visit save|विजिट सेव|सेव विजिट|सेव द विजिट|से|से वर्क|सेव्ड|सेफ|safe|सेव कर|एस ए वी ए|एस ए वी ई|s a v e|submit|सबमिट|सब्मिट|jama|जमा|visit jama|विजिट जमा|record save|रिकॉर्ड सेव|save visit|सेव विज़िट"),
  stop: W("bas bas|बस बस|bas|बस|bas itna|बस इतना|bas itna hi|बस इतना ही|bas ho gaya|बस हो गया|that's all|thats all|stop|stop listening|done|ho gaya|हो गया|झालं|jhala|zala|संपलं|स्टॉप|डन"),
  read: W("padh ke suna do|padhke suna do|ek baar padh ke sunao|phir se padho|पढ के सुना दो|पढ के सुना दीजिए|एक बार पढ के सुनाओ|फिर से पढो|पढ के सुनाइए|padh ke sunao|padhke sunao|padh kar sunao|padhkar sunao|पढ के सुनाओ|पढकर सुनाओ|पढ के सुनाइए|पढकर सुनाइए|पढ के सुनाइये|वाचून दाखवा|वाचून दाखव|vachun dakhva|vaachun daakhva|read back|read it back|read the record|read it out|sunao|सुनाओ|सुनाइए|फिर से सुनाओ|रीड बैक|रीड बॅक"),
  fresh: W("naya shuru karo|नया शुरू करो|नई शुरू करो|new visit|naya|nayi visit|naya visit|नया|नई विजिट|नया विजिट|नवीन|नवीन भेट|naveen|navin|next visit|अगली विजिट"),
  undo: W("undo|वापस|wapas|vapas|वापस लाओ|परत|parat|परत आणा|पूर्ववत"),
  repeat: W("phir se bolo|phir se boliye|phir se puchho|phir se puchhiye|phir se pucho|phir se|kya poocha|kya pucha|dobara|dobara bolo|dobara boliye|kya bola|kya kaha|punha sanga|punha bola|kay vicharla|kay mhanala|repeat|say again|again|फिर से बोलो|फिर से बोलिए|फिर से पूछो|फिर से पूछिए|फिर से|क्या पूछा|दोबारा|दोबारा बोलो|दोबारा बोलिए|क्या बोला|क्या कहा|पुन्हा सांगा|पुन्हा बोला|काय विचारलं|काय विचारले|काय म्हणाला"),
  help: W("madad|मदद|madat|मदत|kya bolun|kya bolu|क्या बोलूं|क्या बोलू|kay bolu|काय बोलू|help|help me"),
  wait: W("ek minute ruko|एक मिनट रुको|ek second ruko|एक सेकंड रुको|ruko|ruk jao|ruko zara|zara ruko|thoda ruko|ek minute|ek min|ek second|ek sec|wait|wait a minute|one minute|just a minute|hold on|रुको|रुकिए|रुक जाओ|जरा रुको|थोडा रुको|एक मिनट|एक सेकंड|थांबा|थांब|एक मिनिट|thamba|thamb|वेट|थोडं थांबा|थोडा थांबा"),
  skip: W("chhodo|chodo|chhod do|chod do|छोडो|छोड दो|छोडिए|छोड दीजिए|छोड|rehne do|rahne do|रहने दो|रहने दीजिए|baad mein|baad me|बाद में|aage|आगे|skip|next|agla|अगला|पुढे|pudhe|सोडा|soda|सोड|सोडून द्या|राहू दे|राहू द्या|rahu de|rahu dya|नंतर|nantar|later|skip it|स्किप|स्किप करो|नेक्स्ट"),
  unchecked: W("nahi kiya|nahin kiya|नहीं किया|नही किया|nahi liya|nahin liya|नहीं लिया|नही लिया|(wajan|vajan|weight|bp|taapmaan|temperature|वजन|वज़न|बीपी|तापमान) (nahi|nahin|नहीं|नही) (liya|kiya|लिया|किया|naapa|नापा)|machine kharab( hai)?|मशीन (खराब|ख़राब) (है|आहे)|मशीन (खराब|ख़राब)|(वजन|bp|बीपी|तापमान) (केलं|घेतलं|केला|घेतला) नाही|kela nahi|ghetla nahi|केलं नाही|घेतलं नाही|thermometer nahi hai|थर्मामीटर नहीं है|pata nahi|pata nahin|nahi pata|nahin pata|पता नहीं|पता नही|नहीं पता|नही पता|maloom nahi|malum nahi|मालूम नहीं|नहीं मालूम|माहीत नाही|माहित नाही|नाही माहीत|mahit nahi|mahiti nahi|not checked|didn't check|did not check|nahi dekha|नहीं देखा|देखा नहीं|नहीं जांचा|जांचा नहीं|तपासलं नाही|तपासले नाही|नाही तपासलं|tapasla nahi|don't know|dont know|i don't know"),
  yes: W("येस|यस|येह|येस येस|yes yes|ओके|ok ji|"+"bilkul|ji bilkul|haan bilkul|haan ji bilkul|बिल्कुल|बिलकुल|जी बिल्कुल|हां बिल्कुल|हां जी बिल्कुल|हां जी|haan|han|haa|ha|haanji|haan ji|ji haan|ji|jee|हां|हा|हां जी|जी|जी हां|हो|होय|हो ना|ho|hoy|yes|yeah|yep|yes please|ok|okay|ok ji|okay ji|ओके|ओके जी|ठीक|ठीक है|theek|theek hai|thik hai|हां हां|haan haan|बरोबर|barobar|sahi|सही|सही है|हां सही है|हो बरोबर"),
  no: W("नो|नोप|नो नो|नो डेंजर साइन|नो डेंजर साईन|नो डेंजर|"+"nahi|nahin|nai|na|nahi ji|nahi hai|nahin hai|नहीं|नही|नहीं जी|नहीं है|ना|नाही|नाही आहे|नाय|no|nope|nothing|none|kuch nahi|kuchh nahi|कुछ नहीं|कुछ भी नहीं|koi nahi|कोई नहीं|kahi nahi|काही नाही|kahich nahi|काहीच नाही|कोणतंही नाही|nahi nahi|नहीं नहीं|नाही नाही|एकही नाही|नहीं ऐसा कुछ नहीं|नहीं ऐसा कुछ भी नहीं|ऐसा कुछ नहीं|ऐसा कुछ भी नहीं|nahi aisa kuch nahi|aisa kuch nahi|aisa kuchh nahi|nahi aisa kuchh nahi|नहीं कुछ नहीं|nahi kuch nahi|असं काही नाही|असं काहीच नाही|nothing like that|no nothing|nothing at all|cancel|कैंसल|कॅन्सल|रद्द|रद्द करो|रद्द करा|radd karo"),
};
const TYPE_CMD = {
  anc: W("(?:pregnancy|garbhavati|garbhvati|garbhwati|गर्भवती|गरोदर|anc)(?: visit| विजिट| भेट| wali visit)?"),
  newborn: W("(?:naya janma|नया जन्म|newborn|new born|नवजात|नवजात शिशु|navjaat|navjat|नवजात बाळ)(?: visit| विजिट| भेट)?"),
  pnc: W("(?:delivery ke baad|डिलीवरी के बाद|डिलिवरी के बाद|प्रसूतीनंतर|prasuti nantar|prasutinantar|after birth|after delivery|mother after birth|pnc)(?: visit| विजिट| भेट)?"),
};
const LANG_CMD = [["mr", W("(?:marathi|मराठी)(?: mein| में| madhe| मध्ये| me| bolo| बोलो)?")], ["hi", W("(?:hindi|हिंदी|हिन्दी)(?: mein| में| madhe| मध्ये| me| bolo| बोलो)?")], ["en", W("(?:english|इंग्लिश|अंग्रेजी)(?: mein| में| madhe| मध्ये| me| bolo| बोलो)?")]];
/** Which command a phrase is, if any. Short phrases may carry extra words before the command ("sab theek hai, save kar dijiye"). */
function command(text) {
  const k0 = norm(text), k = strip(k0);
  const is = (name) => CORE[name].test(k) || CORE[name].test(k0);
  // "हाँ एक मिनट देखती हूँ", "one second, let me check", "give me two minutes": she is busy, never a weight of 1 kg
  if (k0.split(" ").length <= 7 && HOLD_ON.test(k0)) return "wait";
  // "क्या?", "फिर से", "सुना नहीं", "pardon": say it again (checked before save, so "phir se" never saves)
  if (k0.split(" ").length <= 5 && REPEAT_ASK.test(k0)) return "repeat";
  for (const name of ["save", "unchecked", "skip", "read", "stop", "fresh", "undo", "wait", "repeat", "help"]) {
    if (is(name)) return name;
    const words = k.split(" ");
    if (words.length <= 4 && ["save", "skip", "unchecked", "read"].includes(name)) {
      for (let i = 1; i < words.length; i++) if (CORE[name].test(words.slice(i).join(" "))) return name;
    }
  }
  // "I did not check the danger signs" / "lakshan check nahi kiye": not checked, never "no"
  if (k0.split(" ").length <= 8 && /(did ?n.?t|did not|not|nahi|nahin|नहीं|नही|नाही)\s+(check|checked|dekh|dekha|dekhe|jaanch|jaancha|tapas|देख|जांच|जाँच|तपास|चेक)|(check|checked|dekha|dekhe|jaancha|tapasle|tapasli|देखा|देखे|जांचा|जाँचा|तपासल|चेक)\w*\s*(nahi|nahin|नहीं|नही|नाही|kiye nahi|kiya nahi|not)/i.test(k0)) return "unchecked";
  // "त्या नाही म्हणतात तरी नर्सला कळवा": "tell the nurse" anywhere in a short sentence is save and send
  if (k0.split(" ").length <= 10 && /(नर्सला कळवा|नर्सला सांगा|नर्स को बता|narsala kalva|nursela kalva|nurse ko bata|tell the nurse)/.test(k0)) return "save";
  // "वजन नहीं किया मशीन खराब है": not done, anywhere in a short sentence
  if (k0.split(" ").length <= 9 && /(नहीं किया|नही किया|नहीं लिया|नही लिया|nahi kiya|nahi liya|मशीन (खराब|ख़राब)|machine kharab|मशीन नहीं|मशीन नाही|machine nahi|no (bp )?machine|घेतला नाही|घेतलं नाही|not taken|didn.?t take|केलं नाही|घेतलं नाही|kela nahi|ghetla nahi|नंतर सांगते|बाद में बताती|baad mein batati|nantar sangte)/.test(k0) && !numbersIn(k0).length) return /नंतर सांगते|बाद में बताती|baad mein batati|nantar sangte/.test(k0) ? "skip" : "unchecked";
  // a reply the reader can read ("बच्चा हिल नहीं रहा", "khoon nahi", "baby not feeding") is content, never a bare yes or no
  if (saysSomething(text)) return null;
  if (is("yes") || (!k && /^(ji|jee|जी|ok|okay|theek hai|thik hai|ठीक है)$/.test(k0))) return "yes";
  if (is("no")) return "no";
  // "बिल्कुल नहीं", "not at all", "absolutely not", "nahi bilkul bhi nahi": only negation and intensifier words
  { const w = k0.split(/\s+/).filter(Boolean);
    if (w.length && w.length <= 6 && w.some((x) => NEG_WORD.test(x)) && w.every((x) => NEG_WORD.test(x) || NEG_FILL.test(x))) return "no"; }
  for (const [t, re] of Object.entries(TYPE_CMD)) if (re.test(k)) return "type:" + t;
  { // "नाही नाही चुकलं, बाळाची भेट आहे" / "galat, baby ki visit hai": the type said after a correction word
    const lead = k0.replace(/^(nahi nahi|nahin nahin|नहीं नहीं|नाही नाही|no no|sorry|सॉरी|galat|गलत|चुकलं|चुकीचं|चूक|chukla|wrong)[\s,]*/g, "").replace(/^(चुकलं|चुकीचं|galat|गलत|chukla)[\s,]*/, "");
    // only a reply that starts with a correction word, and is short (a whole visit sentence is never a type command)
    const tail = lead !== k0 && lead.split(" ").length <= 5 ? lead.replace(/\s*(आहे|है|hai|aahe)$/, "").trim() : k0;
    if (tail !== k0) for (const [t, re] of Object.entries(TYPE_CMD)) if (re.test(tail) || re.test(strip(tail))) return "type:" + t;
    if (tail !== k0 && /(बाळाची भेट|बाळाची|नवजात|बच्चे की|baby ki|newborn)/.test(tail)) return "type:newborn";
    if (tail !== k0 && /(गरोदर|गर्भवती|pregnan|garbhvati|garodar)/.test(tail)) return "type:anc";
    if (tail !== k0 && /(प्रसूतीनंतर|डिलीवरी के बाद|after birth|आईची भेट)/.test(tail)) return "type:pnc";
  }
  for (const [l, re] of LANG_CMD) if (re.test(k)) return "lang:" + l;
  return null;
}
const SWITCH_SAVE = {
  newborn: { hi: "बच्चे की विज़िट पहले सेव करूँ? फिर अगली विज़िट।", mr: "बाळाची भेट आधी जतन करू? मग पुढची भेट.", en: "Save the baby's visit first, then start the next one?" },
  pnc: { hi: "माँ की विज़िट पहले सेव करूँ? फिर अगली विज़िट।", mr: "आईची भेट आधी जतन करू? मग पुढची भेट.", en: "Save the mother's visit first, then start the next one?" },
  anc: { hi: "यह विज़िट पहले सेव करूँ? फिर अगली विज़िट।", mr: "ही भेट आधी जतन करू? मग पुढची भेट.", en: "Save this visit first, then start the next one?" },
};
// the family says they will not go to the hospital
const REFUSE = /(नाही म्हणतात|नहीं मान रहे|मानत नाहीत|nahi maan rahe|nahi mhantat|मना करत|ऐकत नाहीत|नहीं सुन रहे|नाही जाणार|जाणार नाही|नहीं जाएंगे|नहीं जायेंगे|नहीं जाएँगे|नही जाएंगे|नहीं ले जाएंगे|nahi jayenge|nahi jaenge|nahi janar|janar nahi|नको दवाखाना|दवाखान्यात नको|अस्पताल नहीं|hospital nahi|won't go|will not go|not going to (the )?hospital|refuse|मना कर|नकार)/;
const HOLD_ON = /((^|\s)(ek|one|1|do|two|2|एक|दो) (minute|min|minat|second|sec|seconds|minutes|मिनट|मिनिट|मिनिटं|सेकंड|सेकंद|पल)\b|just a (sec|second|minute)|let me (check|see)|give me (a|one|two|a few) (sec|second|minute|minutes)|hold on|dekhti hoon|dekhti hu|देखती हूँ|देखती हूं|देखते हैं|baghte|बघते|बघू)/;
const REPEAT_ASK = /^(क्या|क्या\?|kya|kya\?|फिर से|phir se|दोबारा|dobara|एक बार और|ek baar aur|सुना नहीं|suna nahi|आपने क्या कहा|aapne kya kaha|क्या कहा|काय|kay|परत सांगा|parat sanga|पुन्हा सांगा|punha sanga|pardon|sorry\?|say again|what\?|what did you say|come again)\??$/;
// a refusal is about going: the hospital, 108, the doctor, or going itself (never "the baby refuses milk")
const REFUSE_ABOUT = /(दवाखान|अस्पताल|हॉस्पिटल|hospital|aspatal|davakhan|108|एक सौ आठ|डॉक्टर|doctor|phc|पीएचसी|fru|जाणार|जाएंगे|जायेंगे|ले जाएंगे|jayenge|jaenge|janar|go|going|नही म्हणतात|नाही म्हणतात|नहीं मान|मानत नाहीत|maan rahe|mhantat|ऐकत नाहीत|नहीं सुन)/;
const FEED_WORD = /(दूध|doodh|dudh|feed|स्तन|stan|पीने|प्यायला|pine|pyayla|पीता|पितं)/;
// talk to the family during a visit, never an answer: ignored quietly instead of "didn't catch that"
const CHATTER = /(टीव्ही|टीवी|\btv\b|t v|बंद कर|band kar|बसा|बैठो|बैठिए|baitho|basa|चहा|चाय|chai|chaha|पाणी द्या|पानी (दो|लाओ|ला)|इकडे ये|इधर आ|idhar aa|ikade ye|फोन आला|फोन आया|phone aaya|बाहेर गेले|बाहर गए|दार लाव|दरवाज़ा|darwaza|आवाज कमी|आवाज़ कम|awaaz kam|मुलांना|बच्चों को (बाहर|चुप)|शांत बसा|चुप रहो|chup raho)/;
const NEG_WORD = /^(nahi|nahin|nai|नहीं|नही|नाही|no|not|nope|ajibat|अजिबात|never|kabhi|कभी)$/;
const NEG_FILL = /^(bilkul|बिल्कुल|बिलकुल|bhi|भी|ekdum|एकदम|at|all|absolutely|ji|जी|kuch|कुछ|kahi|काही|re|ho|हो|अजून|ajun|abhi|अभी|toh|तो)$/;
/** True when the words read as a visit of another type (the next visit, said during the switch question). */
function understandAs(text, type) { try { const r = understand(text, type).record || {}; return Object.keys(r).some((f) => f !== "type" && f !== "name"); } catch { return false; } }
/** True when the reader finds a value or a sign in the words (a sign said absent counts: it names which sign). */
function saysSomething(text) {
  try {
    const r = understand(text, TYPE).record || {};
    return Object.keys(r).some((f) => f !== "type" && f !== "name" && (f !== "symptoms" || Object.keys(r.symptoms || {}).length));
  } catch { return false; }
}
// a corrected value said on its own: "nahi nahi, 37.8"
const CORRECTION = /^(माफ़ कीजिए|माफ कीजिए|माफ़|माफ|maaf kijiye|nahi nahi|nahin nahin|नहीं नहीं|नही नही|नाही नाही|no no|sorry|सॉरी|maaf|galat|गलत|galti|चूक|chuk|चुकलं|chukla|wrong|not that|i mean)(?=\s|,|$)/i;
// words that say which field a number belongs to
const FIELD_WORD = /(wajan|vajan|vazan|weight|gram|kilo|\bkg\b|temp|taap|tap|bukhar|fever|degree|\bbp\b|saans|shwas|breath|\bhb\b|haemo|hemo|\bpad|\bdin\b|divas|\bday|hafte|week|mahin|month|वज|ग्राम|किलो|ताप|बुखार|डिग्री|बीपी|साँस|सांस|श्वास|हीमो|हिमो|पैड|पॅड|दिन|दिवस|हफ्त|आठवड|महिन|महीन)/i;
// a name with brackets, '=', digits or more than 3 words is not a name
const NAME_BAD = (v) => /[<>="'`{}\\/]|\d/.test(String(v)) || String(v).trim().split(/\s+/).length > 3;
const NAME_BLOCK = /^(chhodo|chodo|chhod|chod|soda|sod|bas|haan|han|nahi|nahin|nahi|save|sev|jatan|naya|navin|wapas|vapas|parat|aage|pudhe|skip|hoy|ho|ji|ok|theek|thik|rahne|rehne|rahu|baad|nantar|pata|mahit|sorry|galat|chuk)$/i;

/* ---------- icons (simple, so the screen reads without words) ---------- */
const ic = (body, w = 24) => `<svg class="ic" width="${w}" height="${w}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const CAL = `<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8 14h2M14 14h2M8 17h2"/>`;
const SCALE = `<path d="M5 20.5h14l-1.6-11H6.6z"/><circle cx="12" cy="6" r="2.4"/><path d="M12 13.5l2-2"/>`;
const THERMO = `<path d="M10 4.5a2 2 0 0 1 4 0v9.3a4 4 0 1 1-4 0z"/><path d="M12 10v6"/>`;
const ICON = {
  name: ic(`<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20.5c1.2-4 4-6 7.5-6s6.3 2 7.5 6"/>`),
  day: ic(CAL), weeks: ic(CAL), weight_g: ic(SCALE), weight_kg: ic(SCALE), temp_c: ic(THERMO), temp_f: ic(THERMO),
  resp_rate: ic(`<path d="M12 4v8M12 9c-1.5 1-2.5 1.5-3.5 1.5"/><path d="M8.5 7.5C6 8 4 11.5 4 16.5c0 2 1 3 2.5 3 2.5 0 4-1.5 4-4.5v-5"/><path d="M12 9c1.5 1 2.5 1.5 3.5 1.5"/><path d="M15.5 7.5C18 8 20 11.5 20 16.5c0 2-1 3-2.5 3-2.5 0-4-1.5-4-4.5v-5"/>`),
  feeding: ic(`<path d="M10 2.5h4M10.5 2.5v3l-2 2.5v11a2.5 2.5 0 0 0 2.5 2.5h2a2.5 2.5 0 0 0 2.5-2.5V8l-2-2.5v-3"/><path d="M8.5 12h7"/>`),
  bp_sys: ic(`<circle cx="12" cy="13" r="7.5"/><path d="M12 13l3.5-3"/><path d="M12 5.5V3.5M7 7.8 5.8 6.6M17 7.8l1.2-1.2"/>`),
  hb: ic(`<path d="M12 3.5c3 4 6 7.2 6 10.5a6 6 0 0 1-12 0c0-3.3 3-6.5 6-10.5z"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5"/>`),
  albumin: ic(`<path d="M9 3h6M10 3v12.5a2 2 0 0 0 4 0V3"/><path d="M10 10h4"/>`),
  fetal_movement: ic(`<circle cx="12" cy="12" r="8"/><circle cx="12" cy="11" r="2.6"/><path d="M8.6 16.5c1-1.4 2.1-2 3.4-2s2.4.6 3.4 2"/>`),
  pads: ic(`<rect x="7" y="3" width="10" height="18" rx="5"/><path d="M12 8.5c1.2 1.6 2 2.7 2 3.7a2 2 0 0 1-4 0c0-1 .8-2.1 2-3.7z"/>`),
  ifa_tablets: ic(`<rect x="3.5" y="8.5" width="17" height="7" rx="3.5" transform="rotate(-35 12 12)"/><path d="M9.5 8.5l5 7"/>`),
  other: ic(`<circle cx="12" cy="12" r="7.5"/><path d="M12 8v5M12 16h.01"/>`),
  speaker: ic(`<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>`, 20),
  tick: ic(`<path d="M5 12.5l4.5 4.5L19 7.5"/>`, 20),
  skip: ic(`<path d="M5 12h12M13 7l5 5-5 5"/>`, 20),
  mic: ic(`<rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" stroke="none"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4"/>`, 20),
  undo: ic(`<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>`, 20),
  question: ic(`<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.5a2.5 2.5 0 0 1 4.9.6c0 1.7-2.5 2.2-2.5 3.6M12 16.8h.01"/>`, 20),
  timer: ic(`<circle cx="12" cy="13" r="7.5"/><path d="M12 13V9M10 3h4"/>`, 20),
};

/* ---------- the record's fields, per visit ---------- */
const FEED = { good: "well", poor: "less", none: "not feeding" };
const FIELD = {
  name: ["Name", (r) => r.name],
  day: ["Days since birth", (r) => r.day != null ? `${r.day} day${r.day === 1 ? "" : "s"}` : null],
  weight_g: ["Weight", (r) => r.weight_g != null ? `${Number(r.weight_g).toLocaleString("en-IN")} g` : null],
  weight_kg: ["Weight", (r) => r.weight_kg != null ? `${r.weight_kg} kg` : null],
  temp_c: ["Temperature", (r) => r.temp_c != null ? `${r.temp_c} °C${r.temp_f != null ? ` (${r.temp_f} °F)` : ""}` : r.temp_f != null ? `${r.temp_f} °F` : null],
  resp_rate: ["Breaths a minute", (r) => r.resp_rate],
  feeding: ["Feeding", (r) => r.feeding ? FEED[r.feeding] || r.feeding : null],
  weeks: ["Pregnancy", (r) => r.weeks != null ? `${r.weeks} weeks` : r.month != null ? `month ${r.month}` : null],
  bp_sys: ["Blood pressure", (r) => r.bp_sys != null ? `${r.bp_sys}/${r.bp_dia ?? "?"}` : null],
  hb: ["Hb (g/dl)", (r) => r.hb],
  albumin: ["Urine albumin", (r) => r.albumin ? (/\d/.test(r.albumin) ? `${r.albumin}+` : r.albumin) : null],
  fetal_movement: ["Baby moving", (r) => r.fetal_movement === "not_yet" ? "not felt yet" : r.fetal_movement],
  pads: ["Pads a day", (r) => r.pads],
  ifa_tablets: ["Iron tablets", (r) => r.ifa_tablets],
};
// a Romanised caption under key labels when she works in Hindi or Marathi
const CAP = {
  hi: { name: "Naam", nbname: "Maa ka naam", day: "Din", nbday: "Bachche ki umar", weight_g: "Wajan", weight_kg: "Wajan", temp_c: "Taapmaan", resp_rate: "Saans / minute", feeding: "Doodh peena", weeks: "Hafte / mahina", bp_sys: "BP", hb: "Khoon (Hb)", albumin: "Peshab mein albumin", fetal_movement: "Pet mein bachcha hilna", pads: "Pad / din" },
  mr: { name: "Naav", nbname: "Aaiche naav", day: "Divas", nbday: "Balache vay", weight_g: "Vajan", weight_kg: "Vajan", temp_c: "Taapmaan", resp_rate: "Shwas / minit", feeding: "Doodh pine", weeks: "Aathavde / mahina", bp_sys: "BP", hb: "Rakt (Hb)", albumin: "Laghvit albumin", fetal_movement: "Potatil balachi halchal", pads: "Pad / divas" },
};
const caption = (k) => { const c = CAP[LANG]; if (!c) return ""; return (TYPE === "newborn" && k === "name" ? c.nbname : TYPE === "newborn" && k === "day" ? c.nbday : c[k]) || ""; };
const TILES = {
  newborn: [["name", "Mother's name"], ["day", "Baby's age"], ["weight_g"], ["temp_c"], ["resp_rate"], ["feeding"]],
  anc: [["name"], ["weeks"], ["bp_sys"], ["hb"], ["albumin"], ["fetal_movement"]],
  pnc: [["name"], ["day"], ["pads"], ["temp_c"], ["bp_sys"], ["hb"]],
};
const EXTRA = { anc: ["weight_kg", "ifa_tablets", "temp_c"], newborn: [], pnc: ["weight_kg"] };
const SKIP_GENERIC = new Set(["type", "symptoms", "bp_dia", "month", "name", "temp_f"]);
const pretty = (k) => k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
/** Every tile for this visit: the fixed ones, then anything else the record holds. */
function tileList(r = record, type = TYPE) {
  const out = TILES[type].map(([k, lab]) => [k, lab || FIELD[k][0], FIELD[k][1]]);
  const have = new Set(out.map(([k]) => k));
  for (const k of EXTRA[type] || []) if ((r[k] != null || (k === "temp_c" && r.temp_f != null)) && !have.has(k)) { out.push([k, FIELD[k][0], FIELD[k][1]]); have.add(k); }
  for (const [k, v] of Object.entries(r)) {
    if (have.has(k) || SKIP_GENERIC.has(k) || v == null || v === "" || typeof v === "object") continue;
    const f = FIELD[k];
    const lab = f ? f[0] : (typeof R.fieldLabel === "function" ? R.fieldLabel(k) : pretty(k));
    out.push([k, lab.replace(/^./, (c) => c.toUpperCase()), f ? f[1] : (x) => (x[k] === true ? "yes" : x[k] === false ? "no" : String(x[k]))]);
    have.add(k);
  }
  return out;
}
const TITLES = { newborn: "Newborn visit", anc: "Pregnancy visit", pnc: "Mother after birth" };
/* the record as a sheet: sections with their fields (anything else goes under "Also said"), and the unit each empty field shows */
const SHEET = {
  newborn: [["Mother and baby", ["name", "day"]], ["Measurements", ["weight_g", "temp_c", "resp_rate"]], ["Feeding", ["feeding"]]],
  anc: [["Mother", ["name", "weeks"]], ["Measurements", ["bp_sys", "hb", "albumin", "weight_kg", "temp_c"]], ["Baby and tablets", ["fetal_movement", "ifa_tablets"]]],
  pnc: [["Mother", ["name", "day"]], ["Measurements", ["pads", "temp_c", "bp_sys", "hb", "weight_kg"]]],
};
const UNIT = { day: "days", weight_g: "g", weight_kg: "kg", temp_c: "°C", resp_rate: "/min", weeks: "weeks", bp_sys: "mmHg" };
const FLAG_IC = `<svg class="fi" width="13" height="13" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4.5 21 19.5H3z"/><path d="M12 10v4.5M12 17.2v.1"/></svg>`;
const SYM_LABEL = {
  bp_said_high: "BP said to be high, not measured",
  bleeding: "bleeding", leaking_fluid: "water leaking", convulsions: "fits", severe_headache: "severe headache", blurred_vision: "blurred vision", swelling_face_hands: "swollen face or hands",
  swelling_feet: "swollen feet", fever: "fever", breathless: "breathless", abdominal_pain: "stomach pain", vomiting: "vomiting", dizziness: "giddiness (dizziness)", burning_urine: "burning urine", foul_discharge: "foul discharge",
  heavy_bleeding: "heavy bleeding", abnormal_speech: "strange speech", breast_problem: "breast problem", chest_indrawing: "chest indrawing", lethargy: "moves only when touched", jaundice: "jaundice",
  jaundice_palms_soles: "yellow palms or soles", blood_stool: "blood in stool", cord_pus: "cord infection", skin_pustules: "skin pustules", eye_discharge: "eye discharge", cold_to_touch: "cold to touch",
  hot_to_touch: "hot to touch", weak_cry: "weak cry", diarrhoea: "loose motions", difficulty_breathing: "difficulty breathing",
};
const symLabel = (k) => { let s = null; try { s = typeof R.symptomLabel === "function" ? R.symptomLabel(TYPE, k) : null; } catch {} return SYM_LABEL[k] || (s ? s.charAt(0).toLowerCase() + s.slice(1) : k.replace(/_/g, " ")); };
// spoken names of signs: [Hindi, Marathi]
const SYM_SAY = {
  bp_said_high: ["बीपी ज़्यादा बताया, नापा नहीं", "बीपी जास्त सांगितला, मोजला नाही"],
  bleeding: ["खून जाना", "रक्तस्राव"], leaking_fluid: ["पानी जाना", "पाणी जाणे"], convulsions: ["झटके", "झटके"], severe_headache: ["तेज़ सिरदर्द", "खूप डोकेदुखी"], blurred_vision: ["धुंधला दिखना", "अंधुक दिसणे"],
  swelling_face_hands: ["चेहरे या हाथों पर सूजन", "चेहऱ्यावर किंवा हातावर सूज"], swelling_feet: ["पैरों में सूजन", "पायावर सूज"], fever: ["बुखार", "ताप"], breathless: ["साँस फूलना", "धाप लागणे"],
  abdominal_pain: ["पेट दर्द", "पोटदुखी"], vomiting: ["उल्टी", "उलटी"], dizziness: ["चक्कर", "चक्कर"], burning_urine: ["पेशाब में जलन", "लघवीला जळजळ"], foul_discharge: ["बदबूदार पानी", "घाण वासाचं पाणी"], calf_pain: ["पिंडली में दर्द", "पोटरीत दुखणे"],
  heavy_bleeding: ["बहुत खून जाना", "जास्त रक्तस्राव"], abnormal_speech: ["अजीब बोलना", "विचित्र बोलणे"], breast_problem: ["स्तन में तकलीफ़", "स्तनाचा त्रास"], chest_indrawing: ["पसली चलना", "छाती आत ओढणे"],
  lethargy: ["सिर्फ़ छूने पर हिलना", "हात लावल्यावरच हालचाल करणे"], jaundice: ["पीलिया", "कावीळ"], jaundice_palms_soles: ["हथेली-तलवों का पीला होना", "तळहात-तळपाय पिवळे होणे"], blood_stool: ["मल में खून", "शौचात रक्त"],
  cord_pus: ["नाल में मवाद", "नाळेला पू"], skin_pustules: ["फुंसियाँ", "पुटकुळ्या"], eye_discharge: ["आँख से पानी", "डोळ्यातून स्राव"], cold_to_touch: ["छूने पर ठंडा", "स्पर्शाला थंड"],
  hot_to_touch: ["छूने पर गरम", "स्पर्शाला गरम"], weak_cry: ["कमज़ोर रोना", "बारीक आवाजात रडणे"], diarrhoea: ["दस्त", "जुलाब"], difficulty_breathing: ["साँस लेने में तकलीफ़", "श्वास घ्यायला त्रास"],
};
const symSay = (k) => LANG === "en" ? symLabel(k) : (SYM_SAY[k]?.[LANG === "hi" ? 0 : 1] || symLabel(k));
// which field a flag points at, so the tile turns red or amber
const FLAG_FIELD = {
  anc_imminent_eclampsia: "bp_sys", anc_preeclampsia: "bp_sys", anc_hypertension: "bp_sys", anc_severe_anaemia: "hb", anc_moderate_anaemia: "hb", anc_mild_anaemia: "hb", anc_fetal_movement: "fetal_movement",
  nb_very_low_weight: "weight_g", nb_low_weight: "weight_g", nb_fever: "temp_c", nb_hypothermia: "temp_c", nb_fast_breathing: "resp_rate", nb_not_feeding: "feeding", nb_poor_feeding: "feeding",
  pnc_heavy_bleeding: "pads", pnc_high_fever: "temp_c", pnc_fever: "temp_c", anc_high_fever: "temp_c", anc_fever: "temp_c",
};
const flagField = (code) => FLAG_FIELD[code] || (/hypertension|eclampsia|_bp/.test(code) ? "bp_sys" : /anaemia|_hb/.test(code) ? "hb" : /weight/.test(code) ? (TYPE === "newborn" ? "weight_g" : "weight_kg") : /fever|hypothermia|temp/.test(code) ? "temp_c" : null);
const isUrgent = (f) => f.severity === "refer_now" && f.urgent === true;

/* ---------- what the phone asks for when something is missing ---------- */
// [field, anchor word put in front of a short answer, question, symptoms (for the danger list), alternative fields, yes/no?, timed seconds]
const NAME_Q = {
  newborn: { en: "What is the mother's name?", hi: "माँ का नाम क्या है?", mr: "आईचं नाव काय आहे?" },
  anc: { en: "What is her name?", hi: "उनका नाम क्या है?", mr: "त्यांचं नाव काय आहे?" },
  pnc: { en: "What is her name?", hi: "उनका नाम क्या है?", mr: "त्यांचं नाव काय आहे?" },
};
const ASK = {
  newborn: [
    ["name", "", NAME_Q.newborn],
    ["weight_g", "वजन", { en: "What is the baby's weight?", hi: "बच्चे का वज़न कितना है?", mr: "बाळाचं वजन किती आहे?" }],
    ["temp_c", "तापमान", { en: "What is the baby's temperature?", hi: "बच्चे का तापमान कितना है?", mr: "बाळाचं तापमान किती आहे?" }, null, ["temp_c", "temp_f"]],
    ["resp_rate", "साँस", { en: "Count the baby's breaths for one minute. I will tell you when the minute is up.", hi: "एक मिनट बच्चे की साँसें गिनिए। मिनट पूरा होने पर मैं बताऊँगी।", mr: "एक मिनिट बाळाचे श्वास मोजा. मिनिट संपल्यावर मी सांगेन." }, null, null, false, 60],
    ["feeding", "", { en: "Is the baby feeding well?", hi: "क्या बच्चा दूध ठीक से पी रहा है?", mr: "बाळ दूध नीट पितं का?" }, null, null, true],
    ["danger", "", { en: "Any fits, chest indrawing, yellow palms, or does the baby move only when touched?", hi: "कोई झटके, पसली चलना, हथेली पीली, या बच्चा छूने पर ही हिलता है?", mr: "झटके, छाती आत ओढणे, तळवे पिवळे, किंवा बाळ स्पर्श केल्यावरच हलतं, असं काही आहे का?" }, ["convulsions", "chest_indrawing", "jaundice_palms_soles", "lethargy"], null, true],
  ],
  anc: [
    ["name", "", NAME_Q.anc],
    ["bp_sys", "बीपी", { en: "What is her blood pressure?", hi: "बीपी कितना है?", mr: "बीपी किती आहे?" }],
    ["hb", "हीमोग्लोबिन", { en: "Did you check her Hb (haemoglobin)?", hi: "हीमोग्लोबिन कितना है?", mr: "हिमोग्लोबिन किती आहे?" }],
    ["weeks", "", { en: "How many weeks, or which month?", hi: "कितने हफ्ते, या कौन सा महीना?", mr: "किती आठवडे, किंवा कितवा महिना?" }, null, ["weeks", "month"]],
    ["fetal_movement", "", { en: "Is the baby moving well?", hi: "पेट में बच्चा ठीक हिल रहा है?", mr: "पोटातलं बाळ नीट हलतं का?" }, null, null, true],
    ["danger", "", { en: "Any bleeding, fits, severe headache, or blurred vision?", hi: "कोई खून जाना, झटके, तेज़ सिरदर्द, या धुंधला दिखना?", mr: "रक्तस्राव, झटके, खूप डोकेदुखी, किंवा अंधुक दिसणे, असं काही आहे का?" }, ["bleeding", "severe_headache", "blurred_vision", "convulsions"], null, true],
    ["danger", "", { en: "Any water leaking, fever, swelling of the face or hands, stomach pain, or breathlessness?", hi: "कोई पानी जाना, बुखार, चेहरे या हाथों पर सूजन, पेट दर्द, या साँस फूलना?", mr: "पाणी जाणे, ताप, चेहऱ्यावर किंवा हातावर सूज, पोटदुखी, किंवा धाप लागणे, असं काही आहे का?" }, ["leaking_fluid", "fever", "swelling_face_hands", "abdominal_pain", "breathless"], null, true, 0, "danger:2"],
  ],
  pnc: [
    ["name", "", NAME_Q.pnc],
    ["day", "", { en: "How many days since the delivery?", hi: "डिलीवरी को कितने दिन हुए?", mr: "प्रसूतीला किती दिवस झाले?" }],
    ["pads", "पैड", { en: "How many pads a day?", hi: "दिन में कितने पैड?", mr: "दिवसाला किती पॅड?" }],
    ["temp_c", "तापमान", { en: "What is her temperature?", hi: "तापमान कितना है?", mr: "तापमान किती आहे?" }, null, ["temp_c", "temp_f"]],
    ["bp_sys", "बीपी", { en: "What is her blood pressure?", hi: "बीपी कितना है?", mr: "बीपी किती आहे?" }],
    ["hb", "हीमोग्लोबिन", { en: "Did you check her Hb (haemoglobin)?", hi: "हीमोग्लोबिन कितना है?", mr: "हिमोग्लोबिन किती आहे?" }],
    ["danger", "", { en: "Any heavy bleeding, fits, blurred vision, severe headache, or foul discharge?", hi: "कोई बहुत खून जाना, झटके, धुंधला दिखना, तेज़ सिरदर्द, या बदबूदार पानी?", mr: "जास्त रक्तस्राव, झटके, अंधुक दिसणे, खूप डोकेदुखी, किंवा घाण वासाचं पाणी, असं काही आहे का?" }, ["convulsions", "blurred_vision", "severe_headache", "foul_discharge", "heavy_bleeding"], null, true],
    ["danger", "", { en: "Any breathlessness, stomach pain, or pain in the calf?", hi: "कोई साँस फूलना, पेट दर्द, या पिंडली में दर्द?", mr: "धाप लागणे, पोटदुखी, किंवा पोटरीत दुखणे, असं काही आहे का?" }, ["breathless", "abdominal_pain", "calf_pain"], null, true, 0, "danger:2"],
  ],
};
// the anchor word put before a bare answer to "Did you say day 400?" (kept out of ANCHOR, which also lists the fields a correction may change)
const DOUBT_ANCHOR = { day: "दिन", month: "महीना" };
const ANCHOR = { birth_weight_g: "janam ke samay wajan", temp: "तापमान", bp: "बीपी", weight_g: "वजन", weight_kg: "वजन", temp_c: "तापमान", temp_f: "तापमान", resp_rate: "साँस", bp_sys: "बीपी", bp_dia: "बीपी", hb: "हीमोग्लोबिन", pads: "पैड" };
const SAY_FIELD = { temp: ["तापमान", "तापमान", "temperature"], bp: ["बीपी", "बीपी", "BP"], weight_g: ["वज़न", "वजन", "weight"], weight_kg: ["वज़न", "वजन", "weight"], temp_c: ["तापमान", "तापमान", "temperature"], temp_f: ["तापमान", "तापमान", "temperature"], resp_rate: ["साँस", "श्वास", "breaths"], bp_sys: ["बीपी", "बीपी", "BP"], bp_dia: ["बीपी", "बीपी", "BP"], hb: ["हीमोग्लोबिन", "हिमोग्लोबिन", "Hb"], pads: ["पैड", "पॅड", "pads"], day: ["दिन", "दिवस", "days"], weeks: ["हफ्ते", "आठवडे", "weeks"], month: ["महीना", "महिना", "month"] };
const fieldsOf = (row) => row[4] || [row[0]];
/** This visit's questions; the danger list comes from the rules' grouped checks (ASK_CHECKS) when they exist. */
function rowsFor(type = TYPE) {
  const base = ASK[type];
  // ASK_CHECKS mixes question polarity ("feeding well?" vs "any fits?"), so a bare "nahi" cannot be
  // read as "every sign absent": the built-in danger rows stay until the checks say which answer is a danger
  const checks = USE_ASK_CHECKS ? R.ASK_CHECKS?.[type] : null;
  if (!Array.isArray(checks) || !checks.length) return base;
  const rows = base.filter((r) => r[0] !== "danger");
  checks.forEach((c, i) => rows.push(["danger", "", { en: c.en, hi: c.hi || c.en, mr: c.mr || c.en }, c.codes || [], null, true, 0, `danger:${i}`, c.roman || null]));
  return rows;
}
const USE_ASK_CHECKS = false;
const rowKey = (row) => row[7] || row[0];
/** Danger signs not fully asked: still open, given up on after reprompts, or "not checked". */
function dangerOpen() {
  return rowsFor().some((r) => r[0] === "danger" && (r[3] || []).some((c) => !(record.symptoms && c in record.symptoms)) && !notChecked.has(rowKey(r)));
}
function missing() {
  return rowsFor().filter((row) => {
    const [field, , , syms] = row;
    if (skipped.has(rowKey(row)) || notChecked.has(rowKey(row)) || skipped.has(field) && field !== "danger" || notChecked.has(field) && field !== "danger") return false;
    // the danger row stays open until every sign it names has an answer; one sign said doesn't answer the others
    if (field === "danger") return (syms || []).some((s) => !(record.symptoms && s in record.symptoms));
    // the baby's movement is asked only from about 20 weeks: before that it is not felt yet
    if (field === "fetal_movement" && ((record.weeks != null && record.weeks < 20) || (record.weeks == null && record.month != null && record.month < 5))) return false;
    return !fieldsOf(row).some((f) => record[f] != null);
  });
}
const doubtKey = (d) => (d.field === "severity" ? `severity:${d.code}` : d.field);
/** The next thing the phone needs: a half-heard value first, then a missing field. */
function nextQuestion() {
  for (const d of Object.values(doubts)) {
    const k = doubtKey(d);
    if (skipped.has("doubt:" + k)) continue;
    const say = d.say || {};
    if (d.field === "severity") {
      const lab = symSay(d.code);
      const q = { en: d.say_en || say.en || `Is the ${symLabel(d.code)} severe?`, hi: say.hi || d.say_hi || `क्या ${lab} बहुत ज़्यादा है?`, mr: say.mr || d.say_mr || `${lab} खूप जास्त आहे का?` };
      return { key: "doubt:" + k, field: "severity", code: d.code, fields: [], prefix: "", q, doubt: d, yesno: true };
    }
    const lab = SAY_FIELD[d.field];
    const hi = say.hi || d.say_hi || (lab ? `${lab[0]} ठीक से समझ नहीं आया। फिर से बताइए।` : "ठीक से समझ नहीं आया। फिर से बताइए।");
    const mr = say.mr || d.say_mr || (lab ? `${lab[1]} नीट समजलं नाही. पुन्हा सांगा.` : "नीट समजलं नाही. पुन्हा सांगा.");
    const en = d.say_en || say.en || `Say the ${(FIELD[d.field]?.[0] || pretty(d.field)).toLowerCase()} again.`;
    const fields = d.field === "temp" ? ["temp_c", "temp_f"] : d.field === "bp" ? ["bp_sys", "bp_dia"] : [d.field];
    return { key: "doubt:" + k, field: d.field, fields, prefix: ANCHOR[d.field] || DOUBT_ANCHOR[d.field] || "", q: { en, hi, mr }, doubt: d, yesno: /^(did|is|are|was)\b/i.test(en) };
  }
  // with a go-now referral open, the one-minute breath count is not asked: the baby is leaving (it stays "not asked")
  const row = missing().find((r) => !(r[6] && flags.some(isUrgent)));
  if (row) {
    // a danger question she has partly answered asks only for the signs still open ("And fits or blurred vision?")
    if (row[0] === "danger" && row[3]?.length) {
      const open = row[3].filter((c) => !(record.symptoms && c in record.symptoms));
      if (open.length && open.length < row[3].length) {
        // English names that read as nouns in "Any of these too: …" (the screen labels "moves only when touched", "yellow palms or soles" do not)
        const EN_SAY = { lethargy: "the baby moving only when touched", jaundice_palms_soles: "yellow palms and soles", swelling_face_hands: "swelling of the face or hands", breathless: "breathlessness", leaking_fluid: "water leaking", calf_pain: "pain in the calf" };
        const list = (l) => open.map((c) => l === "en" ? (EN_SAY[c] || symLabel(c)) : (SYM_SAY[c]?.[l === "hi" ? 0 : 1] || symLabel(c)));
        const join = (xs, or) => xs.length > 1 ? xs.slice(0, -1).join(", ") + (or === "or" && xs.length > 2 ? "," : "") + ` ${or} ` + xs[xs.length - 1] : xs[0];
        // one sign left is asked by itself ("इनमें से" needs a list)
        const q = open.length > 1
          ? { en: `Any of these too: ${join(list("en"), "or")}?`, hi: `और क्या इनमें से कुछ है: ${join(list("hi"), "या")}?`, mr: `आणि यापैकी काही आहे का: ${join(list("mr"), "किंवा")}?` }
          : { en: `And this one: ${list("en")[0]}?`, hi: `और ${list("hi")[0]}, ऐसा कुछ है?`, mr: `आणि ${list("mr")[0]}, असं काही आहे का?` };
        return { key: rowKey(row), askKey: rowKey(row) + "|" + open.join(","), field: "danger", fields: fieldsOf(row), prefix: row[1], q, syms: open, yesno: true, timed: 0, roman: { hi: romanize(q.hi), mr: romanize(q.mr) } };
      }
    }
    return { key: rowKey(row), field: row[0], fields: fieldsOf(row), prefix: row[1], q: row[2], syms: row[3], yesno: !!row[5], timed: row[6] || 0, roman: row[8] || null };
  }
  // then anything extra the rules want (for a newborn: the birth weight from the MCP card)
  const e = extras()[0];
  if (!e) return null;
  return { key: "extra:" + e.field, field: e.field, fields: [e.field], prefix: ANCHOR[e.field] || "", q: { en: e.say_en, hi: e.say_hi || e.say_en, mr: e.say_mr || e.say_en }, roman: e.sayRoman || null, extra: true };
}
function extras() {
  if (typeof R.askExtra !== "function") return [];
  try { return (R.askExtra(record) || []).filter((e) => e && e.field && record[e.field] == null && !skipped.has(e.field) && !notChecked.has(e.field)); } catch { return []; }
}

/* ---------- examples (in Roman letters; the reader takes Devanagari too) ---------- */
const EXAMPLES = {
  newborn: [
    ["Hindi", "hi", "Sunita ka baby, saat din ka hai. Wajan ek kilo saat sau gram. Doodh kam pee raha hai, aur pasli chal rahi hai.", "Sunita's baby, 7 days old. Weight 1 kg 700 g. Feeding less, and the chest pulls in."],
    ["Marathi", "mr", "Rekhache baal, tisra divas. Vajan don kilo teenshe gram. Doodh neet pitay, taap nahi. Naal suklee aahe.", "Rekha's baby, day 3. Weight 2.3 kg. Feeding well, no fever. The cord is dry."],
    ["English", "en", "Meera's baby, day five, temperature 38.2, breathing 66 a minute, not able to feed.", ""],
  ],
  anc: [
    ["Hindi", "hi", "Meena, battees hafte. BP ek sau chalis by nabbe, nahi nahi, ek sau pachaas by sau. Albumin do plus. Sar mein bahut dard hai.", "Meena, 32 weeks. BP 140 over 90, no no, 150 over 100. Albumin 2+. Bad headache."],
    ["Hindi", "hi", "Rajni, aathva mahina, Hb saadhe chhe hai, saans phoolti hai, bachcha theek hil raha hai.", "Rajni, 8th month, Hb 6.5, gets breathless, the baby is moving well."],
    ["English", "en", "Lalita, 38 weeks, water leaking since last night, baby moving less, BP 118 by 76.", ""],
  ],
  pnc: [
    ["Hindi", "hi", "Sudha, delivery ko paanch din hue, din mein chhe pad badal rahi hai, chakkar aate hain.", "Sudha, 5 days since delivery, changing 6 pads a day, feels dizzy."],
    ["English", "en", "Hema, day 3 after delivery, temperature 98.6, two pads a day, no fever, no foul smell, no fits.", ""],
  ],
};

/* ---------- speaking: one line after another, the mic paused meanwhile ---------- */
let chain = Promise.resolve(), gen = 0;
function say(text, { now = false, lang = LANG } = {}) {
  if (!text) return chain;
  if (now) { gen++; hush(); chain = Promise.resolve(); }
  const my = gen;
  chain = chain.then(() => (my === gen ? speak(text, lang) : null));
  return chain;
}
function quiet() { gen++; hush(); chain = Promise.resolve(); }

/* ---------- drawing ---------- */
function highlightUtterance(u, i) {
  const spans = Object.entries(evidence).filter(([, e]) => e.u === i).map(([f, e]) => ({ f, ...e })).sort((a, b) => a.start - b.start);
  let out = "", at = 0;
  const text = u.text;
  const dangerFields = new Set(flags.filter((x) => x.severity === "refer_now").map((x) => flagField(x.code)).filter(Boolean));
  const dangerSyms = new Set(flags.filter((x) => x.severity === "refer_now").flatMap((x) => Object.keys(record.symptoms || {}).filter((s) => record.symptoms[s] === true && symptomFlag(s) === x.code)));
  for (const sp of spans) {
    if (sp.start < at) continue;
    out += esc(romanize(text.slice(at, sp.start)));
    const sym = sp.f.startsWith("symptoms.") ? sp.f.slice(9) : null;
    const neg = sym && record.symptoms?.[sym] === false;
    const danger = dangerFields.has(sp.f) || (sp.f === "bp_dia" && dangerFields.has("bp_sys")) || (sym && dangerSyms.has(sym));
    out += `<mark data-f="${esc(sp.f)}" class="${neg ? "neg" : ""} ${danger ? "danger" : ""}">${esc(romanize(text.slice(sp.start, sp.end)))}</mark>`;
    at = sp.end;
  }
  out += esc(romanize(text.slice(at)));
  return `<p class="said">${out}</p>`;
}
const symCache = new Map();
function symptomFlag(sym) {
  const k = TYPE + ":" + sym;
  if (!symCache.has(k)) {
    const probe = { type: TYPE, symptoms: { [sym]: true } };
    if (sym === "jaundice") probe.day = 0;
    let code;
    try { code = checkRecord(probe).map((f) => f.code)[0]; } catch {}
    symCache.set(k, code);
  }
  return symCache.get(k);
}
/** Signs said present that no rule flags: these go to the nurse as "noted". */
const BP_SAID = { code: "bp_said_high", label_en: "BP said to be high, not measured" };
const bpSaidOpen = () => bpSaidHigh && record.bp_sys == null && (TYPE === "anc" || TYPE === "pnc");
function notedSigns() {
  const said = bpSaidOpen() ? [BP_SAID] : [];
  if (typeof R.noted === "function") { try { return [...(R.noted(record, flags) || []), ...said]; } catch { /* fall through */ } }
  const fired = new Set(flags.map((f) => f.code));
  return [...Object.entries(record.symptoms || {}).filter(([k, v]) => v === true && !(symptomFlag(k) && fired.has(symptomFlag(k)))).map(([code]) => ({ code, label_en: symLabel(code) })), ...said];
}
// the one big line the alert leads with comes from the rule's own urgent field (bigLine, in ask.js)
const stampHTML = (refer, press = true) => refer.length && refer.every((f) => f.quiet) ? `<span class="stamp ${press ? "press" : ""}">STAY WITH HER · 14416</span>` : refer.some(isUrgent) ? `<span class="stamp urgent ${press ? "press" : ""}">GO NOW · 108</span>` : `<span class="stamp ${press ? "press" : ""}">REFER TODAY</span>`;
const whyBox = (f) => `<details class="why"><summary>Why</summary><p>${esc(f.why)}${f.from === "transcript" ? " (heard in what was said; check it)" : ""} <span class="src">Source: ${esc(f.source)} · rule id: ${esc(f.code)}</span></p></details>`;
const hearBtn = (what, label = "Hear it again", en = null) => `<button class="hear" type="button" data-hear="${what}" aria-label="${esc(label)}">${ICON.speaker}<span>${esc(label)}${en && en !== label ? `<small class="en-gloss">${esc(en)}</small>` : ""}</span></button>`;
/** A screen word in her language with the English under it (hi/mr only). */
const lab = (k) => `${esc(t(k))}${LANG !== "en" && UI.en[k] && UI.en[k] !== t(k) ? `<small class="en-gloss">${esc(UI.en[k])}</small>` : ""}`;
const isPhone = () => matchMedia("(max-width: 980px)").matches;

/** "6 mein se 2 baaki (2 of 6 still missing)" */
function missingText(n, of) {
  return LANG === "hi" ? `${of} mein se ${n} baaki (${n} of ${of} still missing)` : LANG === "mr" ? `${of} paiki ${n} baki (${n} of ${of} still missing)` : `${n} of ${of} still missing`;
}
/** The alert's main line in her language, in Roman letters (from the rule when it has one, else its spoken line). */
function alertRoman(groups) {
  if (LANG === "en" || !groups.length) return {};
  const g = groups[0], f = [...g.flags].sort((a, b) => (isUrgent(b) ? 1 : 0) - (isUrgent(a) ? 1 : 0))[0] || {};
  const pick = (o) => (o && typeof o === "object" ? o[LANG] : null);
  const cap = (s) => String(s).replace(/(^|[.!?]\s+)([a-z])/g, (m, a, b) => a + b.toUpperCase());
  const raw = pick(g.whereRoman) || pick(f.whereRoman) || pick(f.sayRoman) || pick(f.roman) || (f.say?.[LANG] ? romanize(f.say[LANG]) : null);
  const main = raw ? cap(raw) : null;
  const otwRaw = pick(g.onTheWayRoman) || pick((R.firstAidFlag(g.flags) || f).onTheWayRoman);
  const otw = Array.isArray(otwRaw) ? otwRaw.map(cap) : otwRaw ? cap(otwRaw) : null;
  return { main, otw };
}
function render() {
  // spoken words
  $("#said").innerHTML = utter.length ? utter.map(highlightUtterance).join("") : `<p class="said faint">Nothing heard yet. Tap the mic and speak, or try a sample visit.</p><div class="empty-acts"><a class="btn small ghost" href="#examples">Try an example</a><a class="btn small ghost" href="#type-box" data-open-type>Type it</a></div>`;
  $("#said [data-open-type]")?.addEventListener("click", () => { $("#type-box").open = true; setTimeout(() => $("#typed").focus(), 30); });
  $("#said-note").textContent = utter.some((u) => /[ऀ-ॿ]/.test(u.text)) ? "Shown in Roman letters" : "";
  // tiles
  $("#record-title").textContent = t("titles")[TYPE];
  const tiles = tileList();
  const level = {};
  for (const f of flags) { const fld = flagField(f.code); if (fld) level[fld] = level[fld] === "danger" || f.severity === "refer_now" ? "danger" : "watch"; }
  let filled = 0;
  // the sheet: sections in a label column, numbered fields, the value large, her words under it (filled in by stage.js)
  const secs = (SHEET[TYPE] || []).map(([title, keys]) => [title, tiles.filter(([k]) => keys.includes(k))]);
  const rest = tiles.filter(([k]) => !(SHEET[TYPE] || []).some(([, keys]) => keys.includes(k)));
  if (rest.length) secs.push(["Also said", rest]);
  const flagOf = {};
  for (const f of flags) { const fld = flagField(f.code); if (fld && (!flagOf[fld] || f.severity === "refer_now")) flagOf[fld] = f; }
  const askF = asking && !saved ? (asking.fields || [asking.field]) : [];
  let no = 0;
  const cell = ([k, label, fmt]) => {
    const v = fmt(record);
    const has = v != null && v !== "";
    if (has) filled++;
    const isNew = has && !lastFilled.has(k + ":" + v);
    const state = has ? "" : notChecked.has(k) ? "not checked" : skipped.has(k) ? "skipped" : "";
    const doubt = doubts[k] || (k === "bp_sys" && (doubts.bp_dia || doubts.bp)) || (k === "temp_c" && doubts.temp);
    const cap = caption(k);
    const isAsk = !has && (askF.includes(k) || (k === "temp_c" && askF.includes("temp_f")) || (k === "weeks" && askF.includes("month")));
    const m = has && k !== "albumin" ? /^(-?\d[\d.,/?]*)\s*(.*)$/.exec(String(v)) : null;
    const val = m ? (/^\d{4,}$/.test(m[1]) ? Number(m[1]).toLocaleString("en-IN") : m[1]) : has ? String(v).replace(/^./, (c) => c.toUpperCase()) : "";
    const unit = m ? m[2] || UNIT[k] || "" : has ? "" : UNIT[k] || "";
    const fl = flagOf[k];
    const flag = fl ? `<span class="flag ${fl.severity === "refer_now" ? (isUrgent(fl) ? "lv-go" : "lv-refer") : "lv-watch"}">${fl.severity === "refer_now" ? (isUrgent(fl) ? "Go now" : "Refer today") : "Watch"}</span><span class="freason">${esc(fl.title)}</span>` : doubt ? `<span class="flag check">${esc(t("check"))}</span>` : "";
    const note = has ? "" : isAsk ? "Asking now" : state ? state.replace(/^./, (c) => c.toUpperCase()) : utter.length ? "Not said" : "";
    return `<div class="tile field ${has ? "filled tap" : "empty"} ${level[k] || ""} ${fl ? "flagged" : ""} ${isNew ? "new" : ""} ${doubt ? "doubt" : ""} ${isAsk ? "asking" : ""}" data-f="${k}" ${has ? 'role="button" tabindex="0"' : ""} aria-label="${esc(label)}: ${esc(has ? v : state || "not said")}">
      <small class="fh"><span class="fno">${++no}</span><span class="fl">${esc(label)}${cap ? `<i class="cap">${esc(cap)}</i>` : ""}</span>${flag}</small><b class="fv ${has ? "" : "empty"}"><span class="v ${m ? "num" : "txt"}">${esc(val)}</span>${unit ? `<span class="u">${esc(unit)}</span>` : ""}</b><span class="fs" data-q="${k}">${esc(note)}</span></div>`;
  };
  $("#tiles").innerHTML = secs.filter(([, c]) => c.length).map(([title, c]) => `<section class="sec"><div class="sec-h"><b>${esc(title)}</b></div><div class="sec-f" data-cols="${c.length === 1 ? 1 : c.length === 2 || c.length === 4 ? 2 : 3}">${c.map(cell).join("")}</div></section>`).join("");
  lastFilled = new Set(tiles.map(([k, , fmt]) => k + ":" + fmt(record)));
  $("#filled-count").textContent = `${filled} of ${tiles.length} filled`;
  // symptoms
  const sy = Object.entries(record.symptoms || {});
  const refSyms = new Set(flags.filter((f) => f.severity === "refer_now").map((f) => f.code));
  const watchSyms = new Set(flags.filter((f) => f.severity === "watch").map((f) => f.code));
  $("#syms").innerHTML = sy.map(([k, v], i) => {
    const code = v ? symptomFlag(k) : null;
    const cls = v ? (code && refSyms.has(code) ? "yes" : code && watchSyms.has(code) ? "yes watch" : "yes noted") : "no";
    const name = symLabel(k).replace(/^./, (c) => c.toUpperCase());
    const tag = !v ? "" : cls === "yes" ? `<span class="flag ${flags.some((f) => f.code === code && isUrgent(f)) ? "lv-go" : "lv-refer"}">${flags.some((f) => f.code === code && isUrgent(f)) ? "Go now" : "Refer today"}</span>` : cls === "yes watch" ? `<span class="flag lv-watch">Watch</span>` : `<span class="flag lv-noted">Noted</span>`;
    return `<span class="sym ${cls}" data-f="symptoms.${k}" role="button" tabindex="0" aria-label="${esc(name)}: ${v ? "yes" : "no"}"><span class="fh"><span class="fno">${tiles.length + i + 1}</span><span class="fl">${esc(name)}</span>${tag}</span><b class="sv">${v ? "Yes" : "No"}</b><span class="fs" data-q="symptoms.${k}"></span></span>`;
  }).join("");
  // tap a tile to light its words
  document.querySelectorAll("[data-f].tap, .sym[data-f]").forEach((el) => {
    const go = () => { const f = el.dataset.f; document.querySelectorAll(`mark[data-f="${f}"], mark[data-f="${f === "bp_sys" ? "bp_dia" : f}"]`).forEach((m) => { m.classList.add("flash"); setTimeout(() => m.classList.remove("flash"), 1200); }); };
    el.addEventListener("click", go); el.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), go()));
  });
  // alert
  const refer = flags.filter((f) => f.severity === "refer_now"), watch = flags.filter((f) => f.severity === "watch");
  const noted = notedSigns();
  const anyYes = sy.some(([, v]) => v === true);
  const enough = filled >= 3 || sy.length >= 2;
  let html = "";
  if (refer.length) {
    // one action, said once; the signs as short lines under it (same component on the slip and the board)
    const groups = groupAlerts(flags, TYPE, R.groupFlags);
    // by default: the stamp, one big action line and a call + hear-again pair; the rest behind "Kyun? / Why"
    const title = `${refer[0].title}${refer.length > 1 ? ` and ${refer.length - 1} other danger sign${refer.length > 2 ? "s" : ""}` : ""}`;
    // a sober block at the top of the sheet: a red strip with the verdict, her-language line, Call 108, the reasons and the source
    const reasons = [...new Set(refer.map((f) => f.title))];
    const src = String((refer.find(isUrgent) || refer[0]).source || "").split(/[;(]/)[0].trim();
    html += `<div class="alert refer ${refer.some(isUrgent) ? "urgent" : ""}" id="alert-refer" tabindex="-1" aria-label="${esc(title)}"><div class="alert-head"><h3 class="sr">${esc(title)}</h3>${FLAG_IC}${stampHTML(refer)}<span class="alert-n">${refer.length} reason${refer.length > 1 ? "s" : ""}</span></div>
      ${referHTML(groups, { ...alertRoman(groups), title, hear: hearBtn("refer", t("hearAgain"), LANG === "en" ? null : tEn("hearAgain")) })}<div class="alert-why">${reasons.map((r) => `<span>${esc(r)}</span>`).join("")}${src ? `<em class="alert-src">Source <b>${esc(src)}</b></em>` : ""}</div></div>`;
  }
  if (refused && !saved) html += `<div class="alert refused-strip" role="status"><p><b>Family said no.</b> 108 is free; the nurse is told now and follows up today.</p></div>`;
  if (watch.length) {
    html += `<div class="alert watch"><h3>${refer.length ? "Also watch" : "No danger sign, but watch"}</h3><ul>${watch.map((f) => `<li><b>${esc(f.title)}.</b> ${refer.length ? "Tell the hospital team too, and follow it up after the hospital visit." : esc(f.action)}${whyBox(f)}</li>`).join("")}</ul>${hearBtn("watch", t("hearAgain"))}</div>`;
  }
  for (const c of cross.filter((c) => c.flags.length)) {
    const cr = c.flags.filter((f) => f.severity === "refer_now"), top = cr[0] || c.flags[0];
    const who = c.who === "mother" ? "the mother" : "the baby";
    const way = R.firstAid(c.flags), go = cr.some(isUrgent);
    const call = go ? `<a class="btn call" href="tel:108"><span>Call 108<small class="en-line">free ambulance</small></span></a>` : "";
    if (cr.length) {
      const cg = groupAlerts(cr, c.type, R.groupFlags);
      const ctitle = `For ${who}: ${cr[0].title}`;
      html += `<div class="alert refer cross ${go ? "urgent" : ""}" aria-label="${esc(ctitle)}"><div class="alert-head"><h3 class="sr">${esc(ctitle)}</h3>${FLAG_IC}${stampHTML(cr)}<span class="who">${c.who === "mother" ? "Mother" : "Baby"}</span></div>
        ${referHTML(cg, { ...alertRoman(cg), title: ctitle })}<p class="faint cross-note">Heard: “${esc(romanize(c.text))}”. This is ${who}'s sign, so it is kept out of this record and sent to the nurse.</p></div>`;
      continue;
    }
    html += `<div class="alert ${cr.length ? "refer" : "watch"} cross"><h3>For ${who}: ${cr.length ? (go ? "go now · 108" : "refer today") : "watch"}</h3><ul>${c.flags.map((f) => `<li><b>${esc(f.title)}.</b> ${esc(f.action)}</li>`).join("")}</ul>${way ? `<p><b>On the way:</b> ${esc(way)}</p>` : ""}${call}<p class="faint">Heard: “${esc(romanize(c.text))}”. This is ${who}'s sign, so it is kept out of this record and sent to the nurse.</p></div>`;
  }
  if (noted.length || unread.length) {
    html += `<div class="alert noted"><h3>Noted, tell the nurse</h3>${noted.length ? `<p>${esc(noted.map((n) => n.label_en).join(", "))}. No rule here covers ${noted.length > 1 ? "these signs" : "this sign"}, so the phone can't judge ${noted.length > 1 ? "them" : "it"}. Tell the nurse (ANM) today.</p>` : ""}${unread.length ? `<p class="unread"><b>Words not understood:</b> ${unread.map((x) => `"${esc(romanize(x.text))}"`).join(", ")}. The phone could not place ${unread.length > 1 ? "these" : "this"}; tell the nurse.</p>` : ""}${hearBtn("noted")}</div>`;
  }
  if (!refer.length && !watch.length && !noted.length && !unread.length && !anyYes && enough && !cross.some((c) => c.flags.length)) {
    html = `<div class="alert ok"><h3>No danger signs in what was said</h3><p>Checked against ${TYPE === "newborn" ? "the 2026 newborn danger signs" : TYPE === "anc" ? "the Health Ministry (MoHFW) pregnancy danger signs" : "the danger signs for a mother after birth"}. A sign that wasn't said can't be checked.</p></div>`;
  }
  $("#alert").innerHTML = html;
  drawReferBar(refer);
  // bring a new referral into view once, as soon as it appears (not mid-replay)
  const fresh = refer.filter((f) => !shownRefer.has(f.code));
  if (fresh.length && !playing) {
    fresh.forEach((f) => shownRefer.add(f.code));
    requestAnimationFrame(() => { const a = $("#alert-refer"); if (!a) return; a.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" }); if (document.activeElement?.id === "typed") return; /* she is typing or dictating: keep her there; the alert is announced by aria-live */ a.focus({ preventScroll: true }); });
  }
  // the side list: what the rules found, compact, with its level and source
  const lvl = (f) => (isUrgent(f) ? "go now" : f.severity === "refer_now" ? "refer today" : "watch");
  $("#fired").innerHTML = flags.length ? `<ul class="rules-found">${flags.map((f) => `<li><span class="lvl ${lvl(f).replace(" ", "-")}">${lvl(f).replace(/^./, (c) => c.toUpperCase())}</span> <b>${esc(f.title)}</b> <span class="src-inline">${esc(String(f.source || "").split(/[;(]/)[0].trim())}</span></li>`).join("")}</ul>` : `<p class="faint">None yet.</p>`;
  // the question, or the confirm box
  const ask = $("#ask");
  const q = !saved && utter.length ? nextQuestion() : null;
  if (pending) {
    ask.hidden = false; ask.className = `v-ask confirm${pending.urgentOffer ? " urgent" : ""}`;
    const body = pending.kind === "save" && pending.urgentOffer
      ? ["Go now · danger found", "Save and send to the nurse now? The other questions can wait.", `Say "haan" to send now, or keep going with the visit.`, `${ICON.tick}Send now`, "Keep going"]
      : pending.kind === "save"
      ? [`Before saving`, pending.missing ? `Still missing: ${pending.missingEn}. Save anyway?` : pending.needName ? "Save without a name?" : "Save this visit?", pending.missing ? `Say "haan" to save now, or "nahi" to answer them.` : pending.needName ? `Say the name, or "haan" to save without it.` : `Say "haan" or "nahi", or tap.`, `${ICON.tick}${t("yesSave")}`, t("no")]
      : pending.kind === "confirmBack"
        ? ["Check the change", `${pending.labelEn}: is that right?`, `Say "haan", or "nahi" to say it again.`, `${ICON.tick}Yes`, "No, say again"]
      : pending.kind === "correct"
        ? ["Correction", `${FIELD[pending.field]?.[0] || pretty(pending.field)} ${pending.value}?`, `Say "haan" or "nahi".`, `${ICON.tick}Yes`, "No"]
      : pending.kind === "newPerson"
        ? ["A different name", `Start a new visit for ${pending.to}? ${pending.from}'s visit is not saved; Undo brings it back.`, `"Nahi" keeps this visit and its name.`, `${ICON.tick}New visit`, `No, same visit`]
        : ["This visit is not saved", "Clear it and start a new visit?", `Say "haan" or "nahi", or tap.`, "Yes, clear", "No, keep it"];
    // the capsule grows: what the phone just asked (her language, Roman letters), English under it, the answers as buttons
    const [pLine, pEn] = pendingLine();
    ask.innerHTML = `<div class="v-ask-q"><span class="faint">${body[0]}</span><b>${esc(pLine)}</b>${pEn ? `<span class="q-en">${esc(pEn)}</span>` : ""}<span class="hint">${esc(body[1])} ${esc(body[2])}</span></div><div class="v-ask-btns"><button class="btn small ${pending.kind === "clear" ? "refer" : "voice"}" id="yes">${body[3]}</button><button class="btn small ghost" id="no">${body[4]}</button></div>`;
    $("#yes").onclick = () => confirmPending(true);
    $("#no").onclick = () => confirmPending(false);
  } else if (q && !playing) {
    ask.hidden = false; ask.className = "v-ask";
    const rows = rowsFor();
    const left = missing();
    const missLabel = (r) => missingLabel(r, "en");
    const words = LANG === "en" ? [`"skip"`, `"not checked"`, `"wait"`] : LANG === "mr" ? [`"soda" (skip)`, `"mahit nahi" (not checked)`, `"thamba" (wait)`] : [`"chhodo" (skip)`, `"pata nahi" (not checked)`, `"ruko" (wait)`];
    const hint = q.yesno ? `Say "${LANG === "mr" ? "ho" : LANG === "en" ? "yes" : "haan"}" or "${LANG === "mr" ? "nahi" : LANG === "en" ? "no" : "nahi"}". Or ${words[0]}${q.field === "danger" || q.field === "severity" ? "" : `, or ${words[1]}`}.` : `Say the answer, ${words[0]}, ${words[1]}, or ${words[2]}.`;
    const timer = count && count.key === q.key ? `<span class="count" id="count" role="timer">${ICON.timer}<span id="count-s">${countLeft()}</span></span>` : "";
    const qEn = followUp ? "Which one? Say the sign." : q.q.en;
    const qRo = LANG === "en" ? qEn : followUp ? (LANG === "hi" ? "Kaun sa? Lakshan boliye." : "Konta? Lakshan sanga.")
      : String((typeof q.roman === "string" ? q.roman : q.roman?.[LANG]) || (!q.doubt && (ROQ[`${TYPE}:${q.key}`] || ROQ[`${TYPE}:${q.field}`])?.[LANG]) || romanize(q.q[LANG] || q.q.en)).replace(/(^|[.!?]\s+)([a-z])/g, (m, a, b) => a + b.toUpperCase());
    ask.innerHTML = `<div class="v-ask-q"><span class="faint">${q.doubt ? t("check") : q.extra ? (LANG === "hi" ? "Ek aur sawaal (one more question)" : LANG === "mr" ? "Aankhi ek prashna (one more question)" : "One more question") : `${esc(missingText(left.length, rows.length))}: ${esc([...new Set(left.map(missLabel))].join(", "))}`}</span><b${LANG === "en" ? "" : ` lang="${LANG}-Latn"`}>${esc(qRo)}</b>${LANG === "en" ? "" : `<span class="q-en">${esc(qEn)}</span>`}${timer}<span class="hint">${esc(hint)}</span></div>
      <div class="v-ask-btns"><button class="btn small voice" id="answer">${ICON.mic}<span>${lab("answer")}</span></button><button class="btn small ghost" id="skip">${ICON.skip}<span>${lab("skip")}<small class="cmd">or say "${esc(t("skipCmd"))}"</small></span></button>${q.field !== "danger" && q.field !== "severity" ? `<button class="btn small ghost" id="unchecked">${ICON.question}<span>${lab("unchecked")}<small class="cmd">or say "${esc(t("uncheckedCmd"))}"</small></span></button>` : ""}${hearBtn("ask", t("hearQ"), LANG === "en" ? null : tEn("hearQ"))}</div>`;
    $("#answer").onclick = () => { asking = q; startListening("answer"); };
    $("#skip").onclick = () => skipQuestion(q, false);
    if ($("#unchecked")) $("#unchecked").onclick = () => skipQuestion(q, true);
  } else { ask.hidden = true; ask.innerHTML = ""; }
  // banner: type switched, visit cleared, visit for a person
  const b = $("#banner");
  if (banner?.kind === "switch") b.innerHTML = `<div class="note"><span>This sounds like a ${esc(TITLES[TYPE].toLowerCase())}, so it switched from ${esc(TITLES[banner.from].toLowerCase())}.</span><button class="btn small ghost" id="undo-switch">Undo</button></div>`;
  else if (banner?.kind === "cleared") b.innerHTML = `<div class="note"><span>${banner.draft ? "The last visit was not saved." : banner.from ? `New visit started. The visit for ${esc(banner.from)} was put aside, not saved.` : banner.tab ? `The visit type changed, so the ${esc(TITLES[banner.tab].toLowerCase())} was put aside, not saved.` : "The last visit was cleared."} Say "wapas" or tap Undo to bring it back.</span><button class="btn small ghost" id="undo-clear">${ICON.undo}Undo</button></div>`;
  else if (banner?.kind === "person") b.innerHTML = `<div class="note"><span>Visit for <b>${esc(banner.label)}</b>, from the nurse's board.</span><button class="btn small ghost" id="drop-person">Not this person</button></div>`;
  else b.innerHTML = "";
  if ($("#undo-switch")) $("#undo-switch").onclick = () => { const from = banner.from; banner = null; switchType(from, { announce: false }); };
  if ($("#undo-clear")) $("#undo-clear").onclick = restoreCleared;
  if ($("#drop-person")) $("#drop-person").onclick = () => { personId = null; banner = null; render(); };
  document.querySelectorAll("[data-hear]").forEach((el) => el.addEventListener("click", () => hear(el.dataset.hear)));
  $("#save").disabled = !utter.length || !!saved || saving;
  $("#readback").disabled = !utter.length;
  drawOutbox();
  // the mic panel shows what the phone is waiting for right now
  if (session && !spokenNow.speaking && !lastError) listeningStatus("listening");
  // an unsaved visit survives a reload: it is offered back on the next load
  if (banner?.draft && utter.length) banner = null; // a new visit has started: the old one stays reachable by "wapas"
  if (utter.length && !saved) store.set("gb-draft", { at: Date.now(), snap: snapshot() }); else if (saved) store.set("gb-draft", null);
  // presentation layers (the body view, the stage) redraw from the same record
  const askingNow = !saved && !pending && utter.length ? nextQuestion() : null;
  document.dispatchEvent(new CustomEvent("gb:render", { detail: { type: TYPE, record, flags, evidence, utter: utter.map((u) => u.text), saved: !!saved, asking: askingNow ? { field: askingNow.field, key: askingNow.key, q: askingNow.q?.en || null } : null, listening: !!session } }));
}
/* a red bar under the header when a referral first appears, and a badge on the bottom bar */
let referObserver = null, alertInView = false;
function drawReferBar(refer) {
  const bar = $("#refer-bar");
  const tab = document.querySelector('.bottom-bar a[href="/visit"]');
  if (tab) { let badge = tab.querySelector(".badge"); if (refer.length && !saved) { if (!badge) { badge = document.createElement("span"); badge.className = "badge"; tab.appendChild(badge); } badge.textContent = refer.length; badge.setAttribute("aria-label", `${refer.length} danger sign${refer.length > 1 ? "s" : ""}`); } else badge?.remove(); }
  if (!bar) return;
  if (!refer.length || saved) { bar.hidden = true; return; }
  const urgent = refer.some(isUrgent);
  bar.className = `refer-bar ${urgent ? "urgent" : ""}`;
  bar.innerHTML = `<a href="#alert">${FLAG_IC}<b>${urgent ? "Go now" : "Refer today"}</b><span>${esc(refer[0].title)}${refer.length > 1 ? ` +${refer.length - 1}` : ""}</span><span class="see">See</span></a>`;
  bar.querySelector("a").onclick = (e) => { e.preventDefault(); const a = $("#alert-refer") || $("#alert"); a.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }); a.focus?.({ preventScroll: true }); };
  if (!referObserver && "IntersectionObserver" in window) {
    referObserver = new IntersectionObserver((es) => { alertInView = es.some((e) => e.isIntersecting); $("#refer-bar").classList.toggle("off", alertInView); }, { threshold: 0.2 });
    referObserver.observe($("#alert"));
  }
  bar.classList.toggle("off", alertInView);
  bar.hidden = false;
}
/** The refer alert, said once: the most urgent sign's own line, then the other signs by name, never the same action twice. */
// thoughts of self-harm are shown on screen only, never said aloud in front of the family
const sayOf = (f) => (f.quiet ? L(LINES.readScreen) : L(f.say));
function referLine(list, all = flags.filter((f) => f.severity === "refer_now")) {
  if (!list.length) return "";
  const top = [...all].sort((a, b) => (isUrgent(b) ? 1 : 0) - (isUrgent(a) ? 1 : 0))[0];
  const lead = list.includes(top) ? (sayOf(top) || top.title) : "";
  const others = list.filter((f) => f !== top);
  return [lead, others.length ? L(LINES.also) + others.map((f) => reason(f, LANG)).join(", ") + (LANG === "hi" ? "।" : ".") : ""].filter(Boolean).join(" ");
}
function hear(what) {
  const refer = flags.filter((f) => f.severity === "refer_now"), watch = flags.filter((f) => f.severity === "watch");
  if (what === "refer") say(referLine(refer), { now: true });
  else if (what === "watch") say(watch.map((f) => sayOf(f) || f.title).join(" "), { now: true });
  else if (what === "noted") say(notedLine(notedSigns()), { now: true });
  else if (what === "ask") { const q = nextQuestion(); if (q) say(followUp ? L(LINES.which) : L(q.q), { now: true }); }
}
function notedLine(noted) {
  const names = [...noted.map((n) => (LANG === "en" ? n.label_en : symSay(n.code))), ...unread.map((x) => x.text)];
  return LANG === "hi" ? `नोट किया: ${names.join(", ")}। आज नर्स को बताइए।` : LANG === "mr" ? `नोंद केली: ${names.join(", ")}. आज नर्सला सांगा.` : `Noted: ${names.join(", ")}. Tell the nurse today.`;
}

/* ---------- reading what was said ---------- */
const check = () => { record.type = TYPE; try { return checkRecord(record); } catch { return []; } };
const okName = (v) => v && !NAME_BAD(v) && !NAME_BLOCK.test(romanize(String(v)).toLowerCase().trim());
/** Read one utterance into the record. Returns the fields it changed. */
function apply(text, via, prefix = "", set = null, display = null) {
  const u = utter.length;
  const shown = display || text;
  const offset = display ? Math.max(0, display.lastIndexOf(text)) : 0;
  utter.push({ text: shown, via, prefix, set, read: display ? text : null });
  const changed = [];
  if (set) {
    for (const [k, v] of Object.entries(set)) {
      if (k === "symptoms") { record.symptoms = { ...(record.symptoms || {}) }; for (const [s, x] of Object.entries(v)) { if (record.symptoms[s] !== true || x === true) { record.symptoms[s] = x; changed.push("symptoms." + s); evidence["symptoms." + s] = { u, start: 0, end: shown.length }; delete doubts["severity:" + s]; } } }
      else { record[k] = v; changed.push(k); evidence[k] = { u, start: 0, end: shown.length }; delete doubts[k]; }
    }
    return changed;
  }
  let res;
  try { res = understand(prefix + text, TYPE); } catch { res = { record: {}, evidence: {} }; }
  const nr = res.record || {};
  for (const [k, v] of Object.entries(nr)) {
    if (k === "symptoms" || k === "type") continue;
    if (k === "name" && (!okName(v) || (record.name && res.nameScore < 4) || (keepName && record.name))) { delete res.evidence?.name; continue; } // a weak guess never replaces a name already said
    if (JSON.stringify(record[k]) !== JSON.stringify(v)) changed.push(k);
    record[k] = v;
    delete doubts[k];
    if (k === "bp_sys" || k === "bp_dia") { delete doubts.bp_sys; delete doubts.bp_dia; delete doubts.bp; }
    if (k === "temp_c" || k === "temp_f") { delete doubts.temp_c; delete doubts.temp_f; delete doubts.temp; }
    if (k === "temp_c" && nr.temp_f == null) delete record.temp_f; // a new Celsius reading replaces an old Fahrenheit one
  }
  if (nr.symptoms) {
    for (const [s, v] of Object.entries(nr.symptoms)) { if (record.symptoms?.[s] !== v) changed.push("symptoms." + s); delete doubts["severity:" + s]; }
    record.symptoms = { ...(record.symptoms || {}), ...nr.symptoms };
  }
  // "no danger signs" / "koi khatre ka lakshan nahi": the danger question's signs are answered no (never over a yes)
  if (res.cleared?.codes?.length && (asking?.field === "danger" || /danger|khatre|khatra|ख़तर|खतर|धोक्या|dhokya/i.test(text))) {
    record.symptoms = { ...(record.symptoms || {}) };
    for (const c of res.cleared.codes) if (!(c in record.symptoms)) { record.symptoms[c] = false; changed.push("symptoms." + c); }
  }
  for (const d of Array.isArray(res.doubts) ? res.doubts : []) if (d && d.field) { const k = doubtKey(d); doubts[k] = d; changed.push("doubt:" + k); if (d.field === "bp" && d.saidHigh) bpSaidHigh = true; }
  for (const x of Array.isArray(res.unread) ? res.unread : []) if (x && x.text && !unread.some((y) => y.text === x.text)) { unread.push({ u, text: String(x.text) }); changed.push("unread"); }
  // "5 तारखेला झाली": the age from the delivery date, this month or last
  if (res.birthDate?.day && record.day == null && (TYPE === "newborn" || TYPE === "pnc")) {
    const now = new Date(), d = res.birthDate.day;
    let born = new Date(now.getFullYear(), now.getMonth(), d);
    if (born > now) born = new Date(now.getFullYear(), now.getMonth() - 1, d);
    const days = Math.round((now - born) / 86400000);
    if (days >= 0 && days <= 60) { record.day = days; changed.push("day"); }
  }
  // the other patient's words are never dropped: read them as that patient's visit and run the same rules
  for (const o of Array.isArray(res.others) ? res.others : []) {
    const otype = o.who === "mother" && TYPE === "newborn" ? "pnc" : o.who === "baby" && TYPE === "pnc" ? "newborn" : null;
    if (!otype || !o.text || cross.some((c) => c.text === o.text)) continue;
    let of = [];
    try { of = R.checkRecord(understand(String(o.text), otype).record || { type: otype }).filter((f) => f.severity === "refer_now" || f.severity === "watch"); } catch {}
    cross.push({ who: o.who, type: otype, text: String(o.text), flags: of });
    if (!of.length && !unread.some((y) => y.text === o.text)) unread.push({ u, text: String(o.text) });
    changed.push("cross");
  }
  for (const [k, e] of Object.entries(res.evidence || {})) {
    if (!e) continue;
    const start = e.start - prefix.length, end = e.end - prefix.length;
    if (end <= 0) continue;
    evidence[k] = { u, start: Math.max(0, start) + offset, end: end + offset };
  }
  return changed;
}
const nameKey = (v) => romanize(String(v || "")).toLowerCase().replace(/[^a-z]/g, "").replace(/(.)\1+/g, "$1").replace(/ee/g, "i").replace(/oo/g, "u");
/** A clearly said name that is not this unsaved visit's person, with something else said about her: that name, else null. */
function otherPerson(text) {
  if (saved || !utter.length || !record.name || countFields(record) < 1) return null;
  let res; try { res = understand(text, TYPE); } catch { return null; }
  const nr = res.record || {};
  if (!nr.name || !okName(nr.name) || (res.nameScore || 0) < 4 || nameKey(nr.name) === nameKey(record.name)) return null;
  return countFields(nr) >= 1 ? nr.name : null; // only the name ("naam Pooja hai"): a name correction, read as before
}
/** Re-read every utterance (after the visit type changed). */
function rebuild() {
  const old = utter;
  utter = []; record = { type: TYPE }; evidence = {}; doubts = {}; unread = []; cross = []; corrected = new Set(); refused = false; bpTop = null; bpSaidHigh = false;
  for (const u of old) apply(u.read || u.text, u.via, u.prefix, u.set, u.read ? u.text : null);
  flags = check();
}
const countFields = (r) => Object.keys(r).filter((k) => !["type", "name", "symptoms"].includes(k)).length + Object.keys(r.symptoms || {}).length;
/** On the first words: does another visit type clearly fit better? */
function betterType(text) {
  if (typeof U.detectType !== "function") return null;
  let guess = null;
  try { guess = U.detectType(text); } catch { return null; }
  // a pregnancy screen and "डिलिव्हरी होऊन दहा दिवस झाले": the mother after birth (on a newborn screen this is the baby's age)
  if (TYPE === "anc" && /(डिलिव्हरी होऊन|डिलिव्हरी झाली|डिलीवरी हो(ए|गई)|डिलिवरी हो|प्रसूती होऊन|प्रसूती झाली|बाळंतीण|delivery (hue|ho gayi|hokar|houn|jhali|zali)|after delivery|delivered)/i.test(text)) return "pnc";
  if (!guess || guess === TYPE || !TILES[guess]) return null;
  return countFields(understand(text, guess).record || {}) > countFields(understand(text, TYPE).record || {}) ? guess : null;
}
/** Say each new danger once: refer-today and go-now first, then the watch ones. */
const firstAidLine = (ow) => (LANG === "hi" ? "रास्ते में: " : LANG === "mr" ? "वाटेत: " : "On the way: ") + ow;
function dangerChime() { try { tone([880, 660], 0.18, 0, 0.09); tone([880, 660], 0.18, 0.26, 0.09); if (navigator.userActivation ? navigator.userActivation.hasBeenActive : true) navigator.vibrate?.([250, 100, 250]); } catch {} } // no gesture yet (?example=1): the browser blocks it and logs an error
let alertBusy = false, alertGen = 0;
/** After the first go-now alert: one real question, "save and send to the nurse now?" (the other questions can wait). */
function offerUrgentSave(again = false) {
  if ((!again && spoken.has("tip:urgent-save")) || saved || playing || pending) return;
  spoken.add("tip:urgent-save");
  pending = { kind: "save", urgentOffer: true, needName: false, missing: missing().map(rowKey) };
  say(L(LINES.urgentSave)).then(() => { if (pending?.urgentOffer) openAnswerMic(null); });
  render();
}
function speakCross() {
  for (const c of cross) {
    const f = c.flags.find((x) => x.severity === "refer_now");
    if (!f || spoken.has("cross:" + c.text)) continue;
    spoken.add("cross:" + c.text);
    const pre = c.who === "mother" ? { hi: "माँ के लिए: ", mr: "आईसाठी: ", en: "For the mother: " } : { hi: "बच्चे के लिए: ", mr: "बाळासाठी: ", en: "For the baby: " };
    if (isUrgent(f)) dangerChime();
    say(L(pre) + (f.quiet ? L(LINES.readScreen) : L(f.say)));
    const fa = R.firstAidFlag(c.flags);
    if (fa && isUrgent(f) && !f.quiet) { const ow = fa.onTheWaySay?.[LANG] || (LANG === "en" ? fa.onTheWay : null); if (ow) say(firstAidLine(ow)); }
    if (isUrgent(f)) offerUrgentSave();
  }
}
function speakNewDangers(now = true) {
  const holdFeed = !!doubts["severity:feeding_none_check"];
  const fresh = flags.filter((f) => !spoken.has(f.code) && !(holdFeed && f.code === "nb_poor_feeding"));
  const refer = fresh.filter((f) => f.severity === "refer_now"), watch = fresh.filter((f) => f.severity === "watch");
  for (const f of fresh) spoken.add(f.code);
  const anyRefer = flags.some((f) => f.severity === "refer_now");
  const end = LANG === "hi" ? "।" : ".";
  if (alertBusy) now = false; // an alert still playing is never cut off by the next one
  if (refer.length) {
    dangerChime();
    const all = flags.filter((f) => f.severity === "refer_now");
    const top = [...all].sort((a, b) => (isUrgent(b) ? 1 : 0) - (isUrgent(a) ? 1 : 0))[0];
    const others = refer.filter((f) => f !== top);
    // the lead line on its own, so the natural voice has it ready; the other signs by name only
    if (refer.includes(top)) say(sayOf(top) || top.title, { now });
    if (others.length) say(L(LINES.also) + others.map((f) => reason(f, LANG)).join(", ") + end, { now: now && !refer.includes(top) });
    // what to do on the way, out loud (first aid for bleeding, fits, a newborn in danger)
    // chosen from every referral, so fits keep "left side" even when another sign leads; said again only if it changes
    const fa = R.firstAidFlag(all);
    if (fa && !fa.quiet && all.some(isUrgent) && !spoken.has("way:" + fa.onTheWay)) {
      const ow = fa.onTheWaySay?.[LANG] || (LANG === "en" ? fa.onTheWay : null);
      if (ow) { spoken.add("way:" + fa.onTheWay); say(firstAidLine(ow)); }
    }
    if (all.some(isUrgent)) offerUrgentSave();
    alertBusy = true; const mine = ++alertGen; chain.then(() => { if (mine === alertGen) alertBusy = false; });
  }
  // with a referral open, a watch sign is only named: "come back tomorrow" must never follow "go now"
  if (watch.length) say(anyRefer ? L(LINES.also) + watch.map((f) => reason(f, LANG)).join(", ") + end : watch.map((f) => sayOf(f) || f.title).join(" "), { now: now && !refer.length });
  return refer.length > 0 || watch.length > 0;
}
function answerYesNo(q, yes, text, via) {
  if (q.field === "feeding") {
    // "nahi" to "feeding well?" may mean feeding less (watch) or not able to feed at all (urgent): ask which
    if (!yes) doubts["severity:feeding_none_check"] = { field: "severity", code: "feeding_none_check", say_en: "Can the baby suck at the breast at all?", say_hi: "क्या बच्चा स्तन से थोड़ा भी चूस पा रहा है?", say_mr: "बाळ थोडं तरी स्तन चोखू शकतं का?" };
    return apply(text, via, "", { feeding: yes ? "good" : "poor" });
  }
  if (q.field === "fetal_movement") return apply(text, via, "", { fetal_movement: yes ? "normal" : "reduced" });
  // "is the headache severe?": haan marks the sign; nahi leaves it out
  if (q.field === "severity" && q.code === "feeding_none_check") { const ch = yes ? (utter.push({ text, via, prefix: "", set: {} }), []) : apply(text, via, "", { feeding: "none" }); delete doubts["severity:feeding_none_check"]; return [...ch, "severity"]; }
  if (q.field === "severity") { const ch = yes ? apply(text, via, "", { symptoms: { [q.code]: true } }) : (utter.push({ text, via, prefix: "", set: {} }), []); delete doubts["severity:" + q.code]; return [...ch, "severity"]; }
  // "Did you say 400 grams?" / "Did you say BP 140 by 100?": haan takes the value heard, nahi asks for it again
  if (q.doubt) {
    const d = q.doubt, nums = (String(d.heard ?? "").match(/\d+(?:\.\d+)?/g) || []).map(Number);
    let set = null;
    // "Did you say temperature 45?" "haan": no body has it, so the number is asked for again (never saved as said)
    if (yes && d.impossible) { d.reasked = true; utter.push({ text, via, prefix: "", set: {} }); say(L(LINES.number)); return ["followup"]; }
    if (yes && d.field === "bp" && nums.length >= 2) set = { bp_sys: Math.max(nums[0], nums[1]), bp_dia: Math.min(nums[0], nums[1]) };
    else if (yes && d.field === "temp" && nums.length) { const v = nums[0]; if (v >= 30 && v <= 44) set = { temp_c: v }; else if (v >= 90 && v <= 110) set = { temp_f: v, temp_c: Math.round(((v - 32) * 5 / 9) * 10) / 10 }; }
    else if (yes && nums.length && FIELD[d.field]) set = { [d.field]: nums[0] };
    if (set) { const ch = apply(text, via, "", set); delete doubts[doubtKey(d)]; return [...ch, "doubt-ok"]; }
    // a second "nahi" (no machine, not taken) closes it as not checked, instead of asking for the number forever
    if (!yes && d.reasked) { delete doubts[doubtKey(d)]; notChecked.add(DOUBT_FIELD[d.field] || d.field); utter.push({ text, via, prefix: "", set: {} }); say(L(LINES.notChecked)); return ["unchecked"]; }
    d.reasked = true;
    utter.push({ text, via, prefix: "", set: {} }); say(L(LINES.number)); return ["followup"];
  }
  if (q.field === "danger") {
    if (yes) { utter.push({ text, via, prefix: "", set: {} }); followUp = q.key; say(L(LINES.which)); return ["followup"]; }
    const set = { symptoms: {} };
    for (const s of q.syms || []) if (record.symptoms?.[s] !== true) set.symptoms[s] = false;
    return apply(text, via, "", set);
  }
  if (q.field === "name") { if (!yes) { notChecked.add("name"); utter.push({ text, via, prefix: "", set: {} }); return ["unchecked"]; } return []; }
  // a number question answered with yes / no
  if (!yes) { notChecked.add(q.field); utter.push({ text, via, prefix: "", set: {} }); return ["unchecked"]; }
  utter.push({ text, via, prefix: "", set: {} }); say(L(LINES.number)); return ["followup"];
}
/** An answer to "what is her name?": the reader's name, or the words themselves. */
function answerName(text, via) {
  let dry = {};
  try { dry = understand("नाम " + text, TYPE).record || {}; } catch {}
  if (okName(dry.name)) return apply(text, via, "नाम ");
  const words = norm(text).split(" ").filter(Boolean);
  if (words.length && words.length <= 3 && words.every((w) => /^[a-zऀ-ॿ]+$/.test(w)) && okName(words[0])) {
    const nm = romanize(words[0]).replace(/^./, (c) => c.toUpperCase());
    return apply(text, via, "", { name: nm });
  }
  return apply(text, via);
}
const DOUBT_FIELD = { bp: "bp_sys", temp: "temp_c", weight: "weight_g" };
function skipQuestion(q, unchecked) {
  // skipping a half-heard value also leaves its field ("BP heard, no numbers" + "chhodo" never comes back as "BP kitna hai?")
  if (q.doubt) { skipped.add("doubt:" + (q.code ? `severity:${q.code}` : q.field)); if (!q.code) { const f = DOUBT_FIELD[q.field] || q.field; (unchecked ? notChecked : skipped).add(f); delete doubts[q.field]; } }
  else if (unchecked) notChecked.add(q.field === "danger" ? q.key : q.field); else skipped.add(q.field === "danger" ? q.key : q.field);
  if (count && count.key === q.key) stopCount();
  stopHold();
  asking = null; followUp = null; retries = 0;
  say(L(unchecked ? LINES.notChecked : LINES.skipped));
  render();
  afterTurn();
}
/**
 * "nahi nahi, 37.8": a correction that holds only a bare number goes to the
 * field filled most recently whose range fits, never to the pending question.
 * Returns true when the phrase was handled as a correction.
 */
const INT_FIELDS = new Set(["resp_rate", "pads", "weight_g", "day", "weeks", "month", "bp_sys", "bp_dia"]);
/** Numbers the reader itself finds in a phrase (digits or number words, with real word boundaries). */
function numbersIn(s) { try { return (U.allNumbers ? U.allNumbers(U.tokenize(s), s) : []) || []; } catch { return []; } }
/**
 * "nahi nahi, 37.8": a correction that holds only a bare number goes to the
 * field filled most recently whose range fits, never to the pending question,
 * and the new value is said back. Returns { done } when handled here,
 * { plain: rest } when the rest should be read as a normal sentence, or null.
 */
function correction(text, via) {
  const m = norm(text).match(CORRECTION);
  if (!m) return null;
  const rest = String(text).replace(/^[\s\S]*?(nahi nahi|nahin nahin|नहीं नहीं|नही नही|नाही नाही|no no|sorry|सॉरी|maaf|galat|गलत|galti|चूक|chuk|चुकलं|chukla|wrong|not that|i mean)[\s,]*/i, "").trim();
  if (!rest) return null;
  const nums = numbersIn(rest);
  if (FIELD_WORD.test(rest) || !nums.length) return { plain: rest }; // the words name their own field, or hold no number
  const decimal = nums.some((n) => !Number.isInteger(n.value));
  // fields that hold a value, most recent first
  const recent = Object.keys(ANCHOR).filter((f) => record[f] != null && evidence[f] && f !== "bp_dia" && f !== "temp_f" && f !== "temp" && f !== "bp").sort((a, b) => (evidence[b].u - evidence[a].u) || (evidence[b].start - evidence[a].start));
  const fits = [];
  for (const f of recent) {
    if (decimal && INT_FIELDS.has(f)) continue; // 38.5 is never a count of breaths or pads
    let r = {};
    try { r = understand(ANCHOR[f] + " " + rest, TYPE).record || {}; } catch {}
    const v = f === "temp_c" ? (r.temp_c ?? null) : r[f];
    if (v != null && !(r.symptoms && Object.keys(r.symptoms).length)) fits.push({ field: f, value: f === "bp_sys" ? `${r.bp_sys}/${r.bp_dia ?? "?"}` : f === "temp_c" && r.temp_f != null ? r.temp_f : v, u: evidence[f].u });
  }
  if (!fits.length) { utter.push({ text, via, prefix: "", set: {} }); say(L(LINES.noRecent)); render(); return { done: true }; }
  if (fits.length > 1 && fits[0].u === fits[1].u) {
    // two fields from the same sentence fit: ask which
    pending = { kind: "correct", options: fits, field: fits[0].field, value: fits[0].value, text, rest, via };
    const lab = SAY_FIELD[fits[0].field];
    say(`${lab ? lab[LANG === "hi" ? 0 : LANG === "mr" ? 1 : 2] : fits[0].field} ${fits[0].value}?`, { now: true });
    render();
    return { done: true };
  }
  applyCorrection(fits[0].field, text, rest, via);
  return { done: true };
}
function applyCorrection(field, text, rest, via) {
  corrected.add(field); // the server must not re-raise a flag from the value she corrected
  const before = JSON.stringify(record);
  const changed = apply(rest, via, ANCHOR[field] + " ", null, text);
  flags = check();
  if (JSON.stringify(record) === before) say(L(LINES.noRecent)); // nothing changed: say so, never silence
  else speakBack(changed.filter((c) => !c.startsWith("doubt") && !c.startsWith("symptoms") && c !== "unread").concat(field));
  speakNewDangers(false); speakCross();
  render();
}

function take(text, via = "voice") {
  text = String(text || "").trim();
  if (!text) return;
  // the family refuses the hospital: one line she can use, and the nurse is told (never ignored)
  if (!saved && !refused && REFUSE.test(norm(text)) && REFUSE_ABOUT.test(norm(text)) && !FEED_WORD.test(norm(text)) && (flags.some((f) => f.severity === "refer_now") || cross.some((c) => c.flags.some((f) => f.severity === "refer_now")))) {
    refused = true; utter.push({ text, via, prefix: "", set: {} });
    if (pending?.urgentOffer) pending = null;
    logHeard("refused", text, "family refused the referral");
    say(L(flags.some(isUrgent) || cross.some((c) => c.flags.some(isUrgent)) ? LINES.refusedSay : LINES.refusedToday), { now: true }).then(() => { if (!saved) offerUrgentSave(true); });
    render(); return;
  }
  const cmd = command(text);
  // "phir se bolo" / "madad": say the question (or the open yes/no) again, or what she can say now; nothing changes
  if (cmd === "repeat") return repeatLine();
  if (cmd === "help") return helpLine();
  // a pending "save?", "clear?", "temperature 37?" or "…, theek?" is answered first
  if (pending) {
    if (cmd === "yes" || (pending.kind === "save" && cmd === "save")) return confirmPending(true);
    if (pending.kind === "confirmBack" && numbersIn(text).length && /^(no|nahi|nahin|नहीं|नही|नाही|nai|not)\b/i.test(norm(text))) {
      const f = pending.fields?.[0];
      if (f && ANCHOR[f]) { const keep = pending; pending = null; const ch = apply(text.replace(/^\S+[\s,]*/, ""), via, ANCHOR[f] + " ", null, text); flags = check(); if (ch.includes(f) || ch.some((c) => c.startsWith(f.split("_")[0]))) { speakBack([f]); render(); afterTurn(); return; } pending = keep; }
    }
    if (cmd === "no") return confirmPending(false);
    if (pending.kind === "save" && pending.needName && !cmd) {
      // she said the name in answer to "save without a name?"
      answerName(text, via); flags = check();
      if (record.name) { pending = null; return askSave(); }
    }
    // an unclear reply keeps the yes/no question open once, and asks again
    if (pending.kind === "newPerson" && !cmd) { const p = pending; confirmPending(true); if (!pending && text !== p.text) take(text, via); return; } // she went on about the new person: a new visit, her words kept
    if (pending.kind === "switchSave" && !cmd && understandAs(text, pending.to)) { carryText = { text, via }; return confirmPending(true); } // she went on to the next visit: save this one, keep her words
    if (pending.urgentOffer && !cmd) { pending = null; } // anything but yes / no / save: she carried on with the visit, so read it
    else if (!cmd && !pending.reasked && pending.kind !== "confirmBack") { pending.reasked = true; say(L(LINES.yesNo), { now: true }).then(() => { if (pending) openAnswerMic(null); }); render(); return; }
    if (pending?.kind === "save" && !pending.urgentOffer) say(L(LINES.notSavedYet)); // she should know nothing was saved
    pending = null; // anything else: carry on with what she said
  }
  if (cmd === "undo") { if (banner?.kind === "switch") { const from = banner.from; banner = null; return switchType(from, { announce: false }); } return restoreCleared(); }
  if (cmd === "fresh" || (saved && cmd === "skip" && /^(agla|agli|अगला|अगली|next|पुढची|पुढचा|pudhchi)/.test(norm(text)))) return askClear();
  if (saved && !cmd) { saved = null; resetVisit(); } // she has started the next visit
  if (cmd === "save") return askSave();
  if (cmd === "read") return readBack();
  if (cmd === "stop") {
    // "bas": the mic closes and the phone does not ask more; a second "bas" stops the questions for this visit
    // "bas bas" said once also means "stop asking": on Android the mic closes after the first "bas", so a second is never heard
    const again = Date.now() - lastBas < 30000 || /^(bas bas|बस बस|bas bas bas|बस बस बस|stop stop)\b/.test(norm(text)); lastBas = Date.now();
    if (again) stopAsking = true;
    clearTimeout(turnTimer); stopHold(); if (count) stopCount();
    say(L(again ? LINES.stopAsking : LINES.micOff), { now: true });
    if (session) { session.byUser = true; session.noFollow = true; session.stop(); }
    return;
  }
  if (cmd === "wait") return holdOn();
  if (cmd?.startsWith("type:")) {
    const t = cmd.slice(5); banner = null;
    // a baby's visit (or a mother's) with values already said is not thrown away: save it first, then switch
    if (t !== TYPE && utter.length && !saved && countFields(record) >= 2) {
      pending = { kind: "switchSave", to: t };
      say(L(SWITCH_SAVE[TYPE] || SWITCH_SAVE.anc), { now: true }).then(() => { if (pending?.kind === "switchSave") openAnswerMic(null); });
      render(); return;
    }
    if (session) { session.byUser = true; session.noFollow = true; session.stop(); } // a fresh mic after the line, not the short end-of-phrase timer
    switchType(t, { announce: false });
    // the mic stays open for her next words (the normal first-words wait), and a visit in progress goes on
    say(L(TYPE_SET[t]), { now: true }).then(() => { if (saved || session) return; if (utter.length) afterTurn(); else if (micState.granted) startListening("visit"); });
    return;
  }
  if (cmd?.startsWith("lang:")) { const l = cmd.slice(5); setLang(l); say(LANG_SET[l], { now: true, lang: l }).then(() => { if (session) restartSession(); }); return; }

  let q = asking || (followUp ? nextQuestion() : null);
  // a bare number with no question open ("68" said after another answer): it belongs to the numeric question still open, breaths first
  if (!q && !cmd && utter.length && norm(text).split(" ").length <= 2 && numbersIn(text).length === 1) {
    const order = ["resp_rate", "temp_c", "weight_g", "hb", "pads", "day", "weeks"];
    const open = missing().filter((r) => order.includes(r[0])).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))[0];
    if (open) { const prev = nextQuestion(); q = prev && prev.field === open[0] ? prev : { key: rowKey(open), field: open[0], fields: fieldsOf(open), prefix: open[1] || ANCHOR[open[0]] || "", q: open[2], yesno: false, timed: 0 }; asking = q; logHeard("read", text, `bare number: taken as ${open[0]}`); }
  }
  // "today or from the card?": answered in her words ("कार्ड वर", "कार्डवर लिहिलेलं", "आज घेतला", "aaj liya")
  if (q && /_source$/.test(q.field) && !cmd) {
    const k = norm(text);
    const v = /(कार्ड|card|kard|लिहिल|लिखा|likha|lihil|पुराना|मागच|पिछल|pichl|magch)/.test(k) ? "card" : /(आज|aaj|\baj\b|today|अभी|abhi|आत्ता|aatta|घेतला|घेतलं|ghetla|लिया|liya|तपासल|tapasl|जाँच|जांच|jaanch|jaanch|naapa|नापा|मोजल|mojl)/.test(k) ? "today" : null;
    if (v) {
      record[q.field] = v; delete doubts[q.field];
      // anything else said in the same reply ("aaj liya, aur bahut tez sar dard hai") is read too
      const rest = U.understand(text, TYPE).record || {};
      if (Object.keys(rest).some((f) => f !== "type" && f !== "name")) apply(text, via, "", null); else utter.push({ text, via, prefix: "", set: { [q.field]: v } });
      record[q.field] = v;
      retries = 0; asking = null; flags = check(); logHeard("read", text, `${q.field}: ${v}`);
      speakNewDangers(); render(); afterTurn(); return;
    }
  }
  let changed;
  if (q && (cmd === "skip" || cmd === "unchecked")) return skipQuestion(q, cmd === "unchecked");
  if (cmd === "skip" || cmd === "unchecked") return; // nothing is being asked: a command word never becomes a value
  if (!q && (cmd === "yes" || cmd === "no")) return; // a stray yes or no with no question open
  let backFields = null;
  const corr = correction(text, via);
  if (corr?.done) return;
  // a correction with no bare number ("galat, doodh kam pee raha hai") is read as a normal sentence, without its marker
  const readText = corr?.plain || text, display = corr?.plain ? text : null;
  if (q && followUp && cmd === "no") { followUp = null; changed = answerYesNo(q, false, text, via); }
  else if (q && !followUp && (cmd === "yes" || cmd === "no")) changed = answerYesNo(q, cmd === "yes", text, via);
  else if (q && !followUp && q.field === "name") changed = answerName(text, via);
  else {
    // another person's name (said clearly) in an unsaved visit with values: ask before mixing two people's signs
    const other = !corr && !keepName && via !== "example" ? otherPerson(readText) : null;
    if (other) {
      pending = { kind: "newPerson", to: other, from: record.name, text, via }; asking = null; followUp = null;
      logHeard("read", text, `another name (${other}): asked before starting a new visit`);
      say(L(LINES.newPerson(other, record.name)), { now: true }).then(() => { if (pending?.kind === "newPerson") openAnswerMic(null); });
      render(); return;
    }
    if ((!utter.length || countFields(record) === 0) && via !== "example") {
      const t = betterType(text);
      if (t) { const from = TYPE; switchType(t, { announce: true }); banner = { kind: "switch", from }; switchedNow = true; }
    }
    // a short answer to the phone's own question is read with the question's anchor word in front,
    // but only when the words alone don't already fill that field
    const words = norm(text).split(" ").length;
    let prefix = "";
    // BP said one number at a time: "140" … "नब्बे" (top, then bottom)
    if (q?.field === "bp_sys" && !corr) {
      const ns = numbersIn(readText).map((x) => (typeof x === "object" ? Number(x.value) : Number(x))).filter((n) => Number.isFinite(n));
      if (ns.length === 1 && bpTop == null && ns[0] >= 70 && ns[0] <= 250) {
        bpTop = ns[0]; utter.push({ text, via, prefix: "", set: {} }); logHeard("read", text, `BP top ${bpTop}, waiting for the bottom`);
        say(L({ hi: "और नीचे वाला?", mr: "आणि खालचा?", en: "And the lower number?" }), { now: true }).then(() => { if (asking?.field === "bp_sys") openAnswerMic(asking); });
        render(); return;
      }
      if (ns.length === 1 && bpTop != null && ns[0] >= 40 && ns[0] <= 140) {
        const top = bpTop; bpTop = null;
        changed = apply(readText, via, "", { bp_sys: top, bp_dia: ns[0] }, display);
        flags = check(); speakNewDangers(); if (!flags.some((f) => f.severity === "refer_now")) say(L({ hi: `बीपी ${top} बटा ${ns[0]}।`, mr: `बीपी ${top} बाय ${ns[0]}.`, en: `BP ${top} over ${ns[0]}.` }));
        asking = null; render(); afterTurn(); return;
      }
    }
    const birthQ = q?.field === "birth_weight_g";
    if (q && q.prefix && (words <= 5 || birthQ) && !corr) { let dry = {}; try { dry = understand(readText, TYPE).record || {}; } catch {} if (!q.fields.some((f) => dry[f] != null)) prefix = q.prefix + " "; }
    const todayWeight = record.weight_g;
    changed = apply(readText, via, prefix, null, display);
    // an answer to "weight at birth?" never overwrites today's weight
    if (birthQ && todayWeight != null && record.weight_g !== todayWeight && record.birth_weight_g == null) {
      record.birth_weight_g = record.weight_g; record.weight_g = todayWeight;
      if (evidence.weight_g) { evidence.birth_weight_g = evidence.weight_g; }
      changed = changed.map((c) => (c === "weight_g" ? "birth_weight_g" : c));
    }
    if (corr?.plain) {
      const fields = changed.filter((c) => !c.startsWith("doubt") && c !== "unread");
      if (fields.length) backFields = fields; else say(L(LINES.noRecent));
    }
    if (followUp && changed.some((c) => c.startsWith("symptoms."))) followUp = null;
  }
  if (via === "voice") logHeard("read", text, changed && changed.length ? `filled: ${changed.join(", ")}` : "nothing filled");
  flags = check();
  // a correction's value is said back first, then any new danger (queued, so neither cuts the other off)
  const spokeDanger = speakNewDangers(!switchedNow && !backFields); speakCross();
  if (backFields) speakBack(backFields);
  switchedNow = false;
  // did the reply answer the question?
  if (q) {
    const hit = changed.includes("followup") || changed.includes("unchecked") || changed.includes("severity") || changed.includes("doubt-ok") || (q.field === "danger" ? changed.some((c) => c.startsWith("symptoms.")) : q.fields.some((f) => changed.includes(f) || (f === "bp_sys" && changed.includes("bp_dia")))) && !changed.includes("doubt:" + q.field);
    if (hit && count && count.key === q.key) stopCount();
    if (hit && hold) stopHold();
    if (!hit && !changed.filter((c) => c !== "unread").length && !spokeDanger && (CHATTER.test(norm(text)) || norm(text).split(" ").length <= 2) && !/\d/.test(text) && !unread.some((x) => x.text === text)) {
      // she is talking to the family ("TV band karo", "chaha ghya"): no telling-off, the mic stays open for her answer
      logHeard("chatter", text, "ignored quietly"); if (utter.length && utter[utter.length - 1].text === text) utter[utter.length - 1].chatter = true; asking = q; render(); afterTurn(true); return;
    }
    if (!hit && !changed.filter((c) => c !== "unread").length && !spokeDanger) {
      retries++;
      if (retries <= 2) { logHeard("reprompt", text, `not an answer to: ${q.q?.en || q.key}`); say(L(LINES.reprompt)); asking = q; render(); afterTurn(true); return; }
      // twice not understood: leave this question and go on, instead of looping
      retries = 0; skipped.add(q.field === "danger" ? q.key : q.field); gaveUp.add(q.field === "danger" ? q.key : q.field); asking = null; followUp = null;
      say(L(LINES.skipLater)); render(); afterTurn(); return;
    }
    if (!hit && changed.length) asked.delete(q.key); // she said something else; ask this again later
    if (hit || retries > 2) retries = 0;
    // anything that sets no field keeps the question open
    asking = changed.includes("followup") ? q : hit ? null : changed.filter((c) => c !== "unread").length ? null : q;
    if (hit && !asking && session?.mode === "visit") { clearTimeout(turnTimer); turnTimer = setTimeout(() => maybeAsk(), 700); }
  }
  render();
  afterTurn();
}

/* ---------- the next turn: ask the next question, then listen for one answer ---------- */
let turnTimer = null;
function afterTurn(again = false) {
  if (session) return;
  if (pending) { clearTimeout(turnTimer); turnTimer = setTimeout(() => chain.then(() => { if (pending && !session) openAnswerMic(null); }), 60); return; } // an open mic asks after a pause (or the 700 ms timer set after an answer), or is listening already
  clearTimeout(turnTimer);
  turnTimer = setTimeout(() => maybeAsk(again), 60);
}
function maybeAsk(again = false) {
  // a wait ("ruko") belongs to one question; once she has moved on, it ends
  if (hold && hold.key !== (nextQuestion()?.key || null)) stopHold();
  if (playing || saved || pending || !utter.length || count || hold || stopAsking) return;
  const q = nextQuestion();
  if (!q) {
    if (!offerSave) { offerSave = true; say(L(LINES.allDone)).then(() => openAnswerMic(null)); }
    return;
  }
  asking = q; render();
  const ak = q.askKey || q.key; // a partly answered danger question is a new, shorter question
  const n = asked.get(ak) || 0;
  if (!again && !followUp) {
    if (n >= 1) { chain.then(() => openAnswerMic(q)); return; } // asked once already: no re-asking over her
    asked.set(ak, 1);
    say(L(q.q)).then(() => { if (asking?.key !== q.key || pending || saved) return; q.timed ? startCount(q) : openAnswerMic(q); });
  } else chain.then(() => openAnswerMic(q));
}
function openAnswerMic(q, opts) {
  if (!micState.granted || session || saved || playing || lastError) return;
  if (q && asking !== q && !(asking && asking.key === q.key)) return;
  startListening("answer", opts);
}
/* the breath count: a timed minute, a soft tick every 15 s, "time up" at 60 s, the mic open throughout */
const countLeft = () => { if (!count) return ""; const s = Math.max(0, Math.ceil((T.count - (Date.now() - count.t0)) / 1000)); return count.done ? "Time up: how many?" : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} left`; };
function startCount(q) {
  stopCount();
  count = { key: q.key, t0: Date.now(), lastTick: 0, done: false };
  const hold = T.count + Math.max(15000, T.count / 4);
  if (session) session.extend?.(hold);
  else if (micState.granted && !lastError) startListening("answer", { firstMs: hold });
  render();
  count.timer = setInterval(() => {
    if (!count) return;
    const el = $("#count-s"); if (el) el.textContent = countLeft();
    const ms = Date.now() - count.t0;
    if (!count.done && ms >= T.count) { count.done = true; tickTone(); const k = count.key; say(L(LINES.timeUp)).then(() => { if (!session && count?.key === k && !saved && !pending) openAnswerMic(asking); }); if (el) el.textContent = countLeft(); } /* the mic is open for the number, even if a yes/no closed it during the count */
    else if (!count.done && Math.floor(ms / T.tick) > count.lastTick) { count.lastTick = Math.floor(ms / T.tick); tickTone(); }
  }, 200);
}
function stopCount() { if (count) clearInterval(count.timer); count = null; session?.release?.(); }
/* "ruko / ek minute / thamba": hold the mic up to 2 minutes with a soft tick, then ask the same question again */
function holdOn() {
  if (count) return; // the breath count already waits
  const q = asking || nextQuestion();
  stopHold();
  hold = { key: q?.key || null, t0: Date.now(), lastTick: 0 };
  say(L(LINES.waiting), { now: true });
  if (session) session.extend?.(T.hold + 5000);
  else if (micState.granted && !lastError) startListening("answer", { firstMs: T.hold + 5000 });
  setStatus(t("holding"), "on", LANG === "en" ? null : tEn("holding"));
  hold.timer = setInterval(() => {
    if (!hold) return;
    const ms = Date.now() - hold.t0;
    if (ms >= T.hold) {
      const key = hold.key; stopHold();
      if (key) asked.delete(key);
      asking = null;
      if (session) { session.extend?.(T.answerFirst + 4000); }
      maybeAsk();
    } else if (Math.floor(ms / T.tick) > hold.lastTick) { hold.lastTick = Math.floor(ms / T.tick); tickTone(); }
  }, 200);
}
function stopHold() { if (hold) clearInterval(hold.timer); hold = null; session?.release?.(); }

/* ---------- the microphone ---------- */
const wave = $("#wave");
wave.innerHTML = Array.from({ length: 24 }, () => "<i></i>").join("");
/** The mic panel's line, in her language (Roman letters) with English under it when she isn't using English. */
function setStatus(text, kind = "", en = null) {
  const s = $("#status");
  s.innerHTML = `<span>${esc(text)}</span>${en && en !== text ? `<small class="en-gloss">${esc(en)}</small>` : ""}`;
  s.className = `v-status ${kind}`;
}
const tEn = (k) => UI.en[k];
const ERR = {
  "not-allowed": ["The microphone is blocked. Allow it in the address bar (the lock or camera icon), or type the visit below.", "blocked"],
  "service-not-allowed": ["This browser won't let the page use speech recognition. Type the visit below, or open the page in Chrome or Edge.", "blocked"],
  "network": ["No internet, so this page can't listen. Tap the mic on your phone's keyboard and speak into the box below: it is read by itself. The visit stays on this screen and saves on this phone.", "offline"],
  "audio-capture": ["No microphone was found. Plug one in, or type the visit below.", "noMic"],
  "language-not-supported": [null, "langNot"],
  "unsupported": ["This browser can't listen. Type the visit below, or open the page in Chrome or Edge.", "unsupported"],
};
function showError(e) {
  const [msg, line] = ERR[e] || [`Couldn't hear (${e}). Tap the mic to try again.`, null];
  stopHold();
  lastError = e;
  const others = Object.keys(LANGS).filter((l) => l !== LANG && l !== "mr").map((l) => LANGS[l].label).join(" or ");
  const en = e === "language-not-supported" ? `This browser can't listen in ${LANGS[LANG].label}. Try ${others}, or type the visit below.` : msg;
  const ro = ERR_RO[e]?.[LANG];
  setStatus(ro || en, "err", ro ? en : null);
  $("#type-box").open = true;
  // every no-mic case points to the keyboard's own mic, the voice fallback
  if (["network", "not-allowed", "service-not-allowed", "audio-capture", "unsupported", "language-not-supported"].includes(e)) setTimeout(() => $("#typed").focus({ preventScroll: false }), 50);
  if (line) say(L(LINES[line]), { now: true });
}
function listeningStatus(state) {
  if (!session || state === "ended" || lastError) return;
  if (state === "paused") return setStatus(t("paused"), "wait", LANG === "en" ? null : tEn("paused"));
  // after a save the phone waits only for "naya": never show a question the visit no longer needs
  if (saved) return setStatus(t("nextVisitLine"), "on", LANG === "en" ? null : tEn("nextVisitLine"));
  // what the phone is waiting for comes first: the save yes/no, then the question
  if (pending) { const [line, en] = pendingLine(); return setStatus(line, "on", en); }
  if (count) return setStatus(t("counting"), "on", LANG === "en" ? null : tEn("counting"));
  if (hold) return setStatus(t("holding"), "on", LANG === "en" ? null : tEn("holding"));
  const q = asking || (session.mode === "answer" ? nextQuestion() : null);
  if (q) { const [line, en] = questionLine(q); return setStatus(line, "on", en); }
  setStatus(session.mode === "answer" ? t("answering") : t("listening")(LANGS[LANG].label), "on", LANG === "en" ? null : session.mode === "answer" ? tEn("answering") : tEn("listening")(LANGS[LANG].label));
}
/** The current question in Roman letters, plus what she can say: [line, English line]. */
function questionLine(q) {
  const en = `${followUp ? "Which one? Say the sign." : q.q.en} Say the answer${q.yesno ? ' ("yes" or "no")' : ""}, "skip", "not checked" or "wait".`;
  if (LANG === "en") return [en, null];
  const ro = followUp ? (LANG === "hi" ? "Kaun sa? Lakshan boliye." : "Konta? Lakshan sanga.") : ((typeof q.roman === "string" ? q.roman : q.roman?.[LANG]) ? String(typeof q.roman === "string" ? q.roman : q.roman[LANG]).replace(/(^|[.!?]\s+)([a-z])/g, (m, a, b) => a + b.toUpperCase()) : null) || ((ROQ[`${TYPE}:${q.key}`] || ROQ[`${TYPE}:${q.field}`])?.[LANG] || (q.roman?.[LANG] ? String(q.roman[LANG]).replace(/(^|[.!?]\s+)([a-z])/g, (m, a, b) => a + b.toUpperCase()) : null) || romanize(q.q[LANG] || "").replace(/^./, (c) => c.toUpperCase()));
  const say = LANG === "hi" ? `Boliye: jawab${q.yesno ? ' ("haan" ya "nahi")' : ""}, "chhodo", "pata nahi" ya "ruko".` : `Sanga: uttar${q.yesno ? ' ("ho" kiva "nahi")' : ""}, "soda", "mahit nahi" kiva "thamba".`;
  return [`${ro} ${say}`, en];
}
function pendingLine() {
  const p = pending;
  if (p.kind === "confirmBack") return LANG === "en" ? [`${p.labelEn}: is that right? Say "yes", or "no" to say it again.`, null] : [LANG === "hi" ? 'Theek hai? Boliye: "haan", ya dobara batane ke liye "nahi".' : 'Barobar? Mhana: "ho", kiva punha sangayla "nahi".', `${p.labelEn}: is that right? Say "yes" or "no".`];
  if (p.kind === "newPerson") return LANG === "en" ? [`Start a new visit for ${p.to}? Say "yes" or "no".`, null] : [LANG === "hi" ? `Nayi visit shuru karun, ${p.to} ki? Boliye: "haan" ya "nahi".` : `Navin bhet suru karu, ${p.to} chi? Mhana: "ho" kiva "nahi".`, `Start a new visit for ${p.to}?`];
  if (p.kind === "switchSave") return LANG === "en" ? ['Save this visit first, then start the next one? Say "yes" or "no".', null] : [LANG === "hi" ? 'Yeh visit pehle save karun, phir agli? Boliye: "haan" ya "nahi".' : 'Hi bhet aadhi jatan karu, mag pudhchi? Mhana: "ho" kiva "nahi".', 'Save this visit first, then start the next one?'];
  if (p.kind === "save" && p.urgentOffer) return LANG === "en" ? ['Save and send to the nurse now? Say "yes", or carry on with the visit.', null] : [LANG === "hi" ? 'Abhi save karke nurse ko bhejun? "Haan" boliye, ya visit jaari rakhiye.' : 'Aatta jatan karun nursela pathavu? "Ho" mhana, kiva bhet chalu theva.', 'Save and send to the nurse now?'];
  if (p.kind === "save" && p.missing) return LANG === "en" ? [`Still missing: ${p.missingEn}. Save anyway? Say "yes" or "no".`, null] : [LANG === "hi" ? `Baaki: ${p.missingRo || p.missingEn}. Phir bhi save karun? Boliye: "haan" ya "nahi".` : `Baki: ${p.missingRo || p.missingEn}. Tarihi jatan karu? Mhana: "ho" kiva "nahi".`, `Still missing: ${p.missingEn}. Save anyway?`];
  const en = p.kind === "save" ? (p.needName ? 'Say her name, or "yes" to save without it.' : 'Save? Say "yes" or "no".') : p.kind === "correct" ? `${FIELD[p.field]?.[0] || p.field} ${p.value}? Say "yes" or "no".` : 'Clear this visit? Say "yes" or "no".';
  if (LANG === "en") return [en, null];
  const hi = p.kind === "save" ? (p.needName ? 'Naam boliye, ya bina naam ke save karne ke liye "haan".' : 'Save karun? Boliye: "haan" ya "nahi".') : p.kind === "correct" ? `${p.value}? Boliye: "haan" ya "nahi".` : 'Yeh visit mita doon? Boliye: "haan" ya "nahi".';
  const mr = p.kind === "save" ? (p.needName ? 'Naav sanga, kiva navashivay jatan karayla "ho".' : 'Jatan karu? Mhana: "ho" kiva "nahi".') : p.kind === "correct" ? `${p.value}? Mhana: "ho" kiva "nahi".` : 'Hi bhet kadhun taku? Mhana: "ho" kiva "nahi".';
  return [LANG === "hi" ? hi : mr, en];
}
// the phone's questions in Roman letters, for the screen
const ROQ = {
  "newborn:name": { hi: "Maa ka naam kya hai?", mr: "Aaiche naav kay aahe?" }, "newborn:weight_g": { hi: "Bachche ka wajan kitna hai?", mr: "Balache vajan kiti aahe?" }, "newborn:temp_c": { hi: "Bachche ka taapmaan kitna hai?", mr: "Balache taapmaan kiti aahe?" },
  "newborn:resp_rate": { hi: "Ek minute bachche ki saansein giniye.", mr: "Ek minit balache shwas moja." }, "newborn:feeding": { hi: "Kya bachcha doodh theek se pee raha hai?", mr: "Bal doodh neet pita ka?" }, "newborn:danger": { hi: "Koi jhatke, pasli chalna, hatheli peeli, ya bachcha chhoone par hi hilta hai?", mr: "Jhatke, chhati aat odhne, talve pivle, kiva bal sparsh kelyavarach halta, asa kahi aahe ka?" },
  "anc:name": { hi: "Unka naam kya hai?", mr: "Tyancha naav kay aahe?" }, "anc:bp_sys": { hi: "BP kitna hai?", mr: "BP kiti aahe?" }, "anc:hb": { hi: "Hemoglobin kitna hai?", mr: "Hemoglobin kiti aahe?" }, "anc:weeks": { hi: "Kitne hafte, ya kaun sa mahina?", mr: "Kiti aathavde, kiva kitva mahina?" },
  "anc:fetal_movement": { hi: "Pet mein bachcha theek hil raha hai?", mr: "Potatla bal neet halta ka?" }, "anc:danger": { hi: "Koi khoon jaana, jhatke, tez sirdard, ya dhundhla dikhna?", mr: "Raktasrav, jhatke, khup dokedukhi, kiva andhuk disne, asa kahi aahe ka?" }, "anc:danger:2": { hi: "Koi paani jaana, bukhar, chehre ya haathon par soojan, pet dard, ya saans phoolna?", mr: "Paani jaane, taap, chehryavar kiva haatavar sooj, potdukhi, kiva dhaap laagne, asa kahi aahe ka?" },
  "pnc:name": { hi: "Unka naam kya hai?", mr: "Tyancha naav kay aahe?" }, "pnc:day": { hi: "Delivery ko kitne din hue?", mr: "Prasutila kiti divas zale?" }, "pnc:pads": { hi: "Din mein kitne pad?", mr: "Divasala kiti pad?" }, "pnc:temp_c": { hi: "Taapmaan kitna hai?", mr: "Taapmaan kiti aahe?" },
  "pnc:bp_sys": { hi: "BP kitna hai?", mr: "BP kiti aahe?" }, "pnc:hb": { hi: "Hemoglobin kitna hai?", mr: "Hemoglobin kiti aahe?" }, "pnc:danger": { hi: "Koi bahut khoon jaana, jhatke, dhundhla dikhna, tez sirdard, ya badbudaar paani?", mr: "Jaast raktasrav, jhatke, andhuk disne, khup dokedukhi, kiva ghaan vasacha paani, asa kahi aahe ka?" }, "pnc:danger:2": { hi: "Koi saans phoolna, pet dard, ya pindli mein dard?", mr: "Dhaap laagne, potdukhi, kiva potrit dukhne, asa kahi aahe ka?" },
};
// the error lines in Roman letters (English stays under them)
const ERR_RO = {
  "not-allowed": { hi: "Mic band hai. Keyboard ka mic dabakar boliye, ya type kijiye.", mr: "Mic band aahe. Keyboardcha mic dabun bola, kiva type kara." },
  "service-not-allowed": { hi: "Yeh browser sunne nahi de raha. Keyboard ka mic dabakar boliye, ya type kijiye.", mr: "Ha browser aikayla det nahi. Keyboardcha mic dabun bola, kiva type kara." },
  network: { hi: "Internet nahi hai. Keyboard ka mic dabakar neeche ke box mein boliye; visit isi phone par save hogi.", mr: "Internet nahi. Keyboardcha mic dabun khalchya box madhye bola; bhet yach phone var jatan hoil." },
  "audio-capture": { hi: "Mic nahi mila. Keyboard ka mic dabakar boliye, ya type kijiye.", mr: "Mic sapadla nahi. Keyboardcha mic dabun bola, kiva type kara." },
  unsupported: { hi: "Yeh browser sun nahi sakta. Keyboard ka mic dabakar boliye, ya Chrome kholiye.", mr: "Ha browser aiku shakat nahi. Keyboardcha mic dabun bola, kiva Chrome ughda." },
  "language-not-supported": { hi: "Yeh browser is bhasha mein nahi sun sakta. English chuniye, ya type kijiye.", mr: "Ha browser ya bhashet aiku shakat nahi. Hindi kiva English nivda." },
};
const closedStatus = (en) => { const k = saved ? "savedClosed" : utter.length ? "closed" : "idle"; return en ? tEn(k) : t(k); };
async function startListening(mode = "visit", { firstMs } = {}) {
  if (session) {
    if (mode === "visit" && session.mode === "answer") { session.byUser = true; session.noFollow = true; session.stop(); await new Promise((r) => setTimeout(r, 30)); }
    else return stopListening();
  }
  if (!support().stt) { showError("unsupported"); return; }
  lastError = null;
  if (mode === "visit") { quiet(); if (count) stopCount(); }
  $("#mic").classList.add("on"); $("#mic").setAttribute("aria-label", "Stop listening"); $("#mic").setAttribute("aria-pressed", "true"); wave.classList.add("on");
  $("#mic-label").innerHTML = lab("tapStop");
  // the first time the mic ever opens: one spoken line on what to say (can be turned off)
  if (mode === "visit" && !store.get("gb-guided") && store.get("gb-tips") !== "off") { store.set("gb-guided", true); say(L(GUIDE[TYPE]), { now: true }); }
  micOpenTone();
  let interimEl = null;
  if (mode === "visit" && !/Android|iPhone|iPad/.test(navigator.userAgent)) micMeter((v) => { $("#mic").style.setProperty("--lvl", v.toFixed(2)); const bars = wave.children; for (let k = 0; k < bars.length; k++) bars[k].style.height = `${4 + Math.max(0, v * 22 * (0.4 + 0.6 * Math.abs(Math.sin(k * 1.7 + Date.now() / 160))))}px`; }).then((s) => { if (session) stopMeter = s; else s && s(); });
  const me = dictate({
    lang: LANG, single: mode === "answer" || REC_MODE === "single",
    firstMs: firstMs || (mode === "answer" ? T.answerFirst : T.first), quietMs: T.quiet, pauseMs: mode === "visit" && REC_MODE !== "single" ? T.pause : null,
    onState: (s) => listeningStatus(s),
    onPause: () => maybeAsk(),
    keep: (t) => !!command(t), // a command is never thrown away as an echo
    onEcho: () => { echoTone(); }, // the phone heard itself: a soft tone, never "samajh nahi aaya" to her
    onInterim: (t) => {
      if (!t) return;
      if (!interimEl) { interimEl = document.createElement("p"); interimEl.className = "said interim"; $("#said").appendChild(interimEl); document.querySelector("#said .faint")?.remove(); }
      interimEl.textContent = romanize(t);
    },
    onPhrase: (t) => { interimEl?.remove(); interimEl = null; take(t, "voice"); },
    onError: (e) => showError(e),
  });
  me.mode = mode;
  session = me;
  listeningStatus("listening");
  await me.done;
  interimEl?.remove();
  if (session === me) stopListening(true);
}
function stopListening(fromDone) {
  const me = session;
  if (me && !fromDone) { me.byUser = true; me.stop(); }
  session = null;
  stopMeter && stopMeter(); stopMeter = null;
  $("#mic").classList.remove("on"); $("#mic").setAttribute("aria-label", "Start speaking the visit"); $("#mic").setAttribute("aria-pressed", "false"); wave.classList.remove("on");
  $("#mic-label").innerHTML = lab("tap");
  if (me && hold) stopHold();
  [...wave.children].forEach((b) => (b.style.height = "4px"));
  if (me) micCloseTone();
  if (count && me && !me.heard) stopCount();
  // no answer to "theek?": silence means yes, so the questions carry on
  if (me && !me.heard && pending?.kind === "confirmBack") { pending = null; afterTurn(); }
  if (lastError) { render(); return; } // keep the error on screen
  if (me && !me.heard && !me.byUser && !saved && !pending) {
    if (me.mode === "visit") { setStatus(t("nothing"), "err", LANG === "en" ? null : tEn("nothing")); say(L(LINES.nothing)); }
    else {
      setStatus(t("answerClosed"), "", LANG === "en" ? null : tEn("answerClosed"));
      if (!toldTapToAnswer) { toldTapToAnswer = true; say(L(LINES.tapToAnswer)); }
    }
  } else if (!pending) setStatus(closedStatus(), "", LANG === "en" ? null : closedStatus("en"));
  render();
  // she is done talking: ask for whatever is still missing
  if (me && me.heard && !me.noFollow) afterTurn();
}
function restartSession() {
  const mode = session?.mode || "visit";
  if (session) { session.byUser = true; session.noFollow = true; session.stop(); }
  setTimeout(() => startListening(mode), 80);
}
$("#mic").addEventListener("click", () => {
  const tellDraft = banner?.draft && !utter.length && !banner.told;
  if (tellDraft) { banner.told = true; startListening("visit"); setTimeout(() => { if (!utter.length && lastCleared) say(L(LINES.draftBack), { now: true }); }, 60); return; }
  // a tap while the phone is talking means "stop, I'm speaking"
  if (spokenNow.speaking) { quiet(); if (session) { session.resume?.(); return; } return startListening(asking ? "answer" : "visit"); }
  startListening("visit");
});

/* ---------- read back, save, clear ---------- */
// the month of pregnancy said as an ordinal ("सातवाँ महीना", "सातवा महिना")
const ORD_HI = ["", "पहला", "दूसरा", "तीसरा", "चौथा", "पाँचवाँ", "छठा", "सातवाँ", "आठवाँ", "नौवाँ", "दसवाँ"];
const ORD_MR = ["", "पहिला", "दुसरा", "तिसरा", "चौथा", "पाचवा", "सहावा", "सातवा", "आठवा", "नववा", "दहावा"];
const kgG = (g, kg, gm) => { g = Math.round(Number(g)); const k = Math.floor(g / 1000), r = g % 1000; return g < 1000 || !Number.isFinite(g) ? `${g} ${gm}` : r ? `${k} ${kg} ${r} ${gm}` : `${k} ${kg}`; };
const SP = {
  // a newborn visit is named by the mother: "Sunita का बच्चा"
  name: (r) => r.name && (TYPE === "newborn" ? { hi: `${r.name} का बच्चा`, mr: `${r.name} यांचं बाळ`, en: `${r.name}'s baby` } : r.name),
  day: (r) => r.day == null ? null : TYPE === "pnc" ? (r.day === 0 ? { hi: "आज डिलीवरी हुई", mr: "आज प्रसूती झाली", en: "delivered today" } : { hi: `डिलीवरी को ${r.day} दिन हुए`, mr: `प्रसूतीला ${r.day} दिवस झाले`, en: `${r.day} ${r.day === 1 ? "day" : "days"} since the birth` }) : r.day === 0 ? { hi: "आज जन्म हुआ", mr: "आज जन्म झाला", en: "born today" } : { hi: `उम्र ${r.day} दिन`, mr: `वय ${r.day} दिवस`, en: `${r.day} ${r.day === 1 ? "day" : "days"} old` },
  // 1700 g is said the way she says it: "1 किलो 700 ग्राम"
  weight_g: (r) => r.weight_g != null && { hi: `वज़न ${kgG(r.weight_g, "किलो", "ग्राम")}`, mr: `वजन ${kgG(r.weight_g, "किलो", "ग्रॅम")}`, en: `weight ${r.weight_g} grams` },
  weight_kg: (r) => r.weight_kg != null && { hi: `वज़न ${r.weight_kg} किलो`, mr: `वजन ${r.weight_kg} किलो`, en: `weight ${r.weight_kg} kilos` },
  // read back in the unit she used
  temp_c: (r) => r.temp_f != null ? { hi: `तापमान ${r.temp_f} डिग्री फ़ारेनहाइट`, mr: `तापमान ${r.temp_f} डिग्री फॅरनहाइट`, en: `temperature ${r.temp_f} degrees Fahrenheit` } : r.temp_c != null && { hi: `तापमान ${r.temp_c} डिग्री`, mr: `तापमान ${r.temp_c} डिग्री`, en: `temperature ${r.temp_c} degrees` },
  resp_rate: (r) => r.resp_rate != null && { hi: `साँस ${r.resp_rate} प्रति मिनट`, mr: `श्वास ${r.resp_rate} प्रति मिनिट`, en: `${r.resp_rate} breaths a minute` },
  feeding: (r) => r.feeding && { hi: { good: "दूध ठीक पी रहा है", poor: "दूध कम पी रहा है", none: "दूध नहीं पी रहा" }[r.feeding], mr: { good: "दूध नीट पितं", poor: "दूध कमी पितं", none: "दूध पीत नाही" }[r.feeding], en: { good: "feeding well", poor: "feeding poorly", none: "not feeding" }[r.feeding] },
  weeks: (r) => r.weeks != null ? { hi: `${r.weeks} हफ्ते का गर्भ`, mr: `${r.weeks} आठवड्यांची गरोदर`, en: `${r.weeks} weeks pregnant` } : r.month != null && { hi: `${ORD_HI[r.month] || `${r.month}वाँ`} महीना`, mr: `${ORD_MR[r.month] || `${r.month}वा`} महिना`, en: `month ${r.month}` },
  bp_sys: (r) => r.bp_sys != null && (r.bp_dia != null ? { hi: `बीपी ${r.bp_sys} बटा ${r.bp_dia}`, mr: `बीपी ${r.bp_sys} बाय ${r.bp_dia}`, en: `BP ${r.bp_sys} over ${r.bp_dia}` } : { hi: `बीपी ऊपर वाला ${r.bp_sys}, नीचे वाला नहीं बताया`, mr: `बीपी वरचा ${r.bp_sys}, खालचा सांगितला नाही`, en: `BP top number ${r.bp_sys}, lower number not said` }),
  hb: (r) => r.hb != null && { hi: `हीमोग्लोबिन ${r.hb}`, mr: `हिमोग्लोबिन ${r.hb}`, en: `Hb ${r.hb}` },
  albumin: (r) => r.albumin && (r.albumin === "nil" ? { hi: "एल्ब्यूमिन नहीं", mr: "अल्ब्युमिन नाही", en: "albumin nil" } : r.albumin === "trace" ? { hi: "एल्ब्यूमिन थोड़ा", mr: "अल्ब्युमिन थोडं", en: "albumin trace" } : { hi: `एल्ब्यूमिन ${r.albumin} प्लस`, mr: `अल्ब्युमिन ${r.albumin} प्लस`, en: `albumin ${r.albumin} plus` }),
  fetal_movement: (r) => r.fetal_movement && { hi: { normal: "बच्चा ठीक हिल रहा है", reduced: "बच्चा कम हिल रहा है", absent: "बच्चा हिल नहीं रहा", not_yet: "हलचल अभी महसूस नहीं होती" }[r.fetal_movement], mr: { normal: "बाळ नीट हलतं", reduced: "बाळ कमी हलतं", absent: "बाळ हलत नाही", not_yet: "हालचाल अजून जाणवत नाही" }[r.fetal_movement], en: { normal: "baby moving well", reduced: "baby moving less", absent: "baby not moving", not_yet: "movement not felt yet" }[r.fetal_movement] },
  pads: (r) => r.pads != null && { hi: `दिन में ${r.pads} पैड`, mr: `दिवसाला ${r.pads} पॅड`, en: `${r.pads} ${r.pads === 1 ? "pad" : "pads"} a day` },
  ifa_tablets: (r) => r.ifa_tablets != null && (r.ifa_tablets === 1 ? { hi: "आयरन की 1 गोली", mr: "लोहाची 1 गोळी", en: "1 iron tablet" } : { hi: `आयरन की ${r.ifa_tablets} गोलियाँ`, mr: `लोहाच्या ${r.ifa_tablets} गोळ्या`, en: `${r.ifa_tablets} iron tablets` }),
};
/** "No danger, but watch: low weight" in her language, or "" */
function watchTail(fl = flags) {
  const watch = fl.filter((f) => f.severity === "watch");
  if (!watch.length) return "";
  const names = watch.map((f) => reason(f, LANG)).join(", ");
  return LANG === "hi" ? `ध्यान रखें: ${names}।` : LANG === "mr" ? `लक्ष ठेवा: ${names}.` : `Watch: ${names}.`;
}
/** The record, said in her language (spoken only; the screen stays English). */
/** The record said in her language. `short` (before saving): only the name, the flagged values and the result. */
const capFirst = (s) => String(s).replace(/^./, (c) => c.toUpperCase());
function readBackText({ short = false } = {}) {
  const parts = [];
  const flagged = new Set(flags.map((f) => flagField(f.code)).filter(Boolean));
  for (const [k] of tileList()) { if (short && k !== "name" && !flagged.has(k) && !["weight_g", "weight_kg", "temp_c", "bp_sys"].includes(k)) continue; /* numbers are read back so she can catch a mishearing */ const f = SP[k]; const v = f && f(record); if (v) parts.push(typeof v === "string" ? v : v[LANG] || v.en); }
  const yes = Object.entries(record.symptoms || {}).filter(([, v]) => v).map(([k]) => symSay(k));
  if (yes.length) parts.push(LANG === "hi" ? `लक्षण: ${yes.join(", ")}` : LANG === "mr" ? `लक्षणं: ${yes.join(", ")}` : `signs: ${yes.join(", ")}`);
  const refer = flags.filter((f) => f.severity === "refer_now"), watch = flags.filter((f) => f.severity === "watch");
  const names = watch.map((f) => reason(f, LANG)).join(", ");
  const end = refer.some(isUrgent) ? { hi: "ख़तरे का लक्षण है, अभी अस्पताल ले जाइए, 108 बुलाइए।", mr: "धोक्याचं लक्षण आहे, आत्ताच दवाखान्यात न्या, 108 बोलवा.", en: "Danger sign: go now, call 108." }
    : refer.length ? { hi: "ख़तरे का लक्षण है, आज ही रेफर कीजिए।", mr: "धोक्याचं लक्षण आहे, आजच रेफर करा.", en: "Danger sign: refer today." }
    : watch.length && (dangerOpen() || notChecked.has("danger")) ? { hi: `ख़तरे के लक्षण अभी नहीं पूछे। ध्यान रखें: ${names}।`, mr: `धोक्याची लक्षणे अजून विचारली नाहीत. लक्ष ठेवा: ${names}.`, en: `Danger signs not checked yet. Watch: ${names}.` }
    : watch.length ? { hi: `ख़तरा नहीं, पर ध्यान रखें: ${names}।`, mr: `धोका नाही, पण लक्ष ठेवा: ${names}.`, en: `No danger, but watch: ${names}.` }
    : dangerOpen()
      ? { hi: "ख़तरे के लक्षण अभी नहीं पूछे।", mr: "धोक्याची लक्षणे अजून विचारली नाहीत.", en: "Danger signs not checked yet." }
      : { hi: "ख़तरे का कोई लक्षण नहीं।", mr: "धोक्याचं कोणतंही लक्षण नाही.", en: "No danger signs." };
  if (LANG === "en") for (let i = 0; i < parts.length; i++) parts[i] = capFirst(parts[i]);
  const sep = LANG === "hi" ? "। " : ". ";
  const tail = refer.length && watch.length ? " " + watchTail() : "";
  // the other patient's danger is read back too, so "no danger" never stands alone
  const crossTail = cross.filter((c) => c.flags.some((f) => f.severity === "refer_now")).map((c) => {
    const f = c.flags.find((x) => x.severity === "refer_now");
    const pre = c.who === "mother" ? { hi: "माँ के लिए: ", mr: "आईसाठी: ", en: "For the mother: " } : { hi: "बच्चे के लिए: ", mr: "बाळासाठी: ", en: "For the baby: " };
    return " " + L(pre) + reason(f, LANG) + (LANG === "hi" ? "।" : ".");
  }).join("");
  // a field the phone gave up on is said, so "no danger" never hides a reading it couldn't take
  const open = (r) => skipped.has(rowKey(r)) && (r[0] === "danger" ? (r[3] || []).some((c) => !(record.symptoms && c in record.symptoms)) : !fieldsOf(r).some((f) => record[f] != null));
  const lost = [...new Set(rowsFor().filter((r) => open(r) && gaveUp.has(rowKey(r))).map((r) => missingLabel(r, LANG)))];
  const left = [...new Set(rowsFor().filter((r) => open(r) && !gaveUp.has(rowKey(r))).map((r) => missingLabel(r, LANG)))];
  const lostTail = (lost.length ? " " + (LANG === "hi" ? `समझ नहीं आया: ${lost.join(", ")}।` : LANG === "mr" ? `समजलं नाही: ${lost.join(", ")}.` : `Not understood: ${lost.join(", ")}.`) : "")
    + (left.length ? " " + (LANG === "hi" ? `छोड़ा: ${left.join(", ")}।` : LANG === "mr" ? `सोडलं: ${left.join(", ")}.` : `Skipped: ${left.join(", ")}.`) : "");
  const endLine = crossTail && !refer.length && !watch.length && !dangerOpen()
    ? (TYPE === "newborn" ? { hi: "बच्चे में ख़तरे का लक्षण नहीं।", mr: "बाळात धोक्याचं लक्षण नाही.", en: "No danger sign in the baby." } : { hi: "माँ में ख़तरे का लक्षण नहीं।", mr: "आईमध्ये धोक्याचं लक्षण नाही.", en: "No danger sign in the mother." })
    : end;
  return (parts.length ? parts.join(sep) + sep : "") + L(endLine) + tail + crossTail + lostTail;
}
function readBack() { if (!utter.length) return; say(readBackText(), { now: true }); }
$("#readback").addEventListener("click", readBack);

function askSave() {
  if (saved) { say(L(LINES.alreadySaved), { now: true }); return; }
  if (!utter.length) { say(L(LINES.emptyVisit), { now: true }).then(() => { if (!session && micState.granted) startListening("visit"); }); return; }
  // nothing recorded yet: say so at once, instead of asking "save anyway?" and then refusing
  if (countFields(record) === 0 && !cross.some((c) => c.flags.length)) { say(L(LINES.emptyVisit), { now: true }).then(() => { if (!session && micState.granted) startListening("visit"); }); return; }
  pending = { kind: "save", needName: !record.name && !notChecked.has("name") }; asking = null;
  // fields not yet asked are said out loud first; "nahi" goes back to them
  const left = missing();
  if (left.length && flags.some(isUrgent)) { pending.missing = left.map(rowKey); pending.missingEn = [...new Set(left.map((r) => missingLabel(r, "en")))].join(", "); pending.missingRo = [...new Set(left.map((r) => missingRoman(r)))].join(", "); pending.missingSay = L(LINES.urgentSave); }
  else if (left.length) {
    const labs = [...new Set(left.map((r) => missingLabel(r, LANG)))], labsEn = [...new Set(left.map((r) => missingLabel(r, "en")))];
    pending.missing = left.map(rowKey); pending.missingEn = labsEn.join(", "); pending.missingRo = [...new Set(left.map((r) => missingRoman(r)))].join(", "); pending.missingSay = missingLine(labs);
  }
  if (count) stopCount();
  render();
  { const [line, en] = pendingLine(); setStatus(line, "", en); }
  say(readBackText({ short: true }), { now: true });
  say(pending.missingSay || L(pending.needName ? LINES.noName : LINES.confirmSave)).then(() => { if (pending?.kind === "save") openAnswerMic(null); });
}
const SAY_MISSING = { name: ["नाम", "नाव", "name"], danger: ["ख़तरे के लक्षण", "धोक्याची लक्षणं", "danger signs"], feeding: ["दूध पीना", "दूध पिणे", "feeding"], fetal_movement: ["बच्चे का हिलना", "बाळाची हालचाल", "baby's movement"], birth_weight_g: ["जन्म का वज़न", "जन्माचं वजन", "birth weight"] };
function missingLabel(row, lang) {
  const i = lang === "hi" ? 0 : lang === "mr" ? 1 : 2, f = row[0];
  if (SAY_MISSING[f]) return SAY_MISSING[f][i];
  if (f === "day") return TYPE === "newborn" ? ["उम्र", "वय", "baby's age"][i] : ["डिलीवरी के बाद के दिन", "प्रसूतीनंतरचे दिवस", "days since delivery"][i];
  // spoken names for a list of what is still missing (a bare "पैड" or "साँस" is not a thing she can fill in)
  const SPOKEN_MISS = { pads: ["दिन में कितने पैड", "दिवसाला किती पॅड"], resp_rate: ["साँसों की गिनती", "श्वासांची मोजणी"], weeks: ["कितने हफ्ते", "किती आठवडे"] };
  if (i < 2 && SPOKEN_MISS[f]) return SPOKEN_MISS[f][i];
  return SAY_FIELD[f]?.[i] || (lang === "en" ? (FIELD[f]?.[0] || pretty(f)).toLowerCase() : f);
}
/** What is still missing, in Roman letters for the screen (Hindi or Marathi). */
const MISS_RO = {
  hi: { name: "naam", danger: "khatre ke lakshan", feeding: "doodh peena", fetal_movement: "bachche ka hilna", birth_weight_g: "janam ka wajan", weight_g: "wajan", weight_kg: "wajan", temp_c: "taapmaan", resp_rate: "saanson ki ginti", bp_sys: "BP", hb: "Hb", pads: "din mein kitne pad", weeks: "kitne hafte", nbday: "umar", day: "delivery ke baad ke din" },
  mr: { name: "naav", danger: "dhokyachi lakshana", feeding: "doodh pina", fetal_movement: "balachi halchal", birth_weight_g: "janmache vajan", weight_g: "vajan", weight_kg: "vajan", temp_c: "taapmaan", resp_rate: "shwasanchi mojni", bp_sys: "BP", hb: "Hb", pads: "divasala kiti pad", weeks: "kiti aathavde", nbday: "vay", day: "prasutinantarche divas" },
};
function missingRoman(row) {
  const t = MISS_RO[LANG]; if (!t) return missingLabel(row, "en");
  const f = row[0] === "day" && TYPE === "newborn" ? "nbday" : row[0];
  return t[f] || romanize(missingLabel(row, LANG));
}
function missingLine(labs) {
  const join = (a, and) => (a.length > 1 ? `${a.slice(0, -1).join(", ")} ${and} ${a[a.length - 1]}` : a[0]);
  return LANG === "hi" ? `अभी बाकी: ${join(labs, "और")}। फिर भी सेव करूँ? हाँ या नहीं बोलिए।` : LANG === "mr" ? `अजून बाकी: ${join(labs, "आणि")}. तरीही जतन करू? हो किंवा नाही सांगा.` : `Still missing: ${join(labs, "and")}. Save anyway? Say yes or no.`;
}
/** "Phir se bolo": the current question or the open yes/no again; nothing changes. */
function repeatLine() {
  if (pending) { say(pendingSpoken(), { now: true }).then(() => { if (pending) openAnswerMic(null); }); return; }
  const q = asking || (!saved && utter.length ? nextQuestion() : null);
  if (!q) { say(L(LINES.helpVisit), { now: true }); return; }
  asking = q; render();
  say(followUp ? L(LINES.which) : L(q.q), { now: true }).then(() => openAnswerMic(q));
}
/** "Madad": three or four things she can say right now. */
function helpLine() {
  const q = asking;
  say(pending ? L(LINES.yesNo) : q ? L(LINES.helpQ) : L(LINES.helpVisit), { now: true }).then(() => { if (pending) openAnswerMic(null); else if (q) openAnswerMic(q); });
}
function pendingSpoken() {
  const p = pending;
  if (p.kind === "save") return p.missingSay || L(p.needName ? LINES.noName : LINES.confirmSave);
  if (p.kind === "clear") return L(LINES.confirmClear);
  if (p.kind === "newPerson") return L(LINES.newPerson(p.to, p.from));
  if (p.kind === "confirmBack") return p.text;
  const lab = SAY_FIELD[p.field];
  return `${lab ? lab[LANG === "hi" ? 0 : LANG === "mr" ? 1 : 2] : p.field} ${p.value}?`;
}
/** The question that fills a field, to ask it again after "nahi". */
function questionFor(f) {
  const row = rowsFor().find((r) => fieldsOf(r).includes(f));
  if (row) return { key: rowKey(row), field: row[0], fields: fieldsOf(row), prefix: row[1], q: row[2], syms: row[3], yesno: !!row[5], timed: 0, roman: row[8] || null };
  const lab = SAY_FIELD[f] || [f, f, f];
  return { key: f, field: f, fields: [f], prefix: ANCHOR[f] || "", q: { en: `Say the ${lab[2]} again.`, hi: `${lab[0]} फिर से बताइए।`, mr: `${lab[1]} पुन्हा सांगा.` } };
}
function askClear() {
  if (!utter.length || saved) {
    const wasSaved = !!saved; saved = null; resetVisit();
    if (wasSaved) { say(L(LINES.newVisit), { now: true }).then(() => { if (micState.granted) setTimeout(() => { if (!session) startListening("visit"); else { session.noFollow = true; session.byUser = true; session.stop(); setTimeout(() => startListening("visit"), 120); } }, 60); }); }
    return;
  }
  pending = { kind: "clear" }; asking = null; render();
  say(L(LINES.confirmClear), { now: true }).then(() => { if (pending?.kind === "clear") openAnswerMic(null); });
}
function confirmPending(yes) {
  const p = pending; pending = null;
  if (!p) return;
  if (p.kind === "save") {
    if (yes) save();
    else if (p.missing) { asked = new Map(); offerSave = false; say(L(LINES.backToQ), { now: true }); render(); maybeAsk(); } // back to the questions
    else { say(L(LINES.notSaved), { now: true }); render(); }
  }
  else if (p.kind === "confirmBack") {
    if (yes) { render(); if (session?.mode === "visit") { clearTimeout(turnTimer); turnTimer = setTimeout(() => maybeAsk(), 700); } else afterTurn(); }
    else {
      // "nahi": clear the value just said back and ask for that field again
      const f = p.fields[0];
      for (const k of p.fields.concat(f === "temp_c" ? ["temp_f"] : f === "bp_sys" ? ["bp_dia"] : [])) { delete record[k]; delete evidence[k]; }
      flags = check();
      const q = questionFor(f);
      asked.set(q.key, 1); asking = q; render();
      say(L(q.q), { now: true }).then(() => openAnswerMic(q));
    }
  }
  else if (p.kind === "switchSave") {
    const go = () => { switchType(p.to, { announce: false }); say(L(TYPE_SET[p.to]), { now: !yes }).then(() => {
      if (carryText) { const c = carryText; carryText = null; take(c.text, c.via); } // what she said about the next visit is kept
      else if (micState.granted && !session) startListening("visit");
    }); };
    // the mother's name and the days since the birth carry across baby <-> mother, so she doesn't say them twice
    const keep = (p.to === "pnc" && TYPE === "newborn") || (p.to === "newborn" && TYPE === "pnc") ? { name: record.name, day: record.day } : { name: record.name };
    const go2 = go; const carry = () => { if (keep.name && !record.name) record.name = keep.name; if (keep.day != null && record.day == null) record.day = keep.day; flags = check(); render(); };
    if (yes) save().then(() => { if (saved) { go2(); carry(); } }); else { go2(); carry(); }
  }
  else if (p.kind === "newPerson") {
    if (yes) {
      // the old visit is put aside (Undo / "wapas" brings it back), and her words start the new one
      clearVisit(); banner = { kind: "cleared", from: p.from };
      say(L(LINES.newPersonStarted(p.to, p.from)), { now: true });
      take(p.text, p.via);
    } else { keepName = record.name; try { take(p.text, p.via); } finally { keepName = null; } }
  }
  else if (p.kind === "clear") { if (yes) { clearVisit(); say(L(LINES.cleared), { now: true }); } else { say(L(LINES.kept), { now: true }); render(); } }
  else if (p.kind === "correct") {
    if (yes) applyCorrection(p.field, p.text, p.rest, p.via);
    else {
      const left = p.options.slice(1);
      if (left.length === 1) applyCorrection(left[0].field, p.text, p.rest, p.via);
      else if (left.length) { pending = { ...p, options: left, field: left[0].field, value: left[0].value }; const lab = SAY_FIELD[left[0].field]; say(`${lab ? lab[LANG === "hi" ? 0 : LANG === "mr" ? 1 : 2] : left[0].field} ${left[0].value}?`, { now: true }); render(); }
      else { say(L(LINES.noRecent), { now: true }); render(); }
    }
  }
}

// a save the server refused, in her language (Roman letters, as on the rest of the screen); the English stays under it
const SAVE_ERR_RO = {
  empty: { hi: "Abhi kuch darj nahi hua. Pehle wajan, koi reading ya lakshan boliye. Visit isi screen par hai.", mr: "Ajun kahi nond zali nahi. Aadhi vajan, ek reading kiva lakshan sanga. Bhet yach screenvar aahe." },
  name: { hi: "Yeh naam theek nahi laga. Naam phir se boliye. Visit isi screen par hai.", mr: "He naav barobar vatla nahi. Naav punha sanga. Bhet yach screenvar aahe." },
  other: { hi: "Visit save nahi hui. Visit isi screen par hai, kuch nahi gaya.", mr: "Bhet jatan zali nahi. Bhet yach screenvar aahe, kahi gela nahi." },
};
/* offline: a visit that can't reach the server waits on the phone */
const OUTBOX = "gb-outbox";
const outbox = { get() { try { return JSON.parse(localStorage.getItem(OUTBOX)) || []; } catch { return []; } }, set(v) { try { localStorage.setItem(OUTBOX, JSON.stringify(v)); } catch {} } };
function drawOutbox() {
  const n = outbox.get().length, el = $("#outbox");
  el.hidden = !n;
  el.textContent = n ? `${n} visit${n > 1 ? "s" : ""} waiting to send` : "";
}
let flushing = false;
async function flushOutbox() {
  if (flushing || !navigator.onLine) return;
  const items = outbox.get();
  if (!items.length) return;
  flushing = true; let sent = 0;
  try {
    for (const it of items) {
      try { await api("/api/visits", it.body); sent++; outbox.set(outbox.get().filter((x) => x.localId !== it.localId)); }
      catch (e) {
        // only a visit the server can never accept is dropped; busy, limits and sign-in problems keep it for the next try
        if ([400, 413, 422].includes(e.status)) { outbox.set(outbox.get().filter((x) => x.localId !== it.localId)); continue; }
        if (e.status === 429) setTimeout(flushOutbox, 60_000);
        break;
      }
      await new Promise((r) => setTimeout(r, 1500)); // pace the catch-up so a long queue never trips the rate limit
    }
  } finally { flushing = false; }
  drawOutbox();
  if (sent) { setStatus(`Sent ${sent} waiting visit${sent > 1 ? "s" : ""} to the nurse.`); if (saved?.queued) { saved.queued = false; $("#saved-note").textContent = "Sent to the nurse's board."; const h = $("#saved .reg-head span"); if (h?.firstChild) h.firstChild.textContent = "Saved to the village register"; } loadVillage(); }
}
addEventListener("online", flushOutbox);
setInterval(() => { if (outbox.get().length && navigator.onLine) flushOutbox(); }, 60_000); // a server that was busy gets another try

// the family-advice stories for this visit's stage, in the visit's language
function careHref(v) {
  const r = v.record || {}, q = new URLSearchParams({ type: v.type, lang: LANG });
  if (v.type === "newborn" && r.day != null) q.set("day", r.day);
  const m = r.month != null ? r.month : r.weeks != null ? Math.min(9, Math.ceil(r.weeks / 4.345)) : null;
  if (v.type === "anc" && m != null) q.set("month", m);
  return `/care?${q}`;
}
function savedBox(v, { queued = false } = {}) {
  const refer = v.flags.filter((f) => f.severity === "refer_now");
  const rows = tileList(v.record, v.type).map(([, label, fmt]) => [label, fmt(v.record)]).filter(([, x]) => x != null && x !== "");
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const yes = Object.entries(v.record.symptoms || {}).filter(([, x]) => x).map(([k]) => cap(symLabel(k)));
  const no = Object.entries(v.record.symptoms || {}).filter(([, x]) => !x).map(([k]) => symLabel(k));
  const unchecked = [...new Set([...notChecked].map((k) => FIELD[k]?.[0] || (k.startsWith("danger") ? "danger signs" : pretty(k))))];
  const notAsked = Array.isArray(v.notAsked) && v.notAsked.length ? v.notAsked : lastNotAsked;
  const heard = v.flags.filter((f) => f.from === "transcript" || f.conflict);
  return `<div class="saved-box${refer.length ? " is-refer" : ""}">
    <div class="register"><div class="reg-head"><span>${queued ? "Saved on this phone, waiting for signal" : "Saved to the village register"}<small>${esc(TITLES[v.type])}</small></span><span>${new Date(v.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></div>
    <table>${rows.map(([l, x]) => `<tr><th>${esc(l)}</th><td>${esc(x)}</td></tr>`).join("")}${yes.length ? `<tr><th>Signs present</th><td>${esc(yes.join(", "))}</td></tr>` : ""}${no.length ? `<tr><th>Checked, not present</th><td>${esc(no.join(", "))}</td></tr>` : ""}${unchecked.length ? `<tr><th>Not checked</th><td>${esc(unchecked.join(", "))}</td></tr>` : ""}${notAsked.length ? `<tr><th>Not asked</th><td>${esc(notAsked.join(", "))}</td></tr>` : ""}<tr><th>Result</th><td>${refer.length ? stampHTML(refer, false).replace('class="stamp', 'class="stamp small-stamp') : v.flags.length ? (dangerOpen() || notChecked.has("danger") ? "Watch · danger signs not checked" : "Watch") : dangerOpen() || notChecked.has("danger") ? "Danger signs not checked" : "No danger signs"}</td></tr></table></div>
    ${heard.length ? `<p class="alert watch" style="margin:0"><b>${heard.some((f) => f.conflict) ? "Said in the visit, but the record disagrees (the nurse will check):" : "Also heard in what was said:"}</b> ${esc(heard.map((f) => f.title).join(", "))}. The nurse will see this on the slip.</p>` : ""}
    <div class="saved-links">${refer.length && !queued ? `<a class="btn refer" href="/slip/${esc(v.id)}">Open the referral slip</a>` : ""}${refer.length ? `<a class="btn ghost call" href="tel:108">Call 108</a>` : ""}${queued ? "" : `<a class="btn ghost" href="/anm">See it on the nurse's board</a>`}<a class="btn ghost care-link" href="${careHref(v)}">Ghar ke liye salah · Family advice</a></div>
    <p class="faint" id="saved-note" style="margin:0">${queued ? "Saved on this phone. It will be sent to the nurse when there is signal." : `Saved to the register${refer.length ? (refused ? " and sent to the nurse as refused by the family: she follows up today" : " and sent to the nurse's board as an open referral") : ""}. ${v.via === "voice" ? (utter.some((u) => u.via === "dictated") ? "Dictated (Wispr Flow or the keyboard's mic)." : "Recorded by voice.") : utter.some((u) => u.via === "example") ? "From a sample visit." : "Typed."}`}</p></div>`;
}
async function save() {
  if (!utter.length || saving || saved) return;
  quiet();
  if (count) stopCount();
  if (session) { session.byUser = true; session.noFollow = true; session.stop(); }
  saving = true; pending = null; setStatus("Sending to the nurse…", "wait");
  const btn = $("#save"); btn.disabled = true; $("#save [data-ui]").textContent = t("saving");
  record.type = TYPE;
  const body = { type: TYPE, record: JSON.parse(JSON.stringify(record)), corrected: [...corrected], ...(refused ? { refused: true } : {}), others: cross.filter((c) => c.flags.length).map((c) => ({ who: c.who, text: c.text, codes: c.flags.map((f) => f.code) })), said: utter.filter((u) => !u.chatter).map((u) => u.text), lang: LANG, via: utter.every((u) => u.via !== "voice" && u.via !== "dictated") ? "typed" : "voice" };
  if (personId) body.personId = personId;
  delete body.record.prev_weight_g; // the server sets the previous weight itself
  body.sid = sessionId(); // the demo board shows the sample village plus this browser's own saves
  if (record.name && NAME_BAD(record.name)) {
    // never send something that isn't a name to the board
    delete record.name; delete body.record.name;
    saving = false; $("#save [data-ui]").textContent = t("save");
    $("#saved").innerHTML = `<p class="alert watch" style="margin:0">That name doesn't look like a name (no brackets, signs or numbers, at most 3 words). Say or type her name again.</p>`;
    say(L(LINES.badName), { now: true });
    return askSave();
  }
  if (notChecked.size) body.notChecked = [...notChecked];
  const skippedRows = rowsFor().filter((r) => skipped.has(rowKey(r)) && (r[0] === "danger" ? (r[3] || []).some((c) => !(record.symptoms && c in record.symptoms)) : !fieldsOf(r).some((f) => record[f] != null)));
  const notAsked = [...new Set([...missing().map((r) => missingLabel(r, "en")), ...skippedRows.map((r) => missingLabel(r, "en") + (gaveUp.has(rowKey(r)) ? " (not understood)" : " (skipped)"))])];
  if (bpSaidOpen()) notAsked.unshift(BP_SAID.label_en); // the nurse sees the said-high BP even with no number
  lastNotAsked = notAsked;
  if (notAsked.length) body.notAsked = notAsked;
  const tail = () => { const w = watchTail(); return w ? " " + w : ""; };
  const queue = () => {
    const it = { localId: Math.random().toString(36).slice(2), at: Date.now(), body };
    outbox.set([...outbox.get(), it]);
    const v = { ...body, at: it.at, flags: check(), id: null };
    saved = { queued: true };
    $("#saved").innerHTML = savedBox(v, { queued: true });
    say(L(LINES.queued) + tail(), { now: true });
    afterSaveMic();
    setStatus("Saved on this phone. It will be sent to the nurse when there is signal.", "wait");
  };
  try {
    if (!navigator.onLine) queue();
    else {
      const v = await api("/api/visits", body);
      saved = v;
      const refer = v.flags.some((f) => f.severity === "refer_now");
      $("#saved").innerHTML = savedBox(v);
      say(L(refer ? LINES.savedRefer : LINES.saved) + tail(), { now: true });
      afterSaveMic();
      setStatus(refer ? "Saved. The referral is on the nurse's board. Mic off." : "Saved to the village register. Mic off.");
      loadVillage();
    }
  } catch (e) {
    if (e.status && e.status < 500) {
      const kind = /nothing in it/i.test(e.message) ? "empty" : /name/i.test(e.message) ? "name" : "other";
      const ro = LANG === "en" ? "" : (SAVE_ERR_RO[kind] || SAVE_ERR_RO.other)[LANG];
      $("#saved").innerHTML = `<p class="alert watch" style="margin:0">${ro ? `<b lang="${LANG}-Latn">${esc(ro)}</b><br>` : ""}${esc(e.message)} The visit is still on this screen; nothing was lost.</p>`;
      if (/name/i.test(e.message)) { say(L(LINES.badName), { now: true }); delete record.name; }
      // a refused save is said out loud in her language, and the mic stays open for what's missing
      else { say(L(/nothing in it/i.test(e.message) ? LINES.emptyVisit : LINES.notSavedYet), { now: true }).then(() => { if (!session && micState.granted) startListening("visit"); }); }
    }
    else queue();
  } finally {
    saving = false;
    $("#save [data-ui]").textContent = saved ? t("saved") : t("save");
    render();
    if (saved) $("#saved").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" });
  }
}
$("#save").addEventListener("click", save);
/* after saving: a short open mic for "naya" or "agla", so the next visit needs no tap */
function afterSaveMic() {
  say(L(LINES.nextVisit)).then(() => { if (saved && micState.granted && !session && !lastError) startListening("answer", { firstMs: T.afterSave }); });
}
/** Say corrected values back: "saans 39. Theek?" */
function speakBack(fields) {
  const sep = LANG === "hi" ? "। " : ". ";
  const keys = [...new Set(fields.map((f) => (f === "temp_f" ? "temp_c" : f === "bp_dia" ? "bp_sys" : f === "month" ? "weeks" : f)))].filter((f) => SP[f]?.(record));
  const said = keys.map((f) => { const sp = SP[f](record); return typeof sp === "string" ? sp : sp[LANG] || sp.en; }).map((x) => (LANG === "en" ? capFirst(x) : x));
  if (!said.length) return;
  // "theek?" is a real question: the phone waits for haan / nahi before asking anything else
  const text = said.join(sep) + sep + L(LINES.ok);
  const labelEn = capFirst(keys.map((f) => { const sp = SP[f](record); return typeof sp === "string" ? sp : sp.en; }).join(", "));
  pending = { kind: "confirmBack", fields: keys, text, labelEn };
  render();
  say(text).then(() => { if (pending?.kind === "confirmBack") openAnswerMic(null); });
}
function snapshot() { return JSON.parse(JSON.stringify({ TYPE, utter, record, evidence, doubts, unread, cross, bpSaidHigh, spoken: [...spoken], skipped: [...skipped], notChecked: [...notChecked] })); }
function resetVisit() {
  clearTimeout(turnTimer); stopCount();
  utter = []; record = { type: TYPE }; evidence = {}; flags = []; doubts = {}; unread = []; cross = []; corrected = new Set(); refused = false; bpTop = null; bpSaidHigh = false; spoken = new Set(); asked = new Map(); skipped = new Set(); notChecked = new Set(); gaveUp = new Set();
  asking = null; followUp = null; pending = null; retries = 0; lastFilled = new Set(); saved = null; offerSave = false; lastError = null; toldTapToAnswer = false;
  stopHold(); stopAsking = false; lastBas = 0; shownRefer = new Set();
  if (banner?.kind !== "person") banner = null;
  $("#saved").innerHTML = ""; $("#save [data-ui]").textContent = t("save"); $("#typed").value = "";
  store.set("gb-draft", null);
  render();
  if (!session) setStatus(closedStatus(), "", LANG === "en" ? null : closedStatus("en"));
}
function clearVisit() {
  if (utter.length && !saved) { lastCleared = snapshot(); }
  resetVisit();
  if (lastCleared) banner = { kind: "cleared" };
  render();
}
function restoreCleared() {
  if (!lastCleared) return;
  const s = lastCleared; lastCleared = utter.length && !saved ? snapshot() : null;
  if (s.TYPE !== TYPE) { TYPE = s.TYPE; paintType(); }
  utter = s.utter; record = s.record; evidence = s.evidence; doubts = s.doubts; unread = s.unread || []; cross = s.cross || []; bpSaidHigh = !!s.bpSaidHigh; spoken = new Set(s.spoken); skipped = new Set(s.skipped); notChecked = new Set(s.notChecked);
  flags = check(); banner = lastCleared ? { kind: "cleared" } : null; asked = new Map();
  say(L(LINES.restored), { now: true });
  render();
}
$("#clear").addEventListener("click", () => { quiet(); if (session) stopListening(); clearVisit(); });
// the typing box: read by a tap, or by itself ~1.5 s after typing or keyboard dictation pauses
let typedTimer = null;
// text that arrives in bursts with no key pressed is dictation (Wispr Flow, the keyboard's mic): read it sooner, and call it spoken
let keysSince = 0, dictating = false;
function readTyped() { clearTimeout(typedTimer); const t = $("#typed").value; if (t.trim()) { $("#typed").value = ""; const v = dictating ? "dictated" : "typed"; dictating = false; keysSince = 0; take(t, v); } }
$("#typed-go").addEventListener("click", readTyped);
$("#typed").addEventListener("keydown", (e) => { keysSince++; if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); readTyped(); } });
$("#typed").addEventListener("input", (e) => {
  clearTimeout(typedTimer);
  const burst = (e.inputType === "insertFromPaste" || e.inputType === "insertText" || e.inputType === "insertReplacementText") && (e.data || "").length >= 8;
  if (burst && keysSince === 0) dictating = true;
  const v = $("#typed").value.trimEnd(), unfinished = /(\d|kilo|kg|gram|wajan|vajan|weight|temp|temperature|taapmaan|breathing|breaths|bp|saans|by|ka|ki|ke|aur|and|,|किलो|ग्राम|वजन|वज़न|तापमान|बीपी|बटा|साँस|सांस|का|की|के|और)$/i.test(v);
  typedTimer = setTimeout(readTyped, unfinished ? Math.max(T.typed, 3000) : dictating ? Math.min(T.typed, 500) : T.typed);
});

/* ---------- pickers ---------- */
function paintType() {
  store.set("gb-type", TYPE);
  document.querySelectorAll("[data-type]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.type === TYPE)));
  drawExamples();
}
function switchType(t, { announce }) {
  if (!TILES[t] || t === TYPE) { render(); return; }
  TYPE = t; paintType();
  asked = new Map(); asking = null; followUp = null; skipped = new Set(); notChecked = new Set(); gaveUp = new Set(); offerSave = false; stopCount();
  if (saved) resetVisit(); else { rebuild(); spoken = new Set(); speakNewDangersQuiet(); }
  if (announce) say(L(TYPE_SAY[t]), { now: true });
  render();
}
function speakNewDangersQuiet() { flags = check(); const fresh = flags.filter((f) => f.severity === "refer_now"); for (const f of fresh) spoken.add(f.code); if (fresh.length) say(fresh.map((f) => sayOf(f) || f.title).join(" ")); }
function paintUI() {
  document.documentElement.dataset.uilang = LANG;
  // her language first, the English under it, so anyone can operate the screen
  document.querySelectorAll("[data-ui]").forEach((el) => { const v = t(el.dataset.ui); if (typeof v === "string") el.innerHTML = lab(el.dataset.ui); });
  document.querySelectorAll("[data-cmd]").forEach((el) => { const v = t(el.dataset.cmd); el.textContent = v ? `or say "${v}"` : ""; });
  const hs = document.querySelector(".how-to > summary"); if (hs) hs.setAttribute("aria-label", `${t("howTo")} (${UI.en.howTo})`);
  if (!session) $("#mic-label").innerHTML = lab("tap");
  if (!session && !lastError && !saved && !pending) setStatus(closedStatus(), "", LANG === "en" ? null : closedStatus("en"));
}
function setLang(l) {
  LANG = l; store.set("gb-lang", l);
  document.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === l)));
  paintUI();
  render();
}
document.querySelectorAll("[data-type]").forEach((b) => b.addEventListener("click", () => {
  const to = b.dataset.type;
  // a tap on another type with an unsaved visit on screen: the baby's signs never become the mother's (or the other way).
  // The visit is put aside like "Nayi visit" (Undo brings it back on its own tab) and the new type starts empty.
  // Tapping back to the type the phone switched away from is the same as that switch's Undo (her words are re-read).
  if (to !== TYPE && TILES[to] && utter.length && !saved && !(banner?.kind === "switch" && banner.from === to)) {
    quiet(); if (session) { session.byUser = true; session.noFollow = true; session.stop(); }
    const was = TYPE; clearVisit(); switchType(to, { announce: false });
    if (lastCleared) { banner = { kind: "cleared", tab: was }; say(L(LINES.cleared), { now: true }); }
    render(); return;
  }
  banner = banner?.kind === "person" ? banner : null; const was = TYPE; switchType(b.dataset.type, { announce: false });
  // a tap mid-visit: what she said is re-read, and the next question is asked with the mic open (never silent)
  if (was !== TYPE && utter.length && !saved && micState.granted) { if (session) { session.byUser = true; session.noFollow = true; session.stop(); } setTimeout(() => afterTurn(), 120); }
}));
document.querySelectorAll("[data-lang]").forEach((b) => b.addEventListener("click", () => { setLang(b.dataset.lang); if (session) restartSession(); }));
function drawExamples() {
  $("#examples").innerHTML = EXAMPLES[TYPE].map(([lab, , t, en], i) => `<button class="ex" data-i="${i}"><small>${esc(lab)}</small><span class="ex-t">${esc(t)}</span>${en ? `<span class="ex-en">${esc(en)}</span>` : ""}</button>`).join("");
  $("#examples").querySelectorAll(".ex").forEach((b) => b.addEventListener("click", () => {
    const [, lg, t] = EXAMPLES[TYPE][+b.dataset.i];
    quiet(); if (session) stopListening();
    saved = null; resetVisit(); setLang(lg); playExample(t);
  }));
}
// An example arrives the way speech does: phrase by phrase
async function playExample(t) {
  const parts = t.split(/(?<=[.?!।])\s+/);
  playing = true;
  for (const p of parts) { take(p, "example"); await new Promise((r) => setTimeout(r, T.step)); }
  playing = false;
  render();
  maybeAsk();
}

/* ---------- the village panel ---------- */
async function loadVillage() {
  try {
    const s = await api(`/api/state?sid=${encodeURIComponent(sessionId())}`);
    const due = s.people.filter((p) => p.dueToday);
    $("#village").innerHTML = `<div class="vil">
      <div class="vil-stats"><div><b>${s.totals.openReferrals}</b><span>Open referrals</span></div><div><b>${s.totals.dueToday}</b><span>Visits due today</span></div></div>
      ${due.length ? `<ul class="vil-due">${due.slice(0, 4).map((p) => `<li><a href="/visit?type=${p.kind === "baby" ? "newborn" : p.kind === "pregnant" ? "anc" : "pnc"}&person=${encodeURIComponent(p.id)}">${esc(p.name)}${p.kind === "baby" ? "'s baby" : ""}</a><span>${p.kind === "baby" ? `day ${p.dayOfLife}${p.atRisk ? ", 9-visit plan" : ""}` : p.kind === "pregnant" ? `${p.weeks} weeks pregnant` : `day ${p.dayAfter} after birth`}</span></li>`).join("")}</ul>` : ""}
      <p class="vil-place">${esc(s.village.name)}, ${esc(s.village.block)}${s.village.sample ? " (made-up sample data)" : ""}</p></div>`;
    if (personId && !personLabel) {
      const p = s.people.find((x) => x.id === personId);
      if (p) { personLabel = p.kind === "baby" ? `${p.name}'s baby` : p.name; if (!banner) banner = { kind: "person", label: personLabel }; render(); }
      else personId = null;
    }
  } catch { $("#village").innerHTML = `<p class="faint">Couldn't reach the register. Visits still work on this screen, and save on this phone.</p>`; }
}

/* ---------- on phones, long side sections start folded ---------- */
if (isPhone()) document.querySelectorAll("details[data-fold-phone]").forEach((d) => (d.open = false));
const gl = $("#glossary"); if (gl) gl.innerHTML = glossaryHTML({ open: false });
// the spoken tip on first mic use can be switched off
const tips = $("#tips");
if (tips) { tips.checked = store.get("gb-tips") !== "off"; tips.addEventListener("change", () => { store.set("gb-tips", tips.checked ? "on" : "off"); if (tips.checked) store.set("gb-guided", false); }); }

$("#mic-mode").textContent = REC_MODE === "single" ? "Mic mode: one answer at a time (Android)" : "Mic mode: continuous";
setLang(LANG);
paintType();
render(); loadVillage(); flushOutbox();
if (!support().stt) { setStatus("This browser can't listen for speech. Type the visit below, or open this page in Chrome or Edge."); $("#type-box").open = true; }
// the cloud voice: fetch this visit's questions and the usual lines ahead, so they play at once
function warmLines() { try { warmVoice([...(R.urgentLines ? R.urgentLines(TYPE, LANG) : []), ...(R.firstAidLines ? R.firstAidLines(LANG) : []), L(LINES.urgentSave), L(LINES.refusedSay), L(SWITCH_SAVE[TYPE] || SWITCH_SAVE.anc), L(GUIDE[TYPE]), ...ASK[TYPE].map((r) => L(r[2])), L(LINES.reprompt), L(LINES.confirmSave), L(LINES.saved), L(LINES.savedRefer), L(LINES.allDone)], LANG); } catch {} }
(function waitCloud(n = 0) { if (cloud.checked) { if (cloud.on) warmLines(); } else if (n < 40) setTimeout(() => waitCloud(n + 1), 250); })();
document.querySelectorAll("[data-lang], [data-type]").forEach((b) => b.addEventListener("click", () => setTimeout(warmLines, 50)));
// a visit left unsaved by a reload or a closed tab (within 3 hours) can be brought back with "wapas" or Undo
{ const d = store.get("gb-draft"); if (d && d.snap?.utter?.length && Date.now() - d.at < 3 * 3600_000 && !params.get("say") && params.get("example") !== "1") { lastCleared = d.snap; banner = { kind: "cleared", draft: true }; render(); } }
// the app is ready: a tap made while it was loading starts the mic now
window.__gbReady = true; try { window.__earlyTapOff?.(); } catch {}
if (window.__earlyTap) { window.__earlyTap = false; setTimeout(() => { if (!session) startListening("visit"); }, 50); }
// open without signal next time: the visit page and its scripts are kept by a small service worker
if ("serviceWorker" in navigator && !window.__GB_TIMING && location.protocol !== "file:") addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
// ?debug=1: a small panel listing what the recogniser heard and what happened to it
if (params.get("debug") === "1") {
  const box = document.createElement("aside");
  box.setAttribute("aria-label", "Speech debug log");
  box.style.cssText = "position:fixed;left:12px;top:72px;z-index:90;width:min(420px,calc(100vw - 24px));max-height:60vh;overflow:auto;background:#111;color:#eee;font:12px/1.45 ui-monospace,monospace;padding:10px 12px;border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.4)";
  const paint = () => { box.innerHTML = `<b>Heard (newest first)</b><br>` + heardLog.slice().reverse().map((h) => `<div style="margin-top:6px;color:${h.kind === "echo" || h.kind === "reprompt" ? "#ff8a80" : h.kind === "error" ? "#ffcc80" : "#a5d6a7"}">${new Date(h.at).toLocaleTimeString()} ${h.kind}: ${esc(h.text)}${h.extra ? `<br><span style="color:#999">${esc(h.extra)}</span>` : ""}</div>`).join(""); };
  addEventListener("gb:heard", paint); paint(); document.body.appendChild(box);
}
if (params.get("example") === "1") setTimeout(() => $("#examples .ex")?.click(), 500);
// /visit?say=...: a sentence handed over from the judges' page, read as if typed
else if (params.get("say")) setTimeout(() => take(String(params.get("say")).slice(0, 1200), "typed"), 400);
// Read-only view for automated checks
window.__gb = () => ({ heard: heardLog.slice(-8), speaking: !!spokenNow.speaking, recMode: REC_MODE, deadlineIn: session?.deadline ? session.deadline - Date.now() : null, TYPE, LANG, record, flags: flags.map((f) => f.code), utter: utter.length, session: !!session, mode: session?.mode || null, asking: asking?.key || null, pending: pending?.kind || null, doubts: Object.keys(doubts), notChecked: [...notChecked], skipped: [...skipped], saved: saved ? (saved.queued ? "queued" : saved.id) : null, outbox: outbox.get().length, lastError, status: $("#status").textContent, banner: banner?.kind || null, counting: !!count, said: utter.map((u) => u.text) });
window.__cmd = command;
