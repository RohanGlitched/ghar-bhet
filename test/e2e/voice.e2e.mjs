// Voice-loop checks in a real browser, with no microphone: a fake
// SpeechRecognition lets the test "say" phrases and fire errors, and a stub
// speechSynthesis records every line the phone speaks (and whether the
// recogniser was running at that moment, which must never happen).
//
//   npm run e2e -- [baseUrl] [--shots outDir] [--only name,name]
//
// Setup, once: npm i --no-save playwright && npx playwright install chromium
// (or set GB_PLAYWRIGHT to the path of an installed playwright package).
// Run it against a local server started with ALLOW_RESET=1 so the register can
// be reset first, for example:
//   PORT=8091 ALLOW_RESET=1 DATA_DIR=/tmp/gb node server/index.js
import fs from "fs";
import { pathToFileURL } from "url";
// `npm test` (node --test) picks up every file under test/; this one needs a
// browser and a running server, so it only runs when called directly.
if (process.env.NODE_TEST_CONTEXT) { console.log("voice.e2e.mjs: run it directly with node; skipped under node --test"); process.exit(0); }
const pw = await import("playwright").catch(async () => {
  if (process.env.GB_PLAYWRIGHT) return import(pathToFileURL(process.env.GB_PLAYWRIGHT).href);
  console.error("Playwright is not installed. Run: npm i --no-save playwright && npx playwright install chromium");
  process.exit(1);
});
const { chromium } = pw.default || pw;
// system Chrome when it is there (closest to what an ASHA uses), else Playwright's Chromium
const CHANNEL = process.env.GB_CHANNEL ?? "chrome";

const args = process.argv.slice(2);
const BASE = (args.find((a) => /^https?:/.test(a)) || "http://localhost:8091").replace(/\/$/, "");
const SHOTS = args.includes("--shots") ? args[args.indexOf("--shots") + 1] : null;
const ONLY = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : null;
// one board session for the whole run: the test browser and the visits posted from here share it
const SID = "e2etest" + Date.now().toString(36);
const FAST = { first: 2500, pause: 1500, quiet: 8000, answerFirst: 3000, step: 120, count: 3000, tick: 1000, typed: 600 };

const INIT = ({ timing, sid }) => {
  if (timing) window.__GB_TIMING = timing;
  try { if (sid) localStorage.setItem("gb-sid", JSON.stringify(sid)); } catch {}
  const sr = (window.__sr = { instances: [], starts: 0, aborts: 0, current: null });
  class FakeSR {
    constructor() { this.lang = ""; this.continuous = false; this.interimResults = false; this.running = false; this._results = []; sr.instances.push(this); }
    start() {
      if (this.running) throw new DOMException("already started", "InvalidStateError");
      this.running = true; sr.starts++; sr.current = this; this._results = [];
      setTimeout(() => { this.onstart && this.onstart(); if (this.running) this.onaudiostart && this.onaudiostart(); }, window.__srStartDelay ?? 5);
    }
    stop() { this._end(); }
    abort() { sr.aborts++; this._end(); }
    _end() { if (!this.running) return; this.running = false; if (sr.current === this) sr.current = null; setTimeout(() => this.onend && this.onend(), 5); }
  }
  window.SpeechRecognition = FakeSR; window.webkitSpeechRecognition = FakeSR;
  window.__say = (text, final = true) => {
    const r = sr.current; if (!r || !r.running) return false;
    const res = [{ transcript: text, confidence: 0.9 }]; res.isFinal = final;
    r._results.push(res);
    r.onresult && r.onresult({ resultIndex: r._results.length - 1, results: r._results });
    return true;
  };
  window.__srError = (error) => { const r = sr.current; if (!r) return false; r.onerror && r.onerror({ error }); r._end(); return true; };
  // count the phone's own tones (mic open/close, ticks)
  window.__osc = 0;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) { const orig = AC.prototype.createOscillator; AC.prototype.createOscillator = function () { window.__osc++; return orig.call(this); }; }
  window.__spoken = []; window.__ttsEnd = 0;
  const ss = {
    speaking: false, pending: false, _cur: null, _t: null, onvoiceschanged: null,
    getVoices: () => [{ name: "Google हिन्दी", lang: "hi-IN" }, { name: "Google English India", lang: "en-IN" }, { name: "Marathi", lang: "mr-IN" }],
    speak(u) {
      window.__spoken.push({ text: u.text, lang: u.lang, recRunning: !!(sr.current && sr.current.running), at: Date.now() });
      if (this._cur) this.cancel();
      this.speaking = true; this._cur = u;
      this._t = setTimeout(() => { this.speaking = false; this._cur = null; window.__ttsEnd = Date.now(); u.onend && u.onend(); }, window.__ttsMs ?? 250);
    },
    cancel() { if (!this._cur) return; clearTimeout(this._t); const u = this._cur; this._cur = null; this.speaking = false; window.__ttsEnd = Date.now(); u.onerror && u.onerror({ error: "interrupted" }); },
  };
  Object.defineProperty(window, "speechSynthesis", { value: ss, configurable: true });
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
};

const results = [];
const ok = (name, pass, detail = "") => { results.push({ name, pass, detail }); console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? "  -- " + detail : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ channel: CHANNEL || undefined, headless: true, args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
async function open(path, { timing = FAST, width = 390, height = 844, scheme = "light", userAgent } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: 1, ...(userAgent ? { userAgent } : {}) });
  await ctx.addInitScript(INIT, { timing, sid: SID });
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") page.errors.push(m.text()); });
  await page.goto(BASE + path, { waitUntil: "load" });
  if (!/^\/($|slip)/.test(path)) await page.waitForFunction(() => typeof window.__gb === "function" || typeof window.__ask === "function");
  return { ctx, page };
}
const gb = (page) => page.evaluate(() => window.__gb());
const spoken = (page) => page.evaluate(() => window.__spoken.map((s) => s.text));
const lastSpoken = async (page) => (await spoken(page)).slice(-1)[0] || "";
// wait until the recogniser is listening, the phone is quiet and the echo window has passed
async function ready(page, timeout = 8000) {
  await page.waitForFunction(() => window.__sr.current?.running && !window.speechSynthesis.speaking && Date.now() - window.__ttsEnd > 1150, null, { timeout });
}
async function say(page, text) { await ready(page); const r = await page.evaluate((t) => window.__say(t), text); await sleep(80); return r; }
const until = (page, fn, arg, timeout = 8000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
// answer every grouped danger check the same way (one row today, several once the rules add ASK_CHECKS)
async function answerChecks(page, word) {
  for (let i = 0; i < 8; i++) {
    const a = await page.evaluate(() => window.__gb().asking);
    if (!String(a).startsWith("danger")) return;
    await page.waitForFunction(() => window.__sr.current?.running && !window.speechSynthesis.speaking, null, { timeout: 8000 });
    await say(page, word);
    await page.waitForFunction((prev) => window.__gb().asking !== prev, a, { timeout: 8000 }).catch(() => {});
  }
}
async function tapMic(page) { await page.click("#mic"); await page.waitForFunction(() => window.__sr.current?.running, null, { timeout: 4000 }); }
// stop the mic by tap (she is done talking): the phone then asks for what is missing
async function stopMic(page) { await ready(page); await page.click("#mic"); await page.waitForFunction(() => !window.__gb().session || window.__gb().mode === "answer", null, { timeout: 4000 }); }
const run = async (name, fn) => {
  if (ONLY && !ONLY.some((o) => name.includes(o))) return;
  try { await fn(); } catch (e) { ok(name, false, "threw: " + e.message.split("\n")[0]); }
};

await fetch(BASE + "/api/reset", { method: "POST" }).catch(() => {});

/* 1. P0: only the exact command saves */
await run("loose save regex is gone (sevan, own Marathi alert)", async () => {
  const { ctx, page } = await open("/visit?type=anc&lang=hi");
  await tapMic(page);
  await say(page, "Sunita, saatva mahina, BP 120 by 80");
  await say(page, "आयरन की गोली का सेवन कर रही है");
  await sleep(400);
  let s = await gb(page);
  const a = !s.saved && !s.pending;
  await say(page, "आजच रेफर करा.");
  await sleep(400);
  s = await gb(page);
  ok("loose save regex is gone (sevan, own Marathi alert)", a && !s.saved && !s.pending, `saved=${s.saved} pending=${s.pending}`);
  // 2. exact command, read back, confirm with haan
  await say(page, "save karo");
  const asked = await until(page, () => window.__gb().pending === "save");
  await until(page, () => window.__gb().mode === "answer" && window.__sr.current?.running);
  const sp = await spoken(page);
  const readBack = sp.some((t) => /Sunita/.test(t) && /(ख़तरे का कोई लक्षण नहीं|ख़तरे के लक्षण अभी नहीं पूछे)/.test(t)); // short read-back before saving (numbers included; honest when danger signs are not asked)
  const confirm = sp.some((t) => /सेव करूँ/.test(t));
  await say(page, "हाँ");
  const saved = await until(page, () => window.__gb().saved && window.__gb().saved !== "queued");
  await sleep(400);
  const after = await spoken(page);
  ok("'save karo' reads back in Hindi, asks, saves on haan, says it saved", asked && readBack && confirm && saved && after.some((t) => /विज़िट सेव हो गई/.test(t)), `readBack=${readBack} confirm=${confirm} saved=${saved}`);
  const st = await (await fetch(BASE + "/api/state?sid=" + SID)).json();
  ok("the saved visit reached the register", st.people.some((p) => /sunita/i.test(p.name) && p.kind === "pregnant" && p.visits > 0));
  await ctx.close();
});

/* Dec 12: the owner's own session through Chrome's Hindi recogniser, phrase for phrase as it was heard */
await run("real Chrome Hindi forms (se karo, aisa kuch nahi)", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await tapMic(page);
  await say(page, "सुनीता का बेबी 7 दिन का है वजन 2 किलो 700 ग्राम तापमान 36.8 साँस 48 दूध ठीक पी रहा है");
  const onDanger = await until(page, () => window.__gb().asking === "danger", null, 15000);
  if (process.env.GB_DEBUG) console.log(JSON.stringify(await gb(page)));
  const before = (await spoken(page)).length;
  await until(page, () => window.__gb().mode === "answer" && window.__sr.current?.running);
  await say(page, "नहीं ऐसा कुछ नहीं है");
  await sleep(600);
  const s1 = await gb(page);
  const reprompted = (await spoken(page)).slice(before).some((t) => /समझ नहीं आया/.test(t));
  ok("'nahi aisa kuch nahi hai' answers the danger question as no", !reprompted && s1.record.symptoms?.chest_indrawing === false, `reprompted=${reprompted} syms=${JSON.stringify(s1.record.symptoms)}`);
  // "save karo" as Chrome writes it
  await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking);
  await say(page, "से करो");
  const asked = await until(page, () => window.__gb().pending === "save");
  ok("'se karo' (Chrome's spelling of save karo) asks to save", !!asked, `pending=${(await gb(page)).pending} ` + JSON.stringify({ heard: (await gb(page)).heard, sp: (await spoken(page)).slice(-3) }));
  await ctx.close();
});

/* Dec 12 round 2: "बिल्कुल नहीं" is the most natural Hindi "no": it must answer the suck check */
await run("bilkul nahi answers no", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await tapMic(page);
  await say(page, "सुनीता का बेबी 7 दिन का है वजन 2 किलो 700 ग्राम तापमान 36.8 साँस 48");
  const onFeed = await until(page, () => window.__gb().asking === "feeding", null, 15000);
  await until(page, () => window.__gb().mode === "answer" && window.__sr.current?.running && !window.speechSynthesis.speaking);
  await say(page, "नहीं");
  const onSuck = await until(page, () => /feeding_none_check/.test(String(window.__gb().asking || "")), null, 10000);
  await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking);
  await say(page, "बिल्कुल नहीं");
  const none = await until(page, () => window.__gb().record.feeding === "none", null, 8000);
  const s = await gb(page);
  ok("'बिल्कुल नहीं' to 'can the baby suck at all?' means not feeding (go now)", onFeed && onSuck && none && s.flags.includes("nb_not_feeding"), JSON.stringify({ onFeed, onSuck, feeding: s.record.feeding, flags: s.flags }));
  await ctx.close();
});

/* Dec 12 round 3: a partly answered danger question asks only for the signs still open */
await run("danger re-ask names only the open signs", async () => {
  const { ctx, page } = await open("/visit?type=anc&lang=hi");
  await tapMic(page);
  await say(page, "Meena aathva mahina BP 110 by 70 Hb 11 bachcha theek hil raha hai");
  await until(page, () => window.__gb().asking === "danger", null, 15000);
  await until(page, () => window.__gb().mode === "answer" && window.__sr.current?.running && !window.speechSynthesis.speaking);
  await say(page, "khoon nahi jaa raha, sirdard bhi nahi");
  const partial = await until(page, () => window.__spoken.some((x) => /^और /.test(x.text) && /झटके/.test(x.text) && !/खून/.test(x.text)), null, 12000);
  { const g = await gb(page); ok("after 'no bleeding, no headache' the phone asks only the open signs", partial, JSON.stringify({ sp: (await spoken(page)).slice(-3), asking: g.asking, sym: g.record.symptoms, mode: g.mode, utter: g.utter })); }
  await ctx.close();
});

