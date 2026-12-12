// The body view: the visit record drawn as the baby (or the mother) it describes.
//
//   import { mountBody } from "/js/body.js";
//   const update = mountBody(hostElement);
//   update({ type: "newborn" | "anc" | "pnc", record, flags });
//
// Only what was said is drawn. The chest rises at the rate she counted, the scale needle swings
// to the weight she said, the thermal view is the temperature she read, and every rule line sits
// where the government guideline puts it. Colour comes only from the fired rules (flags); a sign
// said with no rule behind it is drawn in plain ink. update() is cheap and safe to call many times
// a second: it only sets targets, and one animation loop eases everything towards them.
import { noted, SYMPTOM_LABELS } from "./rules.js";
const NS = "http://www.w3.org/2000/svg";
const RM = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false, addEventListener() {} };
const has = (v) => v != null && v !== "" && !(typeof v === "number" && Number.isNaN(v));
const num = (v) => (has(v) && Number.isFinite(+v) ? +v : null);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (k, dt) => 1 - Math.exp(-k * dt);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmtInt = (v) => Math.round(v).toLocaleString("en-IN");
let UID = 0;

function el(tag, attrs, parent) {
  const n = document.createElementNS(NS, tag);
  if (attrs) for (const k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(n);
  return n;
}
const setA = (n, k, v) => { if (n && n.__a?.[k] !== v) { (n.__a ||= {})[k] = v; n.setAttribute(k, v); } };

/* ------------------------------------------------------------------ */
/* Colour                                                              */
/* ------------------------------------------------------------------ */
const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const css = (c) => `rgb(${Math.round(c[0])} ${Math.round(c[1])} ${Math.round(c[2])})`;
const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
// the illustration palette: one soft, natural skin tone, a muslin nappy, a cotton saree
const P = {
  skin: rgb("#D29B78"), yellow: rgb("#E2BC52"), pale: rgb("#EAD2C3"), cold: rgb("#B6A0AA"), hot: rgb("#DA8466"),
  lip: rgb("#B4675A"), lipBlue: rgb("#5E6BB0"), lipPale: rgb("#D9AFA3"),
};
// ironbow, the palette thermal cameras use: cold indigo through red and orange to white-hot
const IRON = [[0, "#0B0A24"], [0.16, "#2B1670"], [0.36, "#8A1F9A"], [0.55, "#D8344E"], [0.73, "#F2842A"], [0.89, "#FBD34F"], [1, "#FFF7DA"]].map(([s, h]) => [s, rgb(h)]);
function iron(t) {
  t = clamp(t, 0, 1);
  for (let i = 1; i < IRON.length; i++) if (t <= IRON[i][0]) { const [s0, c0] = IRON[i - 1], [s1, c1] = IRON[i]; return mixc(c0, c1, (t - s0) / (s1 - s0)); }
  return IRON[IRON.length - 1][1];
}
const T_LO = 31.6, T_HI = 38.3; // 36.5 °C reads orange, 35 red-violet, 38.3 and above white-hot
const heatAt = (T) => iron((T - T_LO) / (T_HI - T_LO));
// WHO haemoglobin colour scale (the paper strip a blood spot is matched against)
const HCS = [[4, "#F3CBC4"], [6, "#E9A29B"], [8, "#DC7672"], [10, "#C64C49"], [12, "#A62E2E"], [14, "#86191D"]].map(([v, h]) => [v, rgb(h)]);
function hcs(v) {
  v = clamp(v, 4, 14);
  for (let i = 1; i < HCS.length; i++) if (v <= HCS[i][0]) { const [a, ca] = HCS[i - 1], [b, cb] = HCS[i]; return mixc(ca, cb, (v - a) / (b - a)); }
  return HCS[HCS.length - 1][1];
}

/* ------------------------------------------------------------------ */
/* What was said, and how worried the rules are about it              */
/* ------------------------------------------------------------------ */
// rule code -> the field it is about (symptoms also come from each flag's `covers`)
const CODE_FIELD = [
  [/fast_breathing/, "resp_rate"], [/weight|not_regained/, "weight_g"], [/fever|hypothermia|_cool|temp/, "temp_c"], [/feeding/, "feeding"],
  [/hypertension|eclampsia|_bp/, "bp_sys"], [/preeclampsia/, "albumin"], [/anaemia|_hb/, "hb"], [/fetal_movement/, "fetal_movement"],
  [/heavy_bleeding|pads/, "pads"], [/jaundice_palms/, "jaundice_palms_soles"], [/cord_infection/, "cord_pus"],
];
// which symptoms a rule speaks for: from the flag's own `covers`, else asked of the rule table
const COVERS = new Map();
function coversOf(code) {
  if (COVERS.has(code)) return COVERS.get(code);
  const type = code.startsWith("nb_") ? "newborn" : code.startsWith("anc_") ? "anc" : code.startsWith("pnc_") ? "pnc" : null;
  let out = [];
  try {
    if (type) {
      const all = Object.keys(SYMPTOM_LABELS[type] || {});
      const left = new Set(noted({ type, symptoms: Object.fromEntries(all.map((k) => [k, true])) }, [code]).map((n) => n.code));
      out = all.filter((k) => !left.has(k));
    }
  } catch { out = []; }
  COVERS.set(code, out);
  return out;
}
function levels(flags) {
  const lv = {}, by = {};
  const rank = (f) => (f.severity === "refer_now" ? (f.urgent ? 3 : 2) : 1);
  const up = (k, s, f) => { const l = s === "refer_now" ? "danger" : "watch"; if (lv[k] !== "danger") lv[k] = l; if (!by[k] || rank(f) > rank(by[k])) by[k] = f; };
  for (const f of flags || []) {
    if (!f || !f.code) continue;
    for (const c of f.covers || coversOf(f.code)) up(c, f.severity, f);
    for (const [re, k] of CODE_FIELD) if (re.test(f.code)) up(k, f.severity, f);
    const m = /^(nb|anc|pnc)_(.+)$/.exec(f.code); if (m) up(m[2], f.severity, f);
  }
  return { lv, by };
}
const LABEL = {
  chest_indrawing: "Chest indrawing", difficulty_breathing: "Hard breathing", cyanosis: "Blue lips", weak_cry: "Weak cry", vomiting: "Vomiting",
  convulsions: "Fits", lethargy: "Moves only when touched", jaundice: "Yellow eyes or skin", jaundice_palms_soles: "Yellow palms and soles", skin_pustules: "Skin pustules",
  eye_discharge: "Eye discharge", cord_pus: "Pus at the cord", abdominal_distension: "Swollen belly", blood_stool: "Blood in stool", diarrhoea: "Loose stools",
  hot_to_touch: "Hot to touch", cold_to_touch: "Cold to touch", severe_headache: "Severe headache", blurred_vision: "Blurred vision", abnormal_speech: "Strange speech",
  swelling_face_hands: "Swollen face and hands", swelling_feet: "Swollen feet", fever: "Fever", high_fever: "High fever", breathless: "Breathless", bleeding: "Bleeding",
  heavy_bleeding: "Heavy bleeding", leaking_fluid: "Water leaking", foul_discharge: "Foul discharge", labour_pain: "Labour pains", abdominal_pain: "Stomach pain",
  epigastric_pain: "Upper stomach pain", breast_problem: "Breast problem", wound_infection: "Infected stitches", calf_pain: "Calf pain", pallor: "Pale eyelids and palms",
  dizziness: "Giddiness", burning_urine: "Burning urine", incontinence: "Leaking urine", low_mood: "Low mood", self_harm: "Needs support today",
};
// where each sign sits on the body (an anchor name), and which signs get a magnifier
const NB_AT = {
  chest_indrawing: "ribs", difficulty_breathing: "chest", cyanosis: "lips", weak_cry: "mouth", vomiting: "mouth", convulsions: "fist", lethargy: "forearm",
  jaundice: "brow", jaundice_palms_soles: "sole", skin_pustules: "skin", eye_discharge: "eye", cord_pus: "navel", abdominal_distension: "belly",
  blood_stool: "nappy", diarrhoea: "nappy", hot_to_touch: "brow", cold_to_touch: "brow",
};
const MOM_AT = {
  severe_headache: "temple", blurred_vision: "eye", abnormal_speech: "mouth", convulsions: "hand", swelling_face_hands: "cheek", swelling_feet: "ankle",
  fever: "brow", high_fever: "brow", breathless: "chest", bleeding: "pelvis", heavy_bleeding: "pelvis", leaking_fluid: "pelvis", foul_discharge: "pelvis",
  labour_pain: "belly", abdominal_pain: "belly", epigastric_pain: "epi", vomiting: "mouth", breast_problem: "breast", wound_infection: "pelvis",
  calf_pain: "calf", jaundice: "eye", dizziness: "temple", burning_urine: "pelvis", incontinence: "pelvis", low_mood: "temple", self_harm: "temple", pallor: "lid",
};
const LOUPE = { cord_pus: "cord", eye_discharge: "eye", cyanosis: "lips", skin_pustules: "pustules", jaundice_palms_soles: "sole", swelling_feet: "ankle", pallor: "lid", "mom:jaundice": "yeye" };
const RANK = { danger: 3, watch: 2, noted: 1 };

/* ------------------------------------------------------------------ */
/* The newborn: a small rig drawn in layers                            */
/* ------------------------------------------------------------------ */
// joints (right side; the left is the same rig mirrored)
const J = { sh: [44, -56], el: [78, -14], wr: [70, -74], hp: [27, 50], kn: [80, 90], an: [52, 138] };
// flexed (healthy tone) is the drawn pose; limp rotates the joints so the limbs lie flat and open
const POSE = { flex: { sh: 0, el: 0, hp: 0, kn: 0 }, limp: { sh: 20, el: 164, hp: 8, kn: -38 } };
const BABY_BOX = { x0: -116, x1: 116, y0: -196, y1: 176 };
const MOM_BOX = { x0: -84, x1: 84, y0: -220, y1: 210 };

function capsule(x1, y1, r1, x2, y2, r2) {
  const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx), t = Math.acos(clamp((r1 - r2) / d, -1, 1));
  const p = (cx, cy, r, g) => `${(cx + r * Math.cos(g)).toFixed(2)} ${(cy + r * Math.sin(g)).toFixed(2)}`;
  return `M${p(x1, y1, r1, a + t)}L${p(x2, y2, r2, a + t)}A${r2} ${r2} 0 0 0 ${p(x2, y2, r2, a - t)}L${p(x1, y1, r1, a - t)}A${r1} ${r1} 0 1 0 ${p(x1, y1, r1, a + t)}Z`;
}
const HEAD = "M0 -190C31 -190 55 -166 55 -133C55 -108 49 -91 36 -81C25 -73 13 -70 0 -70C-13 -70 -25 -73 -36 -81C-49 -91 -55 -108 -55 -133C-55 -166 -31 -190 0 -190Z";
const TORSO = "M-38 -80C-20 -86 20 -86 38 -80C49 -74 53 -62 52 -48C51 -30 53 -10 55 12C57 33 51 51 43 61C30 73 -30 73 -43 61C-51 51 -57 33 -55 12C-53 -10 -51 -30 -52 -48C-53 -62 -49 -74 -38 -80Z";
const NAPPY = "M-52 28C-20 37 20 37 52 28C56 43 54 57 45 68C34 80 14 86 0 86C-14 86 -34 80 -45 68C-54 57 -56 43 -52 28Z";
const RIB = "M-44 0Q-22 -9 0 -17Q22 -9 44 0";
const PUST = [[-26, -42], [30, -24], [-12, 2], [36, 14], [-38, 18], [18, -52]];

// mode: shadow | ink | base | skin | detail | heat | mask
function babyRig(parent, mode, ids) {
  const R = { mode, arm: [], elb: [], leg: [], knee: [], zone: {}, root: el("g", {}, parent) };
  const sil = mode !== "detail";
  const part = (par, d, z) => { if (!sil) return null; const p = el("path", { d }, par); (R.zone[z] ||= []).push(p); return p; };
  const D = (par, d, cls, extra) => (mode === "detail" ? el("path", { d, class: cls, ...extra }, par) : null);
  // legs
  for (const s of [1, -1]) {
    const sg = el("g", { transform: s < 0 ? "scale(-1 1)" : null }, R.root);
    const hip = el("g", {}, sg), knee = el("g", {}, hip);
    part(hip, capsule(27, 50, 21, 80, 90, 16), "z3");
    part(knee, capsule(80, 90, 16, 53, 137, 10.5), "z4");
    // the foot lies turned in, sole towards the other foot, toes pointing down and in
    const foot = el("g", { transform: "translate(53 136) rotate(118)" }, knee);
    part(foot, "M-4 -9C6 -12 18 -12 25 -9C31 -6 32 5 26 9C18 13 6 12 -4 9C-11 6 -11 -6 -4 -9Z", "z5");
    D(knee, "M64 80Q75 94 71 106", "d-crease");
    D(foot, "M3 -9.5Q6 0 3 9.5", "d-crease");
    D(foot, "M25 -6.5q3 1 2.6 4M27.5 -1.5q2.5 1.4 1.4 4.4M26.5 4q1.8 1.6 0 4", "d-fine");
    R.leg.push(hip); R.knee.push(knee);
  }
  // trunk
  const torso = el("g", {}, R.root); R.torso = torso;
  const tp = part(torso, TORSO, "trunk");
  if (tp && mode === "skin") tp.setAttribute("fill", `url(#${ids.trunk})`);
  if (mode === "detail") {
    el("path", { d: "M-40 -22Q-26 -28 -12 -30M-42 -10Q-28 -17 -14 -20M40 -22Q26 -28 12 -30M42 -10Q28 -17 14 -20", class: "d-ribs" }, torso);
    R.rib = el("path", { d: RIB, class: "d-rib" }, torso);
    R.indraw = el("path", { d: "", class: "d-indraw" }, torso);
    for (const [x, y] of [[-23, -36], [23, -36]]) el("circle", { cx: x, cy: y, r: 2.3, class: "d-nip" }, torso);
    R.navel = el("g", { class: "d-navel" }, torso);
    el("circle", { cx: 0, cy: 16, r: 9, class: "d-navel-red" }, R.navel);
    el("path", { d: "M-4 14Q0 10 4 14Q5 19 0 20Q-5 19 -4 14Z", class: "d-navel-ring" }, R.navel);
    el("path", { d: "M0 16C2 22 -1 27 4 31", class: "d-stump" }, R.navel);
    R.pus = el("g", { class: "d-pus" }, torso);
    for (const [x, y] of PUST) { el("circle", { cx: x, cy: y, r: 5.4, class: "d-pus-halo" }, R.pus); el("circle", { cx: x, cy: y, r: 2.6, class: "d-pus-head" }, R.pus); }
    el("path", { d: NAPPY, class: "d-nappy" }, torso);
    el("path", { d: "M-46 40C-16 48 16 48 46 40M-30 58C-14 66 -6 74 0 84M30 58C14 66 6 74 0 84", class: "d-nappy-fold" }, torso);
  }
  // arms
  for (const s of [1, -1]) {
    const sg = el("g", { transform: s < 0 ? "scale(-1 1)" : null }, R.root);
    const arm = el("g", {}, sg), elb = el("g", {}, arm);
    part(arm, capsule(44, -56, 14.5, 78, -14, 12), "z4");
    part(elb, capsule(78, -14, 12, 70, -74, 9.5), "z4");
    const fist = el("g", { transform: "translate(-18.5 7.5)" }, elb);
    part(fist, "M88 -111C97 -111 102 -103 101 -94C100 -85 94 -80 87 -80C79 -80 74 -86 74 -95C74 -104 80 -111 88 -111Z", "z5");
    part(fist, capsule(78, -89, 5.2, 76, -100, 4.8), "z5");
    D(fist, "M79 -80Q87 -76 95 -81", "d-crease");
    D(fist, "M82 -108q3.5 -2.6 7 0M89.5 -108.5q3.5 -2.4 7 .4M80 -99Q85 -97 88 -100", "d-fine");
    D(elb, "M66 -24Q71 -18 68 -10", "d-fine");
    R.arm.push(arm); R.elb.push(elb);
  }
  // head
  const head = el("g", {}, R.root); R.head = head;
  part(head, "M51 -142C60 -144 64 -134 63 -126C62 -116 56 -111 50 -113Z", "z1");
  part(head, "M-51 -142C-60 -144 -64 -134 -63 -126C-62 -116 -56 -111 -50 -113Z", "z1");
  part(head, HEAD, "z1");
  if (mode === "detail") {
    el("path", { d: "M54 -136Q59 -130 56 -122M-54 -136Q-59 -130 -56 -122", class: "d-fine" }, head);
    el("path", { d: "M-34 -80C-24 -73 -12 -70 0 -70C12 -70 24 -73 34 -80", class: "d-chin" }, head);
    el("ellipse", { cx: -31, cy: -104, rx: 11, ry: 7, class: "d-blush" }, head);
    el("ellipse", { cx: 31, cy: -104, rx: 11, ry: 7, class: "d-blush" }, head);
    el("path", { d: "M-47 -156C-49 -176 -28 -189 0 -189C28 -189 49 -176 47 -156C40 -165 28 -170 14 -168C6 -173 -6 -173 -13 -168C-27 -170 -39 -165 -47 -156Z", class: "d-hair" }, head);
    el("path", { d: "M-36 -163q4 -5 9 -6M-22 -168q3 -5 8 -6M8 -171q5 -3 10 -1M24 -168q5 -2 9 1M-4 -172q2 -4 6 -5", class: "d-hair-s" }, head);
    el("path", { d: "M-33 -140Q-22 -146 -12 -141M33 -140Q22 -146 12 -141", class: "d-brow" }, head);
    R.eyes = el("path", { d: "M-32 -124Q-21 -116 -10 -124M32 -124Q21 -116 10 -124", class: "d-eye" }, head);
    el("path", { d: "M-28 -120l-2 4M-21 -118.5l-.6 4.2M-14 -120l1.2 4M28 -120l2 4M21 -118.5l.6 4.2M14 -120l-1.2 4", class: "d-lash" }, head);
    R.goo = el("g", { class: "d-goo" }, head);
    el("path", { d: "M-12 -124c3 -1 5 1 4 3c-1 3 -5 2 -5 0", class: "d-goo-b" }, R.goo);
    el("path", { d: "M12 -124c-3 -1 -5 1 -4 3c1 3 5 2 5 0", class: "d-goo-b" }, R.goo);
    el("path", { d: "M-3.5 -107Q0 -104 3.5 -107", class: "d-fine" }, head);
    R.lips = el("path", { d: "M-8 -94Q-4 -97.5 0 -95.6Q4 -97.5 8 -94Q4 -89 0 -89Q-4 -89 -8 -94Z", class: "d-lips" }, head);
    el("path", { d: "M-6.4 -94Q0 -92.6 6.4 -94", class: "d-lipline" }, head);
  }
  return R;
}

