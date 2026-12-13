// The home page replays a real visit: the same reader and rules as the app, fed a
// sample visit word by word. At each pause the reader runs on what was heard so far,
// the record sheet types in what it found, and the body view draws it on the baby.
// Then the rules run and the referral opens.
import { understand } from "./understand.js";
import { checkRecord, RULE_TABLE } from "./rules.js";
import { mountChrome, esc } from "./ui.js";
import { mountBody } from "./body.js";

mountChrome("/");
const $ = (id) => document.getElementById(id);

// counts on the page come from the rule table itself
const OUR_CHOICE = /not re-checked by us|gives no number|used here after delivery|used here$|chosen by us/i;
document.querySelectorAll("[data-rules]").forEach((e) => (e.textContent = RULE_TABLE.length));
document.querySelectorAll("[data-choice]").forEach((e) => (e.textContent = RULE_TABLE.filter((r) => OUR_CHOICE.test(String(r.source || "").trim())).length));

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const TEXT = "Sunita ka baby, saat din ka hai. Wajan ek kilo saat sau gram. Doodh kam pee raha hai, aur pasli chal rahi hai.";
const WORDS = [];
TEXT.replace(/\S+/g, (w, i) => { WORDS.push({ w, s: i, e: i + w.length }); return w; });
const FIRST = WORDS.findIndex((x) => /\.$/.test(x.w)); // the end of the first sentence

