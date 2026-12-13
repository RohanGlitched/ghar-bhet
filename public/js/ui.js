// Shared page furniture: top bar, phone bottom bar, footer, theme.
export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export async function api(path, body) {
  // a stalled 2G link never leaves "Saving…" on screen: after 12 s the call fails and the visit goes to the outbox
  const signal = typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(body ? 12000 : 15000) : undefined;
  const r = await fetch(path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal } : { signal });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || "The server didn't answer. Check the connection and try again."), { status: r.status });
  return data;
}
export function ago(t) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60); if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24); return d === 1 ? "yesterday" : `${d} days ago`;
}

const svgI = (d, w = 18) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const LOGO = `<span class="mk">${svgI('<path d="M4 11.5 12 5l8 6.5"/><path d="M9 19v-3.5a3 3 0 0 1 6 0V19"/><path d="M6.5 10v9h11v-9"/>')}</span>`;
const MOON = svgI('<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>');
const SUN = svgI('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>');
const MIC = svgI('<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v2.5"/>', 16);
const I = {
  visit: svgI('<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v2.5"/>', 22),
  anm: svgI('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9.5 4.5v15M3.5 9.5h17"/>', 22),
  ev: svgI('<path d="M5 19.5V10M10 19.5V5M15 19.5v-7M20 19.5V8"/>', 22),
  home: svgI('<path d="M4 11.5 12 5l8 6.5"/><path d="M9 19v-3.5a3 3 0 0 1 6 0V19"/><path d="M6.5 10v9h11v-9"/>', 22),
};
/* One glossary for every page that shows health-system words. */
export const GLOSSARY = [
  ["ASHA", "Accredited Social Health Activist: the village health worker who visits homes."],
  ["ANM", "Auxiliary nurse-midwife: the nurse the ASHA reports to."],
  ["Refer today", "She or the baby must be seen at a hospital today."],
  ["Go now · 108", "Urgent: go at once. 108 is the free ambulance; 102 is free transport for pregnant women and babies."],
  ["PHC", "Primary health centre: the nearest government clinic with a doctor."],
  ["FRU", "First referral unit: a hospital that can handle emergency births and blood transfusion."],
  ["SNCU / NBSU", "Newborn care units: SNCU at the district hospital, NBSU at the block hospital."],
  ["ANC", "Antenatal care: a pregnancy check-up."],
  ["BP", "Blood pressure, written as top/bottom, for example 140/90."],
  ["Hb", "Haemoglobin, from a blood test. Low Hb means anaemia."],
  ["PPH / APH", "Heavy bleeding after / before a delivery."],
  ["PMSMA", "Free monthly pregnancy check-up by a doctor on the 9th of each month."],
  ["HBNC", "Home Based Newborn Care: the ASHA's newborn home-visit programme."],
  ["SSBSK", "Samagra Shishu Bal Swasthya Karyakram: India's 2026 newborn and child home-visit guidelines."],
  ["MCP card", "The Mother and Child Protection card every pregnant woman gets; it holds her and the baby's records."],
  ["CHO", "Community health officer at a health and wellness centre."],
  ["JSSK", "The government's free mother and child scheme, including transport."],
  ["MoHFW", "India's Ministry of Health and Family Welfare."],
];
/**
 * One referral alert body, the same on the visit page, the slip and the board:
 * the action once in big type, one "On the way" list, then each sign as a short
 * line with a "Why" toggle. Lower-level groups are context under the highest.
 * `groups` comes from groupAlerts() in ask.js.
 */