/* ------------------------------------------------------------------ */
/* The mother: standing, in a cotton saree, pallu over her head        */
/* ------------------------------------------------------------------ */
function momFig(parent, mode) {
  const R = { mode, root: el("g", {}, parent), zone: {} };
  const draw = mode === "draw";
  const S = (par, d, cls, z) => { const p = el("path", { d, class: draw ? cls : null }, par); if (!draw) (R.zone[z] ||= []).push(p); return p; };
  const sway = el("g", {}, R.root); R.sway = sway;
  // drape behind the head
  S(sway, "M0 -216C23 -216 36 -199 37 -178C38 -160 40 -147 50 -134L-50 -134C-40 -147 -38 -160 -37 -178C-36 -199 -23 -216 0 -216Z", "m-saree", "head");
  // arms (behind the trunk edge), with short sleeves
  R.hands = [];
  for (const s of [1, -1]) {
    const g = el("g", { transform: s < 0 ? "scale(-1 1)" : null }, sway);
    S(g, capsule(42, -124, 10, 52, -62, 8.2), "m-skin", "arm");
    S(g, capsule(52, -62, 8.2, 56, -6, 7), "m-skin", "arm");
    const h = el("g", {}, g); R.hands.push(h);
    S(h, "M56 -9C62 -9 65 -3 65 6C65 16 62 25 57 26C52 27 48 18 48 8C48 -1 50 -9 56 -9Z", "m-skin m-hand", "hand");
    if (draw) {
      el("path", { d: "M50 -4Q56 -1 62 -4M50 -8Q56 -5 62 -8", class: "m-bangle" }, g);
      el("path", { d: "M52 10Q54 16 53 22", class: "d-fine" }, h);
    }
    S(g, capsule(42, -124, 12.5, 49, -100, 11), "m-blouse", "arm");
  }
  // trunk and skirt
  R.torso = el("g", {}, sway);
  S(R.torso, "M-44 -130C-30 -139 30 -139 44 -130C49 -117 47 -99 41 -86L36 -54C21 -48 -21 -48 -36 -54L-41 -86C-47 -99 -49 -117 -44 -130Z", "m-saree", "trunk");
  if (draw) el("path", { d: "M-16 -136Q0 -126 16 -136", class: "m-neckline" }, R.torso);
  S(sway, "M-35 -52C-41 -12 -46 40 -50 92C-52 130 -54 160 -57 192L57 192C54 160 52 130 50 92C46 40 41 -12 35 -52Z", "m-saree", "skirt");
  if (draw) {
    el("path", { d: "M-57 180L57 180L57 192L-57 192Z", class: "m-border" }, sway);
    el("path", { d: "M-4 30L-9 180M4 30L3 180M12 30L15 180M20 32L26 180", class: "m-pleat" }, sway);
  }
  // the pallu, across the chest from the waist to her left shoulder
  if (draw) {
    el("path", { d: "M-46 -40C-30 -62 4 -98 30 -136L50 -114C30 -88 6 -56 -12 -30Z", class: "m-pallu" }, sway);
    el("path", { d: "M-41 -46C-26 -66 6 -100 33 -132M-15 -34C2 -58 28 -90 47 -116", class: "m-pallu-b" }, sway);
    el("path", { d: "M-6 -70C6 -84 16 -98 26 -110", class: "m-pallu-f" }, sway);
  }
  // the bump (scaled by weeks), with the womb drawn inside when movement was said
  R.bump = el("g", {}, sway);
  S(R.bump, "M0 -78C34 -78 52 -52 52 -24C52 6 34 22 0 22C-34 22 -52 6 -52 -24C-52 -52 -34 -78 0 -78Z", "m-saree m-bumpf", "bump");
  if (draw) {
    el("path", { d: "M30 -64C44 -50 48 -30 44 -10", class: "m-shade" }, R.bump);
    R.womb = el("g", { class: "m-womb" }, R.bump);
    el("path", { d: "M0 -70C26 -70 40 -50 40 -26C40 0 24 14 0 14C-24 14 -40 0 -40 -26C-40 -50 -26 -70 0 -70Z", class: "m-womb-o" }, R.womb);
    R.fetus = el("g", { class: "m-fetus" }, R.womb);
    el("path", { d: "M-4 -2C-15 -2 -20 -12 -18 -22C-16 -40 -2 -56 14 -52C26 -49 28 -34 20 -24C16 -18 12 -10 6 -6", class: "m-fetus-b" }, R.fetus);
    el("circle", { cx: -2, cy: -6, r: 10.5, class: "m-fetus-b" }, R.fetus);
    R.kick = el("path", { d: "M18 -30C26 -28 30 -22 28 -16", class: "m-fetus-l" }, R.fetus);
    el("path", { d: "M8 -20C14 -16 14 -10 10 -6", class: "m-fetus-l" }, R.fetus);
  }
  // feet
  R.feet = [];
  for (const s of [1, -1]) {
    const f = el("g", {}, sway); R.feet.push(f);
    S(f, `M${s * 13 - 8} 186L${s * 13 - 9.5} 197C${s * 13 - 10} 206 ${s * 13 + 10} 206 ${s * 13 + 9.5} 197L${s * 13 + 8} 186Z`, "m-skin m-foot", "foot");
    if (draw) el("path", { d: `M${s * 13 - 8.6} 191Q${s * 13} 194 ${s * 13 + 8.6} 191`, class: "m-anklet" }, f);
  }
  // neck and face
  S(sway, "M-8 -156L-9 -133L9 -133L8 -156Z", "m-skin", "head");
  R.face = el("g", {}, sway);
  S(R.face, "M0 -202C13 -202 21 -192 21 -177C21 -162 12 -150 0 -150C-12 -150 -21 -162 -21 -177C-21 -192 -13 -202 0 -202Z", "m-skin m-faceskin", "head");
  if (draw) {
    el("path", { d: "M-19 -186C-15 -199 15 -199 19 -186C12 -193 5 -194 0 -189C-5 -194 -12 -193 -19 -186Z", class: "m-hair" }, R.face);
    el("path", { d: "M-24 -168C-25 -190 -14 -206 0 -206C14 -206 25 -190 24 -168", class: "m-hood" }, R.face);
    el("path", { d: "M-14 -184Q-9 -187 -4 -185M14 -184Q9 -187 4 -185", class: "m-brow" }, R.face);
    R.sclera = [];
    for (const x of [-8.5, 8.5]) {
      R.sclera.push(el("ellipse", { cx: x, cy: -178, rx: 4.6, ry: 2.5, class: "m-sclera" }, R.face));
      el("circle", { cx: x, cy: -178, r: 2.1, class: "m-iris" }, R.face);
      el("path", { d: `M${x - 5} -178Q${x} -182.5 ${x + 5} -178`, class: "m-lid" }, R.face);
    }
    el("path", { d: "M0 -175L-1.6 -166Q0 -164.6 2 -166", class: "d-fine" }, R.face);
    R.lips = el("path", { d: "M-5.5 -158Q-2.5 -160.5 0 -159Q2.5 -160.5 5.5 -158Q2.5 -154.5 0 -154.5Q-2.5 -154.5 -5.5 -158Z", class: "m-lips" }, R.face);
    el("circle", { cx: 0, cy: -189, r: 1.6, class: "m-bindi" }, R.face);
    R.ache = el("path", { d: "M26 -194l8 -5M28 -185l9 -1M25 -202l5 -7", class: "m-ache" }, sway);
    // the BP cuff on her right upper arm (the viewer's left)
    R.cuff = el("g", { class: "m-cuff" }, sway);
    el("path", { d: "M-58 -108Q-47 -113 -34 -108L-37 -82Q-49 -78 -60 -83Z", class: "m-cuff-b" }, R.cuff);
    el("path", { d: "M-58.6 -101Q-47 -105 -35 -101", class: "m-cuff-s" }, R.cuff);
    el("path", { d: "M-36 -94C-26 -92 -24 -76 -16 -64", class: "m-cuff-t" }, R.cuff);
  }
  return R;
}

/* ------------------------------------------------------------------ */
/* Magnifiers: the small findings, drawn large                         */
/* ------------------------------------------------------------------ */
function drawLoupe(g, kind) {
  const sk = css(P.skin);
  el("circle", { r: 30, fill: sk }, g);
  if (kind === "cord") {
    el("circle", { r: 22, fill: "#D8826C", opacity: ".55" }, g);
    el("circle", { r: 14, fill: "#CC5F4D", opacity: ".55" }, g);
    el("path", { d: "M-9 -2Q0 -11 9 -2Q11 9 0 11Q-11 9 -9 -2Z", fill: "#9C5A44" }, g);
    el("path", { d: "M0 1C6 9 2 16 10 22", fill: "none", stroke: "#5E4630", "stroke-width": 6, "stroke-linecap": "round" }, g);
    for (const [x, y, r] of [[-7, 6, 3.2], [6, -3, 2.6], [-2, -6, 2.2], [11, 6, 2.4]]) el("circle", { cx: x, cy: y, r, fill: "#F1E2A6", stroke: "#BE9A4E", "stroke-width": 1 }, g);
  } else if (kind === "eye") {
    el("path", { d: "M-24 -8Q-12 -14 0 -12", fill: "none", stroke: "#7C4E3A", "stroke-width": 2, "stroke-linecap": "round", opacity: ".55" }, g);
    el("path", { d: "M-24 4Q0 18 24 4", fill: "none", stroke: "#6E4332", "stroke-width": 2.6, "stroke-linecap": "round" }, g);
    for (let i = -3; i <= 3; i++) el("path", { d: `M${i * 6} ${8.6 - Math.abs(i) * 1.2}l${i * 0.8} 5`, stroke: "#6E4332", "stroke-width": 1.6, "stroke-linecap": "round" }, g);
    el("path", { d: "M-28 2c5 -3 10 0 9 5c-1 6 -9 6 -11 1Z", fill: "#E2D27C", stroke: "#A99A3E", "stroke-width": 1 }, g);
    el("path", { d: "M-14 11c3 -1 6 1 5 3c-1 3 -5 3 -6 0ZM4 13c3 -1 5 1 4 3c-1 2 -4 2 -5 0Z", fill: "#E2D27C", stroke: "#A99A3E", "stroke-width": 0.8 }, g);
  } else if (kind === "lips") {
    el("path", { d: "M-24 0Q-12 -12 0 -6Q12 -12 24 0Q12 16 0 16Q-12 16 -24 0Z", fill: css(P.lipBlue) }, g);
    el("path", { d: "M-20 0Q0 5 20 0", fill: "none", stroke: "#2E356E", "stroke-width": 1.8, "stroke-linecap": "round" }, g);
    el("path", { d: "M-8 8Q0 11 8 8", fill: "none", stroke: "#fff", "stroke-width": 1.6, "stroke-linecap": "round", opacity: ".35" }, g);
    el("path", { d: "M-4 -22Q0 -16 4 -22", fill: "none", stroke: "#7C4E3A", "stroke-width": 1.6, "stroke-linecap": "round", opacity: ".6" }, g);
  } else if (kind === "pustules") {
    for (const [x, y, r] of [[-12, -10, 4.6], [10, -14, 3.6], [14, 8, 4.8], [-8, 12, 3.8], [0, -1, 3]]) {
      el("circle", { cx: x, cy: y, r: r + 3.4, fill: "#C9533F", opacity: ".32" }, g);
      el("circle", { cx: x, cy: y, r, fill: "#F4E6B6", stroke: "#C2553F", "stroke-width": 1.1 }, g);
      el("circle", { cx: x - r * 0.3, cy: y - r * 0.3, r: r * 0.28, fill: "#fff", opacity: ".7" }, g);
    }
  } else if (kind === "sole") {
    el("circle", { r: 30, fill: css(mixc(P.skin, P.yellow, 0.85)) }, g);
    el("path", { d: "M-6 -24C6 -26 13 -16 12 -4C11 8 10 18 2 24C-6 28 -13 22 -13 12C-13 2 -16 -10 -14 -17C-13 -21 -10 -23 -6 -24Z", fill: css(mixc(P.skin, P.yellow, 1)), stroke: "#8E6A2C", "stroke-width": 1.6 }, g);
    for (const [x, y, r] of [[-10, -27, 4], [-3, -29, 3.4], [3, -28.5, 3], [8, -26.5, 2.7], [12, -23, 2.4]]) el("circle", { cx: x, cy: y, r, fill: css(mixc(P.skin, P.yellow, 1)), stroke: "#8E6A2C", "stroke-width": 1.2 }, g);
    el("path", { d: "M-6 -10Q0 -4 6 -10M-8 6Q-2 10 4 6", fill: "none", stroke: "#8E6A2C", "stroke-width": 1, opacity: ".5" }, g);
  } else if (kind === "ankle") {
    el("path", { d: "M-14 -32L-14 6C-14 14 -6 18 4 18L28 20C34 21 34 30 28 31L-20 31C-28 31 -30 20 -28 8L-30 -32Z", fill: css(P.skin), stroke: "#7A4C38", "stroke-width": 1.6 }, g);
    el("path", { d: "M-14 -6C-4 -8 2 -2 2 6", fill: "none", stroke: "#7A4C38", "stroke-width": 1.4, opacity: ".7" }, g);
    el("ellipse", { cx: -20, cy: -8, rx: 5.5, ry: 4, fill: "#A8714F", opacity: ".75" }, g);
    el("path", { d: "M-25 -16Q-20 -19 -15 -16", fill: "none", stroke: "#7A4C38", "stroke-width": 1.2 }, g);
  } else if (kind === "lid") {
    el("path", { d: "M-24 -2Q0 -16 24 -2Q0 8 -24 -2Z", fill: "#FBF8F3", stroke: "#6E4332", "stroke-width": 1.6 }, g);
    el("circle", { cx: 0, cy: -4, r: 7.5, fill: "#3A2A24" }, g);
    el("circle", { cx: 2, cy: -6, r: 2, fill: "#fff", opacity: ".8" }, g);
    el("path", { d: "M-22 2Q0 18 22 2Q0 10 -22 2Z", fill: "#F0D7CF", stroke: "#C9A396", "stroke-width": 1 }, g);
    el("path", { d: "M-22 2Q0 24 22 2", fill: "none", stroke: "#6E4332", "stroke-width": 1.6 }, g);
  } else if (kind === "yeye") {
    el("path", { d: "M-26 0Q0 -18 26 0Q0 16 -26 0Z", fill: "#E9D27A", stroke: "#6E4332", "stroke-width": 1.8 }, g);
    el("circle", { cx: 0, cy: -1, r: 9, fill: "#3A2A24" }, g);
    el("circle", { cx: 2.5, cy: -3.5, r: 2.4, fill: "#fff", opacity: ".8" }, g);
    el("path", { d: "M-26 0Q0 -22 26 0", fill: "none", stroke: "#6E4332", "stroke-width": 2.2 }, g);
  }
}

