// "Raste mein: until help arrives". A full-screen, one-step-at-a-time first-aid guide opened from the red
// "Go now · 108" alert. Every step is a piece of the cited ON_WAY sentences in rules.js (split at its commas,
// never reworded); the English line is the rule's own English, the Hindi/Marathi is spoken in Devanagari and
// shown in Roman letters. Offline: no network call except the voice, which falls back to the phone's own.
import { firstAid, firstAidLines, RULE_TABLE } from "./rules.js";
import { romanize } from "./understand.js";
import { speak, hush, listen, support } from "./voice.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);

/** The seven cited sentences as { en, hi, mr } (rules.js ON_WAY_TEXT, through its export). */
export function sentences() {
  const strip = (lang, re) => firstAidLines(lang).map((s) => s.replace(re, ""));
  const en = strip("en", /^On the way: /), hi = strip("hi", /^रास्ते में: /), mr = strip("mr", /^वाटेत: /);
  return en.map((e, i) => ({ en: e, hi: hi[i], mr: mr[i] }));
}
const parts = (s, and) => String(s).replace(/[.।]\s*$/, "").split(/,\s*/).map((x) => x.replace(and, "").trim()).filter(Boolean);
/** Split one cited sentence into steps at its commas; when Hindi/Marathi has one comma more, its first two parts stay one step. */
export function stepsOf(sentence) {
  const s = sentences().find((x) => x.en === sentence);
  if (!s) return [];
  const en = parts(s.en, /^and\s+(?!the\b)/i);
  const fit = (arr) => { const a = [...arr]; while (a.length > en.length) a.splice(0, 2, a[0] + ", " + a[1]); return a; };
  const hi = fit(parts(s.hi, /^और\s+/)), mr = fit(parts(s.mr, /^आणि\s+/));
  return en.map((e, i) => ({ en: cap(e), hi: hi[i] || "", mr: mr[i] || "", art: artFor(e, s.en) }));
}

/* ---------- illustrations: one flat family (skin, teal cloth, ink line, clinical red for "don't") ---------- */
const V = (body) => `<svg viewBox="0 0 320 220" role="img" aria-hidden="true" focusable="false">${body}</svg>`;
const floor = `<path class="fa-g" d="M30 196h260"/>`;
const mother = (x = 130, cloth = true) => `<circle class="fa-sk" cx="${x}" cy="62" r="24"/><path class="fa-hair" d="M${x - 25} 60c0-20 12-31 25-31s25 11 25 31c-6-10-14-15-25-15s-19 5-25 15z"/>`
  + `<path class="fa-dress" d="M${x - 46} 196c0-62 14-98 46-98s46 36 46 98z"/>`
  + (cloth ? "" : "");
const baby = (x, y) => `<ellipse class="fa-sk" cx="${x}" cy="${y}" rx="30" ry="17"/><circle class="fa-sk" cx="${x - 30}" cy="${y - 10}" r="15"/><path class="fa-ln" d="M${x - 35} ${y - 10}q4 3 8 0"/>`;
const NO = (cx, cy, r = 46) => `<circle class="fa-no" cx="${cx}" cy="${cy}" r="${r}"/><path class="fa-no" d="M${cx - r * 0.7} ${cy - r * 0.7}L${cx + r * 0.7} ${cy + r * 0.7}"/>`;
const person = (x, s = 1, cls = "fa-dress") => `<circle class="fa-sk" cx="${x}" cy="${70 * s + (1 - s) * 120}" r="${20 * s}"/><path class="${cls}" d="M${x - 34 * s} 196c0-${52 * s} ${12 * s}-${84 * s} ${34 * s}-${84 * s}s${34 * s} ${32 * s} ${34 * s} ${84 * s}z"/>`;
const lying = (left, warm) => `${floor}<rect class="fa-bed" x="40" y="150" width="240" height="20" rx="6"/>`
  + `<circle class="fa-sk" cx="${left ? 72 : 72}" cy="${left ? 128 : 132}" r="20"/><path class="fa-hair" d="M54 ${left ? 120 : 126}c2-14 14-20 24-18-10 4-16 10-18 20z"/>`
  + (left ? `<path class="fa-dress" d="M92 112c40-6 90-4 140 10 22 6 30 26 14 28H96c-10 0-14-34-4-38z"/>` : `<path class="fa-dress" d="M94 120h150c16 0 22 30 4 30H94z"/>`)
  + (warm ? `<path class="fa-cloth" d="M112 ${left ? 108 : 116}c50-6 100-2 136 12 14 6 16 22 2 22H110c-8 0-10-30 2-34z"/>` : "")
  + (left ? `<path class="fa-acc" d="M60 96a24 24 0 0 1 30-14"/><path class="fa-acc" d="M84 76l8 6-9 5"/>` : "");