/* Dec 12 round 3 voice P0: a short spoken danger sign with "nahi" is content, never the command "no" */
await run("short negated danger signs are read, not taken as no", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await tapMic(page);
  await say(page, "बच्चा साँस नहीं ले रहा");
  const flagged = await until(page, () => window.__gb().flags.some((f) => /breathing|cyanosis/.test(f)), null, 6000);
  const s1 = await gb(page);
  ok("'बच्चा साँस नहीं ले रहा' said first raises the alert", flagged, JSON.stringify({ flags: s1.flags, rec: s1.record }));
  await ctx.close();
  const b = await open("/visit?type=newborn&lang=hi");
  await tapMic(b.page);
  await say(b.page, "सुनीता का बेबी 7 दिन का है वजन 2 किलो 900 ग्राम तापमान 36.8 साँस 44 दूध ठीक पी रहा है");
  await until(b.page, () => window.__gb().asking === "danger", null, 15000);
  await until(b.page, () => window.__gb().mode === "answer" && window.__sr.current?.running && !window.speechSynthesis.speaking);
  await say(b.page, "बच्चा हिल नहीं रहा");
  const leth = await until(b.page, () => window.__gb().record.symptoms?.lethargy === true, null, 6000);
  const s2 = await gb(b.page);
  ok("'बच्चा हिल नहीं रहा' to the danger question records lethargy, not 'all no'", leth && s2.flags.includes("nb_lethargy"), JSON.stringify({ sym: s2.record.symptoms, flags: s2.flags }));
  await b.ctx.close();
});

/* Dec 12 round 3 adversarial P0: the mother's danger in a baby's visit is spoken and shown, never dropped */
await run("the other patient's danger is spoken", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await tapMic(page);
  await say(page, "सुनीता का बेबी 7 दिन का है वजन 3 किलो सुनीता को बहुत खून जा रहा है");
  const spokenMom = await until(page, () => window.__spoken.some((x) => /^माँ के लिए:/.test(x.text)), null, 8000);
  const card = await page.evaluate(() => /For the mother/.test(document.querySelector("#alert")?.innerText || ""));
  ok("'सुनीता को बहुत खून जा रहा है' in a newborn visit: 'माँ के लिए: …' is spoken and a 'For the mother' card shows", spokenMom && card, JSON.stringify({ spokenMom, card, sp: (await spoken(page)).slice(-3) }));
  await ctx.close();
});

/* Dec 12 ASHA judge P0: on a slow link Chrome's final text can come late or never; the words shown are kept */
await run("late final text keeps the partial words", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await tapMic(page);
  await say(page, "सुनीता का बेबी 7 दिन का है");
  await until(page, () => window.__gb().asking === "weight_g", null, 12000);
  await until(page, () => window.__gb().mode === "answer" && window.__sr.current?.running && !window.speechSynthesis.speaking);
  await page.evaluate(() => window.__say("वजन 3 किलो", false)); // partial words only, no final text
  const kept = await until(page, () => window.__gb().record.weight_g === 3000, null, 14000);
  {
    const m = await open("/visit?type=newborn&lang=hi&recmode=single");
    await tapMic(m.page);
    await m.page.evaluate(() => window.__say("सुनीता का बेबी 7 दिन का है वजन 3 किलो", false)); // Android, one phrase, final text never comes
    const keptA = await until(m.page, () => window.__gb().record.weight_g === 3000 && window.__gb().record.day === 7, null, 8000);
    ok("Android one-answer mode: words shown but no final text are kept, not 'nothing heard'", keptA, JSON.stringify({ rec: (await gb(m.page)).record, log: (await gb(m.page)).heard }));
    await m.ctx.close();
  }
  ok("partial words with no final text are kept as her answer", kept, JSON.stringify({ rec: (await gb(page)).record, mode: (await gb(page)).mode, log: (await gb(page)).heard }));
  await ctx.close();
});

/* Dec 12 ASHA end-user judge: her worst moment, a Marathi mother bleeding said during a newborn-type visit */
await run("ASHA judge: Marathi mother bleeding in a newborn visit", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=mr");
  await tapMic(page);
  await say(page, "सविता गायकवाड डिलिव्हरी होऊन पाच दिवस झाले खूप रक्त जातंय");
  const alerted = await until(page, () => window.__spoken.some((x) => /रक्तस्राव|रक्त/.test(x.text) && /108|दवाखान्यात/.test(x.text)) || window.__gb().flags.includes("pnc_heavy_bleeding"), null, 8000);
  const g = await gb(page);
  ok("'सविता … खूप रक्त जातंय' on a newborn screen raises the bleeding alert (switch or 'आईसाठी')", alerted, JSON.stringify({ type: g.TYPE, flags: g.flags, sp: (await spoken(page)).slice(-3) }));
  await ctx.close();
});
await run("ASHA judge: Marathi name with yaancha", async () => {
  const n = await open("/visit?type=newborn&lang=mr");
  await tapMic(n.page);
  await say(n.page, "सुनीता पवार यांचं बाळ आज सातवा दिवस वजन तीन किलो");
  const nm = await until(n.page, () => window.__gb().record.name === "Sunita", null, 6000);
  ok("'सुनीता पवार यांचं बाळ' gives the name Sunita", nm, JSON.stringify((await gb(n.page)).record));
  await n.ctx.close();
});

/* ASHA judge round 2 */
await run("ASHA r2: go-now offers save and saves on haan", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await tapMic(page);
  await say(page, "सुनीता का बेबी 3 दिन का है बच्चा दूध नहीं पी रहा");
  const offered = await until(page, () => window.__gb().pending === "save" && window.__spoken.some((x) => /अभी सेव करके नर्स को भेजूँ/.test(x.text)), null, 10000);
  await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking, null, 8000);
  await say(page, "हाँ");
  const savedNow = await until(page, () => !!window.__gb().saved, null, 8000);
  ok("after a go-now alert the phone asks 'अभी सेव करके नर्स को भेजूँ?' and 'हाँ' saves at once", offered && savedNow, JSON.stringify({ offered, savedNow, sp: (await spoken(page)).slice(-3) }));
  await ctx.close();
});
await run("ASHA r2: yes in Devanagari saves", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=mr");
  await tapMic(page);
  await say(page, "सुनीता यांचं बाळ सातवा दिवस वजन तीन किलो");
  await say(page, "जतन करा");
  await until(page, () => window.__gb().pending === "save" && window.__sr.current?.running && !window.speechSynthesis.speaking, null, 10000);
  await say(page, "येस");
  const savedNow = await until(page, () => !!window.__gb().saved, null, 8000);
  ok("'येस' (Chrome's spelling of yes) answers the save question", savedNow, JSON.stringify({ pending: (await gb(page)).pending, sp: (await spoken(page)).slice(-2) }));
  await ctx.close();
});
await run("ASHA r2: 4th month, movement not felt yet is no alert", async () => {
  const { ctx, page } = await open("/visit?type=anc&lang=mr");
  await tapMic(page);
  await say(page, "मीना कांबळे चौथा महिना चालू आहे बीपी 110 बाय 70 अजून हालचाल नाही जाणवत");
  await sleep(1500);
  const g = await gb(page);
  ok("4th month: 'अजून हालचाल नाही जाणवत' raises no go-now", !g.flags.includes("anc_fetal_movement"), JSON.stringify({ flags: g.flags, rec: g.record }));
  await ctx.close();
});

await run("ASHA r2: switching type mid-visit saves the baby's visit first", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=mr");
  await tapMic(page);
  await say(page, "रेखाचं बाळ पाचवा दिवस वजन 2 किलो 700 ताप नाही 36.7");
  await until(page, () => window.__gb().record.weight_g === 2700, null, 6000);
  await say(page, "प्रसूतीनंतर भेट");
  const asked = await until(page, () => window.__gb().pending === "switchSave", null, 6000);
  await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking, null, 8000);
  await say(page, "हो");
  const switched = await until(page, () => window.__gb().TYPE === "pnc", null, 8000);
  const g = await gb(page);
  ok("'प्रसूतीनंतर भेट' with baby data asks to save it first; 'हो' saves it and starts the mother's visit", asked && switched, JSON.stringify({ asked, switched, type: g.TYPE, sp: (await spoken(page)).slice(-3) }));
  await ctx.close();
});
await run("ASHA r2: family chatter during a question is ignored quietly", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=mr");
  await tapMic(page);
  await say(page, "सुनीता यांचं बाळ सातवा दिवस");
  await until(page, () => window.__gb().asking && window.__gb().mode === "answer" && window.__sr.current?.running && !window.speechSynthesis.speaking, null, 10000);
  const before = (await spoken(page)).length;
  await say(page, "टीव्ही जरा बंद करा");
  await sleep(1200);
  const after = await spoken(page);
  ok("'टीव्ही जरा बंद करा' gets no 'समजलं नाही'", !after.slice(before).some((t) => /समजलं नाही/.test(t)), JSON.stringify(after.slice(before)));
  await ctx.close();
});

/* ASHA judge round 3 */
await run("ASHA r3: family refusal is heard and sent", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=mr");
  await tapMic(page);
  await say(page, "रेखा ताईंचं बाळ तिसरा दिवस दूध ओढत नाही");
  await until(page, () => window.__gb().pending === "save", null, 10000);
  await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking, null, 8000);
  await say(page, "आम्ही दवाखान्यात नाही जाणार");
  const told = await until(page, () => window.__spoken.some((x) => /108 रुग्णवाहिका मोफत/.test(x.text)), null, 8000);
  await until(page, () => window.__gb().pending === "save" && window.__sr.current?.running && !window.speechSynthesis.speaking, null, 10000);
  await say(page, "हो");
  const savedNow = await until(page, () => !!window.__gb().saved, null, 8000);
  ok("'आम्ही दवाखान्यात नाही जाणार' gets the persuasion line, and the save sends it as refused", told && savedNow, JSON.stringify({ told, savedNow, sp: (await spoken(page)).slice(-3) }));
  await ctx.close();
});
await run("ASHA r3: birth weight answer never overwrites today's weight", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=mr");
  await tapMic(page);
  await say(page, "सुनीता यांचं बाळ पहिला दिवस आज वजन 2 किलो 550 तापमान 36.8 श्वास 44 दूध नीट पितं धोक्याचं लक्षण नाही");
  const asked = await until(page, () => String(window.__gb().asking || "").includes("birth_weight"), null, 15000);
  await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking, null, 8000);
  await say(page, "डिस्चार्ज कार्ड वर 2 किलो 600");
  await sleep(1500);
  const r = (await gb(page)).record;
  ok("'डिस्चार्ज कार्ड वर 2 किलो 600' to the birth-weight question keeps today's 2550 g", r.weight_g === 2550 && (r.birth_weight_g === 2600 || r.birth_weight_g == null), JSON.stringify({ asked, r }));
  await ctx.close();
});

/* ASHA judge round 4 */
await run("ASHA r4: 'today or card?' answered in her words", async () => {
  const { ctx, page } = await open("/visit?type=anc&lang=mr");
  await tapMic(page);
  await say(page, "मीना कांबळे सातवा महिना बीपी 120 बाय 80 हिमोग्लोबिन 11 बाळ नीट हलतं धोक्याचं लक्षण नाही");
  for (let i = 0; i < 3; i++) { // answer any danger question that comes first
    await until(page, () => window.__gb().asking && window.__sr.current?.running && !window.speechSynthesis.speaking, null, 10000);
    if (/_source/.test(String((await gb(page)).asking))) break;
    await say(page, "नाही");
  }
  const onSrc = await until(page, () => /_source/.test(String(window.__gb().asking || "")), null, 10000);
  if (!onSrc) { const g0 = await gb(page); ok("'कार्ड वर' answers 'आज घेतला की कार्डवर?'", false, JSON.stringify({ asking: g0.asking, rec: g0.record, pending: g0.pending, sp: (await spoken(page)).slice(-3) })); await ctx.close(); return; }
  await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking, null, 8000);
  await say(page, "कार्ड वर");
  const got = await until(page, () => { const r = window.__gb().record; return r.bp_source === "card" || r.hb_source === "card"; }, null, 6000);
  const g = await gb(page);
  ok("'कार्ड वर' answers 'आज घेतला की कार्डवर?'", onSrc && got && !/Kard/i.test(g.record.name || ""), JSON.stringify({ onSrc, rec: g.record }));
  await ctx.close();
});
await run("ASHA r4: Marathi after-birth visit switches from pregnancy by voice", async () => {
  const { ctx, page } = await open("/visit?type=anc&lang=mr");
  await tapMic(page);
  await say(page, "सविता गायकवाड डिलिव्हरी होऊन दहा दिवस झाले");
  const sw = await until(page, () => window.__gb().TYPE === "pnc", null, 6000);
  ok("'डिलिव्हरी होऊन दहा दिवस झाले' on a pregnancy screen switches to after birth", sw, JSON.stringify({ type: (await gb(page)).TYPE, rec: (await gb(page)).record }));
  await ctx.close();
});

await run("ASHA r5: wrong type at the start is undone by voice", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=mr");
  await tapMic(page);
  await say(page, "गरोदर भेट");
  await until(page, () => window.__gb().TYPE === "anc", null, 6000);
  await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking, null, 8000);
  await say(page, "नाही नाही चुकलं बाळाची भेट आहे");
  const back = await until(page, () => window.__gb().TYPE === "newborn", null, 6000);
  await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking, null, 8000);
  await say(page, "सुनीताचं बाळ सातवा दिवस वजन 2 किलो 900");
  const kept = await until(page, () => window.__gb().record.weight_g === 2900 && window.__gb().record.day === 7, null, 6000);
  ok("'नाही नाही चुकलं बाळाची भेट आहे' switches back to newborn, and her baby sentence is kept", back && kept, JSON.stringify({ type: (await gb(page)).TYPE, rec: (await gb(page)).record, sp: (await spoken(page)).slice(-3) }));
  await ctx.close();
});

