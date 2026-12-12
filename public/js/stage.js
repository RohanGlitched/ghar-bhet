// The visit screen's presentation layer. visit.js owns the voice loop, the
// record and the markup of each part; this file only decorates what it drew:
// the body view, the numbers that tie her words to the fields, her words under
// each value, the progress ticks, and the voice capsule's look (mode, live
// waveform, the words being heard, the timer). It never changes the record.
import { mountBody } from "./body.js";
import { meter, said as tts } from "./voice.js";

const $ = (s) => document.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const reduce = matchMedia("(prefers-reduced-motion: reduce)");

const cap = $("#mic-panel"), mic = $("#mic"), ask = $("#ask"), status = $("#status"), wave = $("#wave");
const words = $("#cap-words"), clock = $("#cap-time"), alertBox = $("#alert"), said = $("#said");

/* ---------- the body view: the hero of the screen ---------- */
const bodies = ["#body-desk"].map((s) => $(s)).filter(Boolean).map((host) => {
  // the body and its callouts carry the values; the record sheet beside it is the compact official copy
  try { return mountBody(host, { instruments: false }); } catch (e) { console.warn("body view", e); return null; }
}).filter(Boolean);
// the record, the rules, her words, the question the phone is asking and whether the mic is open, straight through
let lastDetail = null;
const paintBody = (d) => {
  lastDetail = d;
  for (const up of bodies) { try { up({ type: d.type, record: d.record, flags: d.flags, evidence: d.evidence || {}, asking: d.asking || null, listening: !!d.listening }); } catch (e) { console.warn("body view", e); } }
};
paintBody({ type: new URLSearchParams(location.search).get("type") || "newborn", record: {}, flags: [] });

/* ---------- after every render ---------- */
const SUB = { newborn: "Home-based newborn care", anc: "Pregnancy check-up", pnc: "Care after birth" };
const BODY = { newborn: "On the baby", anc: "On the mother", pnc: "On the mother" };
const SAME = { bp_dia: "bp_sys", bp: "bp_sys", temp_f: "temp_c", temp: "temp_c", month: "weeks" };
const fieldEl = (f) => document.querySelector(`#tiles .tile[data-f="${CSS.escape(SAME[f] || f)}"], #syms .sym[data-f="${CSS.escape(f)}"]`);
let hadRefer = false;

