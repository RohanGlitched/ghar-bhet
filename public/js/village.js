// The nurse's board: a schematic map of the (made-up) sample village.
// One house per person on the register, placed by a hash of their id so the
// layout is the same on every load. Houses are real buttons laid over an SVG
// of lanes, fields and the health centre. A visit saved live sends a spark
// from the health centre to that house, which then changes colour.
import { esc, ago, sessionId } from "./ui.js";
import { mountBody } from "./body.js";
import { understand, romanize } from "./understand.js";
import { isUrgentRef, statusEn, groupAlerts } from "./ask.js";
import * as R from "./rules.js";

const NS = "http://www.w3.org/2000/svg";
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const narrow = matchMedia("(max-width: 640px)");

/* ---------- two hand-drawn layouts: wide (desktop/tablet) and tall (phone) ---------- */
const LAYOUTS = {
  wide: {
    W: 1000, H: 700, step: 118, off: 52, minD: 88, margin: [56, 40, 56, 48],
    lanes: [
      { pts: [[-30, 410], [180, 340], [330, 480], [520, 400], [680, 335], [820, 260], [1030, 310]], main: true },
      { pts: [[252, 409], [232, 300], [330, 210], [296, -30]] },
      { pts: [[520, 400], [566, 490], [470, 566], [506, 700]] },
      { pts: [[756, 312], [796, 430], [900, 480], [1030, 506]] },
      { pts: [[118, 390], [132, 480], [62, 548], [-30, 610]] },
    ],
    phc: [890, 190],
    pond: { x: 128, y: 170, rx: 82, ry: 50 },
    fields: [[430, 70, 170, 104, -7], [600, 500, 150, 96, 6], [800, 560, 160, 70, -4], [40, 440, 70, 60, 4]],
    trees: [[60, 290, 16], [84, 268, 12], [470, 250, 14], [494, 232, 10], [690, 120, 15], [712, 140, 11], [960, 420, 14], [330, 600, 13], [352, 620, 10], [170, 70, 12]],
    avoid: [[890, 190, 104], [890, 262, 80], [128, 170, 130], [515, 122, 88], [675, 548, 80], [880, 595, 70], [930, 344, 74]],
    marks: [{ x: 890, y: 252, t: "Health centre (PHC)", c: "lm-phc" }, { x: 128, y: 170, t: "Pond", c: "lm-water" }, { x: 975, y: 346, t: "Main road", c: "lm-road" }],
  },
  tall: {
    W: 400, H: 600, step: 74, off: 42, minD: 70, margin: [40, 30, 40, 34],
    lanes: [
      { pts: [[215, -30], [150, 100], [270, 190], [200, 285], [140, 370], [250, 450], [200, 630]], main: true },
      { pts: [[209, 141], [290, 127], [330, 172], [430, 152]] },
      { pts: [[200, 285], [120, 275], [60, 320], [-30, 305]] },
      { pts: [[196, 419], [270, 425], [330, 470], [430, 460]] },
      { pts: [[213, 543], [150, 540], [90, 580], [-30, 570]] },
    ],
    phc: [334, 58],
    pond: { x: 66, y: 92, rx: 44, ry: 28 },
    fields: [[300, 250, 76, 60, -6], [30, 420, 74, 56, 5]],
    trees: [[110, 200, 10], [126, 188, 7], [372, 350, 10], [360, 362, 7], [30, 220, 8]],
    avoid: [[334, 58, 62], [334, 100, 50], [66, 92, 64]],
    marks: [{ x: 334, y: 98, t: "Health centre", c: "lm-phc" }, { x: 66, y: 92, t: "Pond", c: "lm-water" }],
  },
};

const bez = (a, b, c, d, t) => { const u = 1 - t; return [0, 1].map((i) => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i]); };
function sample(pts, n = 80) {
  const out = [];
  for (let i = 0; i + 3 < pts.length; i += 3) for (let k = i ? 1 : 0; k <= n; k++) out.push(bez(pts[i], pts[i + 1], pts[i + 2], pts[i + 3], k / n));
  return out;
}
const pathD = (pts) => `M${pts[0]} ` + Array.from({ length: (pts.length - 1) / 3 }, (_, i) => `C${pts[1 + i * 3]} ${pts[2 + i * 3]} ${pts[3 + i * 3]}`).join(" ");