/* Voice judge round 4 */
await run("R4 voice: hold-on words are never a weight", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await tapMic(page);
  await say(page, "सुनीता का बेबी 7 दिन का है");
  await until(page, () => window.__gb().asking === "weight_g" && window.__gb().mode === "answer" && window.__sr.current?.running && !window.speechSynthesis.speaking, null, 12000);
  await say(page, "हाँ एक मिनट देखती हूँ");
  await sleep(1200);
  const g = await gb(page);
  ok("'हाँ एक मिनट देखती हूँ' to the weight question sets no weight and no alert", g.record.weight_g == null && !g.flags.includes("nb_very_low_weight"), JSON.stringify({ rec: g.record, flags: g.flags }));
  await ctx.close();
});
await run("R4 voice: BP said one number at a time", async () => {
  const { ctx, page } = await open("/visit?type=anc&lang=hi");
  await tapMic(page);
  await say(page, "मीना आठवां महीना");
  await until(page, () => window.__gb().asking === "bp_sys" && window.__gb().mode === "answer" && window.__sr.current?.running && !window.speechSynthesis.speaking, null, 12000);
  await say(page, "एक सौ चालीस");
  const askedLow = await until(page, () => window.__spoken.some((x) => /नीचे वाला/.test(x.text)) && window.__sr.current?.running && !window.speechSynthesis.speaking, null, 8000);
  if (!askedLow) { const g0 = await gb(page); ok("BP one at a time", false, JSON.stringify({ asking: g0.asking, rec: g0.record, heard: g0.heard, sp: (await spoken(page)).slice(-3) })); await ctx.close(); return; }
  await say(page, "नब्बे");
  const got = await until(page, () => window.__gb().record.bp_sys === 140 && window.__gb().record.bp_dia === 90, null, 6000);
  ok("'एक सौ चालीस' then 'नब्बे' gives BP 140/90", got, JSON.stringify({ rec: (await gb(page)).record, sp: (await spoken(page)).slice(-3) }));
  await ctx.close();
});

await run("nahi cancels a voice save", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await tapMic(page);
  await say(page, "Rekha ka baby, teen din ka, wajan do kilo");
  await say(page, "सेव करो");
  await until(page, () => window.__gb().pending === "save");
  await until(page, () => window.__sr.current?.running);
  await say(page, "नहीं");
  await sleep(300);
  const s = await gb(page);
  const missSaid = (await spoken(page)).some((t) => /तापमान/.test(t) && /अभी बाकी/.test(t));
  const back = await until(page, () => window.__gb().asking === "temp_c" && window.__spoken.some((x) => /बाकी सवाल पूछती हूँ/.test(x.text)));
  ok("save with fields missing: the phone names them first; nahi goes back to the questions instead of cancelling", missSaid && back && !s.saved, JSON.stringify({ missSaid, back, pending: s.pending, saved: s.saved }));
  await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking);
  await say(page, "save karo");
  await until(page, () => window.__gb().pending === "save" && window.__sr.current?.running && !window.speechSynthesis.speaking);
  await say(page, "हाँ");
  await until(page, () => window.__gb().saved && window.__gb().saved !== "queued");
  const notAsked = await page.evaluate(() => /Not asked/.test(document.querySelector("#saved").innerText) && /temperature/i.test(document.querySelector("#saved").innerText));
  const st = await until(page, () => /Agli visit ke liye/.test(window.__gb().status), null, 5000);
  ok("a visit saved early lists 'Not asked' fields; after saving the mic panel shows the 'naya' line, not a question", notAsked && st, JSON.stringify({ notAsked, st, status: (await gb(page)).status }));
  await ctx.close();
});

/* 3. half-duplex and echo */
await run("half-duplex", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=mr", { timing: { ...FAST, pause: 60000 } });
  await tapMic(page);
  await say(page, "Sunita ka baby, saat din ka, wajan ek kilo saat sau gram, pasli chal rahi hai");
  await until(page, () => window.__spoken.length > 1);
  if (process.env.GB_DEBUG) { await sleep(3000); console.log(JSON.stringify(await page.evaluate(() => ({ gb: window.__gb(), sp: window.__spoken.map((x) => x.text), sr: !!window.__sr.current?.running, speaking: window.speechSynthesis.speaking })))); }
  await page.waitForFunction(() => !window.speechSynthesis.speaking && window.__sr.current?.running, null, { timeout: 8000 });
  const sp = await page.evaluate(() => window.__spoken);
  ok("half-duplex: mic off while the phone speaks, restarts after", sp.length > 1 && sp.every((x) => !x.recRunning) && (await page.evaluate(() => window.__sr.starts)) >= 2, `spoken=${sp.length} recRunningAtSpeak=${sp.map((x) => x.recRunning)}`);
  await ctx.close();
  // the phone's own question coming straight back is dropped, and she hears "say again"; her real answer counts
  const p2 = await open("/visit?type=newborn&lang=mr");
  await tapMic(p2.page);
  await say(p2.page, "Rekha ka baby, saat din ka, wajan 2800 gram");
  await stopMic(p2.page);
  await until(p2.page, () => window.__gb().asking === "temp_c" && window.__gb().mode === "answer" && window.__sr.current?.running && !window.speechSynthesis.speaking);
  const before = (await gb(p2.page)).utter;
  const osc0 = await p2.page.evaluate(() => window.__osc);
  const ms = await p2.page.evaluate(() => { const q = window.__spoken[window.__spoken.length - 1].text; window.__say(q); return Date.now() - window.__ttsEnd; });
  await sleep(300);
  const mid = (await gb(p2.page)).utter;
  // Dec 12 (voice judge): the phone hearing itself is never answered with "didn't understand" to her; a soft tone only
  const again = !(await until(p2.page, () => window.__spoken.some((x) => /समजलं नाही/.test(x.text)), null, 1500));
  const osc1 = await p2.page.evaluate(() => window.__osc);
  await say(p2.page, "temperature 37");
  const got = await until(p2.page, () => window.__gb().record.temp_c === 37);
  ok("echo: the phone's own question coming back within 800 ms is dropped with a soft tone (no 'say again' to her); her answer then counts", ms < 800 && mid === before && again && osc1 > osc0 && got, JSON.stringify({ ms, before, mid, again, got }));
  await p2.ctx.close();
});

/* 4. mic errors stay on screen */
for (const [err, re, spokenRe] of [["not-allowed", /microphone is blocked/i, /माइक बंद है/], ["service-not-allowed", /won't let the page use speech/i, /माइक बंद है/], ["network", /No internet/i, /इंटरनेट नहीं/], ["audio-capture", /No microphone was found/i, /माइक नहीं मिला/], ["language-not-supported", /can.t listen in Hindi. Try English/i, /इस भाषा में नहीं सुन सकता/]]) {
  await run(`mic error ${err}`, async () => {
    const { ctx, page } = await open("/visit?type=newborn&lang=hi");
    await tapMic(page);
    await page.evaluate((e) => window.__srError(e), err);
    await sleep(700);
    const s = await gb(page);
    const typeOpen = await page.evaluate(() => document.querySelector("#type-box").open);
    const sp = await spoken(page);
    ok(`mic error ${err}: message stays, typing box opens${spokenRe ? ", spoken in Hindi" : ""}`, re.test(s.status) && typeOpen && !s.session && (!spokenRe || sp.some((t) => spokenRe.test(t))), s.status);
    await ctx.close();
  });
}

/* 5. quiet timing (real defaults) */
await run("quiet timing", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi", { timing: null });
  await tapMic(page);
  await sleep(4000);
  const still = (await gb(page)).session;
  await page.waitForFunction(() => !window.__gb().session, null, { timeout: 7000 }).catch(() => {});
  await sleep(300);
  const s = await gb(page);
  ok("quiet: mic waits ~8 s for first words, then says it heard nothing", still && !s.session && /Didn't hear anything|Kuch sunai nahi/.test(s.status) && (await spoken(page)).some((t) => /कुछ सुनाई नहीं दिया/.test(t)), `at4s=${still} status=${s.status}`);
  // keeps listening across a 5 s pause mid-visit
  await tapMic(page);
  await say(page, "Sunita ka baby saat din ka");
  await sleep(5200);
  const open1 = (await gb(page)).session;
  await page.evaluate(() => window.__say("wajan do kilo"));
  await sleep(200);
  ok("quiet: a 5 s pause between phrases does not end the session", open1 && (await gb(page)).record.weight_g === 2000, `open=${open1}`);
  await ctx.close();
});

/* 6. yes / no answers to the app's own questions */
await run("yes/no Hindi newborn", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await tapMic(page);
  await say(page, "Sunita ka baby, saat din ka, wajan do kilo, temperature 37, saans chalis");
  const q1 = await until(page, () => window.__gb().asking === "feeding" && window.__spoken.some((s) => /दूध ठीक से/.test(s.text)));
  await say(page, "हाँ");
  const fed = (await gb(page)).record.feeding;
  const q2 = await until(page, () => String(window.__gb().asking).startsWith("danger"));
  await answerChecks(page, "नहीं");
  await sleep(300);
  const s = await gb(page);
  const syms = s.record.symptoms || {};
  ok("yes/no: haan to feeding = good (Hindi)", q1 && fed === "good", `asked=${q1} feeding=${fed}`);
  ok("yes/no: nahi to the danger list sets every sign in it to no and closes it", q2 && ["convulsions", "chest_indrawing", "jaundice_palms_soles", "lethargy"].every((k) => syms[k] === false) && s.asking !== "danger", JSON.stringify(syms));
  // the rules ask one more thing for a newborn (birth weight from the MCP card): skip it here
  await until(page, () => window.__gb().asking === "extra:birth_weight_g" && window.__sr.current?.running && !window.speechSynthesis.speaking);
  await say(page, "chhodo");
  ok("all filled: the phone says 'say save'", await until(page, () => window.__spoken.some((x) => /सेव करो' बोलिए/.test(x.text))));
  await ctx.close();
});
await run("yes/no Marathi", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=mr");
  await tapMic(page);
  await say(page, "Rekhache baal, tisra divas, vajan don kilo, temperature 37, shwas chalis");
  await until(page, () => window.__gb().asking === "feeding");
  await say(page, "होय");
  const fed = (await gb(page)).record.feeding;
  await until(page, () => String(window.__gb().asking).startsWith("danger"));
  await answerChecks(page, "नाही");
  await sleep(300);
  const syms = (await gb(page)).record.symptoms || {};
  ok("yes/no: Marathi hoy / nahi", fed === "good" && syms.convulsions === false, `feeding=${fed} syms=${JSON.stringify(syms)}`);
  await ctx.close();
});
await run("yes/no fetal movement + re-prompt", async () => {
  const { ctx, page } = await open("/visit?type=anc&lang=hi");
  await tapMic(page);
  await say(page, "Meena, battees hafte, BP ek sau bees by assi, Hb gyarah");
  await until(page, () => window.__gb().asking === "fetal_movement");
  await say(page, "kela");
  const re = await until(page, () => window.__spoken.some((x) => /समझ नहीं आया/.test(x.text)));
  await say(page, "हाँ");
  await sleep(200);
  ok("yes/no: haan to 'baby moving well?' = normal; unclear reply gets a spoken re-prompt", re && (await gb(page)).record.fetal_movement === "normal", `reprompt=${re} fm=${(await gb(page)).record.fetal_movement}`);
  await ctx.close();
});

/* 7. hands-free answers, skip and not checked */
await run("hands-free", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await tapMic(page);
  await say(page, "Sunita ka baby, saat din ka");
  await stopMic(page);
  await until(page, () => !window.__gb().session);
  // the phone asks the next question, then opens the mic by itself
  const auto = await until(page, () => window.__gb().mode === "answer" && window.__gb().asking === "weight_g" && window.__sr.current?.running);
  await say(page, "do kilo do sau gram");
  const w = await until(page, () => window.__gb().record.weight_g === 2200);
  const auto2 = await until(page, () => window.__gb().mode === "answer" && window.__gb().asking === "temp_c" && window.__sr.current?.running);
  ok("hands-free: after a question the mic opens for one answer, then the next question", auto && w && auto2, `auto=${auto} weight=${w} next=${auto2}`);
  await say(page, "छोड़ो");
  const skipped = await until(page, () => window.__gb().skipped.includes("temp_c") && window.__gb().asking === "resp_rate");
  await until(page, () => window.__gb().mode === "answer" && window.__sr.current?.running);
  await say(page, "पता नहीं");
  const unchecked = await until(page, () => window.__gb().notChecked.includes("resp_rate"));
  ok("voice skip ('chhodo') and 'pata nahi' (not checked)", skipped && unchecked, JSON.stringify(await gb(page).then((s) => ({ skipped: s.skipped, notChecked: s.notChecked }))));
  // read back by voice, in Hindi; the screen stays Roman
  await until(page, () => window.__sr.current?.running);
  await say(page, "padh ke sunao");
  const rb = await until(page, () => window.__spoken.some((x) => /वज़न 2 किलो 200 ग्राम/.test(x.text)));
  const dev = await page.evaluate(() => /[\u0900-\u097F]/.test(document.body.innerText));
  ok("'padh ke sunao' reads the record back in Hindi", rb);
  ok("no Devanagari on screen", !dev);
  await ctx.close();
});

/* 8. visit type and language by voice */
await run("type switch", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await tapMic(page);
  await say(page, "मीना बत्तीस हफ्ते की गर्भवती है, बीपी एक सौ साठ बाय एक सौ बारह, सिर में बहुत दर्द है");
  await sleep(400);
  let s = await gb(page);
  const sw = s.TYPE === "anc" && s.banner === "switch" && s.flags.some((f) => f.startsWith("anc_")) && (await spoken(page)).some((t) => /गर्भवती की विज़िट लगती है/.test(t));
  ok("first words fit another visit type: switches and says so", sw, JSON.stringify({ TYPE: s.TYPE, flags: s.flags, banner: s.banner }));
  await page.click("#undo-switch");
  s = await gb(page);
  ok("switch has an undo", s.TYPE === "newborn");
  await say(page, "pregnancy visit");
  const t1 = (await gb(page)).TYPE;
  await say(page, "Marathi");
  await sleep(300);
  await page.waitForFunction(() => window.__sr.current?.running, null, { timeout: 4000 }).catch(() => {});
  const langRec = await page.evaluate(() => window.__sr.current?.lang);
  ok("voice commands set the visit type and the language (recogniser restarts in mr-IN)", t1 === "anc" && (await gb(page)).LANG === "mr" && langRec === "mr-IN", `type=${t1} lang=${(await gb(page)).LANG} rec=${langRec}`);
  await ctx.close();
});

/* 9. naya with an unsaved visit, and wapas */
await run("naya + wapas", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi", { timing: { ...FAST, pause: 60000 } });
  await tapMic(page);
  await say(page, "Sunita ka baby, saat din ka, wajan do kilo");
  await say(page, "naya");
  const asked = await until(page, () => window.__gb().pending === "clear" && window.__spoken.some((x) => /मिटा दूँ/.test(x.text)));
  await until(page, () => window.__sr.current?.running);
  await say(page, "हाँ");
  const cleared = await until(page, () => window.__gb().utter === 0 && window.__gb().banner === "cleared");
  await until(page, () => window.__sr.current?.running);
  await say(page, "वापस");
  const back = await until(page, () => window.__gb().utter > 0 && window.__gb().record.weight_g === 2000);
  ok("'naya' on an unsaved visit asks first; 'wapas' brings it back", asked && cleared && back, `asked=${asked} cleared=${cleared} back=${back}`);
  await ctx.close();
});