const ART = {
  skin: (warm = true) => V(`${floor}${mother(150)}${baby(160, 128)}${warm ? `<path class="fa-cloth" d="M108 116c20-12 66-14 96 0 6 30 2 52-8 64H116c-10-14-14-38-8-64z"/>` : ""}<circle class="fa-sk" cx="130" cy="118" r="15"/><path class="fa-ln" d="M124 118q5 4 10 0"/>`),
  feed: () => V(`${floor}${mother(150)}<path class="fa-cloth" d="M110 132c24 16 64 16 88 0v14c-24 18-64 18-88 0z"/>${baby(176, 124)}<circle class="fa-drop" cx="138" cy="112" r="5"/>`),
  card: () => V(`<rect class="fa-card" x="86" y="30" width="148" height="166" rx="12"/><rect class="fa-cardh" x="86" y="30" width="148" height="40" rx="12"/><rect class="fa-cardh" x="86" y="56" width="148" height="14"/><text class="fa-cardt" x="160" y="58" text-anchor="middle">MCP</text>`
    + `<circle class="fa-sk" cx="136" cy="104" r="12"/><path class="fa-dress" d="M118 146c0-20 8-30 18-30s18 10 18 30z"/><circle class="fa-sk" cx="152" cy="126" r="7"/>`
    + `<path class="fa-g" d="M176 100h38M176 116h30M176 132h38M108 168h104M108 182h70"/>`),
  left: (warm) => V(lying(true, warm)),
  flat: () => V(lying(false, true)),
  airway: () => V(`<circle class="fa-sk" cx="130" cy="110" r="54"/><path class="fa-hair" d="M78 104c4-40 30-58 60-56 20 2 36 14 42 30-30-12-70-6-102 26z"/><circle class="fa-ln-f" cx="150" cy="100" r="4"/><path class="fa-ln" d="M172 130q8 4 12 0"/>`
    + `<path class="fa-acc" d="M196 120c20 0 26-10 44-10M198 134c22 0 30 8 50 8M196 148c16 0 24 8 38 12"/>`),
  mouth: () => V(`<circle class="fa-sk" cx="120" cy="110" r="54"/><path class="fa-hair" d="M68 104c4-40 30-58 60-56 20 2 36 14 42 30-30-12-70-6-102 26z"/><circle class="fa-ln-f" cx="140" cy="100" r="4"/><path class="fa-ln" d="M160 132q8 4 12 0"/>`
    + `<path class="fa-cup" d="M210 92h44l-6 54h-32z"/><path class="fa-water" d="M214 104h36l-3 40h-30z"/>${NO(232, 120, 40)}`),
  go: () => V(`${floor}${person(120)}${person(196, 0.92, "fa-asha")}<rect class="fa-bag" x="214" y="132" width="26" height="30" rx="5"/><path class="fa-acc" d="M246 70h36M270 58l12 12-12 12"/>`),
  nowait: () => V(`<circle class="fa-card" cx="140" cy="112" r="66"/><path class="fa-ln" d="M140 112V72M140 112l26 16"/><circle class="fa-ln-f" cx="140" cy="112" r="5"/><path class="fa-acc" d="M226 112h50M262 98l14 14-14 14"/>`),
  womb: () => V(`${floor}<path class="fa-dress" d="M60 196c0-70 20-112 70-112 60 0 92 40 92 112z"/><ellipse class="fa-belly" cx="150" cy="150" rx="44" ry="30"/>`
    + `<path class="fa-sk" d="M136 132c14-10 40-10 52 0l-4 12c-12-6-32-6-44 2z"/><path class="fa-acc" d="M108 150a44 30 0 0 1 84-14"/><path class="fa-acc" d="M186 126l8 10-12 4"/>`),
  blood: () => V(`${floor}${person(120)}<path class="fa-blood" d="M222 70c18 26 28 42 28 58a28 28 0 0 1-56 0c0-16 10-32 28-58z"/><path class="fa-wh" d="M214 128h16M222 120v16"/>`),
  noinside: () => V(`<path class="fa-cloth" d="M110 74h100l-10 92H120z"/><path class="fa-g" d="M126 98h68M128 122h64M130 146h60"/>${NO(160, 120, 70)}`),
  done: () => V(`<rect class="fa-phone" x="112" y="26" width="96" height="172" rx="16"/><rect class="fa-card" x="122" y="44" width="76" height="130" rx="6"/><circle class="fa-okc" cx="160" cy="104" r="26"/><path class="fa-wh" d="M147 104l9 9 17-18"/><path class="fa-g" d="M138 150h44"/>`),
};
function artFor(step, whole) {
  const s = step.toLowerCase();
  if (/skin to skin/.test(s)) return ART.skin(!/no extra blankets/.test(whole.toLowerCase()));
  if (/breastfeed/.test(s)) return ART.feed();
  if (/mcp card/.test(s)) return ART.card();
  if (/left side/.test(s)) return ART.left(/warm/.test(s));
  if (/lying down/.test(s)) return ART.flat();
  if (/airway/.test(s)) return ART.airway();
  if (/mouth/.test(s)) return ART.mouth();
  if (/go with her/.test(s)) return ART.go();
  if (/wait for the bleeding/.test(s)) return ART.nowait();
  if (/womb/.test(s)) return ART.womb();
  if (/give blood/.test(s)) return ART.blood();
  if (/examine inside|cloth inside/.test(s)) return ART.noinside();
  return ART.card();
}

