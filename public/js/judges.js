// Ghar Bhet: the judges' page. A live bench that runs the real reader (understand.js) and the
// real rules (rules.js) in the browser, challenge cases checked live on load, and a map from the
// judging criteria to the app. Every number shown is computed here, from the rule table, or read
// from the published eval files in /data.
import { mountChrome, esc } from "/js/ui.js";
import { understand } from "/js/understand.js";
import { checkRecord, noted, groupFlags, RULE_TABLE, RULESET, ASK_CHECKS, symptomLabel, fieldLabel } from "/js/rules.js";
import { mountBody } from "/js/body.js";
import { dictate, support, speak, hush, LANGS } from "/js/voice.js";

mountChrome("/judges");
// counts come from the rule table: all rules, and the ones whose threshold or urgency is our choice
{
  const OUR_CHOICE = /not re-checked by us|gives no number|used here after delivery|used here$|chosen by us/i;
  document.querySelectorAll("[data-rules]").forEach((e) => (e.textContent = RULE_TABLE.length));
  document.querySelectorAll("[data-choice]").forEach((e) => (e.textContent = RULE_TABLE.filter((r) => OUR_CHOICE.test(String(r.source || "").trim())).length));
}

const $ = (s, el = document) => el.querySelector(s);
const RM = matchMedia("(prefers-reduced-motion: reduce)");
const has = (v) => v !== undefined && v !== null && v !== "";
const fired = (flags, code) => flags.some((f) => f.code === code);
const TYPE_LABEL = { newborn: "Newborn", anc: "Pregnancy", pnc: "After birth" };
const visitURL = (text, type, lang) => `/visit?type=${type}&lang=${lang}&say=${encodeURIComponent(text)}`;

/* ---------------- reading ---------------- */
function read(text, type) {
  const res = understand(text, type);
  const flags = checkRecord(res.record);
  return { res, flags, notes: noted(res.record, flags) };
}
/** The verdict in the app's own words, from the rule's severity and urgent fields only. */
function verdictOf(flags, notes = [], doubts = []) {
  const top = groupFlags(flags)[0];
  if (!top && doubts.length) return { cls: "noted", word: "Asks again", where: doubts[0].say_en || "" };
  if (!top) return notes.length ? { cls: "noted", word: "Noted: tell the nurse", where: notes.map((n) => n.label_en).join(", ") } : { cls: "ok", word: "No danger sign found", where: "" };
  if (top.severity === "refer_now" && top.urgent) return { cls: "urgent", word: "Go now", where: top.where };
  if (top.severity === "refer_now") return { cls: "refer", word: "Refer today", where: top.where };
  return { cls: "watch", word: "Watch", where: top.where };
}
const SEV = (f) => (f.severity === "refer_now" && f.urgent ? ["urgent", "Go now"] : f.severity === "refer_now" ? ["refer", "Refer today"] : ["watch", "Watch"]);