/* 9b. a sign no rule covers is "noted", never "no danger signs"; pnc shows BP and Hb tiles */
await run("noted", async () => {
  const { ctx, page } = await open("/visit?type=anc&lang=en");
  await page.evaluate(() => (document.querySelector("#type-box").open = true));
  await page.fill("#typed", "Kiran, 24 weeks, BP 110 by 70, Hb 12, baby moving well, pairon mein sujan hai");
  await page.click("#typed-go");
  await sleep(400);
  const r = await page.evaluate(() => ({ noted: document.querySelector(".alert.noted")?.innerText || "", ok: !!document.querySelector(".alert.ok"), syms: window.__gb().record.symptoms }));
  ok("a sign said present that no rule flags shows 'Noted, tell the nurse', never the green box", /Noted, tell the nurse/.test(r.noted) && !r.ok, JSON.stringify(r));
  await page.click('[data-type="pnc"]');
  const tiles = await page.evaluate(() => [...document.querySelectorAll("#tiles .tile small span")].map((s) => s.textContent));
  ok("after-birth visit has BP and Hb tiles", tiles.includes("Blood pressure") && tiles.includes("Hb (g/dl)"), tiles.join(", "));
  await ctx.close();
});

/* 9c. Dec 13 QA: a second person's visit never inherits the first one's signs; a type tap never moves the baby's signs to the mother */
await run("edge: second person before saving", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  const type = async (t) => { await page.evaluate(() => (document.querySelector("#type-box").open = true)); await page.fill("#typed", t); await page.click("#typed-go"); await sleep(350); };
  await type("Rekha ka baby, 3 din, wajan 2 kilo, jhatke aa rahe hain");
  await type("Pooja ka baby, 10 din, wajan 3 kilo, doodh achha pee raha hai");
  let g = await gb(page);
  const asked = g.pending === "newPerson" && g.record.name === "Rekha" && g.record.day === 3 && g.record.symptoms?.convulsions === true;
  await page.click("#yes"); await sleep(350);
  g = await gb(page);
  const fresh = g.record.name === "Pooja" && g.record.day === 10 && g.record.weight_g === 3000 && !g.record.symptoms?.convulsions && !g.flags.some((c) => /convuls/.test(c)) && g.banner === "cleared";
  ok("a different name in an unsaved visit asks 'new visit for Pooja?'; yes starts a clean visit (Pooja has no fits)", asked && fresh, JSON.stringify({ asked, rec: g.record, flags: g.flags, banner: g.banner }));
  await page.click("#undo-clear"); await sleep(300);
  g = await gb(page);
  const back = g.record.name === "Rekha" && g.record.symptoms?.convulsions === true;
  // after Undo, the next person's words are still not merged into the restored visit
  await type("Pooja ka baby, 10 din, wajan 3 kilo, doodh achha pee raha hai");
  const g2 = await gb(page);
  await page.click("#no"); await sleep(300);
  const g3 = await gb(page);
  ok("Undo brings Rekha's visit back; typing Pooja's visit after Undo asks again; 'no' keeps Rekha's name", back && g2.pending === "newPerson" && g2.record.name === "Rekha" && g3.record.name === "Rekha" && !g3.pending, JSON.stringify({ back, p2: g2.pending, n2: g2.record.name, n3: g3.record.name }));
  await ctx.close();
});
await run("edge: type tab with a visit on screen", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await page.evaluate(() => (document.querySelector("#type-box").open = true));
  await page.fill("#typed", "Rekha ka baby, 3 din, wajan 2 kilo, jhatke aa rahe hain"); await page.click("#typed-go"); await sleep(350);
  await page.click('[data-type="anc"]'); await sleep(300);
  let g = await gb(page);
  const clean = g.TYPE === "anc" && !g.flags.length && !Object.keys(g.record.symptoms || {}).length && g.utter === 0 && g.banner === "cleared";
  await page.click("#undo-clear"); await sleep(300);
  const g2 = await gb(page);
  ok("tapping Pregnancy with a baby's fits on screen puts the visit aside (no anc_convulsions); Undo brings it back as the newborn visit", clean && g2.TYPE === "newborn" && g2.record.symptoms?.convulsions === true, JSON.stringify({ type: g.TYPE, flags: g.flags, rec: g.record, banner: g.banner, back: g2.TYPE, sym: g2.record.symptoms }));
  await ctx.close();
});
await run("edge: BP said high with no number", async () => {
  const { ctx, page } = await open("/visit?type=anc&lang=en");
  await page.evaluate(() => (document.querySelector("#type-box").open = true));
  await page.fill("#typed", "Meena, 30 weeks, BP high hai"); await page.click("#typed-go"); await sleep(400);
  const r = await page.evaluate(() => ({ noted: document.querySelector(".alert.noted")?.innerText || "", doubts: window.__gb().doubts }));
  ok("'BP high hai' with no number asks for it and shows 'BP said to be high, not measured' for the nurse", /BP said to be high, not measured/.test(r.noted) && r.doubts.includes("bp"), JSON.stringify(r));
  await ctx.close();
});

/* ---------- round 2 ---------- */
await run("commands", async () => {
  const { ctx, page } = await open("/visit?type=anc&lang=hi");
  const cases = [["छोड़ दो", "skip"], ["रहने दो", "skip"], ["बाद में", "skip"], ["नहीं पता", "unchecked"], ["pata nahi", "unchecked"], ["nahi pata", "unchecked"], ["सेव कर दीजिए", "save"], ["सेव करना है", "save"], ["ठीक है सेव करो", "save"],
    ["सोडा", "skip"], ["राहू दे", "skip"], ["छोडो", "skip"], ["छोड़ो", "skip"], ["सेव्ह कर", "save"], ["नंतर", "skip"], ["सेव्ह करा", "save"], ["save karo please", "save"], ["sab theek hai, save kar dijiye", "save"], ["haan ji", "yes"], ["होय", "yes"], ["नहीं", "no"],
    ["सेवन", "null"], ["आजच रेफर करा", "null"], ["आयरन की गोली का सेवन कर रही है", "null"], ["Sunita ka baby", "null"], ["पढ़ के सुनाओ", "read"], ["वाचून दाखवा", "read"]];
  const got = await page.evaluate((c) => c.map(([t]) => String(window.__cmd(t))), cases);
  const bad = cases.map(([t, e], i) => [t, e, got[i]]).filter(([, e, g]) => e !== g);
  ok("commands: fillers stripped, both word orders, Marathi forms, no false command on content", !bad.length, bad.map(([t, e, g]) => `${t}: want ${e} got ${g}`).join(" | "));
  // during the BP question, "chhod do" skips; it never becomes a BP doubt
  await tapMic(page);
  await say(page, "Sunita, saatva mahina");
  await stopMic(page);
  const atBp = await until(page, () => window.__gb().asking === "bp_sys" && window.__gb().mode === "answer" && window.__sr.current?.running);
  await say(page, "छोड़ दो");
  await sleep(300);
  const s = await gb(page);
  ok("commands: 'chhod do' during the BP question skips it, with no BP doubt", atBp && s.skipped.includes("bp_sys") && !s.doubts.some((d) => /bp/.test(d)), JSON.stringify({ atBp, skipped: s.skipped, doubts: s.doubts }));
  await ctx.close();
  // a command word said with no question open never becomes a name
  const p2 = await open("/visit?type=anc&lang=hi");
  await tapMic(p2.page);
  await say(p2.page, "छोडो");
  await sleep(200);
  const s2 = await gb(p2.page);
  ok("commands: 'chhodo' with no question open is not taken as a name", !s2.record.name && s2.utter === 0, JSON.stringify({ name: s2.record.name, utter: s2.utter }));
  await p2.ctx.close();
});

await run("breath count", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  const osc0 = await page.evaluate(() => window.__osc);
  await tapMic(page);
  const openTone = (await page.evaluate(() => window.__osc)) > osc0;
  await say(page, "Sunita ka baby, saat din ka, wajan do kilo, temperature 37");
  await stopMic(page);
  const counting = await until(page, () => window.__gb().counting && window.__gb().mode === "answer" && window.__sr.current?.running);
  const hold = (await gb(page)).deadlineIn;
  const osc1 = await page.evaluate(() => window.__osc);
  await sleep(2300);
  const osc2 = await page.evaluate(() => window.__osc);
  const timeUp = await until(page, () => window.__spoken.some((x) => /समय पूरा/.test(x.text)), null, 4000);
  const askedOnce = (await spoken(page)).filter((t) => /साँसें गिनिए/.test(t)).length === 1;
  const stillOpen = (await gb(page)).session;
  await say(page, "pachaas");
  const got = await until(page, () => window.__gb().record.resp_rate === 50 && !window.__gb().counting);
  ok("breath count: timed minute, asked once, ticks, 'time up', mic open through it, answer taken", openTone && counting && hold >= 3000 && osc2 - osc1 >= 2 && timeUp && askedOnce && stillOpen && got, JSON.stringify({ openTone, counting, hold, ticks: osc2 - osc1, timeUp, askedOnce, stillOpen, got }));
  await ctx.close();
  // with the real timings the mic is held at least 75 s
  const p2 = await open("/visit?type=newborn&lang=hi", { timing: { ...FAST, count: 60000, tick: 15000 } });
  await tapMic(p2.page);
  await say(p2.page, "Sunita ka baby, saat din ka, wajan do kilo, temperature 37");
  await stopMic(p2.page);
  await until(p2.page, () => window.__gb().counting && window.__gb().mode === "answer");
  const hold2 = (await gb(p2.page)).deadlineIn;
  ok("breath count: with the real minute the mic is held at least 75 s", hold2 >= 74000, `held ${hold2} ms`);
  await p2.ctx.close();
});

await run("silent close", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await tapMic(page);
  await say(page, "Sunita ka baby, saat din ka");
  await stopMic(page);
  await until(page, () => window.__gb().mode === "answer" && window.__gb().asking === "weight_g");
  const osc0 = await page.evaluate(() => window.__osc);
  const closed = await until(page, () => !window.__gb().session, null, 8000);
  await sleep(600);
  const s = await gb(page);
  const said = (await spoken(page)).filter((t) => /जवाब के लिए माइक दबाइए/.test(t)).length;
  ok("silent close in answer mode: closing tone, says 'tap the mic to answer' once, status says the mic is off", closed && said === 1 && /Mic off|Mic band/.test(s.status) && (await page.evaluate(() => window.__osc)) > osc0, JSON.stringify({ closed, said, status: s.status }));
  await ctx.close();
});

await run("watch spoken", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi", { timing: { ...FAST, pause: 60000 } });
  await tapMic(page);
  await say(page, "Rekha ka baby, saat din ka, wajan do kilo teen sau gram");
  await until(page, () => window.__spoken.length > 0);
  const watchSaid = (await gb(page)).flags.includes("nb_low_weight") && (await spoken(page)).length > 0;
  await page.waitForFunction(() => !window.speechSynthesis.speaking, null, { timeout: 8000 });
  await say(page, "padh ke sunao");
  const rb = await until(page, () => window.__spoken.some((x) => /(ख़तरा नहीं, पर ध्यान रखें|ख़तरे के लक्षण अभी नहीं पूछे। ध्यान रखें)/.test(x.text)));
  ok("watch flags are spoken, and the read-back names the watch signs (and says danger signs are not asked yet when they aren't)", watchSaid && rb, await lastSpoken(page));
  await ctx.close();
});

await run("name", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await tapMic(page);
  await say(page, "saat din ka baby, wajan do kilo");
  await stopMic(page);
  const asked = await until(page, () => window.__gb().asking === "name" && window.__spoken.some((x) => /माँ का नाम क्या है/.test(x.text)) && window.__gb().mode === "answer" && window.__sr.current?.running);
  await say(page, "सुनीता");
  const got = await until(page, () => window.__gb().record.name === "Sunita");
  ok("name is asked first when missing, and a bare spoken name fills it", asked && got, JSON.stringify((await gb(page)).record));
  await ctx.close();
  const p2 = await open("/visit?type=newborn&lang=hi", { timing: { ...FAST, pause: 60000 } });
  await tapMic(p2.page);
  await say(p2.page, "saat din ka baby, wajan do kilo");
  await say(p2.page, "save karo");
  const askName = await until(p2.page, () => window.__gb().pending === "save" && window.__spoken.some((x) => /नाम/.test(x.text) && /अभी बाकी/.test(x.text)) && window.__sr.current?.running);
  await say(p2.page, "Rekha");
  const named = await until(p2.page, () => window.__gb().record.name === "Rekha" && window.__gb().pending === "save");
  await until(p2.page, () => window.__sr.current?.running);
  await say(p2.page, "हाँ");
  const savedOk = await until(p2.page, () => window.__gb().saved && window.__gb().saved !== "queued");
  ok("save with no name asks for it in the confirmation, takes the name, then saves on haan", askName && named && savedOk, JSON.stringify({ askName, named, savedOk }));
  await p2.ctx.close();
});