/* ------------------------------------------------------------------ */
/* Instruments                                                         */
/* ------------------------------------------------------------------ */
function tile(parent, key, label, foot, vb = "0 0 200 118") {
  const t = document.createElement("div");
  t.className = "bv-tile"; t.dataset.k = key;
  t.innerHTML = `<div class="bv-th"><span class="bv-tl">${label}</span><span class="bv-tag"></span></div><div class="bv-tv"><span class="bv-num">–</span><span class="bv-unit"></span></div><div class="bv-ts">${foot}</div>`;
  const svg = el("svg", { class: "bv-ta", viewBox: vb, "aria-hidden": "true", focusable: "false" });
  t.insertBefore(svg, t.querySelector(".bv-ts"));
  parent.appendChild(t);
  return { t, svg, num: t.querySelector(".bv-num"), unit: t.querySelector(".bv-unit"), tag: t.querySelector(".bv-tag"), foot: t.querySelector(".bv-ts") };
}
function tileState(T, on, level, numText, unit) {
  T.t.classList.toggle("is-on", on);
  if (T.t.dataset.level !== (level || "")) T.t.dataset.level = level || "";
  const tag = level === "danger" ? "Go now" : level === "watch" ? "Watch" : on ? "" : "Not said";
  if (T.tag.textContent !== tag) T.tag.textContent = tag;
  if (T.num.textContent !== numText) T.num.textContent = numText;
  if (T.unit.textContent !== unit) T.unit.textContent = unit;
}
const arcPath = (cx, cy, r, a0, a1) => {
  const p = (a) => `${(cx + r * Math.cos(a * Math.PI / 180)).toFixed(2)} ${(cy + r * Math.sin(a * Math.PI / 180)).toFixed(2)}`;
  return `M${p(a0)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`;
};

// The hanging spring scale ASHAs carry: a dial from 0 to 5 kg; the needle swings and settles.
function weightTile(parent) {
  const T = tile(parent, "weight_g", "Weight", "Lines at 1800 g and 2500 g", "0 0 200 124");
  const s = T.svg, cx = 100, cy = 66, R = 44;
  const A = (v) => 135 + 270 * clamp(v, 0, 5000) / 5000;
  el("circle", { cx, cy: 9, r: 5, class: "i-hook" }, s);
  el("path", { d: `M${cx} 14V${cy - R - 8}`, class: "i-hook" }, s);
  el("circle", { cx, cy, r: R + 8, class: "i-case" }, s);
  el("circle", { cx, cy, r: R + 3, class: "i-face" }, s);
  el("path", { d: arcPath(cx, cy, R - 7, A(0), A(1800)), class: "i-band b-danger" }, s);
  el("path", { d: arcPath(cx, cy, R - 7, A(1800), A(2500)), class: "i-band b-watch" }, s);
  for (let v = 0; v <= 5000; v += 100) {
    const a = A(v) * Math.PI / 180, major = v % 500 === 0, r1 = R - (major ? 6 : 3);
    el("line", { x1: cx + R * Math.cos(a), y1: cy + R * Math.sin(a), x2: cx + r1 * Math.cos(a), y2: cy + r1 * Math.sin(a), class: major ? "i-tick" : "i-tick-m" }, s);
    if (v % 1000 === 0) el("text", { x: cx + (R - 17) * Math.cos(a), y: cy + (R - 17) * Math.sin(a) + 3, class: "i-num", "text-anchor": "middle" }, s).textContent = v / 1000;
  }
  for (const v of [1800, 2500]) {
    const a = A(v) * Math.PI / 180;
    el("line", { x1: cx + (R + 2) * Math.cos(a), y1: cy + (R + 2) * Math.sin(a), x2: cx + (R - 11) * Math.cos(a), y2: cy + (R - 11) * Math.sin(a), class: "i-rule" }, s);
  }
  el("text", { x: cx, y: cy + 24, class: "i-cap", "text-anchor": "middle" }, s).textContent = "kg";
  const needle = el("g", { class: "i-needle" }, s);
  el("path", { d: `M${cx - 1.6} ${cy + 9}L${cx} ${cy - R + 4}L${cx + 1.6} ${cy + 9}Z`, class: "i-needle-p" }, needle);
  el("circle", { cx, cy, r: 4.2, class: "i-pin" }, s);
  const st = { a: A(0), v: 0, cur: null, tgt: null };
  return {
    T, set(w, level) { st.tgt = w; tileState(T, w != null, level, w != null ? fmtInt(w) : "–", w != null ? "g" : ""); },
    frame(dt, snap) {
      const target = A(st.tgt ?? 0);
      if (snap) { st.a = target; st.v = 0; } else {
        // a spring scale: underdamped, so it overshoots and settles like the real one
        const k = 70, c = 7.5; st.v += (k * (target - st.a) - c * st.v) * dt; st.a += st.v * dt;
      }
      setA(needle, "transform", `rotate(${(st.a - 270).toFixed(2)} ${cx} ${cy})`);
    },
  };
}

// Temperature as a thermal camera sees it, with the guideline lines on the colour bar.
function thermalTile(parent, kind, type) {
  const lines = kind === "baby" ? [36, 37.5] : [37.8, type === "pnc" ? 38.9 : 38.3];
  const T = tile(parent, "temp_c", "Temperature", `Lines at ${lines[0]} °C and ${lines[1]} °C`, "0 0 200 124");
  const s = T.svg, id = `bvT${++UID}`;
  const defs = el("defs", {}, s);
  const f = el("filter", { id: `${id}b`, x: "-30%", y: "-30%", width: "160%", height: "160%" }, defs);
  el("feGaussianBlur", { stdDeviation: kind === "baby" ? 9 : 7 }, f);
  const m = el("mask", { id: `${id}m` }, defs);
  const lg = el("linearGradient", { id: `${id}g`, x1: 0, y1: 1, x2: 0, y2: 0 }, defs);
  for (let i = 0; i <= 10; i++) { const tt = 34 + 6 * i / 10; el("stop", { offset: i / 10, "stop-color": css(heatAt(tt)) }, lg); }
  el("rect", { x: 4, y: 4, width: 118, height: 116, rx: 10, class: "i-screen" }, s);
  for (const [x, y, dx, dy] of [[12, 12, 1, 1], [114, 12, -1, 1], [12, 112, 1, -1], [114, 112, -1, -1]]) el("path", { d: `M${x} ${y + dy * 8}V${y}H${x + dx * 8}`, class: "i-bracket" }, s);
  el("text", { x: 14, y: 26, class: "i-ir" }, s).textContent = "IR";
  const box = kind === "baby" ? BABY_BOX : MOM_BOX;
  const sc = Math.min(104 / (box.x1 - box.x0), 104 / (box.y1 - box.y0));
  const place = `translate(${63 - sc * (box.x0 + box.x1) / 2} ${62 - sc * (box.y0 + box.y1) / 2}) scale(${sc})`;
  const ghost = el("g", { transform: place, class: "i-ghost" }, s);
  const heatG = el("g", { transform: place, mask: `url(#${id}m)` }, s);
  const blur = el("g", { filter: `url(#${id}b)` }, heatG);
  const mg = el("g", {}, m); // mask content already lives in heatG's (placed) coordinates
  const rigs = kind === "baby" ? [babyRig(ghost, "mask"), babyRig(blur, "heat"), babyRig(mg, "mask")] : [momFig(ghost, "mask"), momFig(blur, "heat"), momFig(mg, "mask")];
  for (const p of Object.values(rigs[2].zone).flat()) p.setAttribute("fill", "#fff");
  for (const p of Object.values(rigs[0].zone).flat()) p.setAttribute("class", "i-ghost-p");
  // the colour bar
  const by0 = 12, by1 = 112, Y = (t) => by1 - (clamp(t, 34, 40) - 34) / 6 * (by1 - by0);
  el("rect", { x: 140, y: by0, width: 9, height: by1 - by0, rx: 2, fill: `url(#${id}g)`, class: "i-bar" }, s);
  for (const t of [34, 40]) el("text", { x: 154, y: Y(t) + 3, class: "i-num", "text-anchor": "start" }, s).textContent = t;
  for (const t of lines) {
    el("line", { x1: 136, x2: 153, y1: Y(t), y2: Y(t), class: "i-rule" }, s);
    el("text", { x: 156, y: Y(t) + 3, class: "i-num i-rule-t" }, s).textContent = t;
  }
  const mark = el("path", { d: "M0 0l-7 -4.5v9Z", class: "i-mark" }, s);
  const st = { T: null, cur: null, qual: null };
  return {
    T, rigs,
    set(t, level, qual) {
      st.T = t; st.qual = qual;
      const on = t != null || !!qual;
      tileState(T, on, level, t != null ? t.toFixed(1) : qual ? (qual === "hot" ? "Hot" : "Cold") : "–", t != null ? "°C" : qual ? "to touch" : "");
      T.t.classList.toggle("is-qual", t == null && !!qual);
    },
    frame(dt, snap) {
      const tgt = st.T ?? (st.qual === "hot" ? 38.4 : st.qual === "cold" ? 35.2 : null);
      if (tgt == null) { st.cur = null; heatG.style.opacity = "0"; ghost.style.opacity = "1"; mark.style.opacity = "0"; return; }
      st.cur = st.cur == null || snap ? tgt : lerp(st.cur, tgt, ease(5, dt));
      heatG.style.opacity = "1"; ghost.style.opacity = "0"; mark.style.opacity = st.T != null ? "1" : "0";
      setA(mark, "transform", `translate(138 ${Y(st.cur).toFixed(2)})`);
      const c = st.cur, cold = c < 36 ? (36 - c) * 0.8 : 0;
      const Z = kind === "baby"
        ? { trunk: c, z1: c - 0.35, z3: c - 0.6, z4: c - 1.5 - cold, z5: c - 2.4 - cold * 1.5 }
        : { trunk: c - 0.6, skirt: c - 1.2, bump: c - 0.3, head: c - 0.2, arm: c - 1.1, hand: c - 1.9 - cold, foot: c - 2.6 - cold };
      for (const [z, ps] of Object.entries(rigs[1].zone)) { const col = css(heatAt(Z[z] ?? c - 1)); for (const p of ps) setA(p, "fill", col); }
    },
  };
}

// The breath trace: real time, at the counted rate, with the 60-a-minute line below.
function breathTile(parent) {
  const T = tile(parent, "resp_rate", "Breathing", "Fast at 60 a minute or more", "0 0 200 124");
  const s = T.svg;
  el("rect", { x: 0.5, y: 6.5, width: 199, height: 70, rx: 8, class: "i-strip" }, s);
  for (let i = 1; i < 8; i++) el("line", { x1: i * 25, x2: i * 25, y1: 8, y2: 75, class: "i-grid" }, s);
  const trace = el("path", { class: "i-trace" }, s);
  const dot = el("circle", { r: 3.2, class: "i-dot" }, s);
  el("text", { x: 8, y: 20, class: "i-num", "text-anchor": "start" }, s).textContent = "8 s";
  const X = (v) => 10 + (clamp(v, 20, 100) - 20) / 80 * 180, sy = 98;
  el("line", { x1: 10, x2: 190, y1: sy, y2: sy, class: "i-track" }, s);
  el("line", { x1: X(60), x2: 190, y1: sy, y2: sy, class: "i-track b-danger" }, s);
  el("line", { x1: X(60), x2: X(60), y1: sy - 7, y2: sy + 7, class: "i-rule" }, s);
  el("text", { x: X(60), y: sy + 18, class: "i-num i-rule-t", "text-anchor": "middle" }, s).textContent = "60";
  for (const v of [20, 100]) el("text", { x: X(v), y: sy + 18, class: "i-num", "text-anchor": "middle" }, s).textContent = v;
  const mark = el("circle", { r: 4.6, cy: sy, class: "i-knob" }, s);
  const hist = []; let lastPush = -1;
  const st = { rate: null, cur: null };
  const Yb = (b) => 66 - b * 46;
  return {
    T, set(r, level) { st.rate = r; tileState(T, r != null, level, r != null ? String(Math.round(r)) : "–", r != null ? "a minute" : ""); },
    frame(dt, snap, now, b, rate, phase) {
      st.cur = st.rate == null ? null : st.cur == null || snap ? st.rate : lerp(st.cur, st.rate, ease(6, dt));
      mark.style.opacity = st.cur == null ? "0" : "1";
      trace.style.opacity = dot.style.opacity = st.cur == null ? "0" : "1";
      if (st.cur != null) setA(mark, "cx", X(st.cur).toFixed(2));
      if (snap) {
        // a still picture of the last 8 seconds at the counted rate
        let d = ""; for (let i = 0; i <= 160; i++) { const x = 4 + i / 160 * 188; d += (i ? "L" : "M") + x.toFixed(1) + " " + Yb(breathShape(phase - (192 - x) / 188 * 8 * rate / 60)).toFixed(1); }
        setA(trace, "d", d); setA(dot, "cx", 192); setA(dot, "cy", Yb(b).toFixed(1)); hist.length = 0; return;
      }
      if (now - lastPush > 30) { hist.push([now, b]); lastPush = now; }
      while (hist.length && now - hist[0][0] > 8200) hist.shift();
      let d = "";
      for (let i = 0; i < hist.length; i++) { const [t, v] = hist[i]; const x = 192 - (now - t) / 8000 * 188; d += (i ? "L" : "M") + x.toFixed(1) + " " + Yb(v).toFixed(1); }
      setA(trace, "d", d || "M0 0"); setA(dot, "cx", 192); setA(dot, "cy", Yb(b).toFixed(1)); setA(dot, "r", (2.6 + b * 1.6).toFixed(2));
    },
  };
}