/** A random id for this browser, so the public demo board can show its own saves only. */
// Room mode: /visit?room=jury3 on many phones and /anm?room=jury3 on the projector share one board.
// The room sticks for this tab (sessionStorage) so moving between pages keeps it; ?room=off leaves it.
export function roomCode() {
  try {
    const q = new URLSearchParams(location.search).get("room");
    if (q !== null) { if (q.toLowerCase() === "off") sessionStorage.removeItem("gb-room"); else if (/^[a-z0-9]{3,20}$/i.test(q)) sessionStorage.setItem("gb-room", q.toLowerCase()); else sessionStorage.removeItem("gb-room"); }
    return sessionStorage.getItem("gb-room");
  } catch { return null; }
}
export function sessionId() {
  const room = roomCode();
  if (room) return `room-${room}`;
  let s = store.get("gb-sid");
  if (!s || typeof s !== "string") { s = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); store.set("gb-sid", s); }
  return s;
}
const AMBULANCE = `<svg class="pict" width="28" height="28" viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 22V11h15v11M18 14h6l4 5v3H3"/><circle cx="9" cy="23" r="2.5" fill="currentColor"/><circle cx="23" cy="23" r="2.5" fill="currentColor"/><path d="M10.5 13.5v5M8 16h5"/></svg>`;
const HOSPITAL = `<svg class="pict" width="28" height="28" viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M5 28V9h22v19M3 28h26"/><path d="M16 12v8M12 16h8"/></svg>`;
const PHONE = `<svg class="ic" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/></svg>`;
/**
 * One referral alert body, the same on the visit page, the slip and the board.
 * By default it shows only one big action line (her language when given, the
 * English under it) and a large call + "hear again" pair; "On the way" and the
 * signs that fired sit behind a "Kyun? / Why" disclosure (open on the slip, for
 * print). Lower-level groups are context under the highest. `groups` comes
 * from groupAlerts() in ask.js.
 */