await run("keyboard dictation", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await tapMic(page);
  await ready(page);
  await page.evaluate(() => window.__srError("network"));
  await sleep(300);
  const said = (await spoken(page)).some((t) => /कीबोर्ड का माइक दबाकर बोलिए/.test(t));
  const focused = await page.evaluate(() => document.activeElement?.id === "typed");
  await page.type("#typed", "Sunita ka baby, saat din ka");
  const read = await until(page, () => window.__gb().utter === 1 && document.querySelector("#typed").value === "", null, 4000);
  ok("no internet: says 'tap your keyboard's mic', focuses the box, and reads it by itself when dictation pauses", said && focused && read, JSON.stringify({ said, focused, read }));
  await ctx.close();
});

await run("urgent", async () => {
  const { ctx, page } = await open("/visit?type=anc&lang=en");
  const rules = await page.evaluate(async () => (await import("/js/rules.js")).RULE_TABLE.map((r) => [r.code, !!r.urgent]));
  const urgentCodes = new Set(rules.filter(([, u]) => u).map(([c]) => c));
  const check = async (type, text) => {
    await page.evaluate((t) => document.querySelector(`[data-type="${t}"]`).click(), type);
    await page.evaluate(() => (document.querySelector("#type-box").open = true));
    await page.fill("#typed", text); await page.click("#typed-go"); await sleep(300);
    const r = await page.evaluate(() => ({ stamp: document.querySelector(".alert.refer .stamp")?.textContent, line: document.querySelector(".alert-do")?.textContent, flags: window.__gb().flags }));
    await page.click("#clear");
    return r;
  };
  const a = await check("anc", "Meena, battees hafte, BP 160 by 115");
  const b = await check("newborn", "Rekha ka baby, saat din ka, naal mein pus hai");
  const consistent = (r) => { const u = r.flags.some((c) => urgentCodes.has(c)); return u ? r.stamp === "GO NOW · 108" && /\b108\b/.test(r.line) : !r.stamp || (r.stamp === "REFER TODAY" && /today/i.test(r.line) && !/108/.test(r.line)); };
  ok("urgent rules show GO NOW · 108 and 'now, call 108'; non-urgent ones REFER TODAY and 'today' (from the rule's urgent field)", a.stamp === "GO NOW · 108" && consistent(a) && consistent(b), JSON.stringify({ a, b, ca: consistent(a), cb: consistent(b), nUrgent: urgentCodes.size }));
  await ctx.close();
  // the board puts it first with the same stamp; so does the slip
  const v = await (await fetch(BASE + "/api/visits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sid: SID, type: "anc", record: { type: "anc", name: "Urmila", weeks: 34, bp_sys: 168, bp_dia: 116 }, said: ["Urmila, 34 hafte, BP 168 by 116"], lang: "hi", via: "typed" }) })).json();
  const p2 = await open("/anm", { width: 1440, height: 900 });
  await p2.page.waitForSelector("#refs .ref");
  const first = await p2.page.evaluate(() => ({ name: document.querySelector("#refs .ref h3")?.textContent, stamp: document.querySelector("#refs .ref .stamp")?.textContent }));
  await p2.page.evaluate(() => window.__ask("Aaj kaun kaun refer hua?"));
  const spokenFirst = await lastSpoken(p2.page);
  await p2.ctx.close();
  const p3 = await open(`/slip/${v.id}`, { width: 390 });
  await p3.page.waitForSelector(".slip-head");
  const slip = await p3.page.evaluate(() => ({ stamp: document.querySelector(".slip .stamp")?.textContent, line: document.querySelector(".slip .do")?.textContent, gloss: !!document.querySelector(".slip .gloss-box") }));
  await p3.ctx.close();
  ok("urgent referral: first on the board with GO NOW · 108, said first and as urgent, and the slip agrees", first.stamp === "GO NOW · 108" && /तुरंत/.test(spokenFirst) && slip.stamp === "GO NOW · 108" && /108/.test(slip.line) && slip.gloss, JSON.stringify({ first, spokenFirst, slip }));
});

await run("correction", async () => {
  // the deck's example: "... temperature 38", then "nahi nahi, 37.8"
  const { ctx, page } = await open("/visit?type=newborn&lang=hi", { timing: { ...FAST, pause: 60000 } });
  await tapMic(page);
  await say(page, "Sunita ka baby 5 din ka, wajan 2800 gram, temperature 38");
  await say(page, "nahi nahi, 37.8");
  await sleep(300);
  let s = await gb(page);
  ok("correction (deck example): 'nahi nahi, 37.8' replaces the temperature 38 said before", s.record.temp_c === 37.8 && s.record.resp_rate == null && s.record.weight_g === 2800, JSON.stringify({ temp: s.record.temp_c, resp: s.record.resp_rate, flags: s.flags }));
  await ctx.close();
  // never into the pending question
  const p2 = await open("/visit?type=pnc&lang=hi");
  await tapMic(p2.page);
  await say(p2.page, "Sudha, delivery ko paanch din, temperature 38.5");
  await stopMic(p2.page);
  await until(p2.page, () => window.__gb().asking === "pads" && window.__gb().mode === "answer" && window.__sr.current?.running);
  await say(p2.page, "nahi nahi, 37.5");
  await sleep(300);
  s = await gb(p2.page);
  ok("correction while another question is pending goes to the last-said field, never to the question", s.record.temp_c === 37.5 && s.record.pads == null, JSON.stringify({ temp: s.record.temp_c, pads: s.record.pads }));
  await p2.ctx.close();
  // two fields from the same sentence fit: ask which
  const p3 = await open("/visit?type=newborn&lang=hi", { timing: { ...FAST, pause: 60000 } });
  await tapMic(p3.page);
  await say(p3.page, "Rekha ka baby, saans 40, temperature 38");
  await say(p3.page, "nahi nahi, 39");
  const asked = await until(p3.page, () => window.__gb().pending === "correct" && window.__spoken.some((x) => /तापमान 39\?/.test(x.text)));
  await until(p3.page, () => window.__sr.current?.running);
  await say(p3.page, "हाँ");
  await sleep(300);
  s = await gb(p3.page);
  ok("ambiguous correction asks 'temperature 39?' and applies it on haan", asked && s.record.temp_c === 39 && s.record.resp_rate === 40, JSON.stringify({ asked, temp: s.record.temp_c, resp: s.record.resp_rate }));
  await p3.ctx.close();
});

await run("phone layout", async () => {
  const { ctx, page } = await open("/visit?example=1", { width: 390, height: 844, timing: { ...FAST } });
  await page.waitForFunction(() => window.__gb().utter >= 3 && window.__gb().flags.length, null, { timeout: 15000 });
  await sleep(400);
  // the referral block now leads the sheet, so the bar only shows once it is scrolled out of view
  await page.evaluate(() => document.querySelector("#village").scrollIntoView({ block: "center" }));
  await sleep(500);
  const bar = await page.evaluate(() => { const b = document.querySelector("#refer-bar"); const r = b.getBoundingClientRect(); return { hidden: b.hidden, off: b.classList.contains("off"), text: b.innerText, top: r.top, h: r.height }; });
  const badge = await page.evaluate(() => document.querySelector('.bottom-bar a[href="/visit"] .badge')?.textContent);
  await page.click("#refer-bar a");
  await sleep(900);
  const inView = await page.evaluate(() => { const r = (document.querySelector("#alert-refer") || document.querySelector("#alert")).getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; });
  const intro = await page.evaluate(() => ({ lines: Math.round(document.querySelector(".v-intro p").getBoundingClientRect().height / 24), how: !document.querySelector(".how-to").open, side: !document.querySelector(".side-d").open, src: [...document.querySelectorAll(".src-d")].every((d) => !d.open) }));
  ok("phone: sticky refer bar under the header jumps to the alert; red badge on the visit tab", !bar.hidden && !bar.off && /refer today|go now/i.test(bar.text) && bar.top >= 55 && bar.top < 80 && +badge >= 1 && inView, JSON.stringify({ bar, badge, inView }));
  ok("phone: one-line intro, 'How to speak', side sections and sources folded", intro.lines <= 2 && intro.how && intro.side && intro.src, JSON.stringify(intro));
  // captions and the light danger tile
  // the record is a numbered sheet now: each field carries its number (where the icon was), and a danger field sits on a light red tint
  const tiles = await page.evaluate(() => ({ cap: document.querySelector('.tile[data-f="weight_g"] .cap')?.textContent, bg: getComputedStyle(document.querySelector(".tile.danger")).backgroundColor, no: [...document.querySelectorAll("#tiles .tile .fno")].map((n) => n.textContent).join(",") }));
  await page.click('[data-lang="en"]');
  const capEn = await page.evaluate(() => document.querySelectorAll(".tile .cap").length);
  const lightRed = (s) => { const [r, g, b] = (s.match(/[\d.]+/g) || []).map(Number); return r >= 240 && r > g && r > b; };
  ok("tiles: Romanised caption in Hindi (none in English), numbered fields, light danger tile on refer-soft", tiles.cap === "Wajan" && capEn === 0 && /^1,2,3/.test(tiles.no) && lightRed(tiles.bg), JSON.stringify({ ...tiles, capEn }));
  await ctx.close();
  const p2 = await open("/", { width: 390, height: 844 });
  const order = await p2.page.evaluate(() => { const t = (s) => document.querySelector(s).getBoundingClientRect().top; return t(".hero h1") < t(".hero .lead") && t(".hero .lead") < t(".hero .cta") && t(".hero .cta") < t(".hero-demo"); });
  ok("home: on a phone the headline, short lead and buttons come first, then the replay card", order);
  await p2.ctx.close();
});

await run("board r2", async () => {
  await fetch(BASE + "/api/reset", { method: "POST" }).catch(() => {});
  const { ctx, page } = await open("/anm", { width: 1440, height: 900 });
  await page.waitForSelector("#refs .ref .outcome button");
  const id = await page.evaluate(() => document.querySelector("#refs .ref").dataset.ref);
  await page.click(`#refs .ref[data-ref="${id}"] [data-outcome="reached"]`);
  await sleep(700);
  let st = await (await fetch(BASE + "/api/state?sid=" + SID)).json();
  const tapOk = st.referrals.find((r) => r.id === id)?.outcome === "reached";
  const other = st.referrals.find((r) => r.status === "open" && r.id !== id && !r.outcome) || st.referrals.find((r) => r.id !== id);
  await page.evaluate((n) => window.__ask(`${n} gaye nahi`), other.name);
  st = await (await fetch(BASE + "/api/state?sid=" + SID)).json();
  const voiceOk = st.referrals.find((r) => r.id === other.id)?.outcome === "refused";
  ok("board: referral outcome by tap (Reached) and by voice ('X gaye nahi' = refused)", tapOk && voiceOk, JSON.stringify({ tapOk, voiceOk }));
  // seen by voice, then a spoken "wapas" undoes it
  const open1 = st.referrals.find((r) => r.status === "open");
  await page.evaluate((n) => window.__ask(`${n} dekh liya`), open1.name);
  const seen = (await (await fetch(BASE + "/api/state?sid=" + SID)).json()).referrals.find((r) => r.id === open1.id)?.status;
  await page.evaluate(() => window.__ask("wapas"));
  const back = (await (await fetch(BASE + "/api/state?sid=" + SID)).json()).referrals.find((r) => r.id === open1.id)?.status;
  ok("board: 'X dekh liya' then 'wapas' undoes it", seen === "seen" && back === "open", `${seen} -> ${back}`);
  const misc = await page.evaluate(() => ({ csv: document.querySelector("#csv")?.textContent, gloss: !!document.querySelector("#glossary .gloss-box"), chip: [...document.querySelectorAll("#ask-chips button")].map((b) => b.dataset.q) }));
  const csv = await fetch(BASE + "/api/export.csv").then((r) => r.ok && r.headers.get("content-type")?.includes("csv"));
  ok("board: CSV export link works, glossary present, seen chip uses an open referral's name", /Export for the register/.test(misc.csv || "") && csv && misc.gloss && misc.chip.some((c) => c === `${st.referrals.find((r) => r.status === "open")?.name} dekh liya` || /dekh liya$/.test(c)), JSON.stringify({ ...misc, csv }));
  ok("board r2: no console errors", !page.errors.length, page.errors.join(" | "));
  await ctx.close();
  const p2 = await open("/visit", { width: 1440, height: 900 });
  ok("visit page has the shared glossary", await p2.page.evaluate(() => !!document.querySelector("#glossary .gloss-box")));
  await p2.ctx.close();
});

await run("doubts", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi", { timing: { ...FAST, pause: 60000 } });
  await tapMic(page);
  await say(page, "Rekha ka baby, saat din ka, wajan 400 gram");
  await stopMic(page);
  const asked = await until(page, () => window.__gb().asking === "doubt:weight_g" && window.__spoken.some((x) => /वज़न 400 ग्राम है/.test(x.text)) && window.__sr.current?.running);
  await say(page, "नहीं");
  const reask = await until(page, () => window.__spoken.some((x) => /कितना है, बताइए/.test(x.text)) && window.__sr.current?.running);
  await say(page, "do kilo");
  const fixed = await until(page, () => window.__gb().record.weight_g === 2000 && !window.__gb().doubts.length);
  ok("a half-heard weight is asked back ('400 grams?'); nahi asks again; the new value fills it", asked && reask && fixed, JSON.stringify({ asked, reask, fixed, rec: (await gb(page)).record }));
  await ctx.close();
  const p2 = await open("/visit?type=anc&lang=hi", { timing: { ...FAST, pause: 60000 } });
  await tapMic(p2.page);
  await say(p2.page, "Meena, battees hafte, BP 100 by 140");
  await stopMic(p2.page);
  const asked2 = await until(p2.page, () => window.__gb().asking === "doubt:bp" && window.__sr.current?.running);
  await say(p2.page, "हाँ");
  const bp = await until(p2.page, () => window.__gb().record.bp_sys === 140 && window.__gb().record.bp_dia === 100);
  ok("'Did you say BP 140 by 100?' then haan sets 140/100", asked2 && bp, JSON.stringify((await gb(p2.page)).record));
  await p2.ctx.close();
});

/* ---------- round 4 ---------- */
await run("turn timing", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await tapMic(page);
  await say(page, "Sunita ka baby, saat din ka");
  await until(page, () => window.__gb().asking === "weight_g" && window.__spoken.some((x) => /वज़न कितना है/.test(x.text)), null, 8000);
  await ready(page);
  const t0 = await page.evaluate(() => { window.__say("do kilo aath sau gram"); return Date.now(); });
  const next = await until(page, () => window.__spoken.some((x) => /तापमान कितना है/.test(x.text)), null, 6000);
  const gap = await page.evaluate((t) => (window.__spoken.find((x) => /तापमान कितना है/.test(x.text))?.at || 0) - t, t0);
  ok("turn timing: in an open mic the next question comes < 1.2 s after an answer", next && gap > 0 && gap < 1200, `gap ${gap} ms`);
  await ctx.close();
});