const FEED = { good: "Well", poor: "Less", none: "Not feeding" };
const FIELDS = [
  { k: "name", label: "Mother's name", get: (r) => r.name },
  { k: "day", label: "Baby's age", get: (r) => r.day, unit: "days" },
  { k: "weight_g", label: "Weight", get: (r) => r.weight_g, unit: "g" },
  { k: "temp_c", label: "Temperature", get: (r) => r.temp_c, unit: "°C" },
  { k: "resp_rate", label: "Breaths a minute", get: (r) => r.resp_rate, unit: "/min" },
  { k: "feeding", label: "Feeding", get: (r) => FEED[r.feeding] },
  { k: "symptoms.chest_indrawing", label: "Chest indrawing", get: (r) => (r.symptoms?.chest_indrawing === true ? "Yes" : r.symptoms?.chest_indrawing === false ? "No" : null) },
];
FIELDS.forEach((f, i) => (f.no = i + 1));
const BY = Object.fromEntries(FIELDS.map((f) => [f.k, f]));
const FIELD_OF = { nb_very_low_weight: "weight_g", nb_low_weight: "weight_g", nb_chest_indrawing: "symptoms.chest_indrawing", nb_poor_feeding: "feeding", nb_fast_breathing: "resp_rate", nb_fever: "temp_c", nb_hypothermia: "temp_c" };
const CHIP = { nb_very_low_weight: "Under 1800 g", nb_low_weight: "Under 2500 g" };
const ic = (d, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  mic: ic('<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>'),
  check: ic('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  alert: ic('<path d="M12 4.5 21 19.5H3z"/><path d="M12 10v4.5M12 17.2v.1"/>', 12),
  phone: ic('<path d="M6.5 4h3l1.5 4-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15.5 15.5 0 0 1 4.5 6a2 2 0 0 1 2-2z"/>', 16),
  sent: ic('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 15),
};

/* ---------- build the sheet once ---------- */
const heroDemo = $("hero-demo");
const stage = $("demo"), said = $("d-said"), fieldsEl = $("d-fields"), ticks = $("d-ticks"), cap = $("d-cap"), wave = $("d-wave"), tick = $("d-tick");
for (const f of FIELDS) {
  const el = document.createElement("div");
  el.className = "fld empty"; el.tabIndex = 0; el.dataset.f = f.k;
  el.innerHTML = `<div class="fh"><span class="fl">${f.label}</span></div><div class="fv"><span class="v"></span><span class="caret"></span>${f.unit ? `<span class="u">${f.unit}</span>` : ""}</div><div class="fs"></div>`;
  fieldsEl.appendChild(el);
  f.el = el; f.fh = el.querySelector(".fh"); f.v = el.querySelector(".v"); f.fs = el.querySelector(".fs");
  const t = document.createElement("i"); ticks.appendChild(t); f.tk = t;
  el.addEventListener("pointerenter", () => hot(f.k)); el.addEventListener("pointerleave", () => hot(null));
  el.addEventListener("focus", () => hot(f.k)); el.addEventListener("blur", () => hot(null));
}
said.addEventListener("pointerover", (e) => { const s = e.target.closest(".src"); if (s && s.dataset.f !== S.hot) hot(s.dataset.f); });
said.addEventListener("pointerleave", () => hot(null));
const BARS = [];
for (let i = 0; i < 22; i++) { const b = document.createElement("i"); wave.appendChild(b); BARS.push(b); }
const bodyUpdate = mountBody($("d-body"), { instruments: false }); // the sheet carries the values; no dials repeating them
bodyUpdate({ type: "newborn", record: { type: "newborn" }, flags: [] });

/* ---------- state ---------- */
let S;
const fresh = () => ({ w: 0, rec: null, ev: {}, flags: [], shown: [], val: {}, typed: {}, caret: null, mode: "idle", done: false, banner: false, saved: false, t: "0:00", hot: null });
S = fresh();
const full = (k) => S.val[k] != null && S.typed[k] === String(S.val[k]).length;
function levelOf(k) {
  let lv = null, chip = null;
  for (const f of S.shown) if (FIELD_OF[f.code] === k) { const l = f.severity === "refer_now" ? "danger" : "watch"; if (lv !== "danger") { lv = l; chip = CHIP[f.code] || (l === "danger" ? "Danger sign" : "Watch"); } }
  return { lv, chip };
}
function hot(k) { S.hot = k; paintSaid(); FIELDS.forEach((f) => f.el.classList.toggle("hot", f.k === k)); }

/* her words: underlined where a field came from (the body's pins carry the numbers) */
function paintSaid() {
  if (!S.w) { said.innerHTML = `<span class="ph">Her words appear here as she speaks.</span>`; return; }
  const end = WORDS[S.w - 1].e, text = TEXT.slice(0, end);
  const freshAt = S.mode === "listening" ? WORDS[Math.max(0, S.w - 2)].s : end;
  const spans = Object.entries(S.ev).filter(([k, e]) => e && BY[k] && S.typed[k] != null && e.end <= end).map(([k, e]) => ({ k, ...e })).sort((a, b) => a.start - b.start);
  const cuts = new Set([0, end, freshAt]); spans.forEach((s) => { cuts.add(s.start); cuts.add(s.end); });
  const pts = [...cuts].filter((x) => x <= end).sort((a, b) => a - b);
  let out = "";
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], sp = spans.find((s) => s.start <= a && b <= s.end);
    let seg = esc(text.slice(a, b));
    if (a >= freshAt) seg = `<span class="fresh">${seg}</span>`;
    if (sp) {
      const lv = full(sp.k) ? levelOf(sp.k).lv : null;
      seg = `<span class="src${lv ? " " + lv : ""}${S.hot === sp.k ? " hl" : ""}" data-f="${sp.k}">${seg}</span>`;
    }
    out += seg;
  }
  said.innerHTML = out;
}

/* the capsule's running words: only whole words that fit, the newest at the right */
function fitTick() {
  const recent = WORDS.slice(Math.max(0, S.w - 8), S.w);
  tick.innerHTML = recent.map((x, i, a) => `<span class="${i >= a.length - 2 ? "n" : ""}">${esc(x.w)}&nbsp;</span>`).join("");
  const room = tick.clientWidth - 18;
  if (room <= 0) return;
  let used = [...tick.children].reduce((s, c) => s + c.offsetWidth, 0);
  while (used > room && tick.children.length > 1) { used -= tick.firstElementChild.offsetWidth; tick.firstElementChild.remove(); }
}