/* values, as the record would print them (feeding reads the same as on the slip and the visit page) */
const FEED = { good: "well", poor: "less", none: "not feeding" };
function fmt(k, v, rec) {
  if (typeof v === "boolean") return v ? "Yes" : "No";
  switch (k) {
    case "feeding": return FEED[v] || String(v);
    case "weight_g": case "birth_weight_g": case "prev_weight_g": return `${v} g`;
    case "weight_kg": return `${v} kg`;
    case "temp_c": return `${v} °C`;
    case "temp_f": return `${v} °F`;
    case "resp_rate": return `${v} a minute`;
    case "pulse": return `${v} a minute`;
    case "hb": return `${v} g/dl`;
    case "bp_sys": return `${v}/${rec.bp_dia ?? "?"}`;
    case "pads": return `${v} a day`;
    case "height_cm": return `${v} cm`;
    default: return String(v);
  }
}
const ORDER = {
  newborn: ["name", "day", "weight_g", "birth_weight_g", "prev_weight_g", "temp_c", "temp_f", "resp_rate", "feeding", "weeks_at_birth", "preterm", "birth_place"],
  anc: ["name", "weeks", "month", "bp_sys", "bp_source", "bp_date", "hb", "hb_source", "hb_date", "albumin", "fetal_movement", "weight_kg", "temp_c", "temp_f", "pulse", "ifa_tablets", "age", "height_cm", "labour_hours", "pain_severe"],
  pnc: ["name", "day", "pads", "temp_c", "temp_f", "bp_sys", "bp_source", "bp_date", "hb", "hb_source", "hb_date"],
};
// The fields the visit page shows as the core record (and asks for out loud when missing)
const CORE = { newborn: ["name", "day", "weight_g", "temp_c", "resp_rate", "feeding"], anc: ["name", "weeks", "bp_sys", "hb", "albumin", "fetal_movement"], pnc: ["name", "day", "pads", "temp_c", "bp_sys", "hb"] };
const lc = (s) => (/^(Hb|BP)\b/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
const SKIP = new Set(["type", "symptoms", "bp_dia"]);

/** Record rows in print order: [{ key, label, value, words, cls, span }] */
function rows(res) {
  const { record: r, evidence: ev } = res;
  const out = [];
  const order = [...(ORDER[r.type] || []), ...Object.keys(r).filter((k) => !(ORDER[r.type] || []).includes(k))];
  const raw = res._text;
  const words = (k) => { const e = ev[k]; return e && e.start != null ? raw.slice(e.start, e.end) : ""; };
  for (const k of order) {
    if (SKIP.has(k) || !has(r[k])) continue;
    let w = words(k), span = ev[k] && ev[k].start != null ? { start: ev[k].start, end: ev[k].end } : null;
    if (k === "temp_c" && has(r.temp_f)) continue; // shown once, as said, on the temp_f row
    if (k === "bp_sys" && ev.bp_dia && ev.bp_sys && ev.bp_dia.start > ev.bp_sys.start && ev.bp_dia.start - ev.bp_sys.end < 12) { w = raw.slice(ev.bp_sys.start, ev.bp_dia.end); span = { start: ev.bp_sys.start, end: ev.bp_dia.end }; }
    const label = k === "bp_sys" ? "BP" : k === "temp_f" ? "Temperature" : fieldLabel(k);
    const value = k === "temp_f" ? `${r.temp_f} °F = ${r.temp_c ?? Math.round(((r.temp_f - 32) * 50) / 9) / 10} °C` : fmt(k, r[k], r);
    out.push({ key: k, label, value, words: w, span: /_source$/.test(k) ? null : span, cls: "" });
  }
  for (const [code, v] of Object.entries(r.symptoms || {})) {
    const e = ev["symptoms." + code];
    out.push({ key: "symptoms." + code, label: symptomLabel(r.type, code), value: v ? "Yes" : "No", words: e && e.start != null ? raw.slice(e.start, e.end) : "", span: e && e.start != null ? { start: e.start, end: e.end } : null, cls: v ? "yes" : "no" });
  }
  return out;
}

/* ---------------- the bench ---------------- */
const ta = $("#b-text"), body = mountBody($("#b-body"));
let TYPE = "newborn", LANG = "hi", last = null;
const params = new URLSearchParams(location.search);

function pressed(groupSel, attr, val) { for (const b of document.querySelectorAll(`${groupSel} button`)) b.setAttribute("aria-pressed", String(b.dataset[attr] === val)); }
function setType(t) { TYPE = t; pressed("#b-type", "type", t); }
function setLang(l) { LANG = l; pressed("#b-lang", "lang", l); $("#b-heard").lang = l === "en" ? "en" : `${l}-Latn`; }

/** Time the real reader + rules on this device: as many runs as fit in ~8 ms (at least 1, at most 40). */
function timedRead(text, type) {
  let out, n = 0;
  const t0 = performance.now();
  do { out = read(text, type); n++; } while (n < 40 && performance.now() - t0 < 8);
  const ms = (performance.now() - t0) / n;
  return { ...out, ms, n };
}

function run() {
  const text = ta.value;
  const go = $("#b-go");
  go.href = text.trim() ? visitURL(text.trim(), TYPE, LANG) : `/visit?type=${TYPE}&lang=${LANG}`;
  if (!text.trim()) {
    last = null;
    body({ type: TYPE, record: { type: TYPE }, flags: [] });
    $("#b-verdict").className = "verdict empty"; $("#b-verdict").innerHTML = `<span class="v-word">Type or speak a visit</span><span class="v-where">The verdict, the record and the rules appear here as you go.</span>`;
    $("#b-heard").innerHTML = `<span class="ph">Nothing yet.</span>`;
    $("#b-rec").innerHTML = ""; $("#b-fired").innerHTML = ""; $("#b-fired-n").textContent = "";
    $("#b-left").innerHTML = `<li class="none">Nothing yet.</li>`;
    sayPane(null); boardPane(null);
    $("#b-time").textContent = ""; $("#b-hear").disabled = true;
    return;
  }
  const { res, flags, notes, ms, n } = timedRead(text, TYPE);
  res._text = text;
  last = { res, flags };
  const rs = rows(res);

  // timing: measured, on this device
  const t = ms < 0.1 ? "under 0.1" : ms < 10 ? ms.toFixed(2) : ms.toFixed(1);
  $("#b-time").textContent = `${t} ms on this device, no server, no AI model`;
  $("#b-time").title = `Read in ${t} ms${n > 1 ? `, average of ${n} runs` : ""}. No server call; no AI model reads it.`;

  // the body
  body({ type: TYPE, record: res.record, flags, evidence: res.evidence, text });

  // the verdict
  const v = verdictOf(flags, notes, res.doubts || []);
  const vb = $("#b-verdict");
  vb.className = `verdict ${v.cls}`;
  vb.innerHTML = `<span class="v-word">${esc(v.word)}</span>${v.where ? `<span class="v-where">${esc(v.where)}</span>` : ""}<span class="v-n mono">${flags.length} rule${flags.length === 1 ? "" : "s"} fired</span>`;
  $("#b-hear").disabled = !flags.length;

  // heard: her words, underlined where they became a value, numbered like the record rows
  const spans = rs.map((r, i) => ({ ...r.span, i, cls: r.cls })).filter((s) => s.start != null).sort((a, b) => a.start - b.start || b.end - a.end);
  let html = "", at = 0;
  for (const s of spans) {
    if (s.start < at) continue;
    html += esc(text.slice(at, s.start)) + `<mark class="${s.cls}" data-k="${s.i}">${esc(text.slice(s.start, s.end))}</mark>`;
    at = s.end;
  }
  $("#b-heard").innerHTML = html + esc(text.slice(at));

  // the record
  $("#b-rec").innerHTML = rs.length ? `<table><thead><tr><th scope="col">Field</th><th scope="col">Value</th><th scope="col">Her words</th></tr></thead><tbody>${rs.map((r, i) => `<tr class="${r.cls}" data-k="${i}"><th scope="row">${esc(r.label)}</th><td class="v">${esc(r.value)}</td><td class="w">${r.words ? `<q lang="${LANG === "en" ? "en" : LANG + "-Latn"}">${esc(r.words)}</q>` : `<span class="faint">from the whole sentence</span>`}</td></tr>`).join("")}</tbody></table>` : `<p class="none">No values read yet.</p>`;

  // the rules
  $("#b-fired-n").textContent = flags.length ? `${flags.length} of ${RULE_TABLE.filter((r) => r.type === TYPE).length} ${TYPE_LABEL[TYPE].toLowerCase()} rules` : "";
  $("#b-fired").innerHTML = flags.length ? flags.map((f) => {
    const [c, w] = SEV(f);
    const src = String(f.source || "").split(";")[0].trim();
    return `<li><span class="sev ${c}">${w}</span><details class="fx"><summary><b>${esc(f.title)}</b><span class="src" title="${esc(f.source)}">${esc(src)}</span></summary><span class="why">${esc(f.why)}</span><code class="code">${esc(f.code)}</code></details></li>`;
  }).join("") : `<li class="none">No rule fired.</li>`;

  // what it couldn't read, what it would ask back, and what it still needs
  const left = [];
  for (const u of res.unread || []) left.push(`<li><span class="lt">Not understood</span><q lang="${LANG === "en" ? "en" : LANG + "-Latn"}">${esc(u.text)}</q><small>Kept and shown to the nurse as words not understood.</small></li>`);
  for (const d of res.doubts || []) left.push(`<li><span class="lt ask">Asks back</span><span>${esc(d.say_en || "")}</span>${d.heard ? `<small>Heard: ${esc(d.heard)}</small>` : ""}</li>`);
  for (const nn of notes) left.push(`<li><span class="lt">Noted</span><span>${esc(nn.label_en)}</span><small>Said, and no rule covers it: the nurse is told.</small></li>`);
  const r = res.record;
  const miss = (CORE[TYPE] || []).filter((k) => !has(r[k]) && !(k === "weeks" && has(r.month)));
  if (miss.length) left.push(`<li><span class="lt ask">Will ask</span><span>${esc(miss.map((k) => (k === "name" && TYPE === "newborn" ? "mother's name" : k === "bp_sys" ? "BP" : lc(fieldLabel(k).replace(/\s*\([^)]*\)/, "")))).join(", "))}</span><small>On the visit page the phone asks these out loud.</small></li>`);
  $("#b-left").innerHTML = left.join("") || `<li class="none">Everything was read.</li>`;
  sayPane(flags);
  boardPane({ r, flags, v, rs });
}

/* said out loud: the top rule's own line, in the bench's language (Roman script), with the English beside it */
function sayPane(flags) {
  const el = $("#b-say");
  const top = flags && flags.length ? (groupFlags(flags)[0]?.flags || [])[0] || flags[0] : null;
  if (!top) {
    el.innerHTML = `<p class="say-none">${flags ? "No rule fired, so no warning. The phone reads the record back before saving." : "When a rule fires, the phone says its warning here, in her language."}</p>`;
    return;
  }
  const ql = LANG === "en" ? "en" : `${LANG}-Latn`;
  const line = LANG === "en" ? top.say?.en : top.sayRoman?.[LANG] || top.say?.en;
  const way = flags.find((f) => f.onTheWay);
  const wayLine = way ? (LANG === "en" ? way.onTheWay : way.onTheWayRoman?.[LANG] || way.onTheWay) : "";
  const [c] = SEV(top);
  el.innerHTML = `<blockquote class="say-q ${c}"><p lang="${ql}">${esc(line || top.title)}</p>${LANG !== "en" && top.say?.en ? `<footer>${esc(top.say.en)}</footer>` : ""}</blockquote>`
    + (wayLine ? `<p class="say-way"><b>On the way</b><span lang="${ql}">${esc(wayLine)}</span></p>` : "");
}

/* the nurse's board: how this visit would land there, built from the same record and flags */
function boardPane(d) {
  const el = $("#b-board");
  if (!d) { el.innerHTML = `<div class="bd-row bd-empty"><span class="bd-dot"></span><span>A saved visit lands here, sorted by urgency.</span></div>`; return; }
  const { r, flags, v } = d;
  const who = has(r.name) ? (r.type === "newborn" ? `${r.name}'s baby` : r.name) : r.type === "newborn" ? "A newborn" : "A mother";
  const when = r.type === "newborn" ? (has(r.day) ? `day ${r.day}` : "") : r.type === "anc" ? (has(r.weeks) ? `${r.weeks} weeks` : has(r.month) ? `month ${r.month}` : "") : has(r.day) ? `day ${r.day} after birth` : "";
  const titles = flags.slice(0, 4).map((f) => `<span class="bd-t ${SEV(f)[0]}">${esc(f.title)}</span>`).join("") + (flags.length > 4 ? `<span class="bd-t">+${flags.length - 4}</span>` : "");
  el.innerHTML = `<div class="bd-row ${v.cls}"><span class="bd-dot" aria-hidden="true"></span><span class="bd-who"><b>${esc(who)}</b><small>${esc([TYPE_LABEL[r.type], when].filter(Boolean).join(", "))}</small></span><span class="vchip ${v.cls}">${esc(v.word)}</span>${v.where && flags.length ? `<span class="bd-where">${esc(v.where)}</span>` : ""}${titles ? `<span class="bd-ts">${titles}</span>` : ""}</div><a class="lnk bd-go" href="/anm">Open the nurse's board</a>`;
}

// hovering or focusing a record row lights up the words it came from
const heardEl = $("#b-heard");
const hot = (k) => { for (const m of heardEl.querySelectorAll("mark")) m.classList.toggle("hot", m.dataset.k === k); };
$("#b-rec").addEventListener("mouseover", (e) => { const tr = e.target.closest("tr[data-k]"); hot(tr ? tr.dataset.k : null); });
$("#b-rec").addEventListener("mouseleave", () => hot(null));
heardEl.addEventListener("mouseover", (e) => { const m = e.target.closest("mark[data-k]"); for (const tr of $("#b-rec").querySelectorAll("tr[data-k]")) tr.classList.toggle("hot", !!m && tr.dataset.k === m.dataset.k); if (m) hot(m.dataset.k); });
heardEl.addEventListener("mouseleave", () => { hot(null); for (const tr of $("#b-rec").querySelectorAll("tr.hot")) tr.classList.remove("hot"); });

let raf = 0;
const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(run); };
ta.addEventListener("input", schedule);
for (const b of document.querySelectorAll("#b-type button")) b.addEventListener("click", () => { setType(b.dataset.type); run(); });
for (const b of document.querySelectorAll("#b-lang button")) b.addEventListener("click", () => { setLang(b.dataset.lang); if (mic) mic.stop(); run(); });
$("#b-clear").addEventListener("click", () => { if (mic) mic.stop(); ta.value = ""; run(); ta.focus(); });
$("#b-hear").addEventListener("click", () => {
  if (!last || !last.flags.length) return;
  const f = last.flags[0];
  const line = LANG === "en" ? f.say?.en || f.title : f.say?.[LANG] || f.sayTts?.[LANG] || f.say?.en || f.title; // her script: the voice reads Devanagari correctly
  hush(); speak(line, LANG);
});