await run("correction r4", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi", { timing: { ...FAST, pause: 60000 } });
  await tapMic(page);
  await say(page, "Sunita ka baby saat din ka, doodh theek pee raha hai, saans pachaas, temperature 37");
  await say(page, "galat, doodh kam pee raha hai");
  await sleep(300);
  let s = await gb(page);
  const words = s.record.feeding === "poor" && (await spoken(page)).some((t) => /दूध कम पी रहा है। ठीक\?/.test(t));
  await say(page, "nahi nahi, 38.5");
  await sleep(300);
  s = await gb(page);
  const dec = s.record.temp_c === 38.5 && s.record.resp_rate === 50 && (await spoken(page)).some((t) => /तापमान 38.5 डिग्री। ठीक\?/.test(t));
  await say(page, "sorry, saadhe chhattees");
  await sleep(300);
  s = await gb(page);
  const saadhe = s.record.temp_c === 36.5;
  const n0 = (await spoken(page)).length;
  await say(page, "nahi nahi, saadhe chhattees");
  await sleep(300);
  const nothing = (await spoken(page)).slice(n0).some((t) => /किसका नंबर है/.test(t));
  ok("corrections: a non-number correction ('galat, doodh kam...') is read normally; 38.5 goes to temperature not breaths; saadhe works; each value is said back; no change gets a re-prompt", words && dec && saadhe && nothing, JSON.stringify({ words, dec, saadhe, nothing, rec: s.record }));
  await ctx.close();
});

await run("bas and ruko", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await tapMic(page);
  await say(page, "Sunita ka baby, saat din ka");
  await say(page, "bas");
  const off = await until(page, () => !window.__gb().session && window.__spoken.some((x) => /ठीक है, माइक बंद/.test(x.text)));
  await sleep(1500);
  const noAsk = !(await spoken(page)).some((t) => /वज़न कितना है/.test(t));
  await tapMic(page);
  await say(page, "bas");
  const stopAsk = await until(page, () => window.__spoken.some((x) => /अब और नहीं पूछूँगी/.test(x.text)));
  await sleep(1200);
  const stillNoAsk = !(await spoken(page)).some((t) => /वज़न कितना है/.test(t));
  ok("'bas' closes the mic and the phone does not ask more; a second 'bas' stops the questions for this visit", off && noAsk && stopAsk && stillNoAsk, JSON.stringify({ off, noAsk, stopAsk, stillNoAsk }));
  await ctx.close();
  // "ruko": the answer mic waits (soft ticks), then the same question is asked again
  const p2 = await open("/visit?type=newborn&lang=hi", { timing: { ...FAST, hold: 3000, tick: 1000 } });
  await tapMic(p2.page);
  await say(p2.page, "Sunita ka baby, saat din ka");
  await stopMic(p2.page);
  await until(p2.page, () => window.__gb().asking === "weight_g" && window.__gb().mode === "answer" && window.__sr.current?.running);
  await say(p2.page, "ek minute");
  const waiting = await until(p2.page, () => window.__spoken.some((x) => /मैं रुकती हूँ/.test(x.text)));
  const osc0 = await p2.page.evaluate(() => window.__osc);
  await sleep(2200);
  const open2 = (await gb(p2.page)).session;
  const ticks = (await p2.page.evaluate(() => window.__osc)) - osc0;
  const reasked = await until(p2.page, () => window.__spoken.filter((x) => /वज़न कितना है/.test(x.text)).length === 2, null, 5000);
  await until(p2.page, () => window.__sr.current?.running);
  await say(p2.page, "do kilo aath sau gram");
  const got = await until(p2.page, () => window.__gb().record.weight_g === 2800);
  ok("'ek minute' holds the mic past the normal wait with soft ticks, then asks the same question again", waiting && open2 && ticks >= 1 && reasked && got, JSON.stringify({ waiting, open2, ticks, reasked, got }));
  await p2.ctx.close();
});

await run("save flow r4", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi", { timing: { ...FAST, pause: 60000 } });
  await tapMic(page);
  const guide = await until(page, () => window.__spoken.some((x) => /माँ का नाम, बच्चे की उम्र/.test(x.text)));
  await say(page, "Sunita ka baby saat din ka, wajan do kilo aath sau gram, temperature 37, saans chalis");
  await say(page, "save karo");
  await until(page, () => window.__gb().pending === "save" && window.__spoken.some((x) => /सेव करूँ/.test(x.text)));
  const rb = (await spoken(page)).find((t) => /Sunita/.test(t) && /लक्षण/.test(t)) || "";
  const short = /Sunita/.test(rb) && /वज़न 2 किलो 800 ग्राम/.test(rb) && /तापमान 37/.test(rb); // Dec 12 ASHA judge: the numbers are read back so she can catch a mishearing
  await until(page, () => window.__sr.current?.running);
  await say(page, "हाँ");
  await until(page, () => window.__gb().saved && window.__gb().saved !== "queued");
  const nextMic = await until(page, () => window.__spoken.some((x) => /अगली विज़िट के लिए/.test(x.text)) && window.__gb().session && window.__sr.current?.running);
  await say(page, "naya");
  const fresh = await until(page, () => !window.__gb().saved && window.__gb().utter === 0 && window.__spoken.some((x) => /नई विज़िट/.test(x.text)));
  const visitMic = await until(page, () => window.__gb().mode === "visit" && window.__sr.current?.running);
  ok("first mic open speaks a one-line guide; save reads back the name, the numbers and the result; after saving the mic listens for 'naya', which starts the next visit by voice", guide && short && nextMic && fresh && visitMic, JSON.stringify({ guide, rb, nextMic, fresh, visitMic }));
  await ctx.close();
  const p2 = await open("/visit?type=newborn&lang=hi");
  await p2.page.evaluate(() => { document.querySelector("#tips").click(); });
  await tapMic(p2.page);
  await sleep(400);
  ok("the spoken tip can be switched off", !(await spoken(p2.page)).some((t) => /माँ का नाम, बच्चे की उम्र/.test(t)));
  await p2.ctx.close();
});