function render() {
  paintSaid();
  let filled = 0, missing = 0;
  for (const f of FIELDS) {
    const v = S.val[f.k], n = S.typed[f.k], has = v != null && n > 0, isFull = full(f.k);
    f.v.textContent = has ? String(v).slice(0, n) : "";
    f.el.classList.toggle("empty", !has);
    f.el.classList.toggle("typing", S.caret === f.k);
    const { lv, chip } = isFull ? levelOf(f.k) : {};
    f.el.classList.toggle("danger", lv === "danger"); f.el.classList.toggle("watch", lv === "watch");
    let flag = f.fh.querySelector(".flag");
    if (lv && !flag) { flag = document.createElement("span"); flag.className = "flag"; f.fh.appendChild(flag); }
    if (flag && !lv) flag.remove();
    if (flag && lv) flag.innerHTML = (lv === "danger" ? I.alert : "") + esc(chip);
    if (isFull) { f.fs.textContent = ""; filled++; }
    else if (S.done && v == null) { f.fs.innerHTML = `<span class="miss">Not said</span>`; missing++; }
    else f.fs.textContent = "";
    f.tk.className = isFull ? (lv === "danger" ? "d" : lv === "watch" ? "wt" : "f") : "";
  }
  $("d-count").textContent = `${filled}/${FIELDS.length}`;
  const tag = $("d-tag");
  if (S.banner) { tag.textContent = "Go now"; tag.className = "d-tag red"; }
  else { tag.textContent = S.done ? `${missing} missing` : "Draft"; tag.className = "d-tag"; }
  $("d-ref").classList.toggle("on", S.banner);
  $("d-board").classList.toggle("on", S.banner);
  $("d-gloss").classList.toggle("on", S.done);
  stage.classList.toggle("fired", S.banner);
  // the floating cards around the window follow the replay: the map lights at the verdict, the board toast at the save
  if (heroDemo) { heroDemo.dataset.phase = S.mode; heroDemo.classList.toggle("fired", S.banner); }
  $("d-meta").textContent = S.w ? `Hindi, ${S.t}` : "Hindi";
  // the voice capsule
  cap.dataset.mode = S.mode;
  $("d-mic").innerHTML = S.mode === "checking" ? `<span class="spin"></span>` : S.mode === "ready" || S.mode === "saved" ? I.check : I.mic;
  $("d-tm").textContent = S.mode === "listening" ? S.t : "";
  if (S.mode === "listening") fitTick();
  $("d-lbl").innerHTML = { idle: "Speak the visit<em>in Hindi</em>", checking: "Checking government rules", ready: "Visit heard<em>Say “save karo”</em>", saved: "Saved<em>Sent to the nurse</em>", listening: "" }[S.mode];
}

/* the referral, from the rules that fired: the action and the source, not the values again */
function alertHTML() {
  const refer = S.flags.filter((f) => f.severity === "refer_now");
  if (!refer.length) return "";
  const urgent = refer.some((f) => f.urgent);
  return `<div class="alert refer ${urgent ? "urgent" : ""} d-alert"><div class="alert-head"><span class="stamp ${urgent ? "urgent" : ""}">${urgent ? "GO NOW · 108" : "REFER TODAY"}</span><span class="ah-sub">${refer.length} danger sign${refer.length > 1 ? "s" : ""}</span><span class="ah-sent">${I.sent}Sent to the nurse's board</span></div>
    <div class="d-alert-b"><p class="alert-do" lang="hi-Latn">Bachche ki pasli chal rahi hai. Abhi aspataal le jaiye.<small class="en-line" lang="en">Take the baby to the newborn unit (SNCU) now. Call 108, the free ambulance.</small></p>
    <span class="btn call" aria-hidden="true">${I.phone}Call 108</span>
    <p class="d-src">Source<b>SSBSK newborn guidelines 2026, table 3.3</b></p></div></div>`;
}

