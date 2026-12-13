// The nurse's board: a map of the (made-up) sample village.
// One house per household (a mother and her baby share one), placed by a seeded
// order so the layout is the same on every load. Houses are real buttons laid
// over an SVG of lanes, fields, the pond and the health centre.
// On the ground: every open referral's way along the lanes to the health centre,
// and today's round of due visits, numbered in walking order.
// A visit saved live sends a spark along the lanes from the health centre to that house.
import { esc, ago, sessionId } from "./ui.js";
import { mountBody } from "./body.js";
import { understand, romanize } from "./understand.js";
import { isUrgentRef, statusEn, groupAlerts } from "./ask.js";
import * as R from "./rules.js";

const NS = "http://www.w3.org/2000/svg";
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const narrow = matchMedia("(max-width: 640px)");

// the map's own styles, loaded once
if (!document.querySelector('link[href="/css/village.css"]')) {
  const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/css/village.css"; document.head.appendChild(l);
}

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
    phc: [890, 178], door: [890, 214],
    pond: { x: 128, y: 170, rx: 82, ry: 50 },
    fields: [[430, 70, 170, 104, -7], [600, 500, 150, 96, 6], [800, 560, 160, 70, -4], [40, 440, 70, 60, 4]],
    trees: [[60, 290, 16], [84, 268, 12], [470, 250, 14], [494, 232, 10], [690, 120, 15], [712, 140, 11], [960, 420, 14], [330, 600, 13], [352, 620, 10], [170, 70, 12]],
    avoid: [[890, 190, 104], [890, 262, 80], [128, 170, 130], [515, 122, 88], [675, 548, 80], [880, 595, 70], [930, 344, 74]],
    marks: [{ x: 128, y: 170, t: "Pond", c: "lm-water" }, { x: 975, y: 346, t: "Main road", c: "lm-road" }],
    phcLabel: [890, 120], more: [890, 268],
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
    phc: [334, 62], door: [334, 88],
    pond: { x: 66, y: 92, rx: 44, ry: 28 },
    fields: [[300, 250, 76, 60, -6], [30, 420, 74, 56, 5]],
    trees: [[110, 200, 10], [126, 188, 7], [372, 350, 10], [360, 362, 7], [30, 220, 8]],
    avoid: [[334, 58, 62], [334, 100, 50], [66, 92, 64]],
    marks: [{ x: 66, y: 92, t: "Pond", c: "lm-water" }],
    phcLabel: [334, 18], more: [334, 128],
  },
};

const bez = (a, b, c, d, t) => { const u = 1 - t; return [0, 1].map((i) => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i]); };
function sample(pts, n = 80) {
  const out = [];
  for (let i = 0; i + 3 < pts.length; i += 3) for (let k = i ? 1 : 0; k <= n; k++) out.push(bez(pts[i], pts[i + 1], pts[i + 2], pts[i + 3], k / n));
  return out;
}
const pathD = (pts) => `M${pts[0]} ` + Array.from({ length: (pts.length - 1) / 3 }, (_, i) => `C${pts[1 + i * 3]} ${pts[2 + i * 3]} ${pts[3 + i * 3]}`).join(" ");
const f1 = (n) => Math.round(n * 10) / 10;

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

/* ---------- the lanes as a walkable graph (for the way to the health centre and the round) ---------- */
function roadGraph(L) {
  const nodes = [], adj = [];
  const add = (x, y, lane) => { nodes.push({ x, y, lane }); adj.push([]); return nodes.length - 1; };
  const link = (a, b) => { const d = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].y - nodes[b].y); adj[a].push([b, d]); adj[b].push([a, d]); };
  L.lanes.forEach((l, li) => { let prev = -1; for (const [x, y] of sample(l.pts, 36)) { const i = add(x, y, li); if (prev >= 0) link(prev, i); prev = i; } });
  // the health centre's own drive, from its door to the nearest lane
  const [dx, dy] = L.door;
  let near = 0, nd = Infinity;
  nodes.forEach((n, i) => { const d = Math.hypot(n.x - dx, n.y - dy); if (d < nd) { nd = d; near = i; } });
  const steps = Math.max(2, Math.round(nd / 14)), drive = [];
  let prev = -1;
  for (let k = 0; k <= steps; k++) { const t = k / steps, i = add(dx + (nodes[near].x - dx) * t, dy + (nodes[near].y - dy) * t, -1); drive.push([nodes[i].x, nodes[i].y]); if (prev >= 0) link(prev, i); prev = i; }
  link(prev, near);
  const phcNode = nodes.length - steps - 1;
  // where lanes meet
  for (let a = 0; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) {
    if (nodes[a].lane === nodes[b].lane) continue;
    if (Math.hypot(nodes[a].x - nodes[b].x, nodes[a].y - nodes[b].y) < 16) link(a, b);
  }
  const memo = new Map();
  function from(src) {
    if (memo.has(src)) return memo.get(src);
    const n = nodes.length, dist = new Float64Array(n).fill(Infinity), prevN = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    dist[src] = 0;
    for (;;) {
      let u = -1, best = Infinity;
      for (let i = 0; i < n; i++) if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
      if (u < 0) break;
      done[u] = 1;
      for (const [v, w] of adj[u]) if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prevN[v] = u; }
    }
    const r = { dist, prev: prevN }; memo.set(src, r); return r;
  }
  const nearest = (x, y) => { let k = 0, kd = Infinity; nodes.forEach((n, i) => { if (n.lane < 0) return; const d = (n.x - x) ** 2 + (n.y - y) ** 2; if (d < kd) { kd = d; k = i; } }); return k; };
  /** Lane points from node a to node b (a first). */
  const walk = (a, b) => { const { prev: p, dist } = from(b); if (!isFinite(dist[a])) return null; const out = []; for (let u = a; u >= 0; u = p[u]) { out.push([nodes[u].x, nodes[u].y]); if (u === b) break; } return out; };
  return { nodes, phcNode, nearest, walk, from, drive };
}
/** Shift a polyline sideways (like keeping to one side of the lane). */
function offsetPts(pts, d) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
    return [p[0] - (ty / l) * d, p[1] + (tx / l) * d];
  });
}
/** Drop points closer than `min` and draw a smooth curve through the rest. */
function smoothD(pts, min = 9) {
  const q = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) if (Math.hypot(pts[i][0] - q[q.length - 1][0], pts[i][1] - q[q.length - 1][1]) >= min) q.push(pts[i]);
  q.push(pts[pts.length - 1]);
  if (q.length < 3) return `M${q.map((p) => p.map(f1).join(" ")).join(" L")}`;
  let d = `M${f1(q[0][0])} ${f1(q[0][1])}`;
  for (let i = 1; i < q.length - 1; i++) { const m = [(q[i][0] + q[i + 1][0]) / 2, (q[i][1] + q[i + 1][1]) / 2]; d += ` Q${f1(q[i][0])} ${f1(q[i][1])} ${f1(m[0])} ${f1(m[1])}`; }
  const z = q[q.length - 1];
  return d + ` L${f1(z[0])} ${f1(z[1])}`;
}