/** Thoughts of self-harm lead the group: stay with her and call Tele-MANAS 14416, not the ambulance. */
export const QUIET_WHERE = "Stay with her; nurse or doctor now; Tele-MANAS 14416";
const QUIET_CODES = new Set(["anc_self_harm", "pnc_self_harm"]);
/** True when the lead flag of a group (or the first of a flag list, or a list of codes) is a quiet one. */
export function isQuiet(x) {
  if (!x) return false;
  if (Array.isArray(x)) { const f = x[0]; return typeof f === "string" ? QUIET_CODES.has(f) : !!f && (QUIET_CODES.has(f.code) || (f.quiet === true && f.urgent === true) || f.where === QUIET_WHERE); }
  return x.where === QUIET_WHERE || isQuiet(x.flags || []);
}
export function referHTML(groups, { why = true, main = null, otw = null, open = false, hear = "", title = "", doLine = true, actions = true } = {}) {
  if (!groups || !groups.length) return "";
  const [top, ...rest] = groups;
  // the visit page in English mode says "Why" alone
  const english = typeof document !== "undefined" && !!document.querySelector('.lang-seg [data-lang="en"][aria-pressed="true"]');
  const cap = (x) => String(x).charAt(0).toUpperCase() + String(x).slice(1);
  // the reason without repeating the sign's own name ("Signs of sepsis: signs of sepsis: ...")
  const reasonText = (f) => { const w = String(f.why || ""), t = String(f.title || ""); return w.toLowerCase().startsWith(t.toLowerCase()) ? w.slice(t.length).replace(/^[\s:,.-]+/, "") : w; };
  const line = (f) => `<li><b>${esc(f.title)}</b>${reasonText(f) ? `: ${esc(reasonText(f))}` : ""}`
    + `${f.from === "transcript" ? ' <span class="pill watch">heard in what was said</span>' : ""}${f.conflict ? ' <span class="pill watch">said in the visit, record disagrees: nurse to check</span>' : ""}`
    + `${why && f.source ? `<span class="src" title="${esc(f.code ? `rule id ${f.code}` : "")}">Source: ${esc(f.source)}</span>` : ""}</li>`;
  const otwList = Array.isArray(otw) ? otw : otw ? String(otw).replace(/\.\s*$/, "").split(/,\s*/) : null;
  const otwHTML = otwList && otwList.length ? `<div class="otw"><b>Raste mein · On the way</b><ul>${otwList.map((x) => `<li>${esc(cap(x))}</li>`).join("")}</ul><small class="en-line">${esc(top.onTheWay.map(cap).join(". "))}</small></div>`
    : top.onTheWay && top.onTheWay.length ? `<div class="otw"><b>On the way</b><ul>${top.onTheWay.map((x) => `<li>${esc(cap(x))}</li>`).join("")}</ul></div>` : "";
  const quiet = isQuiet(top);
  // "Raste mein kya karein": opens the step-by-step first-aid guide (firstaid.js, loaded on the first tap)
  // (board records carry only the rule code: firstaid.js looks the cited line up by code; heavy bleeding needs the
  // day after birth to pick its line, so without it that flag gives no guide)
  const faFlags = groups.flatMap((g) => g.flags || []).filter((f) => (f.severity || "refer_now") === "refer_now" && ((typeof f.onTheWay === "string" && f.onTheWay) || (f.urgent && f.code && f.code !== "pnc_heavy_bleeding")))
    .map((f) => ({ code: f.code, title: f.title, onTheWay: typeof f.onTheWay === "string" ? f.onTheWay : undefined, source: f.source }));
  let faBtn = "";
  if (top.urgent && !quiet && faFlags.length && typeof document !== "undefined") {
    const seen = (globalThis.__gbReferAt ||= {}), key = faFlags.map((f) => f.code).join(",");
    const fa = { flags: faFlags, title: (top.flags.find((f) => f.urgent) || top.flags[0] || {}).title || "", at: (seen[key] ||= Date.now()) };
    faBtn = `<button type="button" class="fa-open" data-fa="${esc(JSON.stringify(fa))}"><span class="fa-ic"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg></span><span class="fa-lbl">Raste mein kya karein<small>What to do on the way</small></span><svg class="fa-go" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></button>`;
    if (!document.getElementById("fa-css")) document.head.append(Object.assign(document.createElement("link"), { id: "fa-css", rel: "stylesheet", href: "/css/firstaid.css" }));
    if (!globalThis.__gbFaWired) {
      globalThis.__gbFaWired = true;
      document.addEventListener("click", (e) => { const b = e.target.closest?.(".fa-open"); if (b) { e.preventDefault(); e.stopPropagation(); import("/js/firstaid.js").then((m) => m.openFirstAid(b)); } }, true);
    }
  }
  const call = quiet ? `<a class="btn call quiet" href="tel:14416">${PHONE}<span>Call 14416 (Tele-MANAS)<small class="en-line">free, 24 hours</small></span></a>`
    : top.urgent ? `<a class="btn call" href="tel:108">${PHONE}<span>Call 108<small class="en-line">free ambulance</small></span></a>` : `<a class="btn call soft" href="tel:102">${PHONE}<span>Call 102<small class="en-line">free transport</small></span></a>`;
  // when the main line is in Roman Hindi or Marathi, its English meaning goes right under it, then where to go
  const lead = main ? ([...(top.flags || [])].sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0))[0] || {}).say?.en : null;
  const mainEn = lead ? String(lead).replace(/one zero eight/gi, "108").replace(/one zero two/gi, "102").replace(/one four four one six/gi, "14416") : "";
  return (doLine ? `<p class="alert-do${quiet ? " quiet" : ""}">${top.urgent && !quiet ? AMBULANCE : HOSPITAL}<span>${main ? `${esc(main)}${mainEn ? `<small class="en-line en-mean">${esc(mainEn)}</small>` : ""}<small class="en-line">${esc(top.where)}</small>` : esc(top.where)}</span></p>` : "")
    + (actions ? `<div class="alert-acts">${call}${hear}${faBtn}</div>` : faBtn ? `<div class="fa-row">${faBtn}</div>` : "")
    + `<details class="kyun"${open ? " open" : ""}><summary>${english ? "Why" : "Kyun? · Why"}${title ? `<small class="en-line">${esc(title)}</small>` : ""}</summary>`
    + (top.extra && top.extra.length ? `<p class="alert-extra">${esc(top.extra.join(" "))}</p>` : "")
    + otwHTML
    + `<ul class="signs">${top.flags.map(line).join("")}</ul>`
    + (rest.length ? `<p class="also-found">Also found; the referral above covers ${rest.length > 1 || rest[0].flags.length > 1 ? "them" : "it"}:</p><ul class="signs">${rest.flatMap((g) => g.flags).map(line).join("")}</ul>` : "")
    + `</details>`;
}