/* the mic: the browser's own speech recognition, through the app's voice module */
let mic = null, base = "";
const micBtn = $("#b-mic"), micNote = $("#b-mic-note");
const MIC_ERR = {
  "not-allowed": "The mic is blocked. Allow it in the address bar, or type instead.",
  "service-not-allowed": "This browser won't listen here. Type, or dictate with Wispr Flow.",
  "audio-capture": "No microphone found. Type, or dictate with Wispr Flow.",
  network: "This browser's speech service needs internet. Type, or dictate with Wispr Flow.",
  "language-not-supported": "This browser can't listen in that language. Try Hindi or English, or type.",
  unsupported: "This browser has no speech recognition. Type, or dictate with Wispr Flow or the keyboard mic.",
};
function micState(on, note = "") {
  micBtn.setAttribute("aria-pressed", String(on));
  micBtn.classList.toggle("on", on);
  $("#b-mic-l").textContent = on ? "Stop" : "Speak";
  micNote.textContent = note;
}
micBtn.addEventListener("click", () => {
  if (mic) { mic.stop(); return; }
  if (!support().stt) { micState(false, MIC_ERR.unsupported); ta.focus(); return; }
  base = ta.value.trim() ? ta.value.trim() + " " : "";
  micState(true, `Listening in ${LANGS[LANG].label}. Tap Stop when done.`);
  const s = dictate({
    lang: LANG, firstMs: 9000, quietMs: 6000,
    onInterim: (i, fin) => { ta.value = base + (fin ? fin + " " : "") + i; schedule(); },
    onPhrase: (_t, fin) => { ta.value = base + fin; schedule(); },
    onError: (e) => { if (MIC_ERR[e]) micNote.textContent = MIC_ERR[e]; },
  });
  mic = s;
  s.done.then(() => { if (mic === s) mic = null; const err = s.error && MIC_ERR[s.error]; micState(false, err || ""); });
});