// BP: the upper and lower numbers on their own scales, with the guideline lines; albumin as the dipstick.
function bpTile(parent) {
  const T = tile(parent, "bp_sys", "Blood pressure", "Lines at 140/90 and 160/110", "0 0 200 124");
  const s = T.svg;
  const row = (y, name, lo, hi, rules) => {
    const X = (v) => 30 + (clamp(v, lo, hi) - lo) / (hi - lo) * 162;
    el("text", { x: 0, y: y + 3, class: "i-num i-row" }, s).textContent = name;
    el("line", { x1: 30, x2: 192, y1: y, y2: y, class: "i-track" }, s);
    el("line", { x1: X(rules[0]), x2: X(rules[1]), y1: y, y2: y, class: "i-track b-watch" }, s);
    el("line", { x1: X(rules[1]), x2: 192, y1: y, y2: y, class: "i-track b-danger" }, s);
    for (const r of rules) { el("line", { x1: X(r), x2: X(r), y1: y - 7, y2: y + 7, class: "i-rule" }, s); el("text", { x: X(r), y: y + 18, class: "i-num i-rule-t", "text-anchor": "middle" }, s).textContent = r; }
    const k = el("circle", { r: 4.6, cy: y, class: "i-knob" }, s);
    return { X, k, cur: null };
  };
  const up = row(16, "Upper", 80, 200, [140, 160]), dn = row(52, "Lower", 40, 130, [90, 110]);
  const alb = el("g", { class: "i-alb" }, s);
  el("text", { x: 0, y: 100, class: "i-num i-row" }, alb).textContent = "Urine";
  const AL = ["nil", "trace", "1", "2", "3", "4"], AC = ["#E7D97A", "#CFD57A", "#A9C77F", "#7FB487", "#5C9C8C", "#3F7F86"];
  AL.forEach((a, i) => {
    el("rect", { x: 30 + i * 27, y: 88, width: 22, height: 16, rx: 3, fill: AC[i], class: "i-pad" }, alb);
    el("text", { x: 41 + i * 27, y: 118, class: "i-num", "text-anchor": "middle" }, alb).textContent = ["Nil", "Tr", "1+", "2+", "3+", "4+"][i];
  });
  el("line", { x1: 30 + 3 * 27 - 2.5, x2: 30 + 3 * 27 - 2.5, y1: 83, y2: 109, class: "i-rule" }, alb);
  const albMark = el("rect", { y: 85, width: 26, height: 22, rx: 5, class: "i-albmark" }, alb);
  const st = { sys: null, dia: null, alb: null };
  return {
    T, set(sys, dia, level, albumin) {
      st.sys = sys; st.dia = dia; st.alb = albumin;
      tileState(T, sys != null || dia != null, level, sys != null ? `${Math.round(sys)}${dia != null ? "/" + Math.round(dia) : ""}` : dia != null ? `–/${Math.round(dia)}` : "–", sys != null || dia != null ? "mmHg" : "");
      const i = AL.indexOf(String(albumin ?? "").toLowerCase());
      alb.style.opacity = i >= 0 ? "1" : "0.35"; albMark.style.opacity = i >= 0 ? "1" : "0";
      if (i >= 0) setA(albMark, "x", 28 + i * 27);
    },
    frame(dt, snap) {
      for (const [r, v] of [[up, st.sys], [dn, st.dia]]) {
        r.cur = v == null ? null : r.cur == null || snap ? v : lerp(r.cur, v, ease(6, dt));
        r.k.style.opacity = r.cur == null ? "0" : "1"; if (r.cur != null) setA(r.k, "cx", r.X(r.cur).toFixed(2));
      }
    },
  };
}

// Hb: her blood spot against the WHO colour scale, with the guideline lines.
function hbTile(parent, type) {
  const lines = type === "pnc" ? [7, 8, 11] : [7, 11];
  const T = tile(parent, "hb", "Haemoglobin", `Lines at ${lines.join(", ").replace(/, (\d+)$/, " and $1")} g/dl`, "0 0 200 124");
  const s = T.svg;
  const spot = el("circle", { cx: 22, cy: 46, r: 17, class: "i-spot" }, s);
  el("text", { x: 22, y: 78, class: "i-num", "text-anchor": "middle" }, s).textContent = "her spot";
  HCS.forEach(([v, c], i) => {
    el("rect", { x: 52 + i * 23.33 + 0.8, y: 34, width: 21.7, height: 24, rx: 3, fill: css(c), class: "i-sw" }, s);
    el("text", { x: 52 + i * 23.33 + 11.7, y: 72, class: "i-num", "text-anchor": "middle" }, s).textContent = v;
  });
  const Xc = (v) => 52 + 11.67 + (clamp(v, 4, 14) - 4) / 10 * (140 - 23.33);
  for (const r of lines) { el("line", { x1: Xc(r), x2: Xc(r), y1: 28, y2: 64, class: "i-rule" }, s); el("text", { x: Xc(r), y: 22, class: "i-num i-rule-t", "text-anchor": "middle" }, s).textContent = r; }
  const mark = el("path", { d: "M0 0l-5 -8h10Z", class: "i-mark" }, s);
  el("text", { x: 52, y: 100, class: "i-num i-row" }, s).textContent = "Paler is lower";
  const st = { v: null, cur: null };
  return {
    T, set(v, level) { st.v = v; tileState(T, v != null, level, v != null ? (Math.round(v * 10) / 10).toFixed(1) : "–", v != null ? "g/dl" : ""); },
    frame(dt, snap) {
      st.cur = st.v == null ? null : st.cur == null || snap ? st.v : lerp(st.cur, st.v, ease(6, dt));
      mark.style.opacity = st.cur == null ? "0" : "1";
      if (st.cur != null) { setA(mark, "transform", `translate(${Xc(st.cur).toFixed(2)} 31)`); setA(spot, "fill", css(hcs(st.cur))); }
      spot.classList.toggle("is-empty", st.cur == null);
    },
  };
}

// Pads a day: one pad drawn per pad she changes; the fifth crosses the guideline line.
function padsTile(parent) {
  const T = tile(parent, "pads", "Pads a day", "5 or more a day: refer", "0 0 200 124");
  const s = T.svg, pads = [];
  for (let i = 0; i < 8; i++) {
    const x = 6 + i * 24;
    const g = el("g", { class: "i-padg", transform: `translate(${x} 22)` }, s);
    el("rect", { x: 0, y: 0, width: 18, height: 58, rx: 9, class: "i-padbg" }, g);
    el("rect", { x: 4, y: 10, width: 10, height: 38, rx: 5, class: "i-padfill" }, g);
    el("text", { x: 9, y: 76, class: "i-num", "text-anchor": "middle" }, g).textContent = i + 1;
    pads.push(g);
  }
  const lx = 6 + 4 * 24 - 3;
  el("line", { x1: lx, x2: lx, y1: 12, y2: 90, class: "i-rule" }, s);
  el("text", { x: lx + 4, y: 12, class: "i-num i-rule-t" }, s).textContent = "5 a day";
  const more = el("text", { x: 196, y: 112, class: "i-num", "text-anchor": "end" }, s);
  const st = { n: null, cur: 0 };
  return {
    T, set(n, level) { st.n = n; tileState(T, n != null, level, n != null ? String(Math.round(n)) : "–", n != null ? (n === 1 ? "pad" : "pads") : ""); more.textContent = n > 8 ? `+${Math.round(n) - 8} more` : ""; },
    frame(dt, snap) {
      const tgt = st.n ?? 0; st.cur = snap ? tgt : lerp(st.cur, tgt, ease(5, dt));
      pads.forEach((g, i) => { const f = clamp(st.cur - i, 0, 1); g.style.setProperty("--f", f.toFixed(3)); g.classList.toggle("is-full", f > 0.5); });
    },
  };
}

function breathShape(ph) { const f = ph - Math.floor(ph); return f < 0.42 ? (1 - Math.cos(Math.PI * f / 0.42)) / 2 : (1 + Math.cos(Math.PI * (f - 0.42) / 0.58)) / 2; }