/* ---------- the overlay ---------- */
const PHONE = `<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>`;
const X = `<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>`;
const UI = {
  hi: { next: "Aage", back: "Peeche", again: "Phir se suno", done: "Ho gaya", step: (i, n) => `Kadam ${i} / ${n}`, listen: "Boliye: aage, peeche, phir se" },
  mr: { next: "Pudhe", back: "Maage", again: "Punha aika", done: "Jhala", step: (i, n) => `Paayri ${i} / ${n}`, listen: "Bola: pudhe, maage, punha" },
  en: { next: "Next", back: "Back", again: "Hear again", done: "Done", step: (i, n) => `Step ${i} of ${n}`, listen: "Say: next, back, again" },
};
const LAST = { en: "Keep the phone with you. The nurse has the referral." };
const WORDS = { next: /\b(aage|age|aagey|next|pudhe|pudhe|forward|agla)\b|आगे|पुढे|अगला/i, back: /\b(peeche|piche|pichhe|back|maage|mage)\b|पीछे|मागे/i, again: /\b(phir se|phirse|fir se|again|repeat|punha)\b|फिर से|पुन्हा|दोबारा/i, done: /\b(done|ho gaya|jhala|bas)\b|हो गया|झाले|झालं/i };

let open = null;
const langNow = () => document.querySelector('.lang-seg [aria-pressed="true"]')?.dataset.lang || "en";
const agoText = (at) => { const s = Math.max(0, Math.round((Date.now() - at) / 1000)); return s < 60 ? `Referred ${s} s ago` : `Referred ${Math.floor(s / 60)} min ago`; };