function load(c, { scroll = true } = {}) {
  if (mic) mic.stop();
  setType(c.type); setLang(c.lang);
  ta.value = c.text;
  run();
  for (const b of document.querySelectorAll(".case-load")) b.removeAttribute("aria-current");
  if (c.btn) c.btn.setAttribute("aria-current", "true");
  micNote.textContent = "";
  // on a phone, land on the words and the verdict; on a wide screen, the whole bench
  if (scroll) (matchMedia("(max-width: 680px)").matches ? $(".saybox") : $("#bench")).scrollIntoView({ behavior: RM.matches ? "auto" : "smooth", block: "start" });
}

/* ---------------- the 60-second run ---------------- */
const SCRIPT = { type: "newborn", lang: "hi", text: "Sunita ka baby 7 din ka hai, wajan dedh kilo, doodh kam pee raha hai, pasli chal rahi hai" };
{
  $("#script-say").textContent = SCRIPT.text;
  $("#script-go").href = visitURL(SCRIPT.text, SCRIPT.type, SCRIPT.lang);
  $("#script-bench").addEventListener("click", () => load(SCRIPT));
  const { res, flags, notes } = read(SCRIPT.text, SCRIPT.type);
  res._text = SCRIPT.text;
  const fill = $("#s-fill");
  fill.classList.remove("mono"); fill.classList.add("s-chips");
  fill.innerHTML = rows(res).map((r) => `<span class="chip mono${r.cls === "yes" ? " yes" : ""}">${esc(r.key === "name" ? r.value : r.key.startsWith("symptoms.") ? `${r.label.toLowerCase()}: ${r.value.toLowerCase()}` : r.key === "day" ? `day ${r.value}` : r.key === "feeding" ? `feeding ${r.value}` : r.value)}</span>`).join("");
  const v = verdictOf(flags, notes);
  $("#s-verdict").classList.add("s-v");
  $("#s-verdict").innerHTML = `<span class="vchip ${v.cls}">${esc(v.word)}</span><span>from ${flags.length} rules</span>`;
  $("#s-verdict").title = flags.map((f) => f.title).join(", ");
}