/* the body: what was heard so far; the rules' colour lands all at once, at the verdict */
function drawBody(listening) {
  bodyUpdate({ type: "newborn", record: S.rec || { type: "newborn" }, flags: S.shown, evidence: S.ev, text: TEXT.slice(0, S.w ? WORDS[S.w - 1].e : 0), listening, asking: null });
}
/* run the reader on what was heard so far */
function commit(i) {
  const { record, evidence } = understand(TEXT.slice(0, WORDS[i].e), "newborn");
  S.rec = record; S.ev = evidence || {}; S.flags = checkRecord(record);
  const fresh = [];
  for (const f of FIELDS) { const v = f.get(record); if (v != null && S.val[f.k] !== v) { S.val[f.k] = v; fresh.push(f.k); } }
  drawBody(true);
  return fresh;
}

let alive = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function typeField(k, run) {
  const v = String(S.val[k]);
  S.typed[k] = 0; S.caret = k; render();
  await sleep(140);
  for (let i = 1; i <= v.length; i++) { if (run !== alive) return; S.typed[k] = i; render(); await sleep(k === "name" ? 70 : 105); }
  await sleep(180);
  if (S.caret === k) S.caret = null;
  render();
}
/* every panel back to empty in one go: the stage fades out, resets with no transitions, and fades back */
async function blank(run) {
  stage.classList.add("blank");
  await sleep(320); if (run !== alive) return false;
  stage.classList.add("snap");
  S = fresh(); $("demo-alert").innerHTML = "";
  bodyUpdate({ type: "newborn", record: { type: "newborn" }, flags: [] });
  render();
  await sleep(380); // the body's pins finish leaving while the stage is hidden
  stage.classList.remove("snap");
  requestAnimationFrame(() => stage.classList.remove("blank")); // fade back in (it was never removed: the hero vanished after one loop)
  return run === alive;
}
async function story() {
  const run = ++alive;
  let start = 0;
  // the first time, start one sentence in, so the first screen already shows the reader at work
  S = fresh(); S.mode = "listening"; S.w = FIRST + 1; S.t = "0:02";
  commit(FIRST);
  for (const f of FIELDS) if (S.val[f.k] != null) S.typed[f.k] = String(S.val[f.k]).length;
  render();
  start = FIRST + 1;
  for (let loop = 0; ; loop++) {
    if (loop) {
      if (!(await blank(run))) return;
      await sleep(700); if (run !== alive) return;
      start = 0;
    }
    S.mode = "listening"; render();
    const t0 = performance.now() - (start ? 2000 : 0);
    const clock = setInterval(() => { S.t = `0:0${Math.min(9, Math.floor((performance.now() - t0) / 1000))}`; $("d-meta").textContent = `Hindi, ${S.t}`; $("d-tm").textContent = S.mode === "listening" ? S.t : ""; }, 250);
    const pend = [];
    await sleep(start ? 250 : 400);
    for (let i = start; i < WORDS.length; i++) {
      if (run !== alive) { clearInterval(clock); return; }
      S.w = i + 1; render();
      if (/[.,]$/.test(WORDS[i].w)) for (const k of commit(i)) pend.push(sleep(160).then(() => typeField(k, run)));
      await sleep(/[.,]$/.test(WORDS[i].w) ? 430 : 260);
    }
    await Promise.all(pend);
    clearInterval(clock);
    await sleep(400);
    S.done = true; S.mode = "checking"; render(); drawBody(false);
    await sleep(1200);
    S.shown = S.flags; $("demo-alert").innerHTML = alertHTML();
    S.banner = true; S.mode = "ready"; render(); drawBody(false);
    await sleep(3400);
    S.saved = true; S.mode = "saved"; render();
    await sleep(3800);
  }
}