/** Candidate house spots along both sides of every lane, kept off the lanes, landmarks and each other. */
function slotsFor(L, offMul = 1, out = []) {
  const lanes = L.lanes.map((l) => sample(l.pts)), every = lanes.flat();
  const off = L.off * offMul;
  const ok = (x, y) => x >= L.margin[0] && x <= L.W - L.margin[2] && y >= L.margin[1] && y <= L.H - L.margin[3]
    && every.every(([a, b]) => (a - x) ** 2 + (b - y) ** 2 >= (L.off * 0.8) ** 2)
    && L.avoid.every(([a, b, r]) => (a - x) ** 2 + (b - y) ** 2 >= r * r)
    && out.every((s) => Math.abs(s.x - x) >= L.minD * 1.12 || Math.abs(s.y - y) >= L.minD * 0.9);
  lanes.forEach((pts) => {
    for (const side of [1, -1]) {
      // dense candidates; the spacing rule in ok() decides which become spots
      let acc = 0, next = side === 1 ? 44 : 44 + L.step / 2;
      const gap = Math.max(26, L.step / 4);
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], d = Math.hypot(x1 - x0, y1 - y0);
        acc += d;
        if (acc < next) continue;
        next += gap;
        const tx = (x1 - x0) / d, ty = (y1 - y0) / d, x = x1 - ty * off * side, y = y1 + tx * off * side;
        if (ok(x, y)) out.push({ x, y });
      }
    }
  });
  return out;
}
/** Order the spots so the first ones are spread over the village, with a seeded wobble so it looks lived-in. */
function spread(list, L) {
  const left = list.map((s, i) => ({ ...s, w: 0.7 + 0.6 * ((hash(`${L.W}:${i}`) % 1000) / 1000) })), out = [];
  const c = { x: L.W * 0.42, y: L.H * 0.5 };
  left.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y));
  out.push(left.shift());
  while (left.length) {
    let best = 0, bestScore = -1;
    left.forEach((s, i) => { const d = Math.min(...out.map((o) => Math.hypot(o.x - s.x, (o.y - s.y) * 1.25))); const sc = d * s.w; if (sc > bestScore) { bestScore = sc; best = i; } });
    out.push(left.splice(best, 1)[0]);
  }
  return out;
}
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

/* ---------- the SVG ground ---------- */
function groundSVG(L, k) {
  const lanes = L.lanes.map((l) => pathD(l.pts));
  const [px, py] = L.phc, s = k === "tall" ? 0.8 : 1;
  return `<svg class="vmap-svg" viewBox="0 0 ${L.W} ${L.H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
  ${L.fields.map(([x, y, w, h, r]) => `<rect class="m-field" x="${x}" y="${y}" width="${w}" height="${h}" rx="14" transform="rotate(${r} ${x + w / 2} ${y + h / 2})"/>`).join("")}
  <g class="m-water"><ellipse cx="${L.pond.x}" cy="${L.pond.y}" rx="${L.pond.rx}" ry="${L.pond.ry}"/>
    <ellipse class="m-ripple" cx="${L.pond.x}" cy="${L.pond.y}" rx="${L.pond.rx - 10}" ry="${L.pond.ry - 8}"/></g>
  ${L.trees.map(([x, y, r]) => `<circle class="m-tree" cx="${x}" cy="${y}" r="${r}"/><circle class="m-tree-2" cx="${x - r * .3}" cy="${y - r * .3}" r="${r * .45}"/>`).join("")}
  <g class="m-lanes">${lanes.map((d) => `<path class="m-lane-edge" d="${d}"/>`).join("")}${lanes.map((d, i) => `<path class="m-lane${L.lanes[i].main ? " main" : ""}" d="${d}"/>`).join("")}<path class="m-lane-mid" d="${lanes[0]}"/></g>
  <g class="m-phc" transform="translate(${px} ${py}) scale(${s})">
    <rect x="-24" y="-24" width="48" height="48" rx="14" class="m-phc-box"/>
    <path d="M0 -12V12M-12 0H12" class="m-phc-cross"/>
  </g>
  <g id="vm-fx"></g>
</svg>`;
}