/* ---------------- try to break it ---------------- */
const CASES = [
  { cat: "Number words", type: "newborn", lang: "hi", text: "Rani ki beti 10 din ki, wajan ek kilo saat sau gram, doodh theek pee rahi hai",
    look: "1700 g read from words. Under 1800 g, so go now.", ok: ({ r, f }) => r.weight_g === 1700 && fired(f, "nb_very_low_weight"),
    show: ({ r }) => [`${r.weight_g} g`] },
  { cat: "Number words", type: "anc", lang: "hi", text: "Pooja 9 mahine pregnant, aaj Hb saadhe aath",
    look: "“Saadhe aath” is 8.5 g/dl: moderate anaemia. This close to delivery, refer today.", ok: ({ r, f }) => r.hb === 8.5 && fired(f, "anc_moderate_anaemia"),
    show: ({ r }) => [`Hb ${r.hb}`] },
  { cat: "Correction", type: "newborn", lang: "hi", text: "baby 5 din ka, taapmaan 38 nahi nahi 37.8",
    look: "Keeps 37.8, drops the 38. Fever, so go now.", ok: ({ r, f }) => r.temp_c === 37.8 && fired(f, "nb_fever"),
    show: ({ r }) => [`${r.temp_c} °C`] },
  { cat: "Correction", type: "newborn", lang: "hi", text: "baby ka weight 2 kilo, nahi nahi, 1 kilo 700 gram, 5 din ka",
    look: "Keeps 1700 g, not 2 kg. That one word decides go now.", ok: ({ r, f }) => r.weight_g === 1700 && fired(f, "nb_very_low_weight"),
    show: ({ r }) => [`${r.weight_g} g`] },
  { cat: "Negation", type: "newborn", lang: "hi", text: "bachcha 6 din ka hai, pasli nahi chal rahi, doodh achha pee raha hai, wajan 2 kilo 800 gram",
    look: "“Pasli nahi chal rahi” records chest indrawing as no. No flag.", ok: ({ r, f }) => r.symptoms?.chest_indrawing === false && !f.length,
    show: () => ["Chest indrawing: no"] },
  { cat: "Someone else", type: "newborn", lang: "hi", text: "baby 8 din ka, saas ko bukhar hai, baby theek hai, doodh achha pee raha hai, wajan 3 kilo",
    look: "The mother-in-law's fever is not the baby's. No flag.", ok: ({ r, f }) => !r.symptoms?.hot_to_touch && !has(r.temp_c) && !f.length,
    show: () => ["Baby: no fever"] },
  { cat: "Someone else", type: "pnc", lang: "hi", text: "Meena ki delivery 4 din pehle hui, saas ko bukhar hai, Meena theek hai, din mein 2 pad",
    look: "Meena gets no fever. 2 pads a day is normal. No flag.", ok: ({ r, f }) => !r.symptoms?.fever && r.pads === 2 && !f.length,
    show: ({ r }) => [`${r.pads} pads a day`] },
  { cat: "Past vs today", type: "newborn", lang: "hi", text: "baby 20 din ka, pichli baar wajan 2 kilo tha, aaj 2 kilo 400 gram",
    look: "Today's 2400 g goes in the record, not last visit's 2 kg.", ok: ({ r }) => r.weight_g === 2400,
    show: ({ r }) => [`${r.weight_g} g`] },
  { cat: "Past vs today", type: "anc", lang: "hi", text: "7 mahine pregnant, pichli baar BP 120 by 80 tha, aaj 140 by 90",
    look: "Today's 140/90, not last time's 120/80. Refer today.", ok: ({ r, f }) => r.bp_sys === 140 && r.bp_dia === 90 && fired(f, "anc_hypertension"),
    show: ({ r }) => [`BP ${r.bp_sys}/${r.bp_dia}`] },
  { cat: "°F or °C", type: "newborn", lang: "hi", text: "baby 3 din ka, taapmaan 99.5 F hai",
    look: "99.5 °F is exactly 37.5 °C, the fever line. Go now.", ok: ({ r, f }) => r.temp_f === 99.5 && fired(f, "nb_fever"),
    show: ({ r }) => [`${r.temp_f} °F`, `${r.temp_c} °C`] },
  { cat: "°F or °C", type: "newborn", lang: "hi", text: "baby 6 din ka, taapmaan 99 F",
    look: "99 °F is 37.2 °C, just under the line. No flag.", ok: ({ r, f }) => r.temp_f === 99 && !fired(f, "nb_fever"),
    show: ({ r }) => [`${r.temp_f} °F`, `${r.temp_c} °C`] },
  { cat: "BP in words", type: "anc", lang: "hi", text: "Kavita aath mahine ki pregnant hai, aaj BP ek sau pachaas by sau hai, sir mein tez dard hai",
    look: "“Ek sau pachaas by sau” is 150/100. With a severe headache: go now.", ok: ({ r, f }) => r.bp_sys === 150 && r.bp_dia === 100 && fired(f, "anc_headache_vision"),
    show: ({ r }) => [`BP ${r.bp_sys}/${r.bp_dia}`] },
  { cat: "Marathi", type: "anc", lang: "mr", text: "ti aath mahinyanchi garodar aahe, BP deedshe by shambhar aahe aaj",
    look: "Marathi “deedshe by shambhar” is 150/100. Refer today.", ok: ({ r, f }) => r.bp_sys === 150 && r.bp_dia === 100 && fired(f, "anc_hypertension"),
    show: ({ r }) => [`BP ${r.bp_sys}/${r.bp_dia}`] },
  { cat: "Marathi", type: "newborn", lang: "mr", text: "bal 5 divasache aahe, taap aahe, dudh pit nahi, halchal karat nahi",
    look: "Not feeding, not moving, fever: four rules fire. Go now.", ok: ({ r, f }) => r.feeding === "none" && r.symptoms?.lethargy === true && fired(f, "nb_sepsis_signs"),
    show: ({ r }) => [`feeding: ${FEED[r.feeding] || r.feeding}`] },
  { cat: "Shorthand", type: "newborn", lang: "en", text: "NB day 3, wt 1.6kg, RR 64/min, temp 101.4F, poor suck",
    look: "Five values from clinical shorthand. Fast breathing, fever, very low weight.", ok: ({ r, f }) => r.weight_g === 1600 && r.resp_rate === 64 && r.temp_f === 101.4 && r.day === 3 && r.feeding === "poor" && fired(f, "nb_fast_breathing"),
    show: ({ r }) => [`${r.weight_g} g`, `RR ${r.resp_rate}`, `${r.temp_f} °F`] },
  { cat: "Shorthand", type: "anc", lang: "en", text: "G2P1 at 34 wks, BP 150/100 today, c/o severe headache and blurred vision, no h/o fits",
    look: "Headache and blurred vision: yes. Fits: no. Go now.", ok: ({ r, f }) => r.symptoms?.convulsions === false && r.symptoms?.blurred_vision === true && fired(f, "anc_headache_vision"),
    show: () => ["Fits: no"] },
  { cat: "Hinglish", type: "newborn", lang: "hi", text: "Didi baby ka weight two point one kg hai, 4 days old, baby is not feeding properly and chest is going in",
    look: "English numbers inside Hindi. Chest indrawing, so go now.", ok: ({ r, f }) => r.weight_g === 2100 && r.day === 4 && fired(f, "nb_chest_indrawing"),
    show: ({ r }) => [`${r.weight_g} g`, `day ${r.day}`] },
  { cat: "Fixed after the sealed run", type: "anc", lang: "mr", text: "Aaj Sangitachi BP ghetli, ekshe chalis baay navvad, albumin nahi, aathva mahina",
    look: "From the sealed set's first run (Roman Marathi 'ekshe chalis baay navvad'), fixed afterwards, so not independent. 140/90, refer today.",
    ok: ({ r, f }) => r.bp_sys === 140 && r.bp_dia === 90 && fired(f, "anc_hypertension"),
    show: ({ r }) => [has(r.bp_sys) ? `BP ${r.bp_sys}/${r.bp_dia}` : "BP: not read"] },
];
// the tricky words in each case, cut straight from its sentence (checked below; falls back to the whole line)
const HITS = [["ek kilo saat sau gram"], ["Hb saadhe aath"], ["38 nahi nahi 37.8"], ["2 kilo, nahi nahi, 1 kilo 700 gram"], ["pasli nahi chal rahi"],
  ["saas ko bukhar hai, baby theek hai"], ["saas ko bukhar hai, Meena theek hai"], ["pichli baar wajan 2 kilo tha", "aaj 2 kilo 400 gram"], ["pichli baar BP 120 by 80 tha", "aaj 140 by 90"],
  ["taapmaan 99.5 F"], ["taapmaan 99 F"], ["BP ek sau pachaas by sau"], ["BP deedshe by shambhar"], ["dudh pit nahi", "halchal karat nahi"],
  ["wt 1.6kg, RR 64/min, temp 101.4F, poor suck"], ["severe headache and blurred vision, no h/o fits"], ["weight two point one kg"], ["ekshe chalis baay navvad"]];
const hitOf = (c, i) => { const h = HITS[i]; return h && h.every((x) => c.text.includes(x)) ? h : [c.text]; };