/** Open the guide for a "Raste mein" button (its data-fa payload: the fired flags, the stamp time). */
export function openFirstAid(btn) {
  if (open) return;
  let data = {};
  try { data = JSON.parse(btn.dataset.fa || "{}"); } catch {}
  // a board record keeps only the rule code: its cited line and source come from the rule table
  const flags = (data.flags || []).map((f) => { const r = f.onTheWay ? null : RULE_TABLE.find((x) => x.code === f.code); return { severity: "refer_now", ...f, ...(r ? { onTheWay: r.onTheWay, source: f.source || r.source } : {}) }; }).filter((f) => f.onTheWay);
  const way = firstAid(flags);
  const flag = flags.find((f) => f.onTheWay === way) || flags[0] || {};
  const steps = stepsOf(way);
  if (!steps.length) return;
  const lang = ["hi", "mr", "en"].includes(data.lang) ? data.lang : langNow();
  const T = UI[lang];
  const src = (String(flag.source || "").match(/on the way: ([^;]+)/i) || [])[1] || "";
  const all = [...steps, { en: LAST.en, art: ART.done(), last: true }];
  const at = data.at || Date.now();
  const prevFocus = document.activeElement;
  const el = document.createElement("div");
  el.className = "fa";
  el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "fa-title");
  el.innerHTML = `<div class="fa-top"><div class="fa-id"><span class="fa-stamp">GO NOW · 108</span><h2 id="fa-title">${esc(data.title || flag.title || "Danger sign")}</h2><span class="fa-time" id="fa-time">${agoText(at)}</span></div>
      <a class="fa-call" href="tel:108">${PHONE}<span>Call 108<small>free ambulance</small></span></a><button type="button" class="fa-x" aria-label="Close">${X}</button></div>
    <div class="fa-body"><p class="fa-kick">Raste mein · Until help arrives</p><ol class="fa-dots" aria-hidden="true">${all.map(() => "<li></li>").join("")}</ol>
      <div class="fa-step" id="fa-step"><figure class="fa-art"></figure><div class="fa-words" aria-live="polite" aria-atomic="true"><p class="fa-n"></p><p class="fa-main"></p><p class="fa-en"></p></div></div>
      ${src ? `<p class="fa-src">Source: ${esc(src)}</p>` : ""}${support().stt ? `<p class="fa-hint">${esc(T.listen)}</p>` : ""}</div>
    <div class="fa-nav"><button type="button" class="fa-back"><span>${esc(T.back)}</span>${lang === "en" ? "" : "<small>Back</small>"}</button>
      <button type="button" class="fa-again" aria-label="${esc(T.again)}"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v5h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg></button>
      <button type="button" class="fa-next"><span>${esc(T.next)}</span>${lang === "en" ? "" : "<small>Next</small>"}</button></div>`;
  document.body.appendChild(el);
  document.documentElement.classList.add("fa-lock");
  const $ = (s) => el.querySelector(s);
  let i = 0, token = 0;
  const timer = setInterval(() => { $("#fa-time").textContent = agoText(at); }, 1000);
  function show(n, { voice = true } = {}) {
    i = Math.max(0, Math.min(all.length - 1, n));
    const s = all[i], my = ++token;
    $(".fa-art").innerHTML = s.art;
    $(".fa-n").textContent = s.last ? T.done : T.step(i + 1, steps.length);
    const roman = lang === "en" || s.last ? "" : cap(romanize(s[lang] || ""));
    $(".fa-main").textContent = roman || s.en;
    $(".fa-en").textContent = roman ? s.en : "";
    $(".fa-en").hidden = !roman;
    [...el.querySelectorAll(".fa-dots li")].forEach((d, k) => { d.className = k < i ? "on" : k === i ? "now" : ""; });
    $(".fa-back").disabled = i === 0;
    $(".fa-next span").textContent = s.last ? T.done : T.next;
    $(".fa-next small") && ($(".fa-next small").textContent = s.last ? "Done" : "Next");
    $(".fa-next").classList.toggle("is-done", !!s.last);
    $("#fa-step").classList.remove("in"); void $("#fa-step").offsetWidth; $("#fa-step").classList.add("in");
    if (!voice) return;
    hush(); listen.cancel();
    const line = s.last ? LAST.en : lang === "en" ? s.en : s[lang];
    speak(line, s.last ? "en" : lang).then(() => (my === token && open ? hear(my) : null));
  }
  // after each spoken step: listen for "aage / next / pudhe", "peeche", "phir se"; silence moves on by itself
  async function hear(my) {
    if (all[i].last) return;
    if (!support().stt) { setTimeout(() => my === token && open && show(i + 1), 2500); return; }
    const r = await listen({ lang, timeout: 7000 });
    if (my !== token || !open) return;
    const said = (r.alts || []).join(" | ");
    if (WORDS.again.test(said)) show(i);
    else if (WORDS.back.test(said)) show(i - 1);
    else if (WORDS.done.test(said) && all[i].last) close();
    else if (r.alts || r.silent) show(i + 1);
  }
  function close() {
    if (!open) return;
    open = null; token++; clearInterval(timer); hush(); listen.cancel();
    document.removeEventListener("keydown", onKey, true);
    document.documentElement.classList.remove("fa-lock");
    el.remove();
    try { prevFocus && prevFocus.focus(); } catch {}
  }
  const next = () => (all[i].last ? close() : show(i + 1));
  function onKey(e) {
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (e.key === "ArrowRight") { e.preventDefault(); next(); return; }
    if (e.key === "ArrowLeft") { e.preventDefault(); show(i - 1); return; }
    if (e.key === "Tab") {
      const f = [...el.querySelectorAll("a[href], button:not([disabled])")];
      const k = f.indexOf(document.activeElement);
      if (e.shiftKey && k <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && k === f.length - 1) { e.preventDefault(); f[0].focus(); }
      else if (k < 0) { e.preventDefault(); f[0].focus(); }
    }
  }
  document.addEventListener("keydown", onKey, true);
  $(".fa-x").addEventListener("click", close);
  $(".fa-next").addEventListener("click", next);
  $(".fa-back").addEventListener("click", () => show(i - 1));
  $(".fa-again").addEventListener("click", () => show(i));
  let x0 = null;
  $(".fa-body").addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  $(".fa-body").addEventListener("touchend", (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50) (dx < 0 ? next() : show(i - 1)); }, { passive: true });
  open = { el, close };
  show(0);
  $(".fa-next").focus();
  return open;
}
export const closeFirstAid = () => open && open.close();