/* ---------- the SVG ground ---------- */
function groundSVG(L, k, G) {
  const lanes = L.lanes.map((l) => pathD(l.pts));
  const drive = `M${G.drive.map((p) => p.map(f1).join(" ")).join(" L")}`;
  const [px, py] = L.phc, s = k === "tall" ? 0.78 : 1;
  const fieldId = (i) => `vm-rows-${i}`;
  return `<svg class="vm-svg" viewBox="0 0 ${L.W} ${L.H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
  <defs>
    <radialGradient id="vm-sun" cx="42%" cy="46%" r="70%"><stop offset="0" class="g-hi"/><stop offset="1" class="g-lo"/></radialGradient>
    <radialGradient id="vm-pond" cx="40%" cy="38%" r="70%"><stop offset="0" class="p-hi"/><stop offset="1" class="p-lo"/></radialGradient>
    <radialGradient id="vm-red"><stop offset="0" class="r-hi"/><stop offset="1" class="r-lo"/></radialGradient>
    <radialGradient id="vm-lit"><stop offset="0" class="l-hi"/><stop offset="1" class="l-lo"/></radialGradient>
    ${L.fields.map(([x, y, w, h, r], i) => `<pattern id="${fieldId(i)}" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(${r + (i % 2 ? 90 : 0)})"><path class="m-row" d="M0 4.5H9"/></pattern>`).join("")}
  </defs>
  <rect class="m-ground" x="0" y="0" width="${L.W}" height="${L.H}" fill="url(#vm-sun)"/>
  <g class="m-fields">${L.fields.map(([x, y, w, h, r], i) => `<g transform="rotate(${r} ${x + w / 2} ${y + h / 2})"><rect class="m-field" x="${x}" y="${y}" width="${w}" height="${h}" rx="12"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="url(#${fieldId(i)})"/></g>`).join("")}</g>
  <g class="m-water"><ellipse class="m-bank" cx="${L.pond.x}" cy="${L.pond.y + 3}" rx="${L.pond.rx + 4}" ry="${L.pond.ry + 4}"/><ellipse cx="${L.pond.x}" cy="${L.pond.y}" rx="${L.pond.rx}" ry="${L.pond.ry}" fill="url(#vm-pond)"/>
    <ellipse class="m-ripple" cx="${L.pond.x}" cy="${L.pond.y}" rx="${L.pond.rx - 12}" ry="${L.pond.ry - 9}"/>
    <ellipse class="m-glint" cx="${L.pond.x - L.pond.rx * 0.32}" cy="${L.pond.y - L.pond.ry * 0.38}" rx="${L.pond.rx * 0.22}" ry="${L.pond.ry * 0.12}"/></g>
  <g class="m-lanes">${lanes.map((d, i) => `<path class="m-lane-edge${L.lanes[i].main ? " main" : ""}" d="${d}"/>`).join("")}<path class="m-drive-edge" d="${drive}"/>
    ${lanes.map((d, i) => `<path class="m-lane${L.lanes[i].main ? " main" : ""}" d="${d}"/>`).join("")}<path class="m-drive" d="${drive}"/><path class="m-lane-mid" d="${lanes[0]}"/></g>
  <g class="m-trees"><g class="m-trees-sh">${L.trees.map(([x, y, r]) => `<circle class="m-tree-sh" cx="${x}" cy="${y + r * 0.3}" r="${r}"/>`).join("")}</g>${L.trees.map(([x, y, r]) => `<circle class="m-tree" cx="${x}" cy="${y}" r="${r}"/><circle class="m-tree-2" cx="${x - r * .3}" cy="${y - r * .32}" r="${r * .5}"/>`).join("")}</g>
  <g class="m-phc" transform="translate(${px} ${py}) scale(${s})">
    <circle class="m-phc-ring2" r="74"/><circle class="m-phc-ring" r="50"/>
    <ellipse class="m-phc-sh" cx="5" cy="32" rx="38" ry="7"/>
    <rect class="m-phc-wall" x="-34" y="-26" width="68" height="56" rx="12"/>
    <rect class="m-phc-badge" x="-17" y="-17" width="34" height="34" rx="9"/>
    <path class="m-phc-cross" d="M0 -9V9M-9 0H9"/>
    <rect class="m-phc-door" x="-7" y="22" width="14" height="8" rx="2"/>
  </g>
  <g id="vm-routes" class="vm-routes"></g>
  <g id="vm-round" class="vm-round"></g>
  <g id="vm-fx"></g>
</svg>`;
}

/* ---------- the light follows the nurse's own clock ---------- */
// the sun crosses the sky from the east (the map's right) at 6:00 to the west at 18:00; shadows fall away from it,
// long in the morning and evening, short at noon. After dark there is no sun, only lit windows.
function daylight(d = new Date()) {
  const h = d.getHours() + d.getMinutes() / 60;
  const phase = h < 5 || h >= 19 ? "night" : h < 8 ? "dawn" : h < 12 ? "morning" : h < 16 ? "afternoon" : "evening";
  const t = Math.max(0, Math.min(1, (h - 6) / 12)), up = phase !== "night";
  return { phase, t, up, sx: up ? 2 * t - 1 : 0, sl: up ? 0.35 + 0.65 * Math.abs(2 * t - 1) : 0.25 };
}
const hhmm = (d = new Date()) => d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
/** A small arc of the day: the sun on it by the hour (left is morning), or the moon after dark. */
function dayArc(L) {
  const a = Math.PI * (1 - L.t), x = 20 + 15 * Math.cos(a), y = 17 - 13 * Math.sin(a);
  return `<svg class="vc-arc" viewBox="0 0 40 20" width="40" height="20" aria-hidden="true"><path class="vc-sky" d="M5 17A15 13 0 0 1 35 17"/><path class="vc-hz" d="M2 17.5H38"/>${L.up
    ? `<circle class="vc-sun" cx="${f1(x)}" cy="${f1(y)}" r="3.4"/>`
    : `<path class="vc-moon" d="M22.6 4.2a5.2 5.2 0 1 0 5.6 7.4 4.3 4.3 0 0 1-5.6-7.4z"/>`}</svg>`;
}
// the 108 ambulance seen from above, nose to the right (it turns along the lane)
const VAN = `<g class="van"><rect class="van-sh" x="-10" y="-4" width="22" height="11" rx="3"/><rect class="van-body" x="-11" y="-5.5" width="22" height="11" rx="2.6"/><rect class="van-glass" x="5.2" y="-4.3" width="3.8" height="8.6" rx="1.2"/><rect class="van-bar" x="1" y="-4.6" width="2.2" height="9.2" rx=".8"/><path class="van-cross" d="M-4.6 -2.8v5.6M-7.4 0h5.6"/></g>`;

const HOUSE = `<svg class="hg" viewBox="0 0 40 40" aria-hidden="true" focusable="false"><circle class="hl" cx="20" cy="27" r="17" fill="url(#vm-lit)"/><ellipse class="hs" cx="22" cy="35.4" rx="14.5" ry="3.4"/><path class="hw" d="M9 18.5h22V33a1.6 1.6 0 0 1-1.6 1.6H10.6A1.6 1.6 0 0 1 9 33z"/><path class="hr" d="M5.3 19.3 18.5 7.6a2.3 2.3 0 0 1 3 0l13.2 11.7c.6.55.2 1.55-.6 1.55H5.9c-.8 0-1.2-1-.6-1.55z"/><rect class="hwin" x="12.6" y="24" width="5.4" height="4.8" rx="1"/><rect class="hdoor" x="21.8" y="23.4" width="5.6" height="11.2" rx="1.2"/></svg>`;
const KIND = { baby: "newborn baby", pregnant: "pregnant", mother: "mother after birth" };
const KIND_T = { baby: "Newborn", pregnant: "Pregnant", mother: "Mother after birth" };
const whoOf = (p) => (p.kind === "baby" ? `${p.name}'s baby` : p.name);
const typeOf = (p) => (p.kind === "baby" ? "newborn" : p.kind === "pregnant" ? "anc" : "pnc");
const nameKey = (n) => String(n || "").toLowerCase().normalize("NFKD").replace(/[^a-z]/g, "");
const outcomeOf = (r) => (r.outcome ? (typeof r.outcome === "string" ? r.outcome : r.outcome.outcome) : null);
const RANK = { refer: 4, watch: 3, none: 2, fine: 1 };
const sev = (s) => (RANK[s.st] || 0) + (s.go ? 0.5 : 0);

/**
 * Households: a baby is listed under her mother's name ("Sunita's baby"), and a visit to the mother after birth
 * adds "Sunita" as a mother. They share one house when the name matches exactly one mother after birth;
 * anyone else (two mothers with one name, a pregnant woman, no match) keeps a house of her own.
 */
function households(people) {
  const byName = new Map(), out = [], used = new Set();
  for (const p of people) { const k = nameKey(p.name); if (!k) continue; if (!byName.has(k)) byName.set(k, []); byName.get(k).push(p); }
  for (const [k, ps] of byName) {
    const mothers = ps.filter((p) => p.kind === "mother"), babies = ps.filter((p) => p.kind === "baby");
    if (mothers.length !== 1 || !babies.length || babies.length > 2) continue;
    const members = [mothers[0], ...babies];
    members.forEach((m) => used.add(m.id));
    out.push({ key: `hh-${k}`, members });
  }
  for (const p of people) if (!used.has(p.id)) out.push({ key: p.id, members: [p] });
  // stable order: the earliest member decides (so a house keeps its spot when someone joins it)
  for (const h of out) h.anchor = [...h.members].sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0) || hash(a.id) - hash(b.id))[0];
  return out.sort((a, b) => (a.anchor.addedAt || 0) - (b.anchor.addedAt || 0) || hash(a.anchor.id) - hash(b.anchor.id));
}