await run("grouped alert", async () => {
  const { ctx, page } = await open("/visit?example=1", { width: 375, height: 812, timing: { ...FAST } });
  await page.waitForFunction(() => window.__gb().utter >= 3 && document.querySelector("#alert-refer"), null, { timeout: 15000 });
  await sleep(800);
  const r = await page.evaluate(() => {
    const a = document.querySelector("#alert-refer"), txt = a.textContent, count = (re) => (txt.match(re) || []).length;
    const ask = document.querySelector("#ask"), ar = a.getBoundingClientRect();
    return { doLines: a.querySelectorAll(".alert-do").length, otw: a.querySelectorAll(".otw li").length, onTheWay: a.querySelectorAll(".otw").length, skin: count(/skin to skin/gi), place: (txt.split((a.querySelector(".alert-do .en-line") || a.querySelector(".alert-do")).textContent).length - 1), visible: [...a.querySelectorAll(":scope > :not(.alert-acts), .alert-acts > :not(.fa-open)")].map((x) => x.innerText).join("\n"), call: a.querySelector('a[href="tel:108"]') ? 1 : 0, fa: !!a.querySelector(".alert-acts .fa-open"), pills: a.querySelectorAll(".go").length, kyun: !!a.querySelector("details.kyun:not([open])"),
      aboveQuestion: ask.hidden || ar.top < ask.getBoundingClientRect().top, inView: ar.top < innerHeight && ar.bottom > 0, focused: document.activeElement === a,
      rulesFound: document.querySelector(".v-side h2:not(.x)") && [...document.querySelectorAll(".v-side h2")].some((h) => h.textContent === "What the rules found"), watchTag: !!document.querySelector(".rules-found .lvl.watch"), glossClosed: !document.querySelector("#glossary details").open };
  });
  ok("grouped alert: one action line, one 'On the way' list, no repeated sentences", r.doLines === 1 && r.otw === 3 && r.onTheWay === 1 && r.skin === 1 && r.place === 1, JSON.stringify(r));
  ok("danger card by default: stamp, one action line, Call 108 + hear again; On the way and the signs folded under Kyun? / Why; no repeated GO NOW pills", r.call === 1 && r.pills === 0 && r.kyun && !/On the way|Raste mein/i.test(r.visible) && /Kyun\?/.test(r.visible), JSON.stringify({ call: r.call, pills: r.pills, kyun: r.kyun, visible: r.visible.slice(0, 200) }));
  // "Raste mein kya karein": the guided first-aid overlay opens from the red card, one cited step at a time
  const fa = await page.evaluate(async () => {
    document.querySelector("#alert-refer .fa-open").click();
    for (let k = 0; k < 40 && !document.querySelector(".fa .fa-main")?.textContent; k++) await new Promise((r) => setTimeout(r, 100));
    const o = document.querySelector(".fa"), n0 = o?.querySelector(".fa-n").textContent;
    o?.querySelector(".fa-next").click();
    const n1 = o?.querySelector(".fa-n").textContent, call = !!o?.querySelector('.fa-top a[href="tel:108"]'), modal = o?.getAttribute("aria-modal") === "true", live = !!o?.querySelector('[aria-live="polite"] .fa-main');
    const dev = /[\u0900-\u097F]/.test(o?.innerText || "");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return { open: !!o, n0, n1, call, modal, live, dev, closed: !document.querySelector(".fa") };
  });
  ok("'Raste mein kya karein' opens a full-screen guide: Call 108 always on top, step 1 then Next moves to step 2, aria-live step, no Devanagari on screen, Esc closes", r.fa && fa.open && fa.n0 !== fa.n1 && /1/.test(fa.n0) && /2/.test(fa.n1) && fa.call && fa.modal && fa.live && !fa.dev && fa.closed, JSON.stringify(fa));
  ok("375: the red card sits under the transcript above the question, is scrolled into view and focused; side list is 'What the rules found' with watch tagged; glossary folded", r.aboveQuestion && r.inView && r.focused && r.rulesFound && r.watchTag && r.glossClosed, JSON.stringify(r));
  // the Romanised screen words follow the language
  const hi = await page.evaluate(() => { document.querySelector('[data-lang="hi"]').click(); const ui = (s) => document.querySelector(s); return { save: ui("#save [data-ui]").firstChild.textContent, saveEn: ui("#save [data-ui] .en-gloss")?.textContent, cmd: ui("#save .cmd").textContent, who: ui("#lab-type").firstChild.textContent, whoEn: ui("#lab-type .en-gloss")?.textContent, chip: ui('[data-type="newborn"]').innerText.replace(/\s+/g, " "), mic: ui("#mic-label").innerText.replace(/\s+/g, " "), dev: /[ऀ-ॿ]/.test(document.body.innerText) }; });
  const en = await page.evaluate(() => { document.querySelector('[data-lang="en"]').click(); return { save: document.querySelector("#save [data-ui]").textContent, gloss: document.querySelectorAll(".v-app .en-gloss").length }; });
  ok("language switch: Romanised Hindi with English under every label, the voice command shown; English has no glosses; no Devanagari", hi.save === "Visit save karo" && hi.saveEn === "Save visit" && hi.cmd === 'or say "save karo"' && hi.who === "Kiske ghar gaye" && hi.whoEn === "Who you visited" && /Navjaat/.test(hi.chip) && /Newborn/.test(hi.chip) && /Mic dabaiye/.test(hi.mic) && /Tap to speak/.test(hi.mic) && !hi.dev && en.save === "Save visit" && en.gloss === 0, JSON.stringify({ ...hi, en }));
  await ctx.close();
  // the slip: one destination; lower-level signs are context, never a second instruction
  const v = await (await fetch(BASE + "/api/visits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sid: SID, type: "anc", record: { type: "anc", name: "Rajni", month: 8, hb: 4.5, symptoms: { breathless: true } }, said: ["Rajni, aathva mahina, Hb saadhe chaar, saans phoolti hai"], lang: "hi", via: "typed" }) })).json();
  const p2 = await open(`/slip/${v.id}`, { width: 390 });
  await p2.page.waitForSelector(".slip-head");
  const slip = await p2.page.evaluate(() => { const t = document.querySelector("#slip").innerText; return { doLines: document.querySelectorAll(".slip .do").length, phcToday: /PHC today/i.test(t), also: /Also found/.test(t), flags: document.querySelectorAll(".slip-alert .signs li").length }; });
  await p2.ctx.close();
  ok("slip: one destination when two levels fire; the lower one is context only", slip.doLines === 1 && !slip.phcToday && slip.flags >= 2, JSON.stringify(slip));
  // the board: open cards show the first line with Show all; seen ones are one line per person, at most 3
  const p3 = await open("/anm", { width: 1440, height: 900 });
  await p3.page.waitForSelector("#refs .ref");
  const b = await p3.page.evaluate(() => ({ firstLine: !!document.querySelector("#refs .ref .ref-do")?.textContent, showAll: !!document.querySelector("#refs .ref .ref-body details.kyun"), seen: [...document.querySelectorAll("#seen .seen-line")].map((d) => d.dataset.person), stat: document.querySelectorAll("#stats .stat span")[0].textContent, stat2: document.querySelectorAll("#stats .stat span")[1].textContent, chip: [...document.querySelectorAll("#ask-chips button small")].map((x) => x.textContent) }));
  ok("board: first instruction line + Show all; Seen recently one line per person (max 3); new labels; one translation for the referral question", b.firstLine && b.showAll && b.seen.length <= 3 && new Set(b.seen).size === b.seen.length && /not yet read/.test(b.stat) && /to keep an eye on/.test(b.stat2) && b.chip[0] === "Who has an open referral?", JSON.stringify(b));
  await p3.ctx.close();
});

/* ---------- round 6 ---------- */
await run("echo keeps answers", async () => {
  // answers that repeat the question's words, given right after it, are kept
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await tapMic(page);
  await say(page, "Sunita ka baby, saat din ka, wajan do kilo aath sau gram, temperature 37, saans chalis");
  await stopMic(page);
  await until(page, () => window.__gb().asking === "feeding" && window.__gb().mode === "answer" && window.__sr.current?.running && !window.speechSynthesis.speaking);
  const ms1 = await page.evaluate(() => { window.__say("दूध कम पी रहा है"); return Date.now() - window.__ttsEnd; });
  const feed = await until(page, () => window.__gb().record.feeding === "poor");
  await until(page, () => String(window.__gb().asking).startsWith("danger") && window.__sr.current?.running && !window.speechSynthesis.speaking);
  await answerChecks(page, "नहीं");
  // the extra question (birth weight, from the MCP card) takes a bare answer through its anchor
  await until(page, () => window.__gb().asking === "extra:birth_weight_g" && window.__sr.current?.running && !window.speechSynthesis.speaking);
  const askedBw = await page.evaluate(() => /Janam ke samay|Janm ke samay/i.test(document.querySelector("#status").innerText) && /MCP card/.test(document.querySelector("#status").innerText));
  await say(page, "do kilo aath sau gram");
  const bw = await until(page, () => window.__gb().record.birth_weight_g === 2800);
  ok("the rules' extra question (birth weight from the MCP card) is asked with its Roman line and a bare answer fills it", askedBw && bw, JSON.stringify({ askedBw, bw }));
  await until(page, () => window.__spoken.some((x) => /सेव करो' बोलिए/.test(x.text)) && window.__sr.current?.running && !window.speechSynthesis.speaking);
  const ms3 = await page.evaluate(() => { window.__say("सेव करो"); return Date.now() - window.__ttsEnd; });
  const save = await until(page, () => window.__gb().pending === "save");
  ok("echo filter keeps real answers: 'doodh kam pee raha hai' right after the feeding question, 'save karo' right after the all-filled prompt", ms1 < 800 && feed && ms3 < 800 && save, JSON.stringify({ ms1, feed, ms3, save }));
  await ctx.close();
  const p2 = await open("/visit?type=anc&lang=hi");
  await tapMic(p2.page);
  await say(p2.page, "Meena, battees hafte, BP 120 by 80, Hb gyarah");
  await stopMic(p2.page);
  await until(p2.page, () => window.__gb().asking === "fetal_movement" && window.__gb().mode === "answer" && window.__sr.current?.running && !window.speechSynthesis.speaking);
  const ms2 = await p2.page.evaluate(() => { window.__say("बच्चा कम हिल रहा है"); return Date.now() - window.__ttsEnd; });
  const fm = await until(p2.page, () => window.__gb().record.fetal_movement === "reduced");
  ok("echo filter keeps 'bachcha kam hil raha hai' right after the fetal-movement question", ms2 < 800 && fm, JSON.stringify({ ms2, fm }));
  await p2.ctx.close();
  const p3 = await open("/visit?type=newborn&lang=mr", { timing: { ...FAST, pause: 60000 } });
  await tapMic(p3.page);
  await say(p3.page, "Rekhache baal, tisra divas, vajan 2800 gram, temperature 37, shwas chalis, doodh neet pitay, jhatke nahi, chhati aat odhat nahi, talve pivle nahi, bal halchal karta");
  await stopMic(p3.page);
  await until(p3.page, () => window.__gb().asking === "extra:birth_weight_g" && window.__sr.current?.running && !window.speechSynthesis.speaking, null, 10000);
  await say(p3.page, "सोडा");
  await until(p3.page, () => window.__spoken.some((x) => /जतन करा' म्हणा/.test(x.text)) && window.__sr.current?.running && !window.speechSynthesis.speaking, null, 10000);
  const ms4 = await p3.page.evaluate(() => { window.__say("जतन करा"); return Date.now() - window.__ttsEnd; });
  const save2 = await until(p3.page, () => window.__gb().pending === "save");
  ok("echo filter keeps 'jatan kara' right after the Marathi all-filled prompt", ms4 < 800 && save2, JSON.stringify({ ms4, save2, asking: (await gb(p3.page)).asking }));
  await p3.ctx.close();
});

await run("save words", async () => {
  const { ctx, page } = await open("/visit?type=anc&lang=hi");
  const cases = [["ओके", "yes"], ["ओके जी", "yes"], ["ठीक", "yes"], ["हाँ हाँ", "yes"], ["okay", "yes"], ["स्किप", "skip"], ["नेक्स्ट", "skip"], ["skip it", "skip"], ["स्टॉप", "stop"], ["डन", "stop"], ["बस हो गया", "stop"], ["वेट", "wait"], ["रीड बैक", "read"], ["कैंसल", "no"], ["रद्द करो", "no"], ["save the visit", "save"]];
  const got = await page.evaluate((c) => c.map(([t]) => String(window.__cmd(t))), cases);
  const bad = cases.map(([t, e], i) => [t, e, got[i]]).filter(([, e, g]) => e !== g);
  ok("save-step words: ओके / ठीक / हाँ हाँ are yes; स्किप, नेक्स्ट, स्टॉप, डन, वेट, रीड बैक, कैंसल / रद्द करो and English forms are understood", !bad.length, bad.map(([t, e, g]) => `${t}: want ${e} got ${g}`).join(" | "));
  await tapMic(page);
  await say(page, "Meena, battees hafte, BP 120 by 80, Hb gyarah");
  await say(page, "save karo");
  await until(page, () => window.__gb().pending === "save" && window.__sr.current?.running && !window.speechSynthesis.speaking);
  await say(page, "kela");
  const kept = await until(page, () => window.__gb().pending === "save" && window.__spoken.some((x) => /हाँ या नहीं बोलिए/.test(x.text)));
  await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking);
  const status = (await gb(page)).status;
  await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking);
  await say(page, "ओके");
  const savedOk = await until(page, () => window.__gb().saved && window.__gb().saved !== "queued");
  ok("an unclear reply to 'save?' keeps the question open and asks again; 'ओके' saves; the mic panel shows the save question", kept && savedOk && /save karein|save karun/i.test(status), JSON.stringify({ kept, savedOk, status }));
  await ctx.close();
});

await run("late onstart", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await page.evaluate(() => { window.__srStartDelay = 120; });
  await page.click("#mic");
  // the first-use tip pauses the mic at once; a late onstart must not leave it dead
  const alive = await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking && window.__spoken.length > 0, null, 5000);
  const s = alive && (await say(page, "Sunita ka baby, saat din ka"));
  ok("recogniser restart: a late onstart after a pause is ignored and the mic comes back after the phone speaks", alive && s && (await gb(page)).utter === 1, JSON.stringify({ alive, s }));
  await ctx.close();
});

await run("status shows question", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi", { width: 375, height: 812 });
  await tapMic(page);
  await say(page, "Sunita ka baby, saat din ka");
  await stopMic(page);
  await until(page, () => window.__gb().asking === "weight_g" && window.__gb().mode === "answer" && window.__sr.current?.running && !window.speechSynthesis.speaking);
  const st = await page.evaluate(() => ({ text: document.querySelector("#status").innerText, box: document.querySelector("#status").getBoundingClientRect().top < innerHeight }));
  const miss = await page.evaluate(() => document.querySelector("#ask .v-ask-q .faint")?.innerText || "");
  ok("mic panel shows the current question in Roman Hindi, what to say, and English under it", /Bachche ka wajan kitna hai\?/.test(st.text) && /chhodo/.test(st.text) && /What is the baby's weight\?/.test(st.text), JSON.stringify(st));
  ok("missing line reads '6 mein se N baaki (N of 6 still missing)'", /^6 mein se \d baaki \(\d of 6 still missing\)/.test(miss.trim()), miss);
  await ctx.close();
  const p2 = await open("/visit?type=newborn&lang=hi", { width: 360, height: 640 });
  const mic = await p2.page.evaluate(() => { const r = document.querySelector("#mic").getBoundingClientRect(); const row = document.querySelector(".v-pick").getBoundingClientRect(); return { wide: document.documentElement.scrollWidth, bottom: r.bottom, rowH: row.height, picts: document.querySelectorAll("[data-type] .pict").length, sel: getComputedStyle(document.querySelector('[data-type][aria-pressed="true"]')).backgroundColor }; });
  ok("360x640: the mic sits fully on the first screen above the bottom bar; pictograms; selected chip filled", mic.wide <= 360 && mic.bottom < 640 - 72 && mic.picts === 3 && !/rgba\(0, 0, 0, 0\)|transparent/.test(mic.sel), JSON.stringify(mic));
  await p2.ctx.close();
});

/* ---------- round 8 ---------- */
await run("confirm back", async () => {
  // "…, theek?" after a correction is a real question: nahi asks that field again, haan carries on
  const { ctx, page } = await open("/visit?type=newborn&lang=hi", { timing: { ...FAST, pause: 60000 } });
  await tapMic(page);
  await say(page, "Sunita ka baby, saat din ka, wajan 2800 gram, temperature 38");
  await say(page, "nahi nahi, 37");
  const back = await until(page, () => window.__gb().pending === "confirmBack" && window.__spoken.some((x) => /तापमान 37 डिग्री। ठीक\?/.test(x.text)));
  await sleep(1500);
  const held = !(await spoken(page)).some((t) => /साँसें गिनिए|दूध ठीक से/.test(t)); // no next question while it waits
  await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking);
  await say(page, "नहीं");
  const reask = await until(page, () => window.__gb().asking === "temp_c" && window.__gb().record.temp_c == null && window.__spoken.some((x) => /तापमान कितना है/.test(x.text)));
  await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking);
  await say(page, "37.5");
  const fixed = await until(page, () => window.__gb().record.temp_c === 37.5);
  ok("'theek?' after a correction waits for an answer; nahi clears and re-asks that field; the new value fills it", back && held && reask && fixed, JSON.stringify({ back, held, reask, fixed }));
  await ctx.close();
  const p2 = await open("/visit?type=newborn&lang=hi", { timing: { ...FAST, pause: 60000 } });
  await tapMic(p2.page);
  await say(p2.page, "Sunita ka baby, saat din ka, wajan 2800 gram, temperature 38");
  await say(p2.page, "nahi nahi, 37");
  await until(p2.page, () => window.__gb().pending === "confirmBack" && window.__sr.current?.running && !window.speechSynthesis.speaking);
  await say(p2.page, "हाँ");
  const goes = await until(p2.page, () => !window.__gb().pending && window.__gb().record.temp_c === 37 && window.__spoken.some((x) => /साँसें गिनिए/.test(x.text)), null, 6000);
  ok("haan to 'theek?' keeps the value and the questions carry on", goes);
  await p2.ctx.close();
});

await run("repeat and help", async () => {
  const { ctx, page } = await open("/visit?type=anc&lang=hi");
  await tapMic(page);
  await say(page, "Meena, battees hafte");
  await stopMic(page);
  await until(page, () => window.__gb().asking === "bp_sys" && window.__gb().mode === "answer" && window.__sr.current?.running && !window.speechSynthesis.speaking);
  const rec0 = JSON.stringify((await gb(page)).record);
  await say(page, "फिर से बोलो");
  const again = await until(page, () => window.__spoken.filter((x) => /बीपी कितना है/.test(x.text)).length === 2);
  await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking);
  await say(page, "मदद");
  const help = await until(page, () => window.__spoken.some((x) => /'छोड़ो', 'पता नहीं', 'रुको'/.test(x.text)));
  await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking);
  for (const w of ["kela", "kela", "kela"]) { await until(page, () => window.__sr.current?.running && !window.speechSynthesis.speaking); await say(page, w); await sleep(400); }
  await sleep(3200); // the answer mic now waits 2 s after her last words (Dec 12, ASHA judge)
  const s = await gb(page);
  // a bare word after "BP kitna hai?" becomes "BP heard, no numbers": the phone keeps asking for the BP
  ok("'phir se bolo' re-speaks the question and 'madad' lists what to say, changing nothing; replies that fill nothing keep the BP question open", again && help && /^(bp_sys|doubt:bp)/.test(s.asking || "") && JSON.stringify(s.record) === rec0, JSON.stringify({ again, help, asking: s.asking, heard: s.heard, mode: s.mode, pending: s.pending }));
  await say(page, "save karo");
  await until(page, () => window.__gb().pending === "save" && window.__spoken.some((x) => /सेव करूँ/.test(x.text)) && window.__sr.current?.running && !window.speechSynthesis.speaking);
  await sleep(300);
  const n0 = (await spoken(page)).filter((t) => /सेव करूँ/.test(t)).length;
  await say(page, "dobara bolo");
  const rep2 = await until(page, (n) => window.__spoken.filter((x) => /सेव करूँ/.test(x.text)).length > n && window.__gb().pending === "save", n0);
  ok("'dobara bolo' during the save question repeats it and keeps it open", rep2, JSON.stringify({ n0, now: (await spoken(page)).filter((x) => /सेव करूँ/.test(x)).length, g: await page.evaluate(() => ({ p: window.__gb().pending, utter: window.__gb().said.slice(-3), rec: !!window.__sr.current?.running })) }));
  await ctx.close();
});