const HOUSE = `<svg class="hg" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path class="hb" d="M4 15 16 5l12 10v11.5a1.5 1.5 0 0 1-1.5 1.5h-21A1.5 1.5 0 0 1 4 26.5z"/><rect class="hd" x="13" y="18" width="6" height="10" rx="3"/></svg>`;
const KIND = { baby: "newborn baby", pregnant: "pregnant", mother: "mother after birth" };
const KIND_T = { baby: "Newborn", pregnant: "Pregnant", mother: "Mother after birth" };
const whoOf = (p) => (p.kind === "baby" ? `${p.name}'s baby` : p.name);
const typeOf = (p) => (p.kind === "baby" ? "newborn" : p.kind === "pregnant" ? "anc" : "pnc");

export function mountVillage(root) {
  // the details drawer sits over the side column on wide screens (not over the map), and under the map on phones
const stage = root.querySelector("#vmap-stage"), sheet = document.querySelector("#vmap-sheet"), key = root.querySelector("#vmap-key");
  const toasts = document.createElement("div");
  toasts.className = "toasts"; toasts.setAttribute("role", "status"); toasts.setAttribute("aria-live", "polite"); toasts.setAttribute("aria-label", "New visits");
  document.body.appendChild(toasts);

  let S = null, L = null, layoutKey = "", slots = [], houses = new Map(), selected = null, lastFocus = null;
  const pending = [], holding = new Map(); // personId -> latest state while its spark is in flight
  const states = new Map();

  function build() {
    layoutKey = narrow.matches ? "tall" : "wide";
    L = LAYOUTS[layoutKey];
    slots = spread(slotsFor(L, 3.1, slotsFor(L, 2.05, slotsFor(L))), L);
    root.dataset.slots = slots.length;
    stage.style.aspectRatio = `${L.W} / ${L.H}`;
    stage.innerHTML = groundSVG(L, layoutKey)
      + `<div class="vmap-marks" aria-hidden="true">${L.marks.map((m) => `<span class="lm ${m.c}" style="left:${(m.x / L.W) * 100}%;top:${(m.y / L.H) * 100}%">${esc(m.t)}</span>`).join("")}</div>`
      + `<div class="vmap-houses" role="group" aria-label="Houses in the sample village"></div>`;
    houses = new Map();
    if (S) render(S);
  }
  narrow.addEventListener?.("change", () => { closeSheet(false); build(); });

  /** Each person keeps the same spot: earliest-added first, hash of the id, next free slot. */
  function place(people) {
    const at = new Map();
    const order = [...people].sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0) || hash(a.id) - hash(b.id));
    order.forEach((p, i) => { if (i < slots.length) at.set(p.id, slots[i]); });
    return at;
  }

  function stateOf(p, openBy) {
    const r = openBy.get(p.id);
    const due = !!p.dueToday;
    if (r) return { st: "refer", go: isUrgentRef(r), due, r };
    if (p.last && (p.last.refer || p.last.watch)) return { st: "watch", due };
    if (p.last) return { st: "fine", due };
    return { st: "none", due };
  }
  const stText = (s) => s.st === "refer" ? (s.go ? "Open referral: go now" : "Open referral: today") : s.st === "watch" ? "To watch after the last visit" : s.st === "fine" ? "Fine at the last visit" : "No visit yet";
  const apply = (el, s) => {
    el.className = `house st-${s.st}${s.go ? " go" : ""}${s.due ? " due" : ""}${selected === el.dataset.person ? " sel" : ""}`;
    el.setAttribute("aria-label", `${el.dataset.who}, ${el.dataset.kind}. ${stText(s)}.${s.due ? " Visit due today." : ""}`);
  };

  function render(next) {
    S = next;
    if (!L) return build();
    const openBy = new Map();
    for (const r of S.referrals || []) if (r.status === "open" && r.personId && !openBy.has(r.personId)) openBy.set(r.personId, r);
    // live arrivals: find the house, hold its old look until the spark lands
    const starts = [];
    for (let i = pending.length - 1; i >= 0; i--) {
      const v = pending[i].v;
      const pid = S.people.find((p) => p.last?.id === v.id)?.id || S.referrals.find((r) => r.id === v.id)?.personId;
      if (!pid) continue;
      pending.splice(i, 1);
      if (!holding.has(pid)) starts.push([pid, v]);
      holding.set(pid, null);
    }
    const at = place(S.people), layer = stage.querySelector(".vmap-houses"), seen = new Set();
    const counts = { refer: 0, watch: 0, due: 0, fine: 0, none: 0 };
    for (const p of S.people) {
      const pos = at.get(p.id); if (!pos) continue;
      seen.add(p.id);
      const s = stateOf(p, openBy); states.set(p.id, s);
      counts[s.st]++; if (s.due) counts.due++;
      let el = houses.get(p.id), fresh = false;
      if (!el) {
        el = document.createElement("button");
        el.type = "button"; el.dataset.person = p.id; el.innerHTML = `${HOUSE}${p.kind === "baby" ? '<i class="kid" aria-hidden="true"></i>' : ""}<span class="hn">${esc(p.name)}</span>`;
        el.addEventListener("click", () => openSheet(p.id, el));
        layer.appendChild(el); houses.set(p.id, el); fresh = true;
      }
      el.dataset.who = whoOf(p); el.dataset.kind = KIND[p.kind] || p.kind;
      el.title = whoOf(p);
      el.style.left = `${(pos.x / L.W) * 100}%`; el.style.top = `${(pos.y / L.H) * 100}%`;
      if (holding.has(p.id)) { holding.set(p.id, s); if (fresh) { apply(el, { st: "none" }); el.classList.add("pre"); } }
      else apply(el, s);
    }
    for (const [id, el] of houses) if (!seen.has(id)) { el.remove(); houses.delete(id); }
    key.innerHTML = [["refer", "Open referral"], ["watch", "To watch"], ["due", "Visit due today"], ["fine", "Fine"], ["none", "No visit yet"]]
      .map(([k, l]) => `<li class="k-${k}"><i aria-hidden="true"></i>${l}<b>${counts[k]}</b></li>`).join("")
      + (S.people.length > at.size ? `<li class="k-more">${S.people.length - at.size} more in the register below</li>` : "");
    for (const [pid, v] of starts) fly(pid, v);
    if (selected && sheet && !sheet.hidden) { const p = S.people.find((x) => x.id === selected); if (p) paintSheet(p); else closeSheet(false); }
  }

  /* ---------- the live arrival ---------- */
  function fly(pid, v) {
    const el = houses.get(pid), to = el && { x: parseFloat(el.style.left) / 100 * L.W, y: parseFloat(el.style.top) / 100 * L.H };
    const land = () => {
      const s = holding.get(pid); holding.delete(pid);
      if (el && s) { apply(el, s); el.classList.remove("pre"); el.classList.add("land", v.refer ? "land-refer" : "land-ok"); setTimeout(() => el.classList.remove("land", "land-refer", "land-ok"), 1800); }
      toast(v, pid);
    };
    if (!el || reduce.matches) return land();
    const fx = stage.querySelector("#vm-fx");
    const [x1, y1] = L.phc, x2 = to.x, y2 = to.y, dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy) || 1;
    // an arc that rises between the health centre and the house
    const bend = Math.min(170, d * 0.35), cx = (x1 + x2) / 2 - (dy / d) * bend * 0.4, cy = (y1 + y2) / 2 - bend * (0.3 + 0.7 * Math.abs(dx / d));
    const g = document.createElementNS(NS, "g"); g.setAttribute("class", `spark ${v.refer ? "refer" : ""}`);
    const id = `vm-route-${Date.now().toString(36)}`;
    g.innerHTML = `<path id="${id}" class="route" d="M${x1} ${y1} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}"/>`
      + `<circle class="head" r="${layoutKey === "tall" ? 6 : 8}"><animateMotion dur="1.1s" fill="freeze" calcMode="spline" keyPoints="0;1" keyTimes="0;1" keySplines=".55 0 .25 1"><mpath href="#${id}"/></animateMotion></circle>`
      + `<circle class="src" cx="${x1}" cy="${y1}" r="24"/>`;
    fx.appendChild(g);
    const route = g.querySelector(".route"), len = route.getTotalLength();
    route.style.setProperty("--len", len.toFixed(0));
    g.querySelector("animateMotion").beginElement?.();
    setTimeout(land, 1100);
    setTimeout(() => g.classList.add("fade"), 1200);
    setTimeout(() => g.remove(), 2200);
  }

  function toast(v, pid) {
    const who = v.type === "newborn" ? `${v.name}'s baby` : v.name;
    const t = document.createElement("div");
    t.className = `toast ${v.refer ? "refer" : "ok"}${v.urgent ? " go" : ""}`;
    t.innerHTML = `<i class="t-dot" aria-hidden="true"></i><div class="t-txt"><b>${v.refer ? (v.urgent ? "New referral, go now" : "New referral") : "New visit saved"}</b><span>${v.refer ? `From the visit to ${esc(who)}` : `${esc(who)}, just now`}</span></div>`
      + (pid ? `<button type="button" class="t-show">Show</button>` : "") + `<button type="button" class="t-x" aria-label="Dismiss">${X}</button>`;
    const bye = () => { t.classList.add("out"); setTimeout(() => t.remove(), 300); };
    t.querySelector(".t-x").onclick = bye;
    const show = t.querySelector(".t-show");
    if (show) show.onclick = () => { bye(); root.scrollIntoView({ behavior: reduce.matches ? "auto" : "smooth", block: "start" }); const el = houses.get(pid); if (el) { openSheet(pid, el); } };
    toasts.prepend(t);
    while (toasts.children.length > 3) toasts.lastChild.remove();
    setTimeout(bye, 8000);
  }
  function arrive(v) {
    if (!v || !v.id) return;
    pending.push({ v });
    // no matching state arrived (polling, or another board's save): still say it
    setTimeout(() => { const i = pending.findIndex((x) => x.v === v); if (i >= 0) { pending.splice(i, 1); toast(v, null); } }, 5000);
  }

  /* ---------- one person's details ---------- */
  function sheetHTML(p) {
    const s = states.get(p.id) || { st: "none" }, r = s.r;
    const pill = s.st === "refer" ? (s.go ? `<span class="pill urgent">Go now</span>` : `<span class="pill refer">Refer today</span>`) : s.st === "watch" ? `<span class="pill watch">${p.last?.refer ? "Referral seen" : "Watch"}</span>` : s.st === "fine" ? `<span class="pill ok">Fine</span>` : `<span class="pill">No visit yet</span>`;
    let refer = "";
    if (r) {
      const flags = (r.flags || []).map((f) => ({ severity: "refer_now", ...f }));
      const g = groupAlerts(flags, r.type, R.groupFlags);
      refer = `<div class="vs-ref${s.go ? " go" : ""}"><p class="vs-do">${esc(g[0]?.where || "Refer today.")}</p><p class="vs-signs">${esc(flags.map((f) => f.title).join(", "))}</p></div>`;
    }
    const fu = (S.followups || []).find((f) => f.personId === p.id && f.isDue !== false);
    const plan = p.plan ? `<div class="plan" aria-label="Visit plan">${p.plan.map((d) => `<span class="${d.done ? "done" : d.due ? "due" : d.overdue ? "over" : ""}" title="day ${d.day}: ${d.done ? "done" : d.due ? "due today" : d.overdue ? "missed" : "later"}">day ${d.day}</span>`).join("")}</div>` : "";
    return `<div class="vs-top"><h3 id="vs-h" tabindex="-1">${esc(whoOf(p))}</h3><button type="button" class="vs-x" aria-label="Close details">${X}</button></div>
      <p class="vs-sub">${p.kind === "pregnant" ? "" : `${KIND_T[p.kind] || ""}, `}${esc(statusEn(p))}</p>
      <p class="vs-state">${pill}<span>${p.last ? `Last visit ${ago(p.last.at)}` : "Not visited yet"}${p.visits ? `, ${p.visits} visit${p.visits === 1 ? "" : "s"} so far` : ""}</span></p>
      ${s.due ? `<p class="vs-due"><i aria-hidden="true"></i>A home visit is due today</p>` : ""}
      ${refer}${fu ? `<p class="vs-fu">Referral stuck: ${esc(fu.outcome === "refused" ? "the family refused to go" : fu.outcome === "not_reachable" ? "the family could not be reached" : "no outcome recorded yet")}. Visit again today.</p>` : ""}
      ${p.last?.id ? `<div class="vs-body" data-visit="${esc(p.last.id)}"><div class="rh"><b>Last visit, drawn on the ${p.kind === "baby" ? "baby" : "mother"}</b><span>${ago(p.last.at)}</span></div><div class="vs-bv"><p class="vs-wait">Loading the last visit…</p></div></div>` : ""}${plan}
      <div class="vs-acts">${r ? `<a class="btn small" href="/slip/${esc(r.id)}">Referral slip</a><button type="button" class="btn small ghost" data-goref="${esc(r.id)}">See the referral</button>` : ""}<a class="btn small ${r ? "ghost" : ""}" href="/visit?type=${typeOf(p)}&person=${encodeURIComponent(p.id)}">Start this visit</a></div>`;
  }
  /* the person's last visit, drawn as the body (the same view as the visit page) */
  const visits = new Map();
  let lastSheet = "";
  function paintSheet(p) {
    const h = sheetHTML(p);
    if (h === lastSheet) return;
    lastSheet = h; sheet.innerHTML = h; fillBody();
  }
  async function fillBody() {
    const box = sheet.querySelector(".vs-body"); if (!box) return;
    const id = box.dataset.visit, host = box.querySelector(".vs-bv");
    let v = visits.get(id);
    if (!v) {
      try { const r = await fetch(`/api/visits/${encodeURIComponent(id)}?sid=${encodeURIComponent(sessionId())}`); v = r.ok ? await r.json() : null; } catch { v = null; }
      if (v) visits.set(id, v);
    }
    if (!box.isConnected || box.dataset.visit !== id) return;
    if (!v || !v.record) { box.remove(); return; }
    // her words, in Roman letters, with where each value came from (for the body's pins)
    let text = "", evidence = {};
    try { text = romanize((v.said || []).join(" ")); evidence = text ? understand(text, v.type || "newborn").evidence || {} : {}; } catch {}
    try { mountBody(host)({ type: v.type || v.record.type || "newborn", record: v.record, flags: v.flags || [], evidence, text, listening: false, asking: null }); } catch { box.remove(); }
  }
  function openSheet(pid, el) {
    const p = S?.people.find((x) => x.id === pid); if (!p || !sheet) return;
    houses.forEach((h) => h.classList.remove("sel"));
    selected = pid; el.classList.add("sel"); lastFocus = el;
    lastSheet = ""; paintSheet(p); sheet.hidden = false;
    sheet.classList.remove("in"); void sheet.offsetWidth; sheet.classList.add("in");
    sheet.querySelector("#vs-h")?.focus({ preventScroll: true });
    const r = sheet.getBoundingClientRect();
    if (r.top < 60 || r.top > innerHeight - 120) sheet.scrollIntoView({ behavior: reduce.matches ? "auto" : "smooth", block: "start" });
  }
  function closeSheet(refocus = true) {
    if (!sheet || sheet.hidden) return;
    sheet.hidden = true; selected = null;
    houses.forEach((h) => h.classList.remove("sel"));
    if (refocus && lastFocus) lastFocus.focus();
  }
  sheet?.addEventListener("click", (e) => {
    if (e.target.closest(".vs-x")) return closeSheet();
    const go = e.target.closest("[data-goref]");
    if (go) {
      const card = document.querySelector(`#refs .ref[data-ref="${CSS.escape(go.dataset.goref)}"], #seen .ref[data-ref="${CSS.escape(go.dataset.goref)}"]`);
      if (card) { card.closest("details")?.setAttribute("open", ""); card.scrollIntoView({ behavior: reduce.matches ? "auto" : "smooth", block: "center" }); card.classList.remove("flash"); void card.offsetWidth; card.classList.add("flash"); }
    }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && sheet && !sheet.hidden) { e.preventDefault(); closeSheet(); } });

  build();
  return { render, arrive };
}
const X = `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;