/* ------------------------------------------------------------------ */
/* Pins: every field of the visit has a place on the body              */
/* ------------------------------------------------------------------ */
// In record-sheet order: this order is the pin numbering, shared with the sheet and the transcript.
const FIELDS = {
  newborn: [
    { k: "name", at: "crown", side: -1, label: "Mother's name" },
    { k: "day", at: "temple", side: -1, label: "Baby's age" },
    { k: "weight_g", at: "side", side: 1, label: "Weight" },
    { k: "temp_c", at: "armpit", side: -1, label: "Temperature" },
    { k: "resp_rate", at: "chest", side: 1, label: "Breaths a minute" },
    { k: "feeding", at: "mouth", side: 1, label: "Feeding" },
  ],
  anc: [
    { k: "name", at: "crown", side: -1, label: "Name" },
    { k: "weeks", at: "fundus", side: 1, label: "Pregnancy" },
    { k: "bp_sys", at: "cuff", side: -1, label: "Blood pressure" },
    { k: "hb", at: "palm", side: -1, label: "Haemoglobin" },
    { k: "temp_c", at: "armpit", side: 1, label: "Temperature" },
    { k: "albumin", at: "pelvis", side: -1, label: "Urine albumin" },
    { k: "fetal_movement", at: "belly", side: 1, label: "Baby's movement" },
  ],
  pnc: [
    { k: "name", at: "crown", side: -1, label: "Name" },
    { k: "day", at: "belly", side: 1, label: "Days since birth" },
    { k: "bp_sys", at: "cuff", side: -1, label: "Blood pressure" },
    { k: "hb", at: "palmR", side: 1, label: "Haemoglobin" },
    { k: "temp_c", at: "armpit", side: 1, label: "Temperature" },
    { k: "pads", at: "pelvis", side: -1, label: "Pads a day" },
  ],
};
// the one-line how-to shown when the phone asks for a field
const HOW = {
  name: "Her name, as on the MCP card", day: "Days since the birth",  resp_rate: "Count for one full minute while the baby is calm", temp_c: "Thermometer in the armpit until it beeps",
  weight_g: "Hang the sling, read the needle when it stops", feeding: "Watch one feed: is the baby sucking well?", bp_sys: "Cuff on the upper arm after she rests 5 minutes",
  hb: "From the MCP card, or test today", weeks: "The month, or the weeks on the MCP card", fetal_movement: "Ask: is the baby moving as much as usual?",
  albumin: "Dip the strip in urine and match the colour", pads: "How many pads she changes in a day", danger: "Ask about each sign; look at the whole body",
  jaundice_palms_soles: "Press the palm and the sole; look for yellow", convulsions: "Any stiffening or jerking since the last visit?", bleeding: "Any bleeding from the vagina today?",
};
// one small line icon per field and sign (24-unit grid, the site's 1.75 stroke): the marker on the body,
// the card's badge and the list under the body all carry the same picture, so nothing hangs on a number
const GLYPH = {
  person: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  weight: '<rect x="3.5" y="4" width="17" height="16" rx="3.5"/><path d="M8 10.5a4 4 0 0 1 8 0"/><path d="M12 10.5l1.8-2.3"/>',
  thermo: '<path d="M10 14.2V5.2a2 2 0 1 1 4 0v9a4 4 0 1 1-4 0z"/><path d="M12 9.5v7.3"/>',
  lungs: '<path d="M12 4v7.5"/><path d="M12 11.5c-1.6-.9-2.6-1.4-3.1-3.6-.4-1.6-1.5-2.2-2.5-1.3C4.6 8.1 4 12.6 4 16.3c0 2.2 1.4 3.3 3.3 2.7 2.6-.8 4.7-2.5 4.7-5z"/><path d="M12 11.5c1.6-.9 2.6-1.4 3.1-3.6.4-1.6 1.5-2.2 2.5-1.3 1.8 1.5 2.4 6 2.4 9.7 0 2.2-1.4 3.3-3.3 2.7-2.6-.8-4.7-2.5-4.7-5z"/>',
  ribs: '<path d="M12 4v16"/><path d="M12 7.5c-3 0-5.4.8-7 2.4M12 11.5c-3 0-5.4.8-7 2.4M12 15.5c-2.6 0-4.6.6-6 1.9M12 7.5c3 0 5.4.8 7 2.4M12 11.5c3 0 5.4.8 7 2.4M12 15.5c2.6 0 4.6.6 6 1.9"/>',
  bottle: '<path d="M9.8 3.5h4.4M10.5 3.5v2.4L8.5 9v10a2 2 0 0 0 2 2h3a2 2 0 0 0 2-2V9l-2-3.1V3.5"/><path d="M8.5 12.5h7"/>',
  bump: '<circle cx="10.5" cy="4.6" r="2.1"/><path d="M9.6 8.3c-1.1 2.4-1.2 5-.2 7.6L8.6 21"/><path d="M11.4 8.8c3.6.6 6 3 6 5.9s-2.4 3.6-5.8 3.2L12.4 21"/>',
  gauge: '<path d="M4 16.5a8 8 0 1 1 16 0"/><path d="M12 16.5l3.8-4.6"/><circle cx="12" cy="16.5" r="1.3"/><path d="M4 20h16"/>',
  drop: '<path d="M12 3.5c3 3.8 6 7.2 6 10.5a6 6 0 0 1-12 0c0-3.3 3-6.7 6-10.5z"/>',
  tube: '<path d="M9 3.5h6M10 3.5v13a2 2 0 0 0 4 0v-13"/><path d="M10 11h4"/>',
  foot: '<path d="M9 20.5c-2 0-3.1-1.6-3.1-3.7 0-2.6 1.1-4.4 1.1-6.8C7 7.3 8.4 5.6 10.3 5.6s3 1.6 3 4c0 3-1.4 4.5-1.4 7.4 0 2.3-1 3.5-2.9 3.5z"/><circle cx="15.8" cy="6.3" r="1.2"/><circle cx="17.7" cy="9.4" r="1"/><circle cx="18.1" cy="12.6" r=".9"/>',
  pad: '<rect x="7.5" y="3.5" width="9" height="17" rx="4.5"/><path d="M12 8.5v7"/>',
  lips: '<path d="M3.5 12c2.4-2.9 4.9-4 6.4-3l2.1 1 2.1-1c1.5-1 4 .1 6.4 3-2.4 2.9-5.2 4.4-8.5 4.4S5.9 14.9 3.5 12z"/><path d="M3.5 12h17"/>',
  bubble: '<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>',
  bolt: '<path d="M13 3 5.5 13.5h5.8L10.5 21 18 10.5h-5.8z"/>',
  zz: '<path d="M4.5 6.5h5l-5 6h5M13.5 11.5h5l-5 6h5"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  hand: '<path d="M8 13V5.8a1.5 1.5 0 0 1 3 0V11M11 10.5V4.8a1.5 1.5 0 0 1 3 0V11M14 10.8V6.3a1.5 1.5 0 0 1 3 0v7.9a6.8 6.8 0 0 1-6.8 6.8h-.4a5.8 5.8 0 0 1-4.7-2.4l-1.3-2.8a1.5 1.5 0 0 1 2.5-1.6L8 15.5"/>',
  dots: '<circle cx="8" cy="8" r="2"/><circle cx="16" cy="9.5" r="2"/><circle cx="10" cy="16" r="2"/><circle cx="17" cy="17" r="1.2"/>',
  navel: '<circle cx="12" cy="12" r="7.5"/><path d="M12 9.3c1.6 0 2.4 1.2 2.4 2.7s-1.1 2.7-2.4 2.7"/>',
  belly: '<path d="M5 5.5c0 9 2.2 13.5 7 13.5s7-4.5 7-13.5"/><circle cx="12" cy="13" r="1.1"/>',
  snow: '<path d="M12 3.5v17M4.6 7.75l14.8 8.5M4.6 16.25l14.8-8.5"/>',
  head: '<circle cx="10.5" cy="13.5" r="6.5"/><path d="M16.4 3.6l-.9 2.4M20 6.2l-2.2 1.4M20.9 10.4h-2.5"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  leg: '<path d="M9.5 3.5v8.8c0 2-1.4 3.5-1.4 6 0 1.4 1 2.4 2.7 2.4h6.4c0-1.6-1.6-2.4-3.6-2.9-.7-2-.5-3.9.3-6.1.8-2 .8-5.6.8-8.2"/>',
  band: '<rect x="2.8" y="8.4" width="18.4" height="7.2" rx="3.6" transform="rotate(-35 12 12)"/><path d="M10.6 11.3v.1M13.4 12.7v.1"/>',
  alert: '<path d="M12 4.2 21 19.5H3z"/><path d="M12 10v4.2M12 17v.1"/>',
};
const ICON = {
  name: "person", day: "calendar", weight_g: "weight", birth_weight_g: "weight", temp_c: "thermo", resp_rate: "lungs", feeding: "bottle",
  weeks: "bump", bp_sys: "gauge", hb: "drop", albumin: "tube", fetal_movement: "foot", pads: "pad", id: "person",
  chest_indrawing: "ribs", difficulty_breathing: "lungs", breathless: "lungs", cyanosis: "lips", vomiting: "lips", weak_cry: "bubble", abnormal_speech: "bubble",
  convulsions: "bolt", lethargy: "zz", jaundice: "eye", eye_discharge: "eye", blurred_vision: "eye", pallor: "eye", jaundice_palms_soles: "hand", swelling_face_hands: "hand",
  skin_pustules: "dots", breast_problem: "dots", cord_pus: "navel", abdominal_distension: "belly", labour_pain: "belly", abdominal_pain: "belly", epigastric_pain: "belly",
  blood_stool: "drop", diarrhoea: "drop", bleeding: "drop", heavy_bleeding: "drop", leaking_fluid: "drop", foul_discharge: "drop", burning_urine: "drop", incontinence: "drop",
  hot_to_touch: "thermo", fever: "thermo", high_fever: "thermo", cold_to_touch: "snow", severe_headache: "head", dizziness: "head",
  swelling_feet: "leg", calf_pain: "leg", wound_infection: "band", low_mood: "heart", self_harm: "heart", danger: "alert",
};
const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${GLYPH[ICON[k]] || GLYPH.alert}</svg>`;
// the marker's few words: a sign by its short name, a field by its value (the icon already says which field)
const SHORT = {
  chest_indrawing: "Indrawing", difficulty_breathing: "Hard breathing", jaundice: "Yellow skin", jaundice_palms_soles: "Yellow soles", lethargy: "Limp",
  eye_discharge: "Eye pus", cord_pus: "Cord pus", abdominal_distension: "Swollen belly", blood_stool: "Blood in stool", hot_to_touch: "Hot", cold_to_touch: "Cold",
  severe_headache: "Headache", abnormal_speech: "Speech", swelling_face_hands: "Swollen face", swelling_feet: "Swollen feet", leaking_fluid: "Water leaking",
  foul_discharge: "Discharge", labour_pain: "Labour pains", abdominal_pain: "Stomach pain", epigastric_pain: "Upper pain", breast_problem: "Breast",
  wound_infection: "Stitches", burning_urine: "Burning urine", incontinence: "Leaking urine", self_harm: "Support", pallor: "Pale",
  name: "Name", day: "Age", weight_g: "Weight", temp_c: "Temperature", resp_rate: "Breaths", feeding: "Feeding", weeks: "Weeks", bp_sys: "BP", hb: "Hb",
  albumin: "Albumin", fetal_movement: "Movement", pads: "Pads", danger: "Danger signs", birth_weight_g: "Birth weight",
};
const PUNIT = { temp_c: " °C", weight_g: " g", resp_rate: " /min", hb: " g/dl", pads: " a day", weeks: " wk" };
const PTEXT = { "Feeding well": "Feeds well", "Feeding less": "Feeds less" };
function pinText(c, arr) {
  if (c.ghost) return c.asking ? `${SHORT[c.key] || c.label}?` : "";
  if (c.sign) return SHORT[c.key] || c.label;
  if (c.nums && arr) { const v = c.fmt(arr); return c.key === "day" ? `Day ${v}` : c.key === "bp_sys" ? v : v + (PUNIT[c.key] || ""); }
  return PTEXT[c.v] || String(c.v ?? "");
}
// the value in full, for the hover card and the marker's name
function fullVal(c) {
  if (c.ghost) return "";
  const v = c.nums ? c.fmt(c.nums) : c.v ?? "";
  return `${v}${c.unit ? (c.unit === "°C" ? " °C" : " " + c.unit) : ""}`.trim();
}
const ALIAS = { bp_dia: "bp_sys", bp: "bp_sys", bp_source: "bp_sys", temp_f: "temp_c", temp: "temp_c", month: "weeks", hb_source: "hb" };
const EVK = { bp_sys: ["bp_sys", "bp_dia"], temp_c: ["temp_c", "temp_f"], weeks: ["weeks", "month"] };
// regions the body lights up (figure units): [cx, cy, rx, ry]
const REGION_BABY = {
  crown: [0, -150, 58, 44], temple: [-40, -140, 16, 16], armpit: [-50, -42, 16, 16], mouth: [0, -93, 15, 10], lips: [0, -93, 15, 10], chest: [0, -46, 44, 22], ribs: [0, -4, 50, 14],
  eye: [-21, -122, 16, 10], brow: [0, -146, 44, 22], skin: [0, -8, 62, 80], navel: [0, 18, 14, 14], belly: [0, 24, 48, 30], nappy: [0, 58, 54, 30],
  side: [0, -10, 118, 190], whole: [0, -10, 118, 190],
};
const REGION_MOM = {
  crown: [0, -178, 30, 36], cuff: [-48, -95, 16, 19], palm: [-57, 10, 14, 20], palmR: [57, 10, 14, 20], hand: [57, 10, 14, 20], armpit: [38, -106, 13, 13],
  temple: [6, -197, 24, 11], eye: [0, -178, 18, 7], brow: [0, -190, 20, 9], mouth: [0, -157, 9, 6], cheek: [0, -174, 26, 30], ankle: [0, 196, 30, 14],
  chest: [0, -104, 40, 24], breast: [0, -104, 40, 22], epi: [0, -66, 26, 14], pelvis: [0, 40, 42, 24], calf: [0, 150, 44, 30], lid: [-8, -176, 10, 6],
  belly: [0, -30, 52, 52], fundus: [0, -74, 34, 14], side: [0, -2, 84, 216], whole: [0, -2, 84, 216],
};
const DOCS = [[/SSBSK/, "SSBSK 2026"], [/HBNC Operational/, "HBNC 2014"], [/HBYC job aid/, "HBNC job aid"], [/Newborn and Child Health/, "CHO newborn manual 2021"],
  [/Care During Pregnancy/, "CHO pregnancy manual 2021"], [/Skilled Attendance/, "SBA guidelines 2010"], [/Near Miss/, "MNM guidelines 2014"],
  [/Mother and Child Protection/, "MCP card"], [/Anemia Mukt/, "Anemia Mukt Bharat 2026"], [/MANAS|Mental/, "Tele MANAS"], [/CHO booklet/, "CHO maternal booklet"], [/PMSMA/, "PMSMA"]];
function cite(src) {
  if (!src) return "";
  const first = String(src).split(";")[0];
  const name = DOCS.find(([re]) => re.test(first))?.[1] || first.split("(")[0].trim().slice(0, 42);
  const loc = /(Table [\d.]+(?: p\.\d+)?|Form [\w-]+ p\.\d+|p\.\d+(?:-\d+)?)/.exec(first)?.[1];
  return loc ? `${name}, ${loc}` : name;
}
// her words around a span, widened to the clause it sits in
function clause(text, s, e) {
  if (!text) return "";
  s = clamp(s ?? 0, 0, text.length); e = clamp(e ?? text.length, s, text.length);
  if (e - s < 14) {
    const L = text.slice(0, s).search(/[^.,;!?।]*$/), R = text.slice(e).search(/[.,;!?।]/);
    s = Math.max(L, s - 28); e = R < 0 ? Math.min(text.length, e + 28) : Math.min(e + R, e + 28);
  }
  let q = text.slice(s, e).trim().replace(/^[,;.\s]+|[,;.\s]+$/g, "");
  if (q.length > 64) q = q.slice(0, 62).replace(/\s+\S*$/, "") + "…";
  return q;
}

/* ------------------------------------------------------------------ */
/* The component                                                       */
/* ------------------------------------------------------------------ */
// mountBody(host, { ghosts = true, instruments = true }) -> update(state)
// update({ type, record, flags, evidence?, utter?, text?, quotes?, asking?, listening? })
//   evidence: { field: { text } | { start, end, u? } }  (u indexes `utter`; otherwise spans index `text`)
//   quotes:   { field: "her words" }
//   asking:   { field, q, key? } makes that pin the focus;  listening: true adds a quiet live outline
export function mountBody(host, opts = {}) {
  const OPT = { ghosts: opts.ghosts !== false, instruments: opts.instruments !== false };
  host.classList.add("body-view");
  host.innerHTML = "";
  const box = document.createElement("div");
  // a labelled group: its name is the whole visit in words; the markers inside are buttons with their own names
  box.className = "bv"; box.setAttribute("role", "group");
  box.innerHTML = `<div class="bv-cap"><span class="bv-who"></span><span class="bv-key" aria-hidden="true"><i class="k-d"></i><span class="k-dl">Go now</span><i class="k-w"></i>Watch<i class="k-n"></i>Said<i class="k-g"></i>Not said</span></div><div class="bv-stage"><div class="bv-cards" aria-hidden="true"></div><div class="bv-pins"></div></div><div class="bv-list" aria-hidden="true"></div><div class="bv-tiles"></div>`;
  host.appendChild(box);
  const keyD = box.querySelector(".k-dl");
  const stage = box.querySelector(".bv-stage"), cardsEl = box.querySelector(".bv-cards"), pinsEl = box.querySelector(".bv-pins"), tilesEl = box.querySelector(".bv-tiles"), listEl = box.querySelector(".bv-list"), whoEl = box.querySelector(".bv-who");
  if (!OPT.instruments) tilesEl.hidden = true;
  const plate = el("svg", { class: "bv-plate", "aria-hidden": "true", focusable: "false" });
  stage.insertBefore(plate, cardsEl);
  const id = `bv${++UID}`;
  const defs = el("defs", {}, plate);
  const fShadow = el("filter", { id: `${id}s`, x: "-20%", y: "-20%", width: "140%", height: "140%" }, defs);
  el("feGaussianBlur", { stdDeviation: 6 }, fShadow);
  const trunkG = el("linearGradient", { id: `${id}t`, gradientUnits: "userSpaceOnUse", x1: 0, y1: -80, x2: 0, y2: 72 }, defs);
  const trunkStops = [0, 0.56, 0.74, 1].map((o) => el("stop", { offset: o }, trunkG));
  // volume: each part darkens a little towards its edges, like soft light from above-left
  const formG = el("radialGradient", { id: `${id}f`, cx: 0.42, cy: 0.36, r: 0.72 }, defs);
  el("stop", { offset: 0, "stop-color": "#FFF4E8", "stop-opacity": 0.16 }, formG);
  el("stop", { offset: 0.5, "stop-color": "#FFF4E8", "stop-opacity": 0 }, formG);
  el("stop", { offset: 0.78, "stop-color": "#6B3A22", "stop-opacity": 0.06 }, formG);
  el("stop", { offset: 1, "stop-color": "#6B3A22", "stop-opacity": 0.26 }, formG);
  const fig = el("g", { class: "bv-figure" }, plate);
  const regionLayer = el("g", { class: "bv-regions" }, plate);
  const layer = (cls) => el("g", { class: cls }, fig);
  const ringLayer = el("g", { class: "bv-rings" }, plate);
  const leadLayer = el("g", { class: "bv-leads" }, plate);
  const markLayer = el("g", { class: "bv-anchors" }, plate);
  // narrow: a marker on the body (its icon and value) opens that value in the record (the one list of values)
  pinsEl.addEventListener("click", (e) => {
    const k = e.target.closest?.(".bv-pin")?.dataset.key;
    if (!k || !S.narrow) return;
    const same = { bp_dia: "bp_sys", temp_f: "temp_c", month: "weeks" }[k] || k;
    const t = document.querySelector(`#tiles [data-f="${CSS.escape(same)}"], #syms [data-f="symptoms.${CSS.escape(k)}"]`) || listEl.querySelector(`[data-key="${CSS.escape(k)}"]`);
    if (!t) return;
    t.scrollIntoView({ behavior: RM.matches ? "auto" : "smooth", block: "center" });
    t.classList.add("hot"); setTimeout(() => t.classList.remove("hot"), 1400);
  });

  const S = {
    kind: null, type: null, W: 0, H: 0, Hfig: 0, narrow: false, s: 1, cx: 0, cy: 0, cw: 200,
    rigs: [], mom: null, tiles: {}, cards: new Map(),
    phase: Math.random(), rate: 40, rateCur: 40, b: 0.4,
    pose: { sh: 0, el: 0, hp: 0, kn: 0 }, poseT: { sh: 0, el: 0, hp: 0, kn: 0 },
    fits: 0, fitsT: 0, indraw: 0, indrawT: 0, distend: 0, distendT: 0, zones: { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 }, zonesT: { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 },
    pale: 0, paleT: 0, blue: 0, blueT: 0, cold: 0, coldT: 0, hot: 0, hotT: 0, bump: 0.7, bumpT: 0.7, swF: 0, swFT: 0, swH: 0, swHT: 0, swFeet: 0, swFeetT: 0, fm: null,
    last: 0, raf: 0, visible: true, said: false, snapNext: true,
  };

  /* ---- build per kind ---- */
  function build(type) {
    const kind = type === "newborn" ? "baby" : "mother";
    S.kind = kind; S.type = type; S.snapNext = true;
    host.dataset.kind = kind;
    fig.replaceChildren(); leadLayer.replaceChildren(); markLayer.replaceChildren(); pinsEl.replaceChildren(); ringLayer.replaceChildren(); regionLayer.replaceChildren();
    cardsEl.replaceChildren(); listEl.replaceChildren(); tilesEl.replaceChildren();
    S.cards.clear(); S.tiles = {};
    const sh = layer("bv-l-shadow"); sh.setAttribute("filter", `url(#${id}s)`);
    if (kind === "baby") {
      const ids = { trunk: `${id}t` };
      S.rigs = [babyRig(sh, "shadow", ids), babyRig(layer("bv-l-halo"), "mask", ids), babyRig(layer("bv-l-ink"), "ink", ids), babyRig(layer("bv-l-base"), "base", ids), babyRig(layer("bv-l-skin"), "skin", ids), babyRig(layer("bv-l-form"), "form", ids), babyRig(layer("bv-l-detail"), "detail", ids)];
      for (const p of Object.values(S.rigs[5].zone).flat()) p.setAttribute("fill", `url(#${id}f)`);
      S.skin = S.rigs[4]; S.det = S.rigs[6]; S.mom = null;
      S.tiles.weight_g = weightTile(tilesEl);
      S.tiles.temp_c = thermalTile(tilesEl, "baby", type);
      S.tiles.resp_rate = breathTile(tilesEl);
      S.rigs.push(...S.tiles.temp_c.rigs);
    } else {
      S.rigs = [];
      S.momShadow = momFig(sh, "mask");
      S.momHalo = momFig(layer("bv-l-halo"), "mask");
      S.mom = momFig(layer("bv-l-mom"), "draw");
      S.tiles.bp_sys = bpTile(tilesEl);
      S.tiles.hb = hbTile(tilesEl, type);
      S.tiles.temp_c = thermalTile(tilesEl, "mother", type);
      if (type === "pnc") S.tiles.pads = padsTile(tilesEl);
      S.momRigs = [S.mom, S.momShadow, S.momHalo, ...S.tiles.temp_c.rigs];
    }
    tilesEl.dataset.n = Object.keys(S.tiles).length;
    S.W = 0; layout();
  }

  /* ---- sizing: 1 svg unit = 1 css px, so the figure and the cards share one coordinate space ---- */
  function layout() {
    let W = Math.round(stage.clientWidth || host.clientWidth || 0);
    if (W < 160) W = 640; // not laid out yet; the resize observer will redo this
    const bx = S.kind === "baby" ? BABY_BOX : MOM_BOX, fw = bx.x1 - bx.x0, fh = bx.y1 - bx.y0;
    const narrow = W < 600;
    for (const c of S.cards.values()) c.hDirty = true;
    S.W = W; S.narrow = narrow;
    let Hfig;
    if (narrow) {
      // markers stand in two gutters beside the body: icon and value when there is room, the icon alone on a phone
      S.pinFull = W >= 400;
      S.G = S.pinFull ? clamp(Math.round(W * 0.23), 96, 124) : 42;
      Hfig = Math.round(clamp(W * 1.04, 300, 520)); S.s = Math.min((Hfig - 28) / fh, (W - 2 * S.G) / fw);
      Hfig = Math.round(Math.min(Hfig, fh * S.s + 36));
    } else {
      S.cw = clamp(Math.round(W * 0.245), 172, 244);
      const avail = W - 2 * (S.cw + 34), Hmax = clamp(W * 0.8, 440, 780);
      S.s = Math.min(avail / fw, (Hmax - 40) / fh);
      Hfig = Math.round(fh * S.s + 44);
    }
    stage.style.setProperty("--cw", `${S.cw}px`); if (narrow) stage.style.setProperty("--g", `${S.G}px`);
    S.Hfig = Hfig;
    S.cx = W / 2 - S.s * (bx.x0 + bx.x1) / 2; S.cy = Hfig / 2 - S.s * (bx.y0 + bx.y1) / 2;
    box.classList.toggle("is-narrow", narrow);
    box.classList.toggle("pins-icon", narrow && !S.pinFull);
    for (const c of S.cards.values()) c.pwDirty = true;
    fig.setAttribute("transform", `translate(${S.cx.toFixed(2)} ${S.cy.toFixed(2)}) scale(${S.s.toFixed(4)})`);
    S.H = -1;
    placeCards(true);
  }

  /* ---- anchors, following the pose ---- */
  const rot = ([x, y], [cx, cy], deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]; };
  const bumpY = (y) => -28 + (y + 28) * (0.36 + 0.64 * S.bump) - 24 * (1 - S.bump);
  function anchor(name) {
    const p = S.pose;
    if (S.kind === "baby") {
      const arm = (pt, side) => { const q = rot(rot(pt, J.el, p.el), J.sh, p.sh); return [q[0] * side, q[1]]; };
      const leg = (pt, side) => { const q = rot(rot(pt, J.kn, p.kn), J.hp, p.hp); return [q[0] * side, q[1]]; };
      switch (name) {
        case "crown": return [-14, -176]; case "temple": return [-44, -146]; case "armpit": return [-50, -42]; case "ribs": return [-26, -8]; case "chest": return [18, -44];
        case "lips": return [8, -94]; case "mouth": return [8, -94]; case "eye": return [-31, -123]; case "brow": return [16, -150];
        case "skin": return [30, -24]; case "navel": return [0, 17]; case "belly": return [-22, 22]; case "nappy": return [16, 70];
        case "fist": return arm([69, -88], 1); case "forearm": return arm([74, -44], -1); case "sole": return leg([40, 156], 1); case "side": return [54, 8];
        default: return [0, -40];
      }
    }
    const A = { crown: [-14, -208], armpit: [38, -106], temple: [28, -194], eye: [14, -178], mouth: [0, -157], cheek: [-15, -168], ankle: [-14, 194], brow: [0, -196],
      chest: [-20, -112], pelvis: [-10, 40], belly: [14, bumpY(-20)], fundus: [16, bumpY(-74)], epi: [0, -66], breast: [16, -106], calf: [20, 150],
      hand: [57, 10], lid: [-14, -177], cuff: [-48, -94], palm: [-57, 12], palmR: [57, 12], side: [46, -128] };
    return A[name] || [0, -40];
  }
  function region(name) {
    const R = (S.kind === "baby" ? REGION_BABY : REGION_MOM)[name];
    if (R) {
      if (S.kind === "mother" && (name === "belly" || name === "fundus")) { const k = 0.42 + 0.58 * S.bump; return [R[0], bumpY(R[1]), R[2] * k, R[3] * k]; }
      return R;
    }
    const [x, y] = anchor(name); return [x, y, 18, 18];
  }
  const toPlate = ([x, y]) => [S.cx + x * S.s, S.cy + y * S.s];

  /* ---- cards ---- */
  let placeQueued = false;
  const cardRO = typeof ResizeObserver === "function" ? new ResizeObserver((es) => {
    let dirty = false;
    for (const e of es) { const c = e.target.__card; if (c && !S.narrow && Math.round(e.target.offsetHeight) !== Math.round(c.h ?? -1)) { c.hDirty = true; dirty = true; } }
    if (dirty && !placeQueued) { placeQueued = true; requestAnimationFrame(() => { placeQueued = false; placeCards(false); }); }
  }) : null;
  function makeCard(c) {
    const e = document.createElement("div");
    e.className = "bv-card";
    e.innerHTML = `<div class="c-in"><div class="c-h"><span class="c-n"></span><span class="c-k"></span><span class="c-chip"></span></div><div class="c-v"><b></b><span class="c-u"></span></div><div class="c-sub"></div><div class="c-q"></div><div class="c-ask"><p class="c-askq"></p><p class="c-how"></p></div><div class="c-why"><p class="c-whyt"></p><p class="c-cite"></p></div></div>`;
    c.el = e;
    const q = (s) => e.querySelector(s);
    c.parts = { n: q(".c-n"), k: q(".c-k"), chip: q(".c-chip"), v: q(".c-v b"), u: q(".c-u"), sub: q(".c-sub"), quote: q(".c-q"), askq: q(".c-askq"), how: q(".c-how"), whyt: q(".c-whyt"), cite: q(".c-cite") };
    c.parts.n.innerHTML = icon(c.key); // the card's badge is the field's icon, the same picture as its marker on the body
    if (c.loupe) {
      const sv = el("svg", { class: "c-loupe", viewBox: "-32 -32 64 64", "aria-hidden": "true" });
      const cid = `${id}c${++UID}`; const cp = el("clipPath", { id: cid }, el("defs", {}, sv)); el("circle", { r: 29 }, cp);
      drawLoupe(el("g", { "clip-path": `url(#${cid})` }, sv), c.loupe); el("circle", { r: 30, class: "bv-loupe-ring" }, sv);
      e.prepend(sv);
    }
    cardsEl.appendChild(e);
    e.__card = c; cardRO?.observe(e);
    c.lead = el("path", { class: "bv-lead" }, leadLayer);
    c.dot = el("g", { class: "bv-dot" }, markLayer);
    el("circle", { r: 10, class: "bv-ripple" }, c.dot); el("circle", { r: 3.8, class: "bv-dot-c" }, c.dot);
    // the marker: a small capsule (icon, then the value or the sign) joined to its place on the body by the leader
    c.pin = document.createElement("button");
    c.pin.type = "button"; c.pin.className = "bv-pin";
    c.pin.innerHTML = `<span class="pin-i">${icon(c.key)}</span><span class="pin-t"></span><span class="pin-tip" aria-hidden="true"><span class="tip-h"><b class="tip-k"></b><em class="tip-c"></em></span><span class="tip-v"></span><span class="tip-w"></span></span>`;
    c.pinT = c.pin.querySelector(".pin-t");
    c.tip = { k: c.pin.querySelector(".tip-k"), c: c.pin.querySelector(".tip-c"), v: c.pin.querySelector(".tip-v"), w: c.pin.querySelector(".tip-w") };
    pinsEl.appendChild(c.pin); c.pwDirty = true;
    c.ring = el("ellipse", { class: "bv-ring", pathLength: 1 }, ringLayer);
    c.wash = el("ellipse", { class: "bv-wash" }, regionLayer);
    c.y = null; c.hDirty = true; c.sig = "";
    requestAnimationFrame(() => requestAnimationFrame(() => e.classList.add("is-in")));
  }
  function renderCard(c) {
    const sig = JSON.stringify([c.level, c.ghost, c.label, c.v, c.unit, c.sub, c.quote, c.asking ? c.ask : null, c.why, c.cite, c.chip, c.sign, c.n, c.nums]);
    if (sig === c.sig) return;
    const was = c.sig ? JSON.parse(c.sig) : null;
    c.sig = sig; c.hDirty = true;
    const P = c.parts, e = c.el, lvl = c.ghost ? "ghost" : c.level;
    const keepIn = e.classList.contains("is-in"), keepL = e.classList.contains("is-landed"), keepA = e.classList.contains("is-alarmed");
    e.className = `bv-card lv-${lvl}${c.sign ? " is-sign" : ""}${c.asking ? " is-asking" : ""}${c.loupe ? " has-loupe" : ""}${c.text ? " is-text" : ""}${keepIn ? " is-in" : ""}${keepL ? " is-landed" : ""}${keepA ? " is-alarmed" : ""}`;
    P.k.textContent = c.label; P.chip.textContent = c.ghost ? (c.asking ? "Asking" : "Not said") : c.chip || "";
    if (!c.nums) P.v.textContent = c.ghost ? "" : c.v ?? "";
    P.u.textContent = c.ghost ? "" : c.unit || "";
    P.sub.textContent = c.sub || ""; P.quote.textContent = c.quote ? `“${c.quote}”` : "";
    P.askq.textContent = c.asking ? c.ask.q || `${c.label}?` : ""; P.how.textContent = c.asking ? c.ask.how || "" : "";
    P.whyt.textContent = !c.ghost && c.why ? c.why : ""; P.cite.textContent = !c.ghost && c.cite ? c.cite : "";
    const ring = c.asking ? " is-asking" : "";
    c.dot.setAttribute("class", `bv-dot lv-${lvl}${ring}`);
    renderPin(c, lvl);
    c.ring.setAttribute("class", `bv-ring${c.level === "danger" && !c.ghost ? " is-danger" : ""}${ring}`);
    c.wash.setAttribute("class", `bv-wash${c.level === "danger" && !c.ghost ? " is-danger" : ""}${ring}`);
    // a value landing, or a rule firing, is a moment
    if (was && was[1] && !c.ghost) { e.classList.remove("is-landed"); void e.offsetWidth; e.classList.add("is-landed"); c.dot.classList.remove("is-new"); void c.dot.getBBox; c.dot.classList.add("is-new"); }
    if (was && was[0] !== "danger" && c.level === "danger" && !c.ghost) { e.classList.remove("is-alarmed"); void e.offsetWidth; e.classList.add("is-alarmed"); }
  }

  // the marker: its state is its look (dashed = not said, plain = said, amber = watch, red = refer, teal ring = asking now)
  function renderPin(c, lvl) {
    const t = pinText(c, c.cur || c.nums);
    const cls = `bv-pin lv-${lvl}${c.asking ? " is-asking" : ""}${t ? "" : " is-bare"}${c.sign ? " is-sign" : ""} side-${c.side < 0 ? "l" : "r"}${c.leaving ? " is-leaving" : ""}`;
    if (c.pin.className !== cls) c.pin.className = cls;
    if (c.pinT.textContent !== t) { c.pinT.textContent = t; c.pwDirty = true; }
    c.pin.dataset.key = c.key;
    const val = fullVal(c), lvW = c.ghost ? "" : c.level === "danger" ? "danger" : c.level === "watch" ? "watch" : "";
    const chip = c.asking ? "Asking now" : c.ghost ? "Not said yet" : c.chip || "";
    c.tip.k.textContent = c.label; c.tip.c.textContent = chip; c.tip.v.textContent = c.sign ? "" : val; c.tip.w.textContent = lvW && c.why ? c.why : "";
    c.pin.dataset.tone = c.asking ? "ask" : lvW || (c.ghost ? "ghost" : "said");
    const named = !c.sign && val ? (val.toLowerCase().startsWith(c.label.toLowerCase()) ? `: ${val.slice(c.label.length).trim()}` : ` ${val}`) : "";
    c.pin.setAttribute("aria-label", `${c.label}${named}${c.ghost ? ", not said yet" : ""}${lvW ? `, ${lvW}${c.why ? ": " + c.why.replace(/\.$/, "") : ""}` : ""}${c.asking ? ", asking now" : ""}`);
  }

  function placeCards(snap) {
    const cards = [...S.cards.values()].filter((c) => !c.leaving);
    for (const c of cards) c.a = toPlate(anchor(c.at));
    const order = [...cards].sort((a, b) => a.ord - b.ord);
    order.forEach((c, i) => { if (c.n !== i + 1) { c.n = i + 1; c.el.dataset.n = c.n; c.el.dataset.key = c.key; c.pin.dataset.n = c.n; c.pin.dataset.key = c.key; renderCard(c); } });
    update.order = order.map((c) => ({ n: c.n, key: c.key, label: c.label, said: !c.ghost, level: c.ghost ? null : c.level }));
    if (S.narrow) {
      // markers in two gutters beside the body, each joined to its spot by a thin leader; the cards become a list under it
      let H = S.Hfig;
      const gap = S.pinFull ? 6 : 7;
      for (const c of order) { if (c.pwDirty || c.pw == null) { c.pw = c.pin.offsetWidth || 28; c.ph = c.pin.offsetHeight || 28; c.pwDirty = false; } }
      for (const side of [-1, 1]) {
        // top to bottom by where they point, so no two leaders cross
        const col = order.filter((c) => c.side === side).sort((a, b) => a.a[1] - b.a[1] || a.ord - b.ord);
        for (const c of col) c.want = c.a[1] - c.ph / 2;
        let y = 2;
        for (const c of col) { c.ty = Math.max(c.want, y); y = c.ty + c.ph + gap; }
        if (y - gap > S.Hfig - 2) for (let i = col.length - 1; i >= 0; i--) {
          const c = col[i], lim = i === col.length - 1 ? S.Hfig - 2 - c.ph : col[i + 1].ty - gap - c.ph;
          c.ty = Math.max(2, Math.min(c.ty, lim));
        }
        y = 2; for (const c of col) { c.ty = Math.max(c.ty, y); y = c.ty + c.ph + gap; }
        H = Math.max(H, y - gap + 2);
        for (const c of col) { c.tx = side < 0 ? 0 : S.W; if (c.y == null || snap) c.y = c.ty; c.pin.dataset.tip = c.ty + c.ph / 2 > S.Hfig * 0.55 ? "up" : "down"; }
      }
      order.forEach((c, i) => { if (listEl.children[i] !== c.el) listEl.insertBefore(c.el, listEl.children[i] || null); c.el.style.transform = ""; c.el.__tf = ""; });
      setH(Math.ceil(H));
    } else {
      for (const c of order) if (c.el.parentNode !== cardsEl) cardsEl.appendChild(c.el);
      for (const c of order) if (c.hDirty || c.h == null) { c.h = c.el.offsetHeight; c.hDirty = false; }
      let H = S.Hfig;
      const gap = 10, LEAD = 20;
      for (const side of [-1, 1]) {
        const col = order.filter((c) => c.side === side);
        for (const c of col) c.want = c.a[1] - LEAD;
        let y = 0;
        for (const c of col) { c.ty = Math.max(c.want, y); y = c.ty + c.h + gap; }
        // pull the stack up when it runs past the figure, never above the top
        if (y - gap > S.Hfig) for (let i = col.length - 1; i >= 0; i--) {
          const c = col[i], lim = i === col.length - 1 ? S.Hfig - c.h : col[i + 1].ty - gap - c.h;
          c.ty = Math.max(0, Math.min(c.ty, lim));
        }
        y = 0; for (const c of col) { c.ty = Math.max(c.ty, y); y = c.ty + c.h + gap; }
        H = Math.max(H, y - gap);
        for (const c of col) { c.tx = side < 0 ? 0 : S.W - S.cw; if (c.y == null || snap) c.y = c.ty; }
      }
      setH(Math.ceil(H));
    }
    drawCards();
  }
  function setH(H) {
    if (H === S.H) return;
    S.H = H;
    plate.setAttribute("viewBox", `0 0 ${S.W} ${H}`); plate.setAttribute("width", S.W); plate.setAttribute("height", H);
    stage.style.height = `${H}px`;
  }
  function drawCards() {
    for (const c of S.cards.values()) {
      c.a = toPlate(anchor(c.at));
      setA(c.dot, "transform", `translate(${c.a[0].toFixed(1)} ${c.a[1].toFixed(1)})`);
      const rn = c.region || c.at, whole = rn === "side" || rn === "whole" || rn === "skin";
      c.ring.style.display = c.wash.style.display = whole && !(c.asking && rn === "whole") ? "none" : "";
      const [rx0, ry0, rrx, rry] = region(rn), [rx, ry] = toPlate([rx0, ry0]);
      for (const n of [c.ring, c.wash]) { setA(n, "cx", rx.toFixed(1)); setA(n, "cy", ry.toFixed(1)); setA(n, "rx", (rrx * S.s).toFixed(1)); setA(n, "ry", (rry * S.s).toFixed(1)); }
      if (S.narrow && c.ty != null && !c.leaving) {
        // the marker in its gutter, and its leader: level out of the capsule, then straight to the spot
        if (c.pwDirty) { c.pw = c.pin.offsetWidth || c.pw || 28; c.pwDirty = false; }
        const y = c.y ?? c.ty, ly = y + c.ph / 2, tf = `translate(0px, ${y.toFixed(1)}px)`;
        if (c.pin.__tf !== tf) { c.pin.style.transform = tf; c.pin.__tf = tf; }
        const ex = c.side < 0 ? 4 + c.pw : S.W - 4 - c.pw;
        const kx = c.side < 0 ? Math.max(ex + 6, Math.min(S.G, c.a[0] - 6)) : Math.min(ex - 6, Math.max(S.W - S.G, c.a[0] + 6));
        setA(c.lead, "d", `M${ex.toFixed(1)} ${ly.toFixed(1)}L${kx.toFixed(1)} ${ly.toFixed(1)}L${c.a[0].toFixed(1)} ${c.a[1].toFixed(1)}`);
        setA(c.lead, "class", `bv-lead lv-${c.ghost ? "ghost" : c.level}${c.asking ? " is-asking" : ""}${c.leaving ? " is-leaving" : ""}`);
        continue;
      }
      if (S.narrow || c.ty == null) { setA(c.lead, "d", ""); continue; }
      const y = c.y ?? c.ty, ly = y + 20;
      const tf = `translate(${c.tx}px, ${y.toFixed(1)}px)`;
      if (c.el.__tf !== tf) { c.el.style.transform = tf; c.el.__tf = tf; }
      const ex = c.side < 0 ? S.cw : S.W - S.cw, kx = ex + (c.side < 0 ? 12 : -12);
      setA(c.lead, "d", `M${ex} ${ly.toFixed(1)}L${kx} ${ly.toFixed(1)}L${c.a[0].toFixed(1)} ${c.a[1].toFixed(1)}`);
      setA(c.lead, "class", `bv-lead lv-${c.ghost ? "ghost" : c.level}${c.asking ? " is-asking" : ""}${c.leaving ? " is-leaving" : ""}`);
    }
  }

  /* ---- update: read the record, set targets ---- */
  function update(state = {}) {
    let { type = "newborn", record = {}, flags = [] } = state || {};
    record = record || {}; flags = Array.isArray(flags) ? flags : [];
    if (!["newborn", "anc", "pnc"].includes(type)) type = "newborn";
    if (type !== S.type) build(type);
    const { lv, by } = levels(flags);
    const sy = record.symptoms || {};
    const on = new Set(Object.keys(sy).filter((k) => sy[k] === true));
    const baby = S.kind === "baby";
    const T = num(record.temp_f) != null ? (num(record.temp_f) - 32) * 5 / 9 : num(record.temp_c);
    const said = Object.keys(record).some((k) => k !== "type" && k !== "symptoms" && has(record[k])) || on.size > 0;
    const nm = has(record.name) ? String(record.name) : null, day = num(record.day);

    // her words for a field
    const ev = state.evidence || {}, qs = state.quotes || {}, utter = Array.isArray(state.utter) ? state.utter : null;
    const quoteOf = (keys) => {
      for (const k of keys) {
        if (typeof qs[k] === "string" && qs[k]) return qs[k];
        const e = ev[k]; if (!e) continue;
        if (typeof e === "string") return e;
        if (e.text) return String(e.text);
        const src = utter && e.u != null ? utter[e.u] : typeof state.text === "string" ? state.text : null;
        if (src && e.start != null) { const q = clause(src, e.start, e.end); if (q) return q; }
      }
      return null;
    };
    const why = (k) => { const f = by[k]; return f ? { why: f.why || f.threshold || f.title || "", cite: cite(f.source), chip: f.severity === "refer_now" ? (/_self_harm$/.test(f.code || "") || (f.quiet && f.urgent) ? "Stay with her" : f.urgent ? "Go now" : "Refer today") : "Watch" } : {}; };

    // the cards: every field of this visit, then every sign said
    const want = [];
    for (const F of FIELDS[S.type]) {
      const c = { key: F.k, at: F.at, side: F.side, label: F.label, level: "ok", ghost: false, v: null, unit: "", sub: null, nums: null, text: false, why: null, cite: null, chip: null, quote: null };
      switch (F.k) {
        case "name": if (nm) { c.v = nm; c.text = true; } else c.ghost = true; break;
        case "day": if (day != null) { c.nums = [day]; c.fmt = (a) => String(Math.round(a[0])); c.unit = day === 1 ? "day" : "days"; } else c.ghost = true; break;
        case "temp_c":
          if (T != null) { c.nums = [T]; c.fmt = (a) => a[0].toFixed(1); c.unit = "°C"; if (num(record.temp_f) != null) c.sub = `Said as ${num(record.temp_f)} °F`; }
          else if (on.has("hot_to_touch") || on.has("fever") || on.has("high_fever")) { c.v = "Hot"; c.unit = "to touch"; }
          else if (on.has("cold_to_touch")) { c.v = "Cold"; c.unit = "to touch"; }
          else c.ghost = true;
          break;
        case "resp_rate": if (num(record.resp_rate) != null) { c.nums = [num(record.resp_rate)]; c.fmt = (a) => String(Math.round(a[0])); c.unit = "a minute"; } else c.ghost = true; break;
        case "weight_g": if (num(record.weight_g) != null) { c.nums = [num(record.weight_g)]; c.fmt = (a) => fmtInt(a[0]); c.unit = "g"; if (num(record.birth_weight_g) != null) c.sub = `Born at ${fmtInt(num(record.birth_weight_g))} g`; } else c.ghost = true; break;
        case "feeding": if (record.feeding) { c.v = record.feeding === "good" ? "Feeding well" : record.feeding === "none" ? "Not feeding" : "Feeding less"; c.text = true; } else c.ghost = true; break;
        case "bp_sys": {
          const a = num(record.bp_sys), d = num(record.bp_dia);
          if (a != null || d != null) { c.nums = [a ?? 0, d ?? 0]; c.fmt = (x) => `${a != null ? Math.round(x[0]) : "–"}/${d != null ? Math.round(x[1]) : "–"}`; c.unit = "mmHg"; if (record.bp_source === "card") c.sub = "From the MCP card"; }
          else c.ghost = true;
          break;
        }
        case "hb": if (num(record.hb) != null) { c.nums = [num(record.hb)]; c.fmt = (a) => a[0].toFixed(1); c.unit = "g/dl"; if (record.hb_source === "card") c.sub = "From the MCP card"; } else c.ghost = true; break;
        case "pads": if (num(record.pads) != null) { c.nums = [num(record.pads)]; c.fmt = (a) => String(Math.round(a[0])); c.unit = "a day"; } else if (on.has("heavy_bleeding")) { c.v = "Heavy"; c.unit = "bleeding"; } else c.ghost = true; break;
        case "weeks": { const w = num(record.weeks), m = num(record.month); if (w != null) { c.nums = [w]; c.fmt = (a) => String(Math.round(a[0])); c.unit = "weeks"; } else if (m != null) { c.v = `Month ${m}`; c.text = true; } else c.ghost = true; break; }
        case "fetal_movement": { const f = record.fetal_movement; if (has(f)) { c.v = f === "reduced" ? "Moving less" : f === "absent" ? "Not moving" : "Moving well"; c.text = true; } else c.ghost = true; break; }
        case "albumin": { const a = record.albumin; if (has(a)) { const s = String(a).toLowerCase(); c.v = s === "nil" ? "Nil" : s === "trace" ? "Trace" : `${s}+`; } else c.ghost = true; break; }
      }
      const lvKey = F.k === "name" || F.k === "weeks" ? null : F.k === "bp_sys" ? (lv.bp_sys ? "bp_sys" : lv.bp_dia ? "bp_dia" : null) : F.k;
      if (!c.ghost && lvKey && lv[lvKey]) { c.level = lv[lvKey]; Object.assign(c, why(lvKey)); }
      if (F.k === "temp_c" && !c.ghost && !lv.temp_c) for (const s of ["hot_to_touch", "cold_to_touch", "fever", "high_fever"]) if (on.has(s) && lv[s]) { c.level = lv[s]; Object.assign(c, why(s)); }
      if (F.k === "pads" && !c.ghost && !lv.pads && lv.heavy_bleeding) { c.level = lv.heavy_bleeding; Object.assign(c, why("heavy_bleeding")); }
      if (!c.ghost) c.quote = quoteOf(EVK[F.k] || [F.k]);
      if (c.ghost && !OPT.ghosts) continue;
      want.push(c);
    }
    const AT = baby ? NB_AT : MOM_AT;
    want.forEach((c, i) => (c.ord = i));
    const saidAt = (s) => { const e = ev["symptoms." + s] || ev[s]; return e && e.start != null ? (e.u ?? 0) * 1e5 + e.start : 9e9; };
    const signs = [...on].map((s, i) => [s, saidAt(s), i]).sort((x, y) => x[1] - y[1] || x[2] - y[2]).map((x) => x[0]);
    const hasTempCard = want.some((c) => c.key === "temp_c" && !c.ghost), hasPads = want.some((c) => c.key === "pads" && !c.ghost);
    for (const s of signs) {
      if (!AT[s]) continue;
      if (s === "jaundice" && on.has("jaundice_palms_soles")) continue;
      if (["hot_to_touch", "cold_to_touch", "fever", "high_fever"].includes(s) && hasTempCard) continue;
      if (s === "heavy_bleeding" && hasPads) continue;
      const at = AT[s], [ax] = anchor(at);
      const c = { key: s, at, sign: true, label: LABEL[s] || s.replace(/_/g, " "), level: lv[s] || "noted", ghost: false, v: null, unit: "", nums: null, text: false,
        loupe: LOUPE[s] || (!baby && s === "jaundice" ? LOUPE["mom:jaundice"] : null), sub: s === "jaundice_palms_soles" ? "Kramer zone 5: head to toe" : null, why: null, cite: null, chip: null };
      c.side = ax < -30 ? -1 : ax > 30 ? 1 : null; // near the midline: whichever column is shorter
      if (lv[s]) Object.assign(c, why(s));
      c.quote = quoteOf(["symptoms." + s, s]);
      c.ord = 100 + want.length;
      want.push(c);
    }
    // asking: the field the phone is waiting on becomes a place on the body
    const ask = state.asking && (state.asking.field || state.asking.key) ? state.asking : null;
    let askKey = null;
    if (ask) {
      let f = ask.field;
      if ((f === "severity" || !f) && ask.key) f = String(ask.key).split(":").pop();
      askKey = ALIAS[f] || f;
      let c = want.find((x) => x.key === askKey) || (askKey === "id" ? want.find((x) => x.key === "name") : null);
      if (!c) {
        const at = AT[askKey] || (askKey === "danger" ? "whole" : askKey === "birth_weight_g" ? "side" : "chest");
        c = { key: askKey, at, side: anchor(at)[0] < 0 ? -1 : 1, label: LABEL[askKey] || (askKey === "danger" ? "Danger signs" : askKey === "birth_weight_g" ? "Birth weight" : String(askKey).replace(/_/g, " ").replace(/^./, (m) => m.toUpperCase())),
          level: "ok", ghost: true, sign: !!LABEL[askKey], v: null, unit: "", nums: null, why: null, cite: null, chip: null, quote: null, sub: null };
        if (askKey === "danger") c.region = "whole";
        c.ord = 500;
        want.push(c);
      }
      c.asking = true; c.ask = { q: ask.q || null, how: HOW[askKey] || HOW[ask.field] || "" };
    }

    // reconcile with what is on screen: keep cards (no flicker), animate new ones, let gone ones fade
    const keep = new Set();
    const sides = { "-1": 0, 1: 0 };
    for (const c of S.cards.values()) if (!c.leaving) sides[c.side]++;
    for (const w of want) {
      keep.add(w.key);
      let c = S.cards.get(w.key);
      if (!c || c.leaving) {
        if (c) dropCard(c, true);
        c = { ...w };
        if (c.side == null) c.side = sides[-1] <= sides[1] ? -1 : 1;
        sides[c.side]++;
        makeCard(c); S.cards.set(c.key, c);
      } else {
        const side = c.side; Object.assign(c, w); c.side = side;
        if (!w.asking) { c.asking = false; c.ask = null; }
      }
      if (c.nums) { if (!c.cur || c.cur.length !== c.nums.length || S.snapNext) c.cur = c.nums.slice(); } else c.cur = null;
      renderCard(c);
    }
    for (const c of S.cards.values()) if (!keep.has(c.key) && !c.leaving) dropCard(c);

    // targets for the drawing
    if (baby) {
      const w = num(record.weight_g), rr = num(record.resp_rate);
      S.poseT = on.has("lethargy") ? { ...POSE.limp } : { ...POSE.flex };
      S.fitsT = on.has("convulsions") ? 1 : 0;
      S.indrawT = on.has("chest_indrawing") ? 1 : 0;
      S.distendT = on.has("abdominal_distension") ? 1 : 0;
      const jz = on.has("jaundice_palms_soles") ? [1, 1, 1, 1, 1] : on.has("jaundice") ? [0.9, 0.25, 0, 0, 0] : [0, 0, 0, 0, 0]; // only the face unless she says how far it goes (zone 5 = palms and soles)
      ["z1", "z2", "z3", "z4", "z5"].forEach((z, i) => (S.zonesT[z] = jz[i]));
      S.blueT = on.has("cyanosis") ? 1 : 0;
      S.coldT = T != null && T < 36 ? clamp((36.3 - T) / 1.4, 0.3, 1) : on.has("cold_to_touch") ? 0.6 : 0;
      S.hotT = T != null && T >= 37.5 ? clamp((T - 37.2) / 1.4, 0.3, 1) : on.has("hot_to_touch") ? 0.6 : 0;
      S.rate = rr != null ? clamp(rr, 8, 140) : 40;
      host.classList.toggle("sk-goo", on.has("eye_discharge"));
      host.classList.toggle("sk-cord", on.has("cord_pus"));
      host.classList.toggle("sk-pus", on.has("skin_pustules"));
      host.classList.toggle("sk-indraw", on.has("chest_indrawing"));
      host.classList.toggle("sk-indraw-d", lv.chest_indrawing === "danger");
      host.classList.toggle("sk-stump", !(day > 12));
      S.tiles.weight_g.set(w, w != null ? lv.weight_g : null);
      S.tiles.temp_c.set(T, T != null || on.has("hot_to_touch") || on.has("cold_to_touch") ? lv.temp_c || lv.hot_to_touch || lv.cold_to_touch || null : null, on.has("hot_to_touch") ? "hot" : on.has("cold_to_touch") ? "cold" : null);
      S.tiles.resp_rate.set(rr, rr != null ? lv.resp_rate : null);
    } else {
      const sys = num(record.bp_sys), dia = num(record.bp_dia), hb = num(record.hb), pads = num(record.pads);
      const wk = num(record.weeks) ?? (num(record.month) != null ? num(record.month) * 4.3 : null);
      S.bumpT = S.type === "pnc" ? 0.02 : wk != null ? clamp((wk - 10) / 28, 0.15, 1) : 0.72;
      S.swFT = on.has("swelling_face_hands") ? 1 : 0; S.swHT = S.swFT; S.swFeetT = on.has("swelling_feet") ? 1 : 0;
      S.paleT = hb != null ? clamp((11 - hb) / 5, 0, 1) : on.has("pallor") ? 0.8 : 0;
      S.fitsT = on.has("convulsions") ? 1 : 0;
      const fm = record.fetal_movement;
      S.fm = S.type === "anc" && has(fm) ? fm : null;
      S.rate = 16;
      host.classList.toggle("sk-cuff", sys != null || dia != null || askKey === "bp_sys");
      host.classList.toggle("sk-ache", on.has("severe_headache") || on.has("dizziness"));
      host.classList.toggle("sk-womb", !!S.fm);
      host.classList.toggle("sk-still", S.fm === "reduced" || S.fm === "absent");
      host.classList.toggle("sk-myell", on.has("jaundice"));
      S.tiles.bp_sys.set(sys, dia, sys != null || dia != null ? lv.bp_sys || lv.bp_dia || null : null, record.albumin);
      S.tiles.hb.set(hb, hb != null ? lv.hb : null);
      S.tiles.temp_c.set(T, T != null || on.has("fever") || on.has("high_fever") ? lv.temp_c || lv.fever || lv.high_fever || null : null, T == null && (on.has("fever") || on.has("high_fever")) ? "hot" : null);
      if (S.tiles.pads) S.tiles.pads.set(pads, pads != null ? lv.pads : null);
    }
    S.said = said;
    host.classList.toggle("bv-empty", !said);
    box.classList.toggle("bv-alarm", [...S.cards.values()].some((c) => !c.leaving && !c.ghost && c.level === "danger"));
    box.classList.toggle("bv-asking", !!askKey);
    box.classList.toggle("bv-listening", !!state.listening);

    whoEl.textContent = baby ? `${nm ? nm + "'s baby" : "Baby"}${day != null ? `, day ${day}` : ""}` : `${nm || "Mother"}${S.type === "anc" ? (num(record.weeks) != null ? `, ${num(record.weeks)} weeks pregnant` : num(record.month) != null ? `, month ${num(record.month)} of pregnancy` : ", pregnant") : day != null ? `, day ${day} after birth` : ", after birth"}`;
    // the legend names the red level the way the cards do: "Go now", "Refer today", or both
    const chips = want.map((c) => c.chip);
    const keyT = chips.includes("Go now") && chips.includes("Refer today") ? "Go now · Refer today" : chips.includes("Refer today") ? "Refer today" : "Go now";
    if (keyD && keyD.textContent !== keyT) keyD.textContent = keyT;
    placeCards(false);
    box.setAttribute("aria-label", describe());
    if (S.snapNext || RM.matches) { S.snapNext = false; frame(performance.now(), true); }
    kick();
    return update.order;
  }
  function dropCard(c, now) {
    c.leaving = true;
    for (const n of [c.el, c.dot, c.pin, c.lead, c.ring, c.wash]) n.classList.add("is-leaving");
    const gone = () => { cardRO?.unobserve(c.el); for (const n of [c.el, c.dot, c.pin, c.lead, c.ring, c.wash]) n.remove(); if (S.cards.get(c.key) === c) S.cards.delete(c.key); };
    if (now || RM.matches) gone(); else setTimeout(gone, 300);
  }

  function describe() {
    const cards = [...S.cards.values()].filter((c) => !c.leaving).sort((a, b) => (a.n || 0) - (b.n || 0));
    const lvw = (l) => (l === "danger" ? "refer" : l === "watch" ? "watch" : null);
    const saidL = [], notL = [];
    for (const c of cards) {
      if (c.ghost) { notL.push(c.label.toLowerCase()); continue; }
      const val = c.nums ? `${c.fmt(c.nums)} ${c.unit || ""}`.trim() : `${c.v ?? ""} ${c.unit || ""}`.trim();
      saidL.push(`${c.sign ? c.label : `${c.label}${val ? " " + val : ""}`}${lvw(c.level) ? ` (${lvw(c.level)}${c.why ? ": " + c.why : ""})` : ""}`);
    }
    const ask = cards.find((c) => c.asking);
    let out = `${whoEl.textContent}. Drawing of the ${S.kind === "baby" ? "baby" : "mother"}.`;
    out += saidL.length ? ` Said: ${saidL.join("; ")}.` : " Nothing said yet.";
    if (notL.length) out += ` Not said yet: ${notL.join(", ")}.`;
    if (ask) out += ` Asking now: ${ask.ask.q || ask.label}.`;
    return out;
  }

  /* ---- the animation loop ---- */
  function kick() { if (!S.raf && S.visible && host.isConnected && !RM.matches) S.raf = requestAnimationFrame((t) => frame(t, false)); }
  function frame(now, snap) {
    S.raf = 0;
    const dt = snap ? 1 : Math.min(0.05, Math.max(0.001, (now - (S.last || now)) / 1000));
    S.last = now;
    const k = (s) => (snap ? 1 : ease(s, dt));
    // breathing: the phase runs at the counted rate and never jumps when the rate changes
    S.rateCur = snap ? S.rate : lerp(S.rateCur, S.rate, k(3));
    if (!snap) S.phase += dt * S.rateCur / 60;
    const b = RM.matches ? 0.55 : breathShape(S.phase);
    S.b = b;
    for (const key of ["fits", "indraw", "distend", "pale", "blue", "bump", "swF", "swH", "swFeet", "cold", "hot"]) S[key] = lerp(S[key], S[key + "T"], k(key === "fits" ? 6 : 3.2));
    for (const j of ["sh", "el", "hp", "kn"]) S.pose[j] = lerp(S.pose[j], S.poseT[j], k(2.6));
    // jaundice spreads head to toe: each Kramer zone waits for the one above it
    const zs = ["z1", "z2", "z3", "z4", "z5"];
    zs.forEach((z, i) => {
      const tgt = S.zonesT[z], up = i ? S.zones[zs[i - 1]] : 1, rising = tgt > S.zones[z];
      if (!rising || snap || i === 0 || up > 0.5 * S.zonesT[zs[i - 1]]) S.zones[z] = lerp(S.zones[z], tgt, k(rising ? 3.6 : 4));
    });
    if (S.kind === "baby") drawBaby(now, b); else drawMom(now, b);
    for (const t of Object.values(S.tiles)) t.frame(dt, snap || RM.matches, now, b, S.rateCur, S.phase);
    // cards glide to their places; numbers count up to their values
    for (const c of S.cards.values()) {
      if (c.ty != null) c.y = c.y == null || snap ? c.ty : lerp(c.y, c.ty, k(10));
      if (c.nums && c.cur && !c.ghost) {
        for (let i = 0; i < c.nums.length; i++) { const nv = snap ? c.nums[i] : lerp(c.cur[i], c.nums[i], k(7)); c.cur[i] = Math.abs(nv - c.nums[i]) < 0.04 ? c.nums[i] : nv; }
        const txt = c.fmt(c.cur); if (c.parts.v.textContent !== txt) c.parts.v.textContent = txt;
        const pt = pinText(c, c.cur); if (c.pinT.textContent !== pt) { c.pinT.textContent = pt; c.pwDirty = true; }
      }
    }
    drawCards();
    if (!snap) kick();
  }

  function drawBaby(now, b) {
    const p = S.pose, fits = S.fits;
    const jerk = (ph) => (fits > 0.01 ? fits * 7 * Math.sign(Math.sin(now / 1000 * 2 * Math.PI * 2.6 + ph)) * Math.abs(Math.sin(now / 1000 * 2 * Math.PI * 5.2 + ph)) : 0);
    const br = b * (0.6 + 0.4 * clamp((S.rateCur - 30) / 40, 0, 1));
    const sx = 1 + 0.03 * br + 0.06 * S.distend, sy = 1 + 0.014 * br;
    const tr = `translate(0 8) scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(0 -8)`;
    const angs = [
      { sh: p.sh + jerk(0) + br * 1.5, el: p.el + jerk(1.3), hp: p.hp + jerk(2.1) * 0.6, kn: p.kn + jerk(0.7) * 0.8 },
      { sh: p.sh + jerk(0.4) + br * 1.5, el: p.el + jerk(2.2), hp: p.hp + jerk(1.1) * 0.6, kn: p.kn + jerk(2.9) * 0.8 },
    ];
    const headT = fits > 0.01 ? `rotate(${(jerk(3.3) * 0.25).toFixed(2)} 0 -80)` : "";
    for (const R of S.rigs) {
      setA(R.torso, "transform", tr);
      setA(R.head, "transform", headT);
      for (let i = 0; i < 2; i++) {
        const a = angs[i];
        setA(R.arm[i], "transform", `translate(${(br * 1.6 + S.distend * 3).toFixed(2)} 0) rotate(${a.sh.toFixed(2)} ${J.sh[0]} ${J.sh[1]})`);
        setA(R.elb[i], "transform", `rotate(${a.el.toFixed(2)} ${J.el[0]} ${J.el[1]})`);
        setA(R.leg[i], "transform", `rotate(${a.hp.toFixed(2)} ${J.hp[0]} ${J.hp[1]})`);
        setA(R.knee[i], "transform", `rotate(${a.kn.toFixed(2)} ${J.kn[0]} ${J.kn[1]})`);
      }
    }
    // skin colour: cold shows first in the hands and feet, fever flushes the skin, jaundice by Kramer zone
    const COLD = { z1: 0.25, z2: 0.2, z3: 0.35, z4: 0.6, z5: 0.85 };
    const zc = (z) => css(mixc(mixc(mixc(P.skin, P.hot, S.hot * 0.45), P.cold, S.cold * COLD[z]), P.yellow, S.zones[z] * 0.82));
    for (const z of ["z1", "z3", "z4", "z5"]) { const col = zc(z); for (const pth of S.skin.zone[z] || []) setA(pth, "fill", col); }
    const c2 = zc("z2"), c3 = zc("z3");
    setA(trunkStops[0], "stop-color", c2); setA(trunkStops[1], "stop-color", c2); setA(trunkStops[2], "stop-color", c3); setA(trunkStops[3], "stop-color", c3);
    // lips, and the subcostal pull on every breath
    const d = S.det;
    setA(d.lips, "fill", css(mixc(P.lip, P.lipBlue, S.blue)));
    const dep = S.indraw * b * 11;
    setA(d.indraw, "d", S.indraw > 0.01 ? `M-44 0Q-22 -9 0 -17Q22 -9 44 0Q22 ${(1 + dep).toFixed(2)} 0 ${(-8 + dep * 1.3).toFixed(2)}Q-22 ${(1 + dep).toFixed(2)} -44 0Z` : "");
    setA(d.rib, "d", `M-44 ${(S.indraw * b * 2).toFixed(2)}Q-22 ${(-9 + S.indraw * b * 3).toFixed(2)} 0 ${(-17 + S.indraw * b * 5).toFixed(2)}Q22 ${(-9 + S.indraw * b * 3).toFixed(2)} 44 ${(S.indraw * b * 2).toFixed(2)}`);
  }

  function drawMom(now, b) {
    const M = S.mom, fits = S.fits;
    const jit = fits > 0.01 ? `translate(${(fits * 1.6 * Math.sin(now / 1000 * 31)).toFixed(2)} ${(fits * 1.1 * Math.sin(now / 1000 * 23 + 1)).toFixed(2)})` : "";
    const bs = 0.42 + 0.58 * S.bump;
    // the baby inside: small kicks when she said it moves, still when she said it moves less
    let kick = 0;
    if (S.fm && S.fm !== "reduced" && S.fm !== "absent") { const t = (now / 1000) % 2.6; kick = t < 0.5 ? Math.sin(t / 0.5 * Math.PI) : 0; }
    for (const R of S.momRigs) {
      setA(R.sway, "transform", jit);
      setA(R.torso, "transform", `translate(0 -100) scale(${(1 + 0.012 * b).toFixed(4)} ${(1 + 0.008 * b).toFixed(4)}) translate(0 100)`);
      setA(R.bump, "opacity", clamp((S.bump - 0.08) / 0.2, 0, 1).toFixed(3));
      setA(R.bump, "transform", `translate(0 -28) scale(${bs.toFixed(4)} ${(0.36 + 0.64 * S.bump).toFixed(4)}) translate(0 28) translate(0 ${(-24 * (1 - S.bump)).toFixed(2)})`);
      setA(R.face, "transform", `translate(0 -172) scale(${(1 + 0.08 * S.swF).toFixed(4)} ${(1 + 0.04 * S.swF).toFixed(4)}) translate(0 172)`);
      R.hands.forEach((h) => setA(h, "transform", `translate(56 -6) scale(${(1 + 0.22 * S.swH).toFixed(4)}) translate(-56 6)`));
      R.feet.forEach((f, i) => { const x = i ? -13 : 13; setA(f, "transform", `translate(${x} 186) scale(${(1 + 0.32 * S.swFeet).toFixed(4)} ${(1 + 0.12 * S.swFeet).toFixed(4)}) translate(${-x} -186)`); });
    }
    if (M.kick) { setA(M.kick, "transform", `rotate(${(-kick * 22).toFixed(2)} 18 -30)`); setA(M.fetus, "transform", `rotate(${(kick * 3).toFixed(2)} 0 -20)`); }
    const skin = css(mixc(P.skin, P.pale, S.pale * 0.7));
    M.skins ||= [...M.root.querySelectorAll(".m-skin")];
    for (const pth of M.skins) setA(pth, "fill", skin);
    setA(M.lips, "fill", css(mixc(P.lip, P.lipPale, S.pale)));
  }

  /* ---- lifecycle ---- */
  if (typeof ResizeObserver === "function") new ResizeObserver(() => { if (S.kind && Math.round(stage.clientWidth) !== S.W) layout(); }).observe(stage);
  if (typeof IntersectionObserver === "function") new IntersectionObserver((es) => { S.visible = es.some((e) => e.isIntersecting); if (S.visible) { S.last = 0; kick(); } }).observe(host);
  RM.addEventListener?.("change", () => { S.snapNext = true; if (S.kind) frame(performance.now(), true); kick(); });
  document.fonts?.ready?.then(() => { if (S.kind) { for (const c of S.cards.values()) { c.hDirty = true; c.pwDirty = true; } placeCards(true); } });
  update.order = [];
  update({ type: "newborn", record: {}, flags: [] });
  return update;
}