/* the capsule's waveform */
const amp = new Array(BARS.length).fill(3);
const seed = (i) => { const x = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };
let visible = true;
if ("IntersectionObserver" in window) new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(stage);
function waveFrame(time) {
  requestAnimationFrame(waveFrame);
  if (!visible || document.hidden || S.mode !== "listening") return;
  for (let i = 0; i < BARS.length; i++) {
    const env = 0.55 + 0.45 * Math.sin(time / 310 + i * 0.5) * Math.sin(time / 870);
    const target = 4 + 20 * Math.abs(env) * (0.35 + 0.65 * seed(i + Math.floor(time / 90)));
    amp[i] += (target - amp[i]) * 0.3;
    BARS[i].style.height = `${amp[i].toFixed(1)}px`;
  }
}

if (reduce) {
  // one still frame: the whole visit read, the rules run, the referral open
  S = fresh(); S.w = WORDS.length; commit(WORDS.length - 1);
  for (const f of FIELDS) if (S.val[f.k] != null) S.typed[f.k] = String(S.val[f.k]).length;
  S.done = true; S.banner = true; S.mode = "ready"; S.t = "0:07"; S.shown = S.flags;
  $("demo-alert").innerHTML = alertHTML(); render(); drawBody(false);
} else { story(); requestAnimationFrame(waveFrame); }

/* ---------- below the hero: three small interactive moments ---------- */
const seen = (el, fn, opts = { threshold: 0.35 }) => {
  if (!el) return;
  if (!("IntersectionObserver" in window)) return fn(true);
  new IntersectionObserver((es) => es.forEach((e) => fn(e.isIntersecting)), opts).observe(el);
};

/* 19 in every 1,000: a field of 1,000 dots, 19 marked (spread by a fixed seed, so it never jumps) */
(function dots() {
  const host = $("dots"); if (!host) return;
  const COLS = 40, ROWS = 25, P = 10, MARK = 19;
  let s = 1213141; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647); rnd(); rnd();
  const marked = new Set(); while (marked.size < MARK) marked.add(Math.floor(rnd() * COLS * ROWS));
  let out = "", halos = "", k = 0;
  for (let i = 0; i < COLS * ROWS; i++) {
    const x = (i % COLS) * P + P / 2, y = Math.floor(i / COLS) * P + P / 2;
    if (marked.has(i)) {
      out += `<circle class="m${reduce ? "" : " wait"}" cx="${x}" cy="${y}" r="3.3" style="transition-delay:${(k++ * 70)}ms"/>`;
      halos += `<circle class="halo" cx="${x}" cy="${y}" r="7"/>`;
    } else out += `<circle cx="${x}" cy="${y}" r="2.3"/>`;
  }
  host.innerHTML = `<svg viewBox="0 0 ${COLS * P} ${ROWS * P}" aria-hidden="true" focusable="false">${out}${halos}</svg>`;
  if (reduce) { host.classList.add("on"); return; }
  let done = false;
  seen(host, (v) => { if (!v || done) return; done = true; host.querySelectorAll("circle.wait").forEach((c) => c.classList.remove("wait")); host.classList.add("on"); });
})();

/* her words onto the visit form: each phrase is read live by the same reader, and the
   words it read are underlined where the value came from */