function decorate(d) {
  const type = d.type || "newborn";
  $$(".body-title").forEach((el) => (el.textContent = BODY[type] || "On the baby"));
  $("#body-desk")?.closest("section")?.setAttribute("aria-label", BODY[type]);
  const r = d.record || {};
  const sub = $("#record-sub");
  if (sub) sub.textContent = SUB[type] + (r.day != null && type !== "anc" ? `, day ${r.day}` : r.weeks != null ? `, ${r.weeks} weeks` : r.month != null ? `, month ${r.month}` : "");

  // her words: a citation number after each phrase that filled a field
  for (const m of $$("#said mark[data-f]")) {
    const el = fieldEl(m.dataset.f);
    const n = el?.querySelector(".fno")?.textContent;
    if (!n || m.nextElementSibling?.matches?.("sup.cite")) continue;
    const sup = document.createElement("sup");
    sup.className = "cite" + (m.classList.contains("danger") ? " danger" : m.classList.contains("neg") ? " neg" : "");
    sup.textContent = n; sup.setAttribute("aria-hidden", "true");
    m.after(sup);
  }
  // ...and under each value, the words it came from
  for (const fs of $$("#tiles .fs[data-q], #syms .fs[data-q]")) {
    const host = fs.closest(".tile, .sym");
    if (host?.classList.contains("empty")) continue;
    const k = fs.dataset.q;
    const keys = k === "bp_sys" ? ["bp_sys", "bp_dia", "bp"] : k === "temp_c" ? ["temp_c", "temp_f", "temp"] : k === "weeks" ? ["weeks", "month"] : [k];
    const q = keys.flatMap((x) => $$(`#said mark[data-f="${CSS.escape(x)}"]`)).map((m) => m.textContent.trim()).filter(Boolean);
    fs.textContent = q.length ? `“${[...new Set(q)].join(" … ")}”` : "";
    if (q.length) fs.setAttribute("lang", "hi-Latn");
  }

  // a flag's sub-label that only repeats the value ("Feeding less" over "Less") is dropped; the badge still says the level
  for (const t of $$("#tiles .tile.flagged")) {
    const why = t.querySelector(".freason"), v = t.querySelector(".fv .v")?.textContent.trim().toLowerCase();
    if (!why) continue;
    const w = why.textContent.trim().toLowerCase();
    why.classList.toggle("is-echo", !!v && v.length > 1 && (w === v || new RegExp(`(^|\\s)${v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|\\s)`).test(w)));
  }

  // progress ticks and the sheet's tag
  const ticks = $("#ticks");
  if (ticks) {
    ticks.innerHTML = $$("#tiles .tile").map((t) => `<i class="${t.classList.contains("danger") ? "d" : t.classList.contains("watch") ? "wt" : t.classList.contains("filled") ? "f" : t.classList.contains("asking") ? "a" : ""}"></i>`).join("");
  }
  const refer = !!$("#alert-refer");
  // thoughts of self-harm lead: "Stay with her" and Tele-MANAS 14416, never the ambulance
  const quiet = !!$('#alert .btn.call[href="tel:14416"]');
  alertBox?.classList.toggle("is-quiet", quiet);
  // one word for the count everywhere: "3 danger signs" (the red bar and the tab badge say it the same way)
  const nEl = $("#alert .alert-n"), nm = nEl?.textContent.match(/^(\d+) reasons?$/);
  if (nm) nEl.textContent = `${nm[1]} danger sign${+nm[1] === 1 ? "" : "s"}`;
  const tag = $("#sheet-tag");
  if (tag) {
    const savedNow = !!d.saved;
    tag.textContent = savedNow ? "Saved" : refer ? (quiet ? "Stay with her" : document.querySelector("#alert-refer.urgent") ? "Go now" : "Refer today") : d.utter?.length ? "Draft" : "New";
    tag.className = "tag" + (savedNow ? " ok" : refer ? " red" : "");
  }
  document.body.classList.toggle("is-danger", refer);
  // the referral block opens once, when it first appears (the container keeps the animation across re-renders)
  if (refer && !hadRefer && alertBox && !reduce.matches) { alertBox.classList.remove("enter"); void alertBox.offsetWidth; alertBox.classList.add("enter"); setTimeout(() => alertBox.classList.remove("enter"), 900); }
  hadRefer = refer;

  // the spoken commands next to the buttons: Say "save karo" or "padh ke sunao"
  const cmd = (sel) => (($(sel)?.textContent || "").match(/"([^"]+)"/) || [])[1];
  const hint = $("#sf-hint"), s1 = cmd("#save .cmd"), s2 = cmd("#readback .cmd");
  if (hint) hint.innerHTML = s1 && s2 ? `Say <q>${esc(s1)}</q> or <q>${esc(s2)}</q>` : "";
  syncWords();
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

document.addEventListener("gb:render", (e) => { const d = e.detail || {}; paintBody(d); decorate(d); });

/* ---------- hover or focus a value: light its words, and the other way round ---------- */
function hot(f, on) {
  if (!f) return;
  const keys = f === "bp_sys" ? ["bp_sys", "bp_dia", "bp"] : f === "temp_c" ? ["temp_c", "temp_f", "temp"] : f === "weeks" ? ["weeks", "month"] : [f];
  keys.forEach((k) => $$(`#said mark[data-f="${CSS.escape(k)}"]`).forEach((m) => m.classList.toggle("hot", on)));
  fieldEl(f)?.classList.toggle("hot", on);
}
const fOf = (el) => el?.closest?.("#tiles .tile[data-f], #syms .sym[data-f], #said mark[data-f]")?.dataset.f;
const stage = $("#stage");
stage?.addEventListener("pointerover", (e) => hot(fOf(e.target), true));
stage?.addEventListener("pointerout", (e) => hot(fOf(e.target), false));
stage?.addEventListener("focusin", (e) => hot(fOf(e.target), true));
stage?.addEventListener("focusout", (e) => hot(fOf(e.target), false));

/* ---------- the voice capsule ---------- */
let since = 0, saidAtStart = 0, lastMode = "", lastWordsKey = "";
function syncWords() {
  if (!words) return;
  const listening = mic?.classList.contains("on");
  const interim = said?.querySelector(".interim")?.textContent || "";
  const parts = $$("#said p.said:not(.faint):not(.interim)");
  const fresh = parts.length > saidAtStart ? parts[parts.length - 1].textContent : "";
  const text = listening ? (interim || fresh).trim() : "";
  const key = text + "|" + !!interim;
  if (key === lastWordsKey) return;
  lastWordsKey = key;
  if (!text) { words.textContent = ""; cap?.setAttribute("data-words", "false"); return; }
  const w = text.split(/\s+/).slice(-9);
  words.innerHTML = w.map((x, i) => `<span class="${i >= w.length - 2 ? "n" : ""}">${esc(x)}</span>`).join(" ");
  cap?.setAttribute("data-words", "true");
}
if (said && "MutationObserver" in window) new MutationObserver(syncWords).observe(said, { childList: true, subtree: true, characterData: true });

const N = 24;
const amp = new Float32Array(N);
const seed = (i) => { const x = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };
function frame(now) {
  requestAnimationFrame(frame);
  if (!cap || document.hidden) return;
  const listening = mic.classList.contains("on");
  const asking = !!ask && !ask.hidden;
  const err = status?.classList.contains("err");
  const speaking = !!tts.speaking;
  const mode = asking ? "ask" : err ? "error" : listening ? "listening" : speaking ? "speaking" : "idle";
  if (cap.dataset.err !== String(!!err)) cap.dataset.err = String(!!err);
  if (mode !== lastMode) {
    cap.dataset.mode = mode; lastMode = mode;
    // the mic opened or closed without a render: tell the body
    if (lastDetail && !!lastDetail.listening !== listening) paintBody({ ...lastDetail, listening });
    document.body.classList.toggle("is-listening", listening);
  }
  if (cap.dataset.speaking !== String(speaking)) cap.dataset.speaking = String(speaking);
  // the timer counts from the moment the mic opens
  if (listening && !since) { since = now; saidAtStart = $$("#said p.said:not(.faint):not(.interim)").length; lastWordsKey = ""; syncWords(); }
  if (!listening && since) { since = 0; if (clock) clock.textContent = ""; syncWords(); }
  if (listening && clock) { const s = Math.floor((now - since) / 1000); const txt = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; if (clock.textContent !== txt) clock.textContent = txt; }
  // the waveform: the real mic level when there is one (visit.js draws it), else a gentle stand-in; the phone's own voice in teal
  const bars = wave?.children;
  if (!bars || !bars.length) return;
  const live = listening && meter.live && !speaking;
  if (live) return;
  const active = listening || speaking;
  for (let i = 0; i < bars.length && i < N; i++) {
    let target = 3;
    if (reduce.matches) target = active ? 4 + 10 * (0.5 + 0.5 * Math.sin(i * 0.9)) : 3;
    else if (speaking) target = 4 + 16 * (0.5 + 0.5 * Math.sin(now / 180 - i * 0.55)) * (0.6 + 0.4 * Math.sin(now / 600));
    else if (listening) { const env = 0.35 + 0.65 * Math.abs(Math.sin(now / 420 + i * 0.4) * Math.sin(now / 1300)); target = 4 + 14 * env * (0.4 + 0.6 * seed(i + Math.floor(now / 110))); }
    amp[i] += (target - amp[i]) * 0.3;
    const h = amp[i].toFixed(1) + "px";
    if (bars[i].style.height !== h) bars[i].style.height = h;
  }
}
requestAnimationFrame(frame);


/* ---------- layout: the capsule sits over the body column, and nothing hides under it ---------- */
const root = document.documentElement, dock = $("#dock"), bodyCol = $(".body-col");
const wide = matchMedia("(min-width: 1024px)");
function placeDock() {
  if (!dock) return;
  if (wide.matches && bodyCol) {
    const r = bodyCol.getBoundingClientRect();
    dock.style.setProperty("--dock-l", `${Math.round(r.left)}px`);
    dock.style.setProperty("--dock-w", `${Math.round(r.width)}px`);
  }
  const ch = cap ? Math.round(cap.getBoundingClientRect().height) : 64;
  root.style.setProperty("--cap-h", `${ch}px`);
  // the body column only stays in view (sticky) when all of it fits between the header (and refer bar) and the idle capsule
  if (bodyCol) bodyCol.classList.toggle("fits", bodyCol.offsetHeight + 112 + 80 <= innerHeight);
}
if ("ResizeObserver" in window) { const ro = new ResizeObserver(placeDock); if (cap) ro.observe(cap); if (bodyCol) ro.observe(bodyCol); }
addEventListener("resize", placeDock);
wide.addEventListener?.("change", placeDock);
placeDock();

/* ---------- the record sheet: a compact list beside the body on a wide screen, the full sheet on tap ---------- */
const sheet = $(".sheet"), toggle = $("#sheet-toggle");
const roomy = matchMedia("(min-width: 1280px)");
let full = false;
try { full = localStorage.getItem("gb-sheet-full") === "1"; } catch {}
function paintSheet() {
  if (!sheet || !toggle) return;
  const compact = roomy.matches && !full;
  sheet.classList.toggle("is-compact", compact);
  toggle.hidden = !roomy.matches;
  toggle.setAttribute("aria-expanded", String(!compact));
  toggle.textContent = compact ? "Show full record" : "Show less";
}
toggle?.addEventListener("click", () => { full = !full; try { localStorage.setItem("gb-sheet-full", full ? "1" : "0"); } catch {} paintSheet(); });
roomy.addEventListener?.("change", paintSheet);
paintSheet();

/* ---------- phones: the rules found fold under a closed disclosure, so the values are not listed a third time ---------- */
const phone = matchMedia("(max-width: 680px)");
function foldRules() {
  const col = $("#fired")?.closest(".note-col");
  if (!col || col.querySelector(":scope > details.rules-d") || !phone.matches) return;
  const h = col.querySelector(":scope > h2");
  const d = document.createElement("details");
  d.className = "side-d rules-d";
  d.innerHTML = `<summary><h2>${h ? h.textContent : "What the rules found"}</h2></summary>`;
  h?.remove();
  while (col.firstChild) d.appendChild(col.firstChild);
  col.appendChild(d);
}
foldRules();
phone.addEventListener?.("change", foldRules);

/* ---------- the first screen on a phone: "Try an example" and "Type it" next to the mic ---------- */
for (const a of $$("[data-quick]")) {
  a.addEventListener("click", (e) => {
    e.preventDefault();
    const smooth = reduce.matches ? "auto" : "smooth";
    if (a.dataset.quick === "type") {
      const box = $("#type-box"); if (!box) return;
      box.open = true;
      box.scrollIntoView({ behavior: smooth, block: "center" });
      setTimeout(() => $("#typed")?.focus({ preventScroll: true }), 30);
    } else {
      const ex = $("#examples"); if (!ex) return;
      ex.closest("section")?.scrollIntoView({ behavior: smooth, block: "start" });
      setTimeout(() => ex.querySelector(".ex")?.focus({ preventScroll: true }), 400);
    }
  });
}