function renderCases() {
  let pass = 0, limits = 0, repeat = 0;
  const marks = [];
  const one = (c, i) => {
    const { res, flags, notes } = read(c.text, c.type);
    const again = understand(c.text, c.type);
    if (JSON.stringify(again.record) === JSON.stringify(res.record)) repeat++;
    const ctx = { r: res.record, f: flags, res };
    const ok = !!c.ok(ctx);
    if (c.known) limits++; else if (ok) pass++;
    marks.push({ ok, cat: c.cat, i });
    const v = verdictOf(flags, notes, res.doubts || []);
    const chips = (c.show(ctx) || []).map((x) => `<span class="chip mono">${esc(x)}</span>`).join("");
    const status = ok
      ? `<span class="st ok" title="Checked live on this device"><svg width="16" height="16" aria-hidden="true"><use href="#j-check"/></svg><span class="st-t">${c.known ? "Behaves as described" : "As described"}</span></span>`
      : `<span class="st bad"><svg width="16" height="16" aria-hidden="true"><use href="#j-dash"/></svg>Differs on this device</span>`;
    const ql = c.lang === "en" ? "en" : c.lang + "-Latn";
    return `<article class="case${c.known ? " known" : ""}${ok ? "" : " differs"}" id="case-row-${i}">
      <details class="case-d">
        <summary>
          <span class="case-hit" lang="${ql}">${hitOf(c, i).map((x) => `<q>${esc(x)}</q>`).join('<span class="gap" aria-hidden="true">…</span>')}</span>
          <span class="case-res"><span class="vchip ${v.cls}">${esc(v.word)}</span>${chips}${status}</span>
        </summary>
        <div class="case-more">
          <q class="case-say" id="case-${i}" lang="${ql}">${esc(c.text)}</q>
          <p class="case-look">${esc(c.look)}</p>
          <p class="case-meta"><span class="tl">${LANGS[c.lang].label}, ${TYPE_LABEL[c.type].toLowerCase()}${c.known ? ", <b>known limit</b>" : ""}</span><a class="lnk" href="${esc(visitURL(c.text, c.type, c.lang))}">Run the voice loop</a></p>
        </div>
      </details>
      <button type="button" class="case-load" data-i="${i}" aria-label="Load into the bench: ${esc(c.text)}"><svg width="16" height="16" aria-hidden="true"><use href="#j-up"/></svg></button>
    </article>`;
  };
  const groups = [];
  CASES.forEach((c, i) => { const g = groups[groups.length - 1]; if (g && g.cat === c.cat) g.items.push([c, i]); else groups.push({ cat: c.cat, known: !!c.known, items: [[c, i]] }); });
  const html = groups.map((g) => `<section class="cgroup${g.known ? " known" : ""}" aria-labelledby="cg-${g.items[0][1]}"><h3 class="cg-h" id="cg-${g.items[0][1]}">${esc(g.cat)}</h3><div class="cg-list">${g.items.map(([c, i]) => one(c, i)).join("")}</div></section>`).join("");
  const bad = marks.filter((m) => !m.ok && !CASES[m.i].known);
  const card = bad.length ? `<div class="differs-card" role="note"><b>Differs on this device</b><span>${bad.length} of ${CASES.length - CASES.filter((c) => c.known).length} checks gave a different result here than described: ${bad.map((m) => `<a href="#case-row-${m.i}">${esc(m.cat)}</a>`).join(", ")}. Each is marked in red below, as it ran.</span></div>` : "";
  $("#cases").innerHTML = html;
  $("#cases").insertAdjacentHTML("beforebegin", card);
  for (const b of document.querySelectorAll(".case-load")) b.addEventListener("click", () => { const c = CASES[+b.dataset.i]; c.btn = b; load(c); });
  // one tick per check, in page order: a glance shows every result
  $("#sc-strip").innerHTML = marks.map((m) => `<i class="${m.ok ? "ok" : "bad"}" title="${esc(m.cat)}"></i>`).join("");
  const normal = CASES.length - limits;
  $("#tally").classList.toggle("has-bad", pass < normal);
  $("#tally").innerHTML = `<b class="mono">${pass} of ${normal}</b> behave as described, checked live on this device when the page opened.${limits ? ` Plus ${limits} known limit, shown as it is.` : ""}`;
  // the hero badge: the same live count, worded the same way
  const live = $("#j-live");
  if (live) {
    live.dataset.state = pass < normal ? "bad" : "ok";
    $("#j-live-t").innerHTML = `<b>${pass} of ${normal}</b> behave as described, checked live on this device`;
  }
  return { repeat, total: CASES.length };
}

/* exact thresholds: a dial for each line. Every step on the scale is read and checked live,
   so the colours are the rules' own answer, not a drawing. */
const LINES = [
  { code: "nb_very_low_weight", type: "newborn", probes: ["baby 12 din ka, weight 1800 gram", "baby 12 din ka, weight 1799 gram"], val: (r) => `${r.weight_g} g`,
    min: 1790, max: 1810, step: 1, start: 1799, say: (v) => `baby 12 din ka, weight ${v} gram` },
  { code: "nb_fast_breathing", type: "newborn", probes: ["baby 10 din ka, saans 60 per minute", "baby 10 din ka, saans 59 per minute"], val: (r) => `${r.resp_rate} a minute`,
    min: 54, max: 66, step: 1, start: 60, say: (v) => `baby 10 din ka, saans ${v} per minute` },
  { code: "nb_fever", type: "newborn", probes: ["baby 10 din ka, temperature 37.5", "baby 10 din ka, temperature 37.4"], val: (r) => `${r.temp_c} °C`,
    min: 36.9, max: 38.1, step: 0.1, start: 37.5, say: (v) => `baby 10 din ka, temperature ${v.toFixed(1)}` },
  { code: "anc_hypertension", type: "anc", probes: ["7 mahine ki pregnant, aaj BP 140/90", "7 mahine ki pregnant, aaj BP 139/89"], val: (r) => `${r.bp_sys}/${r.bp_dia}`,
    min: 132, max: 148, step: 1, start: 139, say: (v) => `7 mahine ki pregnant, aaj BP ${v}/${v - 50}` },
];
const lnSteps = (L) => { const out = []; for (let k = 0; ; k++) { const v = +(L.min + k * L.step).toFixed(2); if (v > L.max + 1e-9) break; out.push(v); } return out; };
function lnRead(L, v) {
  const { res, flags, notes } = read(L.say(v), L.type);
  return { shown: L.val(res.record), v: verdictOf(flags, notes) };
}
function renderLines() {
  $("#lines").innerHTML = `<div class="ln ln-h" role="row"><span role="columnheader">Rule and threshold</span><span role="columnheader">Every step on this scale, read and checked live</span><span role="columnheader">Reads as</span></div>` + LINES.map((L, i) => {
    const rule = RULE_TABLE.find((r) => r.code === L.code);
    const steps = lnSteps(L), reads = steps.map((v) => lnRead(L, v));
    L.steps = steps; L.reads = reads;
    // where the answer changes, mark the two values either side
    const edges = [];
    reads.forEach((r, k) => { if (k && r.v.cls !== reads[k - 1].v.cls) edges.push(k); });
    const pct = (k) => (k / steps.length) * 100;
    const cells = reads.map((r) => `<i class="${r.v.cls}"></i>`).join("");
    const marks = edges.map((k) => `<span class="dl-edge" style="left:${pct(k)}%"><span class="dl-lo mono">${esc(reads[k - 1].shown)}</span><span class="dl-hi mono">${esc(reads[k].shown)}</span></span>`).join("");
    const s0 = steps.indexOf(L.start);
    return `<div class="ln" role="row" data-l="${i}"><span role="rowheader"><b>${esc(rule?.title || L.code)}</b><small>${esc(rule?.threshold || "")}</small></span>
      <span role="cell" class="dl"><span class="dl-scale" aria-hidden="true"><span class="dl-cells">${cells}</span>${marks}<span class="dl-pin" style="left:${pct(s0) + pct(1) / 2}%"></span></span>
        <input type="range" class="dl-in" min="0" max="${steps.length - 1}" step="1" value="${s0}" aria-label="${esc(rule?.title || L.code)}: move the value" aria-valuetext="${esc(reads[s0].shown)}: ${esc(reads[s0].v.word)}"></span>
      <span role="cell" class="dl-out"><b class="mono">${esc(reads[s0].shown)}</b><span class="vchip ${reads[s0].v.cls}">${esc(reads[s0].v.word)}</span><button type="button" class="dl-load" aria-label="Load this value into the bench"><svg width="16" height="16" aria-hidden="true"><use href="#j-up"/></svg></button></span></div>`;
  }).join("");
  for (const row of document.querySelectorAll("#lines .ln[data-l]")) {
    const L = LINES[+row.dataset.l], inp = row.querySelector(".dl-in"), pin = row.querySelector(".dl-pin"), out = row.querySelector(".dl-out");
    const set = () => {
      const k = +inp.value, r = L.reads[k];
      pin.style.left = `${((k + 0.5) / L.steps.length) * 100}%`;
      out.querySelector("b").textContent = r.shown;
      const ch = out.querySelector(".vchip"); ch.className = `vchip ${r.v.cls}`; ch.textContent = r.v.word;
      inp.setAttribute("aria-valuetext", `${r.shown}: ${r.v.word}`);
    };
    inp.addEventListener("input", set);
    row.querySelector(".dl-load").addEventListener("click", () => load({ type: L.type, lang: "hi", text: L.say(L.steps[+inp.value]) }));
  }
}