(function converter() {
  const box = $("conv"); if (!box) return;
  const chips = [...box.querySelectorAll(".conv-chips button")], q = $("cv-q"), note = $("cv-note"), rows = $("cv-rows");
  const FORMS = {
    newborn: { name: "Newborn home visit", src: "SSBSK 2026, Form 3 (ASHA)", what: "newborn visit", rows: [
      ["weight_g", "Weight (grams)", (r) => r.weight_g, "g"],
      ["temp_c", "Temperature", (r) => r.temp_c, "°C"],
      ["resp_rate", "Breaths in one minute", (r) => r.resp_rate, "/min"],
    ] },
    anc: { name: "Pregnancy visit", src: "MCP card, antenatal", what: "pregnancy visit", rows: [
      ["bp_sys", "Blood pressure", (r) => (r.bp_sys != null && r.bp_dia != null ? `${r.bp_sys}/${r.bp_dia}` : null), "mmHg"],
      ["hb", "Haemoglobin (Hb)", (r) => r.hb, "g/dL"],
      ["weight_kg", "Weight (kg)", (r) => r.weight_kg, "kg"],
    ] },
  };
  const fmt = (v) => (typeof v === "number" && v >= 1000 ? v.toLocaleString("en-IN") : String(v));
  let at = 0, user = false, on = false, hover = false, typing = 0;
  const show = (i) => {
    at = i; const b = chips[i], text = b.textContent, F = FORMS[b.dataset.t] || FORMS.newborn;
    chips.forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    const { record, evidence } = understand(text, b.dataset.t);
    // underline the words the value was read from
    const spans = Object.values(evidence || {}).filter(Boolean).sort((x, y) => x.start - y.start);
    let out = "", k = 0;
    for (const s of spans) { if (s.start < k) continue; out += esc(text.slice(k, s.start)) + `<span class="ev">${esc(text.slice(s.start, s.end))}</span>`; k = s.end; }
    q.innerHTML = out + esc(text.slice(k)); q.lang = b.lang || "en";
    note.textContent = `${b.dataset.note}, ${F.what}`;
    $("cv-fn").textContent = F.name; $("cv-fs").textContent = F.src;
    rows.innerHTML = F.rows.map(([key, label, get, unit]) => {
      const v = get(record);
      return `<div class="${v != null ? "on" : ""}"><dt>${label}</dt><dd>${v != null ? `<span class="fv-t" data-v="${esc(fmt(v))}">${reduce ? esc(fmt(v)) : ""}</span><small>${unit}</small>` : ""}</dd></div>`;
    }).join("");
    if (!reduce) {
      q.classList.remove("swap"); void q.offsetWidth; q.classList.add("swap");
      const t = rows.querySelector(".fv-t"), run = ++typing;
      if (t) { const v = t.dataset.v; let n = 0; const step = () => { if (run !== typing) return; t.textContent = v.slice(0, ++n); if (n < v.length) setTimeout(step, 85); }; setTimeout(step, 260); }
    }
  };
  chips.forEach((c, i) => c.addEventListener("click", () => { user = true; show(i); }));
  box.addEventListener("pointerenter", () => (hover = true)); box.addEventListener("pointerleave", () => (hover = false));
  show(0);
  if (reduce) return;
  seen(box, (vis) => (on = vis));
  setInterval(() => { if (on && !user && !hover && !document.hidden && !box.contains(document.activeElement)) show((at + 1) % chips.length); }, 3200);
})();

/* results: written text, then real speech through two mics; the danger visits as squares */
(function results() {
  const btns = [...document.querySelectorAll(".seg button")], n = $("res-n"), c = $("res-c");
  const bars = [...document.querySelectorAll("#res-bars .rb")], dn = $("res-dn"), dc = $("res-dc"), sq = $("res-sq");
  const squares = (b) => {
    const caught = +b.dataset.caught, of = +b.dataset.of;
    sq.innerHTML = Array.from({ length: of }, (_, i) => `<i class="${i < caught ? "" : "miss"}" style="animation-delay:${reduce ? 0 : i * 14}ms"></i>`).join("");
  };
  const pick = (b, anim) => {
    const i = btns.indexOf(b);
    btns.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    bars.forEach((x, j) => x.classList.toggle("on", j === i));
    n.textContent = b.dataset.n; c.textContent = b.dataset.c;
    dn.textContent = `${b.dataset.caught} of ${b.dataset.of}`; dc.textContent = b.dataset.dc;
    squares(b);
    if (anim && !reduce) for (const el of [n, dn]) { el.classList.remove("swap"); void el.offsetWidth; el.classList.add("swap"); }
  };
  btns.forEach((b) => b.addEventListener("click", () => pick(b, true)));
  if (btns[0]) pick(btns[0], false);
})();