await run("grouped checks", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  const checks = await page.evaluate(async () => { const R = await import("/js/rules.js"); return Array.isArray(R.ASK_CHECKS?.newborn) ? R.ASK_CHECKS.newborn.length : 0; });
  await tapMic(page);
  await say(page, "Sunita ka baby, saat din ka, wajan 2800 gram, temperature 37, saans chalis, doodh theek pee raha hai");
  await stopMic(page);
  await until(page, () => String(window.__gb().asking).startsWith("danger") && window.__sr.current?.running && !window.speechSynthesis.speaking);
  const keys = new Set();
  for (let i = 0; i < 8; i++) { const a = (await gb(page)).asking; if (!String(a).startsWith("danger")) break; keys.add(a); await answerChecks(page, "नहीं"); }
  const lethargy = (await gb(page)).record.symptoms?.lethargy === false;
  ok("danger signs asked with the built-in list (the rules' ASK_CHECKS are held back until they carry answer polarity); nahi marks them all absent", keys.size >= 1 && lethargy, JSON.stringify({ checks, asked: [...keys], lethargy }));
  await ctx.close();
});

await run("type row and android", async () => {
  for (const w of [360, 375]) {
    const { ctx, page } = await open("/visit?type=newborn&lang=hi", { width: w, height: 700 });
    const r = await page.evaluate(() => [...document.querySelectorAll("[data-type]")].map((b) => { const rc = b.getBoundingClientRect(); return { right: Math.round(rc.right), cut: b.scrollWidth > b.clientWidth + 1, text: b.innerText.replace(/\s+/g, " ") }; }));
    ok(`${w}px: the three visit types sit in one 3-column row, fully visible, with Roman and English labels`, r.length === 3 && r.every((x) => x.right <= w && !x.cut) && /Prasav ke baad/.test(r[2].text) && /After birth/.test(r[2].text) && new Set(r.map((x) => x.right)).size === 3, JSON.stringify(r));
    await ctx.close();
  }
  const ua = "Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";
  const { ctx, page } = await open("/visit?type=newborn&lang=hi", { userAgent: ua, width: 390 });
  const mode = await page.evaluate(() => ({ rec: window.__gb().recMode, line: document.querySelector("#mic-mode").textContent }));
  await tapMic(page);
  await say(page, "Sunita ka baby, saat din ka");
  const ended = await until(page, () => window.__gb().mode !== "visit");
  const nextQ = await until(page, () => window.__gb().asking === "weight_g" && window.__gb().mode === "answer" && window.__sr.current?.running);
  ok("Android Chrome: one answer per mic session (says so on screen); after each phrase the phone asks and reopens the mic", mode.rec === "single" && /one answer at a time/.test(mode.line) && ended && nextQ, JSON.stringify({ mode, ended, nextQ }));
  await ctx.close();
  const p2 = await open("/visit?type=newborn&lang=hi");
  ok("desktop Chrome keeps one continuous session", (await gb(p2.page)).recMode === "continuous");
  await p2.ctx.close();
});

/* 10. offline */
await run("offline", async () => {
  const { ctx, page } = await open("/visit?type=newborn&lang=hi");
  await ctx.setOffline(true);
  // speech recognition needs the network in Chrome: it fails with "network"
  await tapMic(page);
  await say(page, "Sunita ka baby, saat din ka, wajan ek kilo saat sau gram");
  await ready(page);
  await page.evaluate(() => window.__srError("network"));
  await sleep(400);
  let s = await gb(page);
  const netMsg = /No internet/.test(s.status) && s.utter === 1 && (await page.evaluate(() => document.querySelector("#type-box").open));
  await page.evaluate(() => (document.querySelector("#type-box").open = true));
  await page.fill("#typed", "pasli chal rahi hai");
  await page.click("#typed-go");
  await page.click("#save");
  const queued = await until(page, () => window.__gb().saved === "queued" && window.__gb().outbox === 1);
  const pill = await page.evaluate(() => !document.querySelector("#outbox").hidden && document.querySelector("#outbox").textContent);
  const said = (await spoken(page)).some((t) => /फ़ोन में सेव हो गई/.test(t));
  const shown = await page.evaluate(() => /Saved on this phone/.test(document.querySelector("#saved").innerText));
  await ctx.setOffline(false);
  await page.evaluate(() => dispatchEvent(new Event("online")));
  const sent = await until(page, () => window.__gb().outbox === 0, null, 10000);
  ok("offline: network error from the recogniser is explained and the visit stays", netMsg, s.status);
  ok("offline: save keeps the visit on the phone, says so, shows the waiting pill, sends when back online", queued && pill === "1 visit waiting to send" && said && shown && sent, JSON.stringify({ queued, pill, said, shown, sent }));
  await ctx.close();
});

/* 11. the nurse's board */
await run("board", async () => {
  await fetch(BASE + "/api/reset", { method: "POST" }).catch(() => {});
  const { ctx, page } = await open("/anm", { width: 1440, height: 900 });
  await page.waitForFunction(() => document.querySelectorAll("#stats .stat").length === 4);
  const st = await (await fetch(BASE + "/api/state?sid=" + SID)).json();
  // thinking (while a person's last visit is fetched), then the answer
  const p0 = page.evaluate(() => { const p = window.__ask("Meena ka BP kitna tha?"); window.__thinking = document.querySelector("#ask-out").innerText; return p; });
  await p0;
  const thinking = await page.evaluate(() => window.__thinking);
  await page.evaluate(() => window.__ask("Aaj kaun kaun refer hua?"));
  const hi = await lastSpoken(page);
  const openRefs = st.referrals.filter((r) => r.status === "open");
  ok("board: shows Thinking, and the Hindi referral answer gives each reason", /Thinking/.test(thinking) && openRefs.length > 0 && /[\u0900-\u097F]+.*,/.test(hi) && openRefs.every((r) => hi.includes(r.name)), hi);
  // one definition for the tile and the answer
  await page.evaluate(() => window.__ask("Who is at risk?"));
  const tile = await page.evaluate(() => { const s = document.querySelectorAll("#stats .stat")[1]; return { n: +s.querySelector("b").textContent, names: s.querySelector("small")?.textContent || "" }; });
  const ans = await page.evaluate(() => document.querySelector("#ask-out p").textContent);
  const m = ans.match(/^(\d+) to keep an eye on/);
  ok("board: the 'to watch' tile and 'Who is at risk?' agree and list every name", m && +m[1] === tile.n && tile.names.split(", ").every((nm) => ans.includes(nm)), `tile=${tile.n} [${tile.names}] answer=${ans}`);
  // a person's last values
  const withBp = st.people.find((p) => p.kind === "pregnant" && p.last);
  if (withBp) {
    await page.evaluate((n) => window.__ask(`${n} ka BP kitna tha?`), withBp.name);
    const a = await page.evaluate(() => document.querySelector("#ask-out p").textContent);
    ok("board: a named person's last BP", new RegExp(`^${withBp.name}`).test(a) && /BP \d+\/\d+|no BP at the last visit/.test(a), a);
  }
  // "X dekh liya" marks it seen; Undo re-opens it
  await page.click("h1"); // the nurse has interacted, so sound is allowed
  const r0 = openRefs[0];
  await page.evaluate((n) => window.__ask(`${n} dekh liya`), r0.name);
  const seen = (await (await fetch(BASE + "/api/state?sid=" + SID)).json()).referrals.find((r) => r.id === r0.id);
  ok("board: 'X dekh liya' marks the referral seen", seen?.status === "seen", seen?.status);
  await page.waitForSelector(`[data-open="${r0.id}"]`, { timeout: 5000 }).catch(() => {});
  await page.evaluate((id) => document.querySelector(`[data-open="${id}"]`)?.closest("details")?.setAttribute("open", ""), r0.id);
  const undo = await page.$(`[data-open="${r0.id}"]`);
  if (undo) { await undo.click(); await sleep(600); }
  const re = (await (await fetch(BASE + "/api/state?sid=" + SID)).json()).referrals.find((r) => r.id === r0.id);
  ok("board: Undo re-opens a referral seen by mistake", re?.status === "open", re?.status);
  // a new referral arriving live is said out loud
  await fetch(BASE + "/api/visits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sid: SID, type: "newborn", record: { type: "newborn", name: "Kavita", day: 4, weight_g: 1500 }, said: ["Kavita ka baby, wajan 1500"], lang: "hi", via: "typed" }) });
  const live = await until(page, () => window.__spoken.some((x) => /नया (तुरंत )?रेफरल: Kavita का बच्चा/.test(x.text)), null, 8000);
  ok("board: a new live referral is spoken after the nurse has tapped", live, await lastSpoken(page));
  ok("board: no console errors", !page.errors.length, page.errors.join(" | "));
  await ctx.close();
});

/* 12. the stamp never covers text */
await run("stamp layout", async () => {
  const bad = [];
  for (const w of [375, 480, 560, 700, 1024, 1440]) {
    for (const path of ["/visit?type=newborn&lang=en", "/"]) {
      const { ctx, page } = await open(path, { width: w, height: 900, timing: { ...FAST, step: 60 } });
      if (path.startsWith("/visit")) { await page.evaluate(() => (document.querySelector("#type-box").open = true)); await page.fill("#typed", "Sunita ka baby, saat din ka hai. Wajan ek kilo saat sau gram. Doodh kam pee raha hai, aur pasli chal rahi hai."); await page.click("#typed-go"); }
      const found = await page.waitForSelector(".alert .stamp", { timeout: 15000 }).then(() => true, () => false);
      await sleep(900);
      const hits = await page.evaluate(() => {
        const out = [];
        for (const st of document.querySelectorAll(".alert .stamp")) {
          const a = st.getBoundingClientRect();
          for (const el of st.closest(".alert").querySelectorAll("h3:not(.sr), li, p, .alert-do")) {
            for (const b of el.getClientRects ? [...el.getClientRects()] : []) {
              if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(el.tagName + ":" + el.textContent.slice(0, 30));
            }
          }
        }
        return out;
      });
      if (!found || hits.length) bad.push(`${path}@${w}: ${found ? hits.join("; ") : "no stamp"}`);
      await ctx.close();
    }
  }
  ok("REFER TODAY stamp overlaps no text at 375/480/560/700/1024/1440 (visit + home hero)", !bad.length, bad.join(" | "));
});

/* 13. contrast, computed in the page */
await run("contrast", async () => {
  const rows = [];
  for (const scheme of ["light", "dark"]) {
    const { ctx, page } = await open("/visit?type=newborn&lang=en", { width: 390, scheme, timing: { ...FAST, step: 60 } });
    await page.evaluate(() => (document.querySelector("#type-box").open = true));
    await page.fill("#typed", "Sunita ka baby, saat din ka hai. Wajan ek kilo saat sau gram. Doodh kam pee raha hai, aur pasli chal rahi hai.");
    await page.click("#typed-go");
    await page.waitForSelector(".tile.danger");
    const r = await page.evaluate(() => {
      const rgb = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number);
      const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const cr = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return +((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)).toFixed(2); };
      const bg = (el) => { while (el) { const c = getComputedStyle(el).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; el = el.parentElement; } return "rgb(255,255,255)"; };
      const pair = (sel) => { const el = document.querySelector(sel); return el ? cr(getComputedStyle(el).color, bg(el)) : null; };
      return { alertText: pair(".alert.refer li"), alertDo: pair(".alert-do"), alertSrc: pair(".alert.refer .why summary"), tileDangerValue: pair(".tile.danger b"), tileDangerLabel: pair(".tile.danger small span"), micStatus: pair("#status"), symYes: pair(".sym.yes"), tileValue: pair(".tile.filled:not(.danger) b"), micBg: getComputedStyle(document.querySelector(".v-mic")).backgroundColor, micVsPage: cr(getComputedStyle(document.querySelector(".v-mic")).backgroundColor, getComputedStyle(document.body).backgroundColor), micBtnVsPage: cr(getComputedStyle(document.querySelector("#mic")).backgroundColor, getComputedStyle(document.body).backgroundColor), capText: cr(getComputedStyle(document.querySelector("#status")).color, getComputedStyle(document.querySelector(".v-mic")).backgroundColor) };
    });
    rows.push({ scheme, ...r });
    await ctx.close();
  }
  console.table(rows);
  const light = rows[0], dark = rows[1];
  // the voice capsule is dark on a light page; in dark mode it is a raised surface with a 1px border, so there the
  // mic button must stand apart from the page (>= 3:1) and the capsule's text from the capsule (>= 7:1)
  ok("contrast: dark alert >= 7:1, danger tile values >= 4.5:1 in both, voice capsule stands apart from the page (light) and its mic and text read clearly (both)",
    dark.alertText >= 7 && dark.alertDo >= 7 && light.alertText >= 4.5 && light.tileDangerValue >= 4.5 && dark.tileDangerValue >= 4.5 && light.symYes >= 4.5 && dark.symYes >= 4.5 && light.micVsPage >= 7 && light.capText >= 7 && dark.micBtnVsPage >= 3 && dark.capText >= 7,
    JSON.stringify(rows));
});

/* 14. screenshots */
if (SHOTS) {
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const [w, h, scheme] of [[1440, 900, "light"], [390, 844, "light"], [390, 844, "dark"], [375, 812, "light"]]) {
    for (const path of ["/visit?example=1", "/anm"]) {
      const { ctx, page } = await open(path, { width: w, height: h, scheme, timing: null });
      if (path.startsWith("/visit")) { await page.waitForFunction(() => window.__gb().utter >= 3, null, { timeout: 15000 }).catch(() => {}); await sleep(1500); }
      else await sleep(1200);
      const name = `${path.startsWith("/visit") ? "visit" : "anm"}-${w}-${scheme}.png`;
      await page.screenshot({ path: `${SHOTS}/${name}`, fullPage: true });
      await ctx.close();
    }
  }
  const st = await (await fetch(BASE + "/api/state?sid=" + SID)).json();
  const rid = st.referrals[0]?.id;
  for (const [w, h] of [[1440, 900], [375, 812]]) {
    for (const [path, name] of [[`/slip/${rid}`, "slip"], ["/slip/doesnotexist", "slip-missing"], ["/", "home"]]) {
      const { ctx, page } = await open(path, { width: w, height: h, timing: null });
      await sleep(name === "home" ? 8000 : 1500);
      await page.screenshot({ path: `${SHOTS}/${name}-${w}-light.png`, fullPage: name !== "home" });
      await ctx.close();
    }
  }
  console.log("screenshots in", SHOTS);
}

await browser.close();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