/* ---------------- what holds it up ---------------- */
/** One phrase from the 60-second sentence, traced live through the four steps. */
function renderTrace() {
  const { res, flags } = read(SCRIPT.text, SCRIPT.type);
  const e = res.evidence?.weight_g, w = e && e.start != null ? SCRIPT.text.slice(e.start, e.end) : "";
  const f = flags.find((x) => (x.code || "").includes("weight")) || flags[0];
  const ql = "hi-Latn";
  if (w) $("#fx-in").innerHTML = `<q lang="${ql}">${esc(w)}</q>`;
  if (has(res.record.weight_g)) $("#fx-read").innerHTML = `<code>weight_g: ${esc(res.record.weight_g)}</code>`;
  if (w) $("#fx-kept").innerHTML = `<span class="mono">${esc(res.record.weight_g)} g</span><span class="fl-arr" aria-hidden="true">←</span><q lang="${ql}">${esc(w)}</q>`;
  if (f) { const [c, word] = SEV(f); $("#fx-check").innerHTML = `<span class="vchip ${c}">${esc(word)}</span><span>${esc(f.title)}</span>`; }
  // never silent: two live examples, read on this device
  const ex = [["baby 7 din ka, wajan 15 kilo", (r) => r.doubts?.[0] && `Asks back: ${r.doubts[0].say_en}`, "wajan 15 kilo"],
    ["baby 7 din ka, kuch ajeeb sa lag raha hai", (r) => r.unread?.[0] && "Shown to the nurse as not understood", "kuch ajeeb sa lag raha hai"]];
  $("#fx-never").innerHTML = ex.map(([t, say, q]) => { const out = say(understand(t, "newborn")); return out ? `<span class="nv"><q lang="${ql}">${esc(q)}</q><span class="fl-arr" aria-hidden="true">→</span><span>${esc(out)}</span></span>` : ""; }).join("");
}

function renderStats() {
  const n = RULE_TABLE.length;
  const urgent = RULE_TABLE.filter((r) => r.severity === "refer_now" && r.urgent).length;
  const refer = RULE_TABLE.filter((r) => r.severity === "refer_now" && !r.urgent).length;
  const watch = RULE_TABLE.filter((r) => r.severity === "watch").length;
  const checks = Object.values(ASK_CHECKS).reduce((a, l) => a + l.length, 0);
  const per = ["newborn", "anc", "pnc"].map((t) => `${RULE_TABLE.filter((r) => r.type === t).length} ${TYPE_LABEL[t].toLowerCase()}`).join(", ");
  $("#rs-n").textContent = n;
  $("#rs-per").textContent = `${per}; rule set ${RULESET.id}`;
  $("#rs-checks").textContent = checks;
  const seg = [["urgent", urgent, "Go now", "Leave at once, call 108"], ["refer", refer, "Refer today", "A doctor or the PHC today"], ["watch", watch, "Watch", "Advise, check again, tell the nurse"]];
  const bar = $("#rs-bar");
  bar.setAttribute("aria-label", seg.map(([, c, l]) => `${c} ${l}`).join(", "));
  bar.innerHTML = seg.map(([cls, c]) => `<i class="${cls}" style="flex:${c} 1 0"></i>`).join("");
  $("#rs-key").innerHTML = seg.map(([cls, c, l, s]) => `<li class="${cls}"><b class="mono">${c}</b><span>${esc(l)}</span><small>${esc(s)}</small></li>`).join("");
}