/* the nurse's board: when it scrolls in, the new referral arrives at the top */
(function board() {
  const peek = $("board-peek"); if (!peek || reduce) return;
  const fresh = peek.querySelector(".bp-new");
  peek.classList.add("wait");
  let done = false;
  seen(peek, (v) => {
    if (!v || done) return; done = true;
    setTimeout(() => { peek.classList.remove("wait"); peek.classList.add("arrived"); setTimeout(() => fresh.classList.add("settle"), 1400); }, 350);
  });
})();

/* her words: visits from the unseen test set, each read live by the same reader and rules */
(function lines() {
  const host = $("lines"), track = $("lines-track"); if (!host || !track) return;
  const PICK = ["h-nb-001", "h-anc-012", "h-nb-015", "h-anc-001", "h-nb-023", "h-pnc-001", "h-nb-003", "h-anc-004"];
  const LANG = { hi: "Hindi", mr: "Marathi", en: "English" };
  const TYPE = { newborn: "newborn visit", anc: "pregnancy visit", pnc: "after-birth visit" };
  const FEEDS = { good: "Feeding well", poor: "Feeding less", none: "Not feeding" };
  const SYM = { cold_to_touch: "Cold to touch", bleeding: "Bleeding", abdominal_pain: "Belly pain", fever: "Fever", vomiting: "Vomiting", chest_indrawing: "Chest indrawing" };
  const chipsOf = (r) => {
    const out = [];
    if (r.day != null) out.push(`Day ${r.day}`);
    if (r.month != null) out.push(`Month ${r.month}`);
    if (r.weeks != null) out.push(`${r.weeks} weeks`);
    if (r.weight_g != null) out.push(`${r.weight_g} g`);
    if (r.temp_c != null) out.push(`${r.temp_c} °C`);
    if (r.resp_rate != null) out.push(`${r.resp_rate}/min`);
    if (r.bp_sys != null && r.bp_dia != null) out.push(`BP ${r.bp_sys}/${r.bp_dia}`);
    if (r.feeding && FEEDS[r.feeding]) out.push(FEEDS[r.feeding]);
    if (r.fetal_movement === "normal") out.push("Baby moving");
    for (const [k, v] of Object.entries(r.symptoms || {})) if (v === true && SYM[k]) out.push(SYM[k]);
    return out;
  };
  fetch("/data/realspeech-cards.json").then((x) => x.json()).then((d) => {
    const byId = Object.fromEntries((d.cards || []).map((c) => [c.id, c]));
    const items = PICK.map((id) => byId[id]).filter(Boolean).map((c) => {
      const { record } = understand(c.read, c.type);
      const flags = checkRecord(record);
      const seenT = new Set();
      const fl = flags.filter((f) => !seenT.has(f.title) && seenT.add(f.title)).slice(0, 2)
        .map((f) => `<span class="${f.severity === "refer_now" ? "d" : "w"}">${esc(f.title)}</span>`).join("");
      return `<div class="ln"><p lang="${c.lang === "en" ? "en" : c.lang + "-Latn"}"><span class="ln-l" lang="en">${LANG[c.lang] || ""}, ${TYPE[c.type] || "visit"}</span>${esc(c.read)}</p><div class="ln-c">${fl}${chipsOf(record).map((t) => `<span>${esc(t)}</span>`).join("")}</div></div>`;
    }).join("");
    if (!items) return;
    track.innerHTML = items + (reduce ? "" : `<div class="lines-dup" aria-hidden="true" style="display:contents">${items}</div>`);
    if (reduce) { host.tabIndex = 0; return; }
    seen(host, (v) => host.classList.toggle("run", v), { threshold: 0 });
  }).catch(() => {});
})();