/** The shared "Words used here" block. With `only`, just the words that text uses (plus 102/108). */
export function glossaryHTML({ only = null, open = false } = {}) {
  const rows = only == null ? GLOSSARY : GLOSSARY.filter(([w]) => w === "Go now · 108" || w.split(" / ").some((x) => new RegExp(`\\b${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(only)));
  return `<details class="gloss-box"${open ? " open" : ""}><summary><span>Words used here<small class="gloss-hint">ASHA, ANM, SNCU, 108… tap to open</small></span></summary><dl class="gloss">${rows.map(([w, d]) => `<dt>${esc(w)}</dt><dd>${esc(d)}</dd>`).join("")}</dl></details>`;
}

const CRUMB = { "/anm": "Nurse's board", "/evidence": "Test results", "/how": "Rules and method", "/visit": "New visit" };
const theme = () => document.documentElement.getAttribute("data-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
const GH = `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>`;
const REPO = "https://github.com/RohanGlitched/ghar-bhet";
const ARROW = `<svg class="ext" width="10" height="10" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2.5h5.5V8M9.5 2.5 2.5 9.5"/></svg>`;

/* The footer's product line: the version, the rule table the server reports, and a dot that is
   green only when a real GET /api/health answers ok (never a fixed "all good"). */
const VERSION = "1.0.0";
const footLine = (h) => h.state === "ok" ? `v${VERSION}${h.ruleset ? ` · rule table ${h.ruleset}` : ""}` : h.state === "down" ? `v${VERSION} · server not reachable` : `v${VERSION}`;
let healthTimer = 0;
function paintHealth(h) {
  for (const el of document.querySelectorAll("[data-health]")) {
    el.dataset.state = h.state;
    const label = el.querySelector(".hl-text");
    if (label) label.textContent = footLine(h);
    const when = h.at ? new Date(h.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
    el.title = h.state === "ok" ? `Server health check passed at ${when}${h.ruleset ? ` · rules ${h.ruleset}` : ""}`
      : h.state === "down" ? `The server health check failed at ${when}` : "Checking the server";
  }
}
function checkHealth() {
  if (!document.querySelector("[data-health]")) return;
  const signal = typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined;
  fetch("/api/health", { cache: "no-store", signal })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j && j.ok === true ? { state: "ok", ruleset: typeof j.ruleset === "string" ? j.ruleset : "" } : { state: "down" }))
    .catch(() => ({ state: "down" }))
    .then((h) => paintHealth({ ...h, at: Date.now() }));
  clearTimeout(healthTimer);
  healthTimer = setTimeout(() => { if (document.visibilityState === "visible") checkHealth(); }, 60000);
}

export function mountChrome(active) {
  // inside the /demo page's device frames: no site chrome
  if (new URLSearchParams(location.search).get("embed") === "1") document.documentElement.classList.add("embed");
  const embed = document.documentElement.classList.contains("embed");
  const forced = new URLSearchParams(location.search).get("theme");
  const saved = ["light", "dark"].includes(forced) ? forced : store.get("gb-theme");
  if (saved) document.documentElement.setAttribute("data-theme", saved);
  const link = (href, label, cls = "") => `<a href="${href}"${active === href ? ' aria-current="page"' : ""} class="${cls}">${label}</a>`;
  if (active) document.body.dataset.page = active.replace(/^\//, "") || "home";
  const main = document.querySelector("main");
  if (main && !document.querySelector(".skip")) {
    if (!main.id) main.id = "main";
    const skip = document.createElement("a");
    skip.className = "skip"; skip.href = `#${main.id}`; skip.textContent = active === "/visit" ? "Skip to the visit" : "Skip to the content";
    document.body.prepend(skip);
  }
  const top = document.getElementById("top");
  let tint = () => {};
  if (top) {
    top.className = "top";
    top.innerHTML = `<div class="wrap">
      <a class="mark" href="/" aria-label="Ghar Bhet home">${LOGO}<span>Ghar Bhet</span></a>
      ${CRUMB[active] ? `<span class="crumb" aria-hidden="true"><span class="sl">/</span><b>${CRUMB[active]}</b></span>` : ""}
      <nav class="nav" aria-label="Main">${link("/judges", "For judges")}${link("/anm", "Nurse's board")}${link("/evidence", "Test results")}${link("/how", "Rules and method", "hide-sm")}${link("/care", "Care guide", "hide-sm")}${link("/demo", "Live demo", "hide-sm")}<span class="nav-sep" aria-hidden="true"></span>${link("/visit", `${MIC}Speak a visit`, "keep")}</nav>
      ${roomCode() ? `<a class="room-pill" href="/anm" title="Visits saved here go to the shared board for room ${esc(roomCode())}"><i aria-hidden="true"></i>Room ${esc(roomCode())}</a>` : ""}
      <button class="icon-btn" id="theme" aria-label="Switch light or dark"></button>
    </div>`;
    // at the very top the bar takes the colour of what sits under it (no seam); once the page scrolls it turns to glass with a hairline
    tint = () => {
      if (scrollY > 2) return;
      const y = top.getBoundingClientRect().bottom + 3;
      let el = document.elementFromPoint(innerWidth / 2, y), c = "";
      while (el && el !== document.documentElement && !top.contains(el)) {
        const bg = getComputedStyle(el).backgroundColor;
        if (bg && !/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(bg)) { c = bg; break; }
        el = el.parentElement;
      }
      if (c) top.style.setProperty("--under", c); else top.style.removeProperty("--under");
    };
    const btn = top.querySelector("#theme");
    const paint = () => { btn.innerHTML = theme() === "dark" ? SUN : MOON; btn.title = theme() === "dark" ? "Daylight" : "Night"; };
    paint();
    btn.addEventListener("click", () => { const n = theme() === "dark" ? "light" : "dark"; document.documentElement.setAttribute("data-theme", n); store.set("gb-theme", n); paint(); tint(); });
    try { matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { paint(); tint(); }); } catch {}
  }
  const bar = document.createElement("nav");
  bar.className = "bottom-bar"; bar.setAttribute("aria-label", "Sections");
  bar.innerHTML = [["/", "Home", I.home], ["/visit", "Speak a visit", I.visit], ["/anm", "Nurse's board", I.anm], ["/evidence", "Test results", I.ev]]
    .map(([h, l, ic]) => `<a href="${h}"${active === h ? ' aria-current="page"' : ""}><span class="bb-ic">${ic}</span><span>${l}</span></a>`).join("");
  document.body.appendChild(bar);
  const foot = document.getElementById("foot");
  if (foot) {
    foot.className = "foot";
    const col = (h, items) => `<div class="foot-col"><h4>${h}</h4><ul>${items.map(([href, label, ext]) => `<li><a href="${href}"${ext ? ' rel="noopener"' : ""}>${label}${ext ? ARROW : ""}</a></li>`).join("")}</ul></div>`;
    foot.innerHTML = `<div class="wrap"><div class="foot-grid">
      <div class="foot-lead"><a class="mark foot-brand" href="/" aria-label="Ghar Bhet home">${LOGO}<span>Ghar Bhet</span></a>
      <p class="foot-mission">Voice records for ASHA home visits, with fixed government rules that flag danger for mothers and newborns.</p>
      <p class="foot-status" data-health="foot" data-state="checking" role="status"><i aria-hidden="true"></i><span class="hl-text">v${VERSION}</span></p>
      <div class="foot-cta"><a class="btn small voice" href="/visit">${MIC}Speak a visit</a><a class="btn small ghost" href="${REPO}" rel="noopener">${GH}GitHub</a></div></div>
      ${col("Product", [["/visit", "Speak a visit"], ["/visit?example=1", "Try an example"], ["/anm", "Nurse's board"], ["/demo", "Live demo"], ["/judges", "For judges"]])}
      ${col("Proof", [["/evidence", "Test results"], ["/how", "Rules and method"], ["/dictation.html", "Real speech test"], [REPO, "Source code", 1]])}
      ${col("Sources", [["https://nhm.gov.in/New-Update-2025-26/Guidelines/SSBSK/SSBSK_Operational%20Guidline_Final_06-08-2026.pdf", "SSBSK guidelines 2026", 1], ["https://nhsrcindia.org/sites/default/files/2021-12/Care%20During%20Pregnancy%20and%20Childbirth%20Training%20Manual%20for%20CHO%20at%20AB-HWC.pdf", "CHO pregnancy manual", 1], ["https://pib.gov.in/PressReleasePage.aspx?PRID=2096075", "10.29 lakh ASHAs (PIB)", 1]])}
      ${col("Built with", [["https://wisprflow.ai", "Wispr Flow", 1], ["https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API", "Web Speech API", 1], ["https://cloud.google.com/text-to-speech", "Google Text-to-Speech", 1], ["https://nodejs.org", "Node.js", 1]])}
    </div>
    <p class="foot-note">Ghar Bhet means "home visit". The village on the nurse's board is a sample. Decision support for the nurse and doctor, not a medical device. <a href="/how#privacy">Privacy</a></p>
    <div class="foot-base"><p class="foot-made">Made for India's ASHA workers</p><p class="foot-event">Built for the Scaler × Wispr Flow "India Runs on Voice" hackathon, 2026</p><p class="foot-legal"><span>MIT licence</span><a href="${REPO}" rel="noopener" aria-label="Ghar Bhet on GitHub">${GH}</a></p></div></div>`;
  }
  const t = document.createElement("button");
  t.className = "totop"; t.setAttribute("aria-label", "Back to top");
  t.innerHTML = svgI('<path d="M12 19V5M6 11l6-6 6 6"/>');
  t.addEventListener("click", () => scrollTo({ top: 0, behavior: "smooth" }));
  document.body.appendChild(t);
  const onScroll = () => { t.classList.toggle("show", scrollY > 700); if (top) { const s = scrollY > 2; if (top.classList.contains("scrolled") !== s) { top.classList.toggle("scrolled", s); if (!s) tint(); } } };
  addEventListener("scroll", onScroll, { passive: true });
  if (top) { requestAnimationFrame(() => { tint(); onScroll(); }); addEventListener("load", tint); setTimeout(tint, 700); addEventListener("resize", tint, { passive: true }); }
  if (!embed) {
    checkHealth();
    addEventListener("online", checkHealth); addEventListener("offline", () => paintHealth({ state: "down", at: Date.now() }));
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkHealth(); });
  }
  mountPath();
}

// "The path": a village footpath with one house per section on long pages.
// Built from elements carrying data-nav="Short label". The walker is the reader.
const HOUSE = '<svg viewBox="0 0 20 20" aria-hidden="true"><path class="h-body" d="M3 9.2 10 3.5l7 5.7V16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><rect class="h-door" x="8.3" y="11" width="3.4" height="6" rx="1.2"/></svg>';
export function mountPath() {
  if (document.documentElement.classList.contains("embed") || document.querySelector(".path")) return;
  const secs = [...document.querySelectorAll("main [data-nav]")].filter((el) => !el.closest("[hidden]"));
  if (secs.length < 3) return;
  const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  secs.forEach((el, i) => { if (!el.id) el.id = `s-${slug(el.dataset.nav) || i}`; });
  document.body.classList.add("has-path");
  const n = secs.length, GAP = Math.max(30, Math.min(46, Math.floor((innerHeight * 0.62) / n))), H = GAP * (n - 1) + 24, X = (i) => 14 + (i % 2 ? 7 : -7) * (i === 0 || i === n - 1 ? 0.4 : 1), Y = (i) => 12 + i * GAP;
  let d = `M${X(0)} ${Y(0)}`;
  for (let i = 1; i < n; i++) { const my = (Y(i - 1) + Y(i)) / 2; d += ` C${X(i - 1)} ${my} ${X(i)} ${my} ${X(i)} ${Y(i)}`; }
  const rail = document.createElement("nav");
  rail.className = "path"; rail.setAttribute("aria-label", "On this page");
  rail.innerHTML = `<svg class="path-svg" width="28" height="${H}" viewBox="0 0 28 ${H}" aria-hidden="true"><path class="trail" d="${d}"/><path class="walked" d="${d}"/><circle class="walker" r="3.2" cx="${X(0)}" cy="${Y(0)}"/></svg>
    <ol>${secs.map((el, i) => `<li style="top:${Y(i) - 11}px;--x:${X(i) - 14}px"><a href="#${el.id}">${HOUSE}<span>${esc(el.dataset.nav)}</span></a></li>`).join("")}</ol>`;
  document.body.appendChild(rail);
  // compact version for narrower screens: a pill that opens the list
  const pill = document.createElement("div");
  pill.className = "path-pill";
  pill.innerHTML = `<button type="button" aria-expanded="false" aria-controls="path-sheet"><span class="pp-house">${HOUSE}</span><span class="pp-label"></span><span class="pp-count"></span></button>
    <div class="path-sheet" id="path-sheet" hidden><p>On this page</p><ol>${secs.map((el, i) => `<li><a href="#${el.id}">${HOUSE}<span>${esc(el.dataset.nav)}</span><small>${i + 1}</small></a></li>`).join("")}</ol><button type="button" class="ps-top">Back to top</button></div>`;
  document.body.appendChild(pill);
  const btn = pill.querySelector("button"), sheet = pill.querySelector(".path-sheet");
  const open = (on) => { sheet.hidden = !on; btn.setAttribute("aria-expanded", String(on)); pill.classList.toggle("open", on); };
  btn.addEventListener("click", () => open(sheet.hidden));
  sheet.addEventListener("click", (e) => { if (e.target.closest("a")) open(false); });
  pill.querySelector(".ps-top").addEventListener("click", () => { open(false); scrollTo({ top: 0, behavior: "smooth" }); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !sheet.hidden) { open(false); btn.focus(); } });
  document.addEventListener("click", (e) => { if (!sheet.hidden && !pill.contains(e.target)) open(false); });
  // path geometry: cumulative length at each house
  const walked = rail.querySelector(".walked"), walker = rail.querySelector(".walker");
  const total = walked.getTotalLength();
  const at = [0];
  { let k = 0; for (let L = 0; L <= total && k < n - 1; L += 0.5) { if (walker && walked.getPointAtLength(L).y >= Y(k + 1) - 0.25) { at.push(L); k++; } } while (at.length < n) at.push(total); }
  walked.style.strokeDasharray = `${total} ${total}`;
  const links = [...rail.querySelectorAll("li")], sheetLinks = [...sheet.querySelectorAll("li")];
  let last = -2, raf = 0;
  const update = () => {
    raf = 0;
    const line = innerHeight * 0.35;
    const tops = secs.map((el) => el.getBoundingClientRect().top);
    let i = -1; for (let k = 0; k < n; k++) if (tops[k] <= line) i = k;
    let len = 0;
    if (i >= 0) {
      const a = tops[i], b = i < n - 1 ? tops[i + 1] : secs[i].getBoundingClientRect().bottom;
      const f = Math.max(0, Math.min(1, (line - a) / Math.max(1, b - a)));
      len = i < n - 1 ? at[i] + (at[i + 1] - at[i]) * f : at[i];
    }
    walked.style.strokeDashoffset = String(total - len);
    const pt = walked.getPointAtLength(len); walker.setAttribute("cx", pt.x); walker.setAttribute("cy", pt.y);
    const endGone = secs[n - 1].getBoundingClientRect().bottom < innerHeight * 0.5;
    document.body.classList.toggle("path-on", i >= 0 && !endGone && scrollY > innerHeight * 0.5);
    if (i !== last) {
      last = i;
      links.forEach((li, k) => { li.classList.toggle("done", k < i); li.classList.toggle("here", k === i); li.querySelector("a").toggleAttribute("aria-current", k === i); });
      sheetLinks.forEach((li, k) => li.classList.toggle("here", k === i));
      pill.querySelector(".pp-label").textContent = i >= 0 ? secs[i].dataset.nav : secs[0].dataset.nav;
      pill.querySelector(".pp-count").textContent = `${Math.max(1, i + 1)}/${n}`;
    }
  };
  // the phone pill steps aside while she scrolls down through text and comes back when she pauses or scrolls up
  let lastY = scrollY, idle = 0;
  addEventListener("scroll", () => {
    if (!raf) raf = requestAnimationFrame(update);
    if (sheet.hidden) { pill.classList.toggle("away", scrollY > lastY + 2); clearTimeout(idle); idle = setTimeout(() => pill.classList.remove("away"), 700); }
    lastY = scrollY;
  }, { passive: true });
  addEventListener("resize", () => { if (!raf) raf = requestAnimationFrame(update); });
  update();
}