async function renderMeasured() {
  const get = (f) => fetch(`/data/${f}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [h1, h2, a1, a2, v2, w, c] = await Promise.all(["eval-heldout-run1.json", "eval-heldout2.json", "eval-adversarial-run1.json", "eval-adversarial2-run1.json", "eval-vignettes2-run1.json", "eval-realspeech-wispr-run1.json", "eval-realspeech-browser-run1.json"].map(get));
  // a thin bar under each share, drawn to scale (0 to 100%)
  const COLS = ["Fields read right", "Danger visits flagged", "Normal visits flagged"];
  const bar = (share, cls = "") => `<span class="pbar${cls}" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, share)).toFixed(1)}%"></i></span>`;
  const pct = (v, sub) => `<td class="n" data-l="${COLS[0]}"><span class="pv">${v}%</span>${bar(+v)}${sub ? `<small>${sub}</small>` : ""}</td>`;
  const of = (a, b, col, cls) => `<td class="n" data-l="${COLS[col]}"><span class="pv">${a} of ${b}</span>${b ? bar((100 * a) / b, cls) : ""}</td>`;
  const typed = (d, label) => d && `<tr><th scope="row">${label(d)}</th>${pct(d.typed.fields.recall, `${d.typed.fields.correct} of ${d.typed.fields.gold}`)}${of(d.typed.danger.caught, d.typed.danger.visits, 1)}${of(d.typed.danger.false_alarms, d.typed.danger.normal_visits, 2, " fa")}</tr>`;
  const speech = (d, eng) => d && `<tr><th scope="row">${d.heard} visits read aloud, through ${eng}</th>${pct(d.spoken.fields.recall, `written: ${d.written.fields.recall}%`)}${of(d.spoken.danger.caught, d.spoken.danger.visits, 1)}${of(d.spoken.danger.false_alarms, d.spoken.danger.normal_visits, 2, " fa")}</tr>`;
  const grp = (t) => `<tr class="grp"><th scope="rowgroup" colspan="4">${t}</th></tr>`;
  const rowsHTML = [
    grp("Typed"),
    typed(h1, (d) => `${d.typed.items} everyday visits, sealed until the reader was done`),
    typed(h2, (d) => `${d.typed.items} new visits written on 27 Nov, sealed, run once`),
    typed(a1, (d) => `${d.typed.items} tricky visits by a separate writer that never saw the code`),
    typed(a2, (d) => `${d.typed.items} English clinical-shorthand visits`),
    v2 && `<tr><th scope="row">${v2.items} cases labelled from guideline text only</th><td class="n faint" data-l="${COLS[0]}"><span class="pv">n/a</span></td>${of(v2.refer.tp, v2.refer.positives, 1)}${of(v2.refer.fp, v2.refer.negatives, 2, " fa")}</tr>`,
    (w || c) && grp("Spoken"),
    speech(w, "Wispr Flow"),
    speech(c, "Chrome's mic"),
  ].filter(Boolean).join("");
  $("#m-table").querySelectorAll("thead, tbody").forEach((x) => x.remove());
  $("#m-table").insertAdjacentHTML("beforeend", `<thead><tr><th scope="col">Test set, first run</th><th scope="col">Fields read right</th><th scope="col">Danger visits flagged <small>higher is better</small></th><th scope="col">Normal visits flagged <small>lower is better</small></th></tr></thead><tbody>${rowsHTML}</tbody>`);
  const parts = [];
  if (h1) parts.push(`Every miss is published: <a href="/evidence#misses">${h1.typed.misses.length} on the first sealed run</a>, with the words that caused each.`);
  if (w && c) parts.push(`In a noisy hall, a headset helps.`);
  $("#m-honest").innerHTML = parts.join(" ");
}
$("#m-tests").textContent = "From the published eval files. Unit and browser voice tests live in the repository.";

/* ---------------- criteria map ---------------- */
const L = (href, t) => `<a href="${href}">${esc(t)}</a>`;
const CRIT = [
  ["Round 1: mentors, 100 points", [
    ["Build depth", "50%", "The logic, data and fallbacks you built beyond the APIs", [L("#bench", "Test bench"), L("#depth", "How it works"), L("/how#rules-title", "Every rule"), L("https://github.com/RohanGlitched/ghar-bhet", "Source code")]],
    ["Live reliability", "20%", "Mentors use it themselves, off-script, and it holds up", [L("#break", "Break it"), L("/visit", "Speak a visit"), L("#offline", "Offline")]],
    ["Voice-first flow", "15%", "How much of the core task runs on voice", [L("/visit", "Answer loop"), L("#cmds", "Commands"), L("/anm#ask", "Ask the board")]],
    ["User fit for voice", "15%", "A clear user, a real pain point, and why voice wins", [L("/#problem", "The problem"), L("/#voice", "Why voice")]],
  ]],
  ["Round 2: investor jury, top 15", [
    ["Problem and market", "", "", [L("/#problem", "The problem"), L("/#business", "Who pays")]],
    ["Competitive edge and adoption", "", "", [L("#compare", "Compare"), L("/#business", "Next 90 days"), L("#risks", "Dependencies")]],
    ["Technical depth", "", "", [L("#depth", "How it works"), L("/evidence", "Test results"), L("/how", "Method")]],
    ["Risks", "", "", [L("#risks", "Risks and plans"), L("/evidence#misses", "Every miss")]],
  ]],
  ["Special awards", [
    ["Best UX", "", "", [L("/visit", "Speak a visit"), L("/demo", "Live demo"), L("/anm", "Nurse's board")]],
    ["Moonshot", "", "", [L("/#next", "Scale plan"), L("/#business", "Who pays")]],
    ["Best Use of Voice", "", "", [L("/visit", "Voice in and out"), L("#cmds", "Commands"), L("/anm#ask", "Ask the board")]],
  ]],
];
{
  const row = ([name, w, words, links]) => `<div class="crit-r"><dt><b>${esc(name)}</b>${w ? `<span class="w mono">${w}</span>` : ""}${words ? `<q>${esc(words)}</q>` : ""}</dt><dd>${links.join("")}</dd></div>`;
  const [r1, ...rest] = CRIT;
  // round 1 carries weights: draw them to scale as one bar
  const wbar = `<div class="wbar" aria-hidden="true">${r1[1].map(([name, w]) => `<span style="flex:${parseFloat(w)} 1 0"><b class="mono">${w}</b><small>${esc(name)}</small></span>`).join("")}</div>`;
  $("#crit").innerHTML = `<div class="crit-g r1"><h3 class="j-h3">${esc(r1[0])}</h3>${wbar}<dl>${r1[1].map(row).join("")}</dl></div>`
    + rest.map(([g, list]) => `<div class="crit-g"><h3 class="j-h3">${esc(g)}</h3><dl class="crit-grid n${list.length}">${list.map(row).join("")}</dl></div>`).join("");
}

/* ---------------- start ---------------- */
const pType = params.get("type"), pLang = params.get("lang"), pSay = params.get("say");
setType(["newborn", "anc", "pnc"].includes(pType) ? pType : SCRIPT.type);
setLang(["hi", "mr", "en"].includes(pLang) ? pLang : SCRIPT.lang);
ta.value = pSay ? pSay.slice(0, 1200) : SCRIPT.text;
run();
const { repeat, total } = renderCases();
renderLines();
renderStats();
renderTrace();
{
  const a = understand(SCRIPT.text, SCRIPT.type), b = understand(SCRIPT.text, SCRIPT.type);
  const same = JSON.stringify(a) === JSON.stringify(b);
  $("#p-det").textContent = `Checked as this page opened: ${repeat} of ${total} challenge sentences, read twice, gave identical records${same ? "" : " (the 60-second sentence differed)"}.`;
}
renderMeasured();