export function mountVillage(root) {
  // the details drawer sits over the side column on wide screens (not over the map), and under the map on phones
  const stage = root.querySelector("#vmap-stage"), sheet = document.querySelector("#vmap-sheet");
  let key = root.querySelector("#vmap-key");
  if (!key) { key = document.createElement("ul"); key.id = "vmap-key"; key.className = "vmap-key"; key.setAttribute("aria-label", "Map key"); stage.parentElement.after(key); }
  const toasts = document.createElement("div");
  toasts.className = "toasts"; toasts.setAttribute("role", "status"); toasts.setAttribute("aria-live", "polite"); toasts.setAttribute("aria-label", "New visits");
  document.body.appendChild(toasts);

  let S = null, L = null, G = null, layoutKey = "", slots = [], houses = new Map(), selected = null, selHouse = null, lastFocus = null, filter = "";
  const pending = [], holding = new Map(); // personId -> latest state while its spark is in flight
  const states = new Map(), houseOf = new Map(), hhByKey = new Map(), knownRoutes = new Set();
  let routesPainted = false, routesSig = "";
  const lastKind = new Map(); // referral id -> the way it was drawn last time (to see a journey happen)
  let rideN = 0;
  const clock = document.querySelector("#vm-clock");
  /** Shadows, tint and the clock, from the local time. */
  function paintLight() {
    const D = daylight();
    root.dataset.tod = D.phase;
    root.style.setProperty("--sh-x", D.sx.toFixed(3));
    root.style.setProperty("--sh-l", D.sl.toFixed(3));
    if (!clock) return;
    const n = (S?.referrals || []).filter((r) => r.status === "open").length;
    const word = { night: "night", dawn: "early morning", morning: "morning", afternoon: "afternoon", evening: "evening" }[D.phase];
    const refs = !S ? "" : n ? `${n} open referral${n === 1 ? "" : "s"}` : "No open referrals";
    clock.innerHTML = `${dayArc(D)}<span class="vc-t"><b>${hhmm()}</b><span>${word}</span></span>${refs ? `<span class="vc-n${n ? " on" : ""}">${refs}</span>` : ""}`;
  }
  paintLight();
  setInterval(paintLight, 30000);

  function build() {
    layoutKey = narrow.matches ? "tall" : "wide";
    L = LAYOUTS[layoutKey];
    G = roadGraph(L);
    slots = spread(slotsFor(L, 3.1, slotsFor(L, 2.05, slotsFor(L))), L);
    root.dataset.slots = slots.length;
    root.classList.add("vm-on");
    stage.style.aspectRatio = `${L.W} / ${L.H}`;
    const [lx, ly] = L.phcLabel;
    stage.innerHTML = groundSVG(L, layoutKey, G)
      + `<div class="vm-marks" aria-hidden="true">${L.marks.map((m) => `<span class="lm ${m.c}" style="left:${(m.x / L.W) * 100}%;top:${(m.y / L.H) * 100}%">${esc(m.t)}</span>`).join("")}`
      + `<span class="lm lm-hc" style="left:${(lx / L.W) * 100}%;top:${(ly / L.H) * 100}%"><b>Health centre</b><em class="phc-n"></em></span></div>`
      + `<div class="vm-houses" role="group" aria-label="Houses in the sample village"></div>`;
    houses = new Map(); routesPainted = false; routesSig = "";
    if (S) render(S);
  }
  narrow.addEventListener?.("change", () => { closeSheet(false); build(); });

  function stateOf(p, openBy) {
    const r = openBy.get(p.id);
    const due = !!p.dueToday;
    if (r) return { st: "refer", go: isUrgentRef(r), due, r };
    if (p.last && (p.last.refer || p.last.watch)) return { st: "watch", due };
    if (p.last) return { st: "fine", due };
    return { st: "none", due };
  }
  const stText = (s) => s.st === "refer" ? (s.go ? "Open referral: go now" : "Open referral: today") : s.st === "watch" ? "To watch after the last visit" : s.st === "fine" ? "Fine at the last visit" : "No visit yet";
  const worst = (h, look) => h.members.reduce((w, m) => { const s = look(m.id); return !w || sev(s) > sev(w.s) ? { m, s } : w; }, null);
  const apply = (el, h, look) => {
    const ss = h.members.map((m) => look(m.id)), top = worst(h, look).s, due = ss.some((s) => s.due);
    const n = el.dataset.stop ? +el.dataset.stop : 0;
    const keep = ["pre", "land", "land-refer", "land-ok"].filter((c) => el.classList.contains(c)).join(" ");
    el.className = `${keep} vh s-${top.st}${top.go ? " go" : ""}${due ? " due" : ""}${h.members.length > 1 ? " multi" : ""}${selHouse === h.key ? " sel" : ""} ${[...new Set(ss.map((s) => "m-" + s.st).concat(due ? ["m-due"] : []))].join(" ")}`;
    const parts = h.members.map((m, i) => `${whoOf(m)}, ${KIND[m.kind] || m.kind}. ${stText(ss[i])}.`);
    el.setAttribute("aria-label", (h.members.length > 1 ? `${h.members[0].name}'s home. ` : "") + parts.join(" ") + (due ? ` Visit due today${n ? `, stop ${n} on today's round` : ""}.` : ""));
    const mem = el.querySelector(".vh-mem");
    if (mem) mem.innerHTML = h.members.map((m, i) => `<i class="${m.kind === "baby" ? "baby" : "adult"} s-${ss[i].st}${ss[i].go ? " go" : ""}"></i>`).join("");
  };

  /**
   * Which spot each home gets. A home keeps the spot of its place in the village order; when there are more
   * homes than spots, a home with an open referral (then one due a visit today, then one to watch) takes the
   * spot of the quietest, newest home, which stays in the register below.
   */
  function placeHomes(hhs) {
    const out = new Map(), n = slots.length;
    const cared = new Set((S.referrals || []).filter((r) => ["reached", "admitted"].includes(outcomeOf(r))).map((r) => r.personId));
    const need = (h) => { const ss = h.members.map((m) => states.get(m.id) || {}); return ss.some((x) => x.st === "refer") ? 3 : ss.some((x) => x.due) ? 2 : ss.some((x) => x.st === "watch") || h.members.some((m) => cared.has(m.id)) ? 1 : 0; };
    const at = hhs.slice(0, n);
    if (hhs.length > n) {
      const give = at.map((h, i) => ({ i, w: need(h) })).sort((a, b) => a.w - b.w || b.i - a.i);
      const want = hhs.slice(n).map((h, j) => ({ h, j, w: need(h) })).filter((x) => x.w > 0).sort((a, b) => b.w - a.w || a.j - b.j);
      let g = 0;
      for (const x of want) { const y = give[g]; if (!y || y.w >= x.w) break; at[y.i] = x.h; g++; }
    }
    at.forEach((h, i) => out.set(h.key, slots[i]));
    return out;
  }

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
    for (const p of S.people) states.set(p.id, stateOf(p, openBy));
    const hhs = households(S.people), layer = stage.querySelector(".vm-houses"), seen = new Set();
    houseOf.clear(); hhByKey.clear();
    const counts = { refer: 0, watch: 0, due: 0, fine: 0, none: 0 };
    let placed = 0;
    const spot = placeHomes(hhs);
    hhs.forEach((h) => {
      const pos = spot.get(h.key); if (!pos) return;
      placed += h.members.length;
      h.pos = pos; hhByKey.set(h.key, h);
      for (const m of h.members) { houseOf.set(m.id, h.key); const s = states.get(m.id); if (s.st !== "refer") counts[s.st]++; if (s.due) counts.due++; }
      seen.add(h.key);
      let el = houses.get(h.key), fresh = false;
      // someone joined this home (a mother's first visit after her baby's): the house stays, its inside changes
      const was = !el && [...houses.entries()].find(([k, x]) => !seen.has(k) && x.dataset.person === h.anchor.id);
      if (was) { el = was[1]; houses.delete(was[0]); houses.set(h.key, el); el.dataset.house = h.key; }
      if (!el) {
        el = document.createElement("button");
        el.type = "button"; el.dataset.house = h.key;
        el.addEventListener("click", () => { const hh = hhByKey.get(el.dataset.house); if (hh) openSheet(worst(hh, (id) => states.get(id)).m.id, el); });
        layer.appendChild(el); houses.set(h.key, el); fresh = true;
      }
      const inner = `${HOUSE}${h.members.length > 1 ? '<span class="vh-mem" aria-hidden="true"></span>' : h.members[0].kind === "baby" ? '<i class="kid" aria-hidden="true"></i>' : ""}<b class="rn" aria-hidden="true"></b><span class="hn">${esc(h.members.find((m) => m.kind !== "baby")?.name || h.members[0].name)}</span>`;
      if (el._inner !== inner) { el.innerHTML = inner; el._inner = inner; }
      el.dataset.person = h.anchor.id;
      el.title = h.members.map(whoOf).join(" and ");
      el.style.left = `${(pos.x / L.W) * 100}%`; el.style.top = `${(pos.y / L.H) * 100}%`;
      const held = h.members.filter((m) => holding.has(m.id));
      held.forEach((m) => holding.set(m.id, states.get(m.id)));
      if (held.length) {
        // until the spark lands, a held member keeps her old look (a brand-new house waits unseen)
        if (fresh) { apply(el, h, () => ({ st: "none" })); el.classList.add("pre"); }
        else apply(el, h, (id) => (holding.has(id) ? el._prev?.get(id) || { st: "none" } : states.get(id)));
      } else apply(el, h, (id) => states.get(id));
      if (!held.length) el._prev = new Map(h.members.map((m) => [m.id, states.get(m.id)]));
    });
    for (const [k, el] of houses) if (!seen.has(k)) { el.remove(); houses.delete(k); }
    // the key counts open referrals as the list does (any without a house wait in "+N more" by the health centre)
    counts.refer = (S.referrals || []).filter((r) => r.status === "open").length;
    paintKey(counts, placed);
    paintGround();
    for (const [pid, v] of starts) fly(pid, v);
    if (selected && sheet && !sheet.hidden) { const p = S.people.find((x) => x.id === selected); if (p) paintSheet(p); else closeSheet(false); }
  }

  /* ---------- the key doubles as a filter ---------- */
  const KEYS = [["refer", "Open referral"], ["watch", "To watch"], ["due", "Visit due today"], ["fine", "Fine"], ["none", "No visit yet"]];
  function paintKey(counts, placed) {
    key.innerHTML = KEYS.map(([k, l]) => `<li class="k-${k}"><button type="button" data-k="${k}" aria-pressed="${filter === k}"${counts[k] ? "" : " disabled"}><i aria-hidden="true"></i>${l}<b>${counts[k]}</b></button></li>`).join("")
      + (S.people.length > placed ? `<li class="k-more">${S.people.length - placed} more in the register below</li>` : "");
    root.dataset.filter = filter;
  }
  key.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-k]"); if (!b) return;
    filter = filter === b.dataset.k ? "" : b.dataset.k;
    root.dataset.filter = filter;
    key.querySelectorAll("button[data-k]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.k === filter)));
  });

  /* ---------- on the ground: the way to care, and today's round ---------- */
  const at = (h) => [h.pos.x, h.pos.y];
  /** From a house along the lanes to the health centre's door (house first). */
  function toPHC(h) {
    const n = G.nearest(...at(h)), pts = G.walk(n, G.phcNode);
    return pts ? [at(h), ...pts] : null;
  }
  function paintGround() {
    const gR = stage.querySelector("#vm-routes"), gT = stage.querySelector("#vm-round"); if (!gR) return;
    // one way per house: go now, then refer today, then a referral that reached care
    const by = new Map(), RK = { go: 4, today: 3, stop: 2, done: 1 };
    for (const r of S.referrals || []) {
      const k = houseOf.get(r.personId), h = k && hhByKey.get(k); if (!h || holding.has(r.personId)) continue;
      const out = outcomeOf(r);
      // reached care: the way is travelled; refused or no contact: the way stops at her door
      const kind = out === "reached" || out === "admitted" ? "done" : out === "refused" || out === "not_reachable" ? "stop" : r.status === "open" ? (isUrgentRef(r) ? "go" : "today") : null;
      if (!kind) continue;
      if (!by.has(k) || RK[kind] > RK[by.get(k).kind]) by.set(k, { kind, r, h });
    }
    const list = [...by.values()].sort((a, b) => RK[a.kind] - RK[b.kind]);
    const side = layoutKey === "tall" ? -3.5 : -5;
    const under = [], flow = [], halos = [], bars = [], journeys = [];
    for (const w of list) {
      const pts = toPHC(w.h); if (!pts) continue;
      const full = offsetPts(pts, side);
      let d = smoothD(full);
      // a new way draws itself in; on the first paint they all do, one after another
      const cls = `r-${w.kind}`, fresh = !routesPainted || !knownRoutes.has(w.r.id + w.kind);
      knownRoutes.add(w.r.id + w.kind);
      // the outcome just changed while the board was open: the journey plays once
      if (routesPainted && lastKind.get(w.r.id) !== w.kind && (w.kind === "done" || w.kind === "stop")) journeys.push(w);
      const i = flow.length;
      if (w.kind === "stop") { const st = stub(full, layoutKey === "tall" ? 24 : 38); d = st.d; bars.push(`<path class="r-bar" data-h="${esc(w.h.key)}" d="${st.bar}"${fresh ? ' data-fresh="1"' : ""}/>`); }
      if (w.kind !== "done" && w.kind !== "stop") under.push(`<path class="${cls}" data-i="${i}" data-h="${esc(w.h.key)}" d="${d}"/>`);
      flow.push(`<path class="${cls}" data-i="${i}" data-h="${esc(w.h.key)}" data-r="${esc(w.r.id)}" d="${d}"${fresh ? ' data-fresh="1"' : ""}/>`);
      if (w.kind === "go") halos.push(`<circle class="r-halo" cx="${f1(w.h.pos.x)}" cy="${f1(w.h.pos.y)}" r="${layoutKey === "tall" ? 34 : 46}" fill="url(#vm-red)"/>`);
    }
    // unchanged ways stay as they are (a repaint must not restart their motion)
    const sig = (flow.join("") + bars.join("")).replace(/ data-fresh="1"/g, "") + halos.join("");
    const first = !routesPainted;
    if (sig !== routesSig) {
      routesSig = sig;
      gR.innerHTML = `<g class="r-halos">${halos.join("")}</g><g class="r-under">${under.join("")}</g><g class="r-flow">${flow.join("")}</g><g class="r-bars">${bars.join("")}</g>`;
    }
    lastKind.clear(); for (const w of list) lastKind.set(w.r.id, w.kind);
    // dashes keep step where ways share a lane: measure the phase from the health-centre end
    let nth = 0;
    gR.querySelectorAll(".r-flow path:not([data-done])").forEach((p) => {
      p.dataset.done = "1";
      const len = p.getTotalLength(), P = p.classList.contains("r-go") ? 22 : 16;
      p.style.setProperty("--o", `${(P - (len % P)).toFixed(1)}px`);
      p.style.setProperty("--p", `${P}px`);
      if (p.dataset.fresh && !reduce.matches) drawIn(p, len, gR.querySelector(`.r-under path[data-i="${p.dataset.i}"]`), first ? 250 + 260 * nth++ : 0);
    });
    const done = list.filter((w) => w.kind === "done").length, kd = key.querySelector(".k-done");
    if (kd) kd.remove();
    const stopped = list.filter((w) => w.kind === "stop").length;
    key.querySelector(".k-stop")?.remove();
    if (done) key.querySelector(".k-none")?.insertAdjacentHTML("afterend", `<li class="k-done"><span><i aria-hidden="true"></i>Reached care<b>${done}</b></span></li>`);
    if (stopped) (key.querySelector(".k-done") || key.querySelector(".k-none"))?.insertAdjacentHTML("afterend", `<li class="k-done k-stop"><span><i aria-hidden="true"></i>Stopped at her door<b>${stopped}</b></span></li>`);
    // the health centre counts every open referral, the same number as the list; any without a house on the map wait in "+N more"
    const openAll = (S.referrals || []).filter((r) => r.status === "open"), off = openAll.filter((r) => !houseOf.has(r.personId)).length;
    const pn = stage.querySelector(".phc-n"); if (pn) pn.textContent = openAll.length ? `${openAll.length} open referral${openAll.length === 1 ? "" : "s"}` : "";
    paintMore(off);
    routesPainted = true;
    paintRound(gT);
    // after the round (which repaints the houses): a home whose referral reached care settles, a refused one shows a shut door
    const note = new Map();
    for (const w of list) if ((w.kind === "done" && w.r.status === "open") || w.kind === "stop") note.set(w.h.key, w);
    houses.forEach((el, k) => {
      const w = note.get(k), hn = el.querySelector(".hn");
      el.classList.toggle("in-care", w?.kind === "done");
      el.classList.toggle("door-shut", w?.kind === "stop");
      if (hn) { if (w) hn.dataset.note = w.kind === "done" ? (outcomeOf(w.r) === "admitted" ? "Admitted" : "Reached care") : outcomeOf(w.r) === "refused" ? "Refused" : "No contact"; else delete hn.dataset.note; }
    });
    for (const w of journeys) journey(w, gR);
    if (focusKey) focusHouse(focusKey);
    paintLight();
  }
  /** The first `len` units of a way from her door, and a short bar across its end: the way stops there. */
  function stub(pts, len) {
    const out = [pts[0]]; let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], d = Math.hypot(x1 - x0, y1 - y0);
      if (acc + d >= len) { const t = (len - acc) / d; out.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]); break; }
      acc += d; out.push(pts[i]);
    }
    const a = out[Math.max(0, out.length - 3)], z = out[out.length - 1], dx = z[0] - a[0], dy = z[1] - a[1], l = Math.hypot(dx, dy) || 1, k = layoutKey === "tall" ? 6 : 8;
    const nx = (-dy / l) * k, ny = (dx / l) * k;
    return { d: smoothD(out, 4), bar: `M${f1(z[0] + nx)} ${f1(z[1] + ny)}L${f1(z[0] - nx)} ${f1(z[1] - ny)}` };
  }
  /** An outcome tapped on the board: the 108 drives her way from the house to the health centre, then the house settles. */
  function journey(w, gR) {
    const el = houses.get(w.h.key);
    const settle = () => { if (!el) return; el.classList.remove("land", "land-ok", "land-refer"); void el.offsetWidth; el.classList.add("land", w.kind === "done" ? "land-ok" : "land-refer"); setTimeout(() => el.classList.remove("land", "land-ok", "land-refer"), 1600); };
    if (w.kind === "stop" || reduce.matches) return settle();
    const p = gR.querySelector(`.r-flow path[data-r="${CSS.escape(w.r.id)}"]`); if (!p) return settle();
    const fx = stage.querySelector("#vm-fx"), id = `vm-ride-${++rideN}`, g = document.createElementNS(NS, "g");
    g.setAttribute("class", "ride");
    const dur = Math.min(3.4, Math.max(2, p.getTotalLength() / 240));
    g.innerHTML = `<path id="${id}" d="${p.getAttribute("d")}" fill="none" stroke="none"/>${VAN.replace('<g class="van">', `<g class="van" transform="scale(${layoutKey === "tall" ? 1 : 1.4})"><animateMotion dur="${dur}s" fill="freeze" rotate="auto" calcMode="spline" keyPoints="0;1" keyTimes="0;1" keySplines=".45 0 .3 1"><mpath href="#${id}"/></animateMotion>`)}`;
    fx.appendChild(g);
    g.querySelectorAll("animateMotion").forEach((a) => a.beginElement?.());
    settle();
    const phc = stage.querySelector(".m-phc");
    setTimeout(() => { phc?.classList.remove("phc-in"); void phc?.getBBox(); phc?.classList.add("phc-in"); g.classList.add("fade"); }, dur * 1000);
    setTimeout(() => { g.remove(); phc?.classList.remove("phc-in"); }, dur * 1000 + 1400);
  }

  /* ---------- the map and the lists point at each other ---------- */
  let focusKey = null, cardsLit = [];
  function focusHouse(k) {
    focusKey = k;
    root.classList.toggle("vm-focus", !!k);
    houses.forEach((el, key) => el.classList.toggle("is-hl", key === k));
    stage.querySelectorAll(".vm-routes [data-h]").forEach((p) => p.classList.toggle("is-hl", p.dataset.h === k));
  }
  const keyForCard = (c) => {
    const pid = c.dataset.pid || (c.dataset.ref && (S?.referrals || []).find((r) => r.id === c.dataset.ref)?.personId);
    return pid ? houseOf.get(pid) || null : null;
  };
  const CARD = ".ref[data-ref], [data-pid]";
  function onCard(e) {
    if (!S || showing) return;
    if (e.target.closest?.("#vmap")) { if (focusKey) focusHouse(null); return; }
    const c = e.target.closest?.(CARD), k = c ? keyForCard(c) : null;
    if (k !== focusKey) focusHouse(k);
  }
  document.addEventListener("pointerover", onCard);
  document.addEventListener("focusin", onCard);
  /** A house under the pointer lights up her cards in the lists. */
  function litCards(k) {
    cardsLit.forEach((c) => c.classList.remove("map-hl")); cardsLit = [];
    const h = k && hhByKey.get(k); if (!h) return;
    const ids = new Set(h.members.map((m) => m.id));
    const refIds = new Set((S.referrals || []).filter((r) => ids.has(r.personId)).map((r) => r.id));
    document.querySelectorAll(CARD).forEach((c) => { if (c.closest("#vmap")) return; if (refIds.has(c.dataset.ref) || ids.has(c.dataset.pid)) { c.classList.add("map-hl"); cardsLit.push(c); } });
  }
  stage.addEventListener("pointerover", (e) => { const el = e.target.closest(".vh"); litCards(el ? el.dataset.house : null); });
  stage.addEventListener("pointerleave", () => litCards(null));
  stage.addEventListener("focusin", (e) => { const el = e.target.closest(".vh"); litCards(el ? el.dataset.house : null); });
  stage.addEventListener("focusout", () => litCards(null));
  /** "On the map" from a card: bring the map into view and mark her house and her way for a moment. */
  let showTimer = null, showing = false;
  function show(pid) {
    const k = houseOf.get(pid); if (!k) return false;
    root.scrollIntoView({ behavior: reduce.matches ? "auto" : "smooth", block: "center" });
    focusHouse(k); showing = true;
    const el = houses.get(k);
    el?.classList.remove("ping"); void el?.offsetWidth; el?.classList.add("ping");
    clearTimeout(showTimer); showTimer = setTimeout(() => { el?.classList.remove("ping"); showing = false; if (focusKey === k) focusHouse(null); }, 3200);
    return true;
  }
  function paintMore(off) {
    let b = stage.querySelector(".vm-more");
    if (!off) { b?.remove(); return; }
    if (!b) {
      b = document.createElement("button"); b.type = "button"; b.className = "vm-more";
      b.addEventListener("click", () => { const t = document.querySelector("#refs") || document.querySelector("#open-h"); t?.scrollIntoView({ behavior: reduce.matches ? "auto" : "smooth", block: "start" }); });
      stage.querySelector(".vm-houses").appendChild(b);
    }
    const [x, y] = L.more || L.phcLabel;
    b.innerHTML = `<i aria-hidden="true"></i><b>+${off}</b><span>more referral${off === 1 ? "" : "s"}</span>`;
    // keep the whole chip inside the map
    const sw = stage.clientWidth, bw = b.offsetWidth;
    const left = sw && bw ? Math.max(bw / 2 + 8, Math.min(sw - bw / 2 - 8, (x / L.W) * sw)) : null;
    b.style.left = left != null ? `${((left / sw) * 100).toFixed(2)}%` : `${(x / L.W) * 100}%`; b.style.top = `${(y / L.H) * 100}%`;
    b.setAttribute("aria-label", `${off} more open referral${off === 1 ? "" : "s"} with no room on the map. Show them in the list.`);
  }
  function drawIn(p, len, u, delay = 0) {
    for (const el of [u, p]) if (el) el.animate([{ strokeDasharray: `${len} ${len}`, strokeDashoffset: len }, { strokeDasharray: `${len} ${len}`, strokeDashoffset: 0 }], { duration: 1400, delay, easing: "cubic-bezier(.5,0,.2,1)", fill: "backwards" });
  }
  function paintRound(gT) {
    const due = [...hhByKey.values()].filter((h) => h.members.some((m) => states.get(m.id)?.due));
    houses.forEach((el) => { el.dataset.stop = ""; const rn = el.querySelector(".rn"); if (rn) rn.textContent = ""; });
    if (!due.length) { gT.innerHTML = ""; return; }
    // walking order: start nearest the health centre, then always the nearest next house by lane
    const node = new Map(due.map((h) => [h.key, G.nearest(...at(h))]));
    const order = [], left = new Set(due);
    let cur = G.phcNode;
    while (left.size) {
      const { dist } = G.from(cur);
      let best = null, bd = Infinity;
      for (const h of left) { const d = dist[node.get(h.key)]; if (d < bd || (d === bd && best && hash(h.key) < hash(best.key))) { bd = d; best = h; } }
      if (!best) best = [...left][0];
      order.push(best); left.delete(best); cur = node.get(best.key);
    }
    let pts = [];
    for (let i = 0; i < order.length - 1; i++) {
      const a = order[i], b = order[i + 1], seg = G.walk(node.get(a.key), node.get(b.key));
      pts = pts.concat(i ? [] : [at(a)], seg || [], [at(b)]);
    }
    const side = layoutKey === "tall" ? 3.5 : 5;
    gT.innerHTML = pts.length > 1 ? `<path class="rd" d="${smoothD(offsetPts(pts, side))}"/>` : "";
    order.forEach((h, i) => {
      const el = houses.get(h.key); if (!el) return;
      el.dataset.stop = i + 1;
      const rn = el.querySelector(".rn"); if (rn) rn.textContent = i + 1;
      apply(el, h, (id) => (holding.has(id) ? el._prev?.get(id) || { st: "none" } : states.get(id)));
    });
  }

  /* ---------- the live arrival ---------- */
  function fly(pid, v) {
    const k = houseOf.get(pid), el = k && houses.get(k), h = k && hhByKey.get(k);
    const land = () => {
      const s = holding.get(pid); holding.delete(pid);
      if (el && h && s) {
        apply(el, h, (id) => (holding.has(id) ? el._prev?.get(id) || { st: "none" } : states.get(id)));
        el._prev = new Map(h.members.map((m) => [m.id, states.get(m.id)]));
        el.classList.remove("pre"); el.classList.add("land", v.refer ? "land-refer" : "land-ok");
        setTimeout(() => el.classList.remove("land", "land-refer", "land-ok"), 1800);
      }
      paintGround();
      toast(v, pid);
    };
    if (!el || reduce.matches) return land();
    const fx = stage.querySelector("#vm-fx");
    const way = toPHC(h);
    let d;
    if (way) d = smoothD(way.slice().reverse());
    else {
      const [x1, y1] = L.phc, x2 = h.pos.x, y2 = h.pos.y, dx = x2 - x1, dy = y2 - y1, dd = Math.hypot(dx, dy) || 1;
      const bend = Math.min(170, dd * 0.35), cx = (x1 + x2) / 2 - (dy / dd) * bend * 0.4, cy = (y1 + y2) / 2 - bend * (0.3 + 0.7 * Math.abs(dx / dd));
      d = `M${x1} ${y1} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    }
    const g = document.createElementNS(NS, "g"); g.setAttribute("class", `spark ${v.refer ? "refer" : ""}`);
    const id = `vm-way-${Date.now().toString(36)}`;
    g.innerHTML = `<path id="${id}" class="way" d="${d}"/>`
      + `<circle class="head-glow" r="${layoutKey === "tall" ? 12 : 16}"><animateMotion dur="1.1s" fill="freeze" calcMode="spline" keyPoints="0;1" keyTimes="0;1" keySplines=".55 0 .25 1"><mpath href="#${id}"/></animateMotion></circle>`
      + `<circle class="head" r="${layoutKey === "tall" ? 5 : 7}"><animateMotion dur="1.1s" fill="freeze" calcMode="spline" keyPoints="0;1" keyTimes="0;1" keySplines=".55 0 .25 1"><mpath href="#${id}"/></animateMotion></circle>`
      + `<circle class="src" cx="${L.phc[0]}" cy="${L.phc[1]}" r="30"/>`;
    fx.appendChild(g);
    const way2 = g.querySelector(".way"), len = way2.getTotalLength();
    way2.style.setProperty("--len", len.toFixed(0));
    g.querySelectorAll("animateMotion").forEach((a) => a.beginElement?.());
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
    if (show) show.onclick = () => { bye(); root.scrollIntoView({ behavior: reduce.matches ? "auto" : "smooth", block: "start" }); const el = houses.get(houseOf.get(pid)); if (el) openSheet(pid, el); };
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

  /* ---------- one person's details (with the others in her home one tap away) ---------- */
  function sheetHTML(p) {
    const s = states.get(p.id) || { st: "none" }, r = s.r;
    const hh = hhByKey.get(houseOf.get(p.id));
    const dot = (m) => { const x = states.get(m.id) || { st: "none" }; return `<i class="s-${x.st}${x.go ? " go" : ""}" aria-hidden="true"></i>`; };
    const members = hh && hh.members.length > 1 ? `<div class="vs-members" role="group" aria-label="In this home">${hh.members.map((m) => `<button type="button" data-member="${esc(m.id)}" aria-pressed="${m.id === p.id}">${dot(m)}${esc(whoOf(m))}</button>`).join("")}</div>` : "";
    const pill = s.st === "refer" ? (s.go ? `<span class="pill urgent">Go now</span>` : `<span class="pill refer">Refer today</span>`) : s.st === "watch" ? `<span class="pill watch">${p.last?.refer ? "Referral seen" : "Watch"}</span>` : s.st === "fine" ? `<span class="pill ok">Fine</span>` : `<span class="pill">No visit yet</span>`;
    let refer = "";
    if (r) {
      const flags = (r.flags || []).map((f) => ({ severity: "refer_now", ...f }));
      const g = groupAlerts(flags, r.type, R.groupFlags);
      refer = `<div class="vs-ref${s.go ? " go" : ""}"><p class="vs-do">${esc(g[0]?.where || "Refer today.")}</p><p class="vs-signs">${esc(flags.map((f) => f.title).join(", "))}</p></div>`;
    }
    const fu = (S.followups || []).find((f) => f.personId === p.id && f.isDue !== false);
    const plan = p.plan ? `<div class="plan" aria-label="Visit plan">${p.plan.map((d) => `<span class="${d.done ? "done" : d.due ? "due" : d.overdue ? "over" : ""}" title="day ${d.day}: ${d.done ? "done" : d.due ? "due today" : d.overdue ? "missed" : "later"}">day ${d.day}</span>`).join("")}</div>` : "";
    const stop = houses.get(houseOf.get(p.id))?.dataset.stop;
    return `<div class="vs-top"><h3 id="vs-h" tabindex="-1">${esc(whoOf(p))}</h3><button type="button" class="vs-x" aria-label="Close details">${X}</button></div>
      ${members}
      <p class="vs-sub">${p.kind === "pregnant" ? "" : `${KIND_T[p.kind] || ""}, `}${esc(statusEn(p))}</p>
      <p class="vs-state">${pill}<span>${p.last ? `Last visit ${ago(p.last.at)}` : "Not visited yet"}${p.visits ? `, ${p.visits} visit${p.visits === 1 ? "" : "s"} so far` : ""}</span></p>
      ${s.due ? `<p class="vs-due"><i aria-hidden="true"></i>A home visit is due today${stop ? `, stop ${stop} on the round` : ""}</p>` : ""}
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
    selected = pid; selHouse = el.dataset.house; el.classList.add("sel"); lastFocus = el;
    lastSheet = ""; paintSheet(p); sheet.hidden = false;
    sheet.classList.remove("in"); void sheet.offsetWidth; sheet.classList.add("in");
    sheet.querySelector("#vs-h")?.focus({ preventScroll: true });
    const r = sheet.getBoundingClientRect();
    if (r.top < 60 || r.top > innerHeight - 120) sheet.scrollIntoView({ behavior: reduce.matches ? "auto" : "smooth", block: "start" });
  }
  function closeSheet(refocus = true) {
    if (!sheet || sheet.hidden) return;
    sheet.hidden = true; selected = null; selHouse = null;
    houses.forEach((h) => h.classList.remove("sel"));
    if (refocus && lastFocus?.isConnected) lastFocus.focus();
  }
  sheet?.addEventListener("click", (e) => {
    if (e.target.closest(".vs-x")) return closeSheet();
    const mem = e.target.closest("[data-member]");
    if (mem) {
      const p = S?.people.find((x) => x.id === mem.dataset.member); if (!p) return;
      selected = p.id; lastSheet = ""; paintSheet(p);
      sheet.querySelector(`[data-member="${CSS.escape(p.id)}"]`)?.focus();
      return;
    }
    const go = e.target.closest("[data-goref]");
    if (go) {
      const card = document.querySelector(`#refs .ref[data-ref="${CSS.escape(go.dataset.goref)}"], #seen .ref[data-ref="${CSS.escape(go.dataset.goref)}"]`);
      if (card) { card.closest("details")?.setAttribute("open", ""); card.scrollIntoView({ behavior: reduce.matches ? "auto" : "smooth", block: "center" }); card.classList.remove("flash"); void card.offsetWidth; card.classList.add("flash"); }
    }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && sheet && !sheet.hidden) { e.preventDefault(); closeSheet(); } });

  build();
  return { render, arrive, show, has: (pid) => houseOf.has(pid) };
}
const X = `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;
