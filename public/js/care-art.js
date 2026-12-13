// Ghar Bhet: the care-guide scenes, drawn as flat inline SVG (320 x 200).
// One small cast (mother, baby, hands, the MCP card) reused across every story so the
// pictures stay consistent. Colours come from CSS classes in care.css (light and dark).
// Animated parts carry an a-* class; they move only while a story plays.

const T = (x, y, s, cls = "lbl") => `<text x="${x}" y="${y}" class="${cls}" text-anchor="middle">${s}</text>`;

// ---- the cast ----
function mother(x, y, { arm = "hold", look = 0 } = {}) {
  return `<g transform="translate(${x} ${y})">
    <path class="cl" d="M-46 110 C-44 60 -34 34 0 30 C34 34 44 60 46 110 Z"/>
    <path class="cl2" d="M-30 36 C-10 46 6 70 14 110 L30 110 C22 70 8 44 -6 34 Z"/>
    <rect class="sk" x="-7" y="18" width="14" height="16" rx="5"/>
    <circle class="sk" cx="${look}" cy="0" r="20"/>
    <path class="hr" d="M${-21 + look} 2 C${-22 + look} -24 ${22 + look} -26 ${21 + look} -2 C${14 + look} -12 ${-12 + look} -14 ${-21 + look} 2 Z"/>
    <circle class="hr" cx="${17 + look}" cy="-12" r="8"/>
    <circle class="ink" cx="${look - 6}" cy="2" r="1.8"/><circle class="ink" cx="${look + 6}" cy="2" r="1.8"/>
    <path class="mouth" d="M${look - 5} 10 q5 4 10 0"/>
    <circle class="dg-dot" cx="${look}" cy="-7" r="1.6"/>
    ${arm === "hold" ? `<path class="sk arm" d="M-40 62 C-30 84 10 88 30 70 L34 78 C12 98 -34 96 -48 70 Z"/>` : ""}
  </g>`;
}
function baby(x, y, { s = 1, sleep = false, wrap = true, cap = false, tone = "skb" } = {}) {
  return `<g transform="translate(${x} ${y}) scale(${s})">
    ${wrap ? `<path class="wrap" d="M-24 -5 H12 C26 -5 31 4 31 9 C31 15 26 23 12 23 H-24 C-30 23 -32 -5 -24 -5 Z"/><path class="fold" d="M-4 -5 C2 4 2 14 -6 23"/><path class="fold" d="M12 -4 C17 4 17 14 12 22"/>` : `<rect class="${tone}" x="-22" y="-2" width="44" height="22" rx="11"/>`}
    <circle class="${tone}" cx="-28" cy="4" r="13"/>
    ${cap ? `<path class="cap" d="M-41 2 C-41 -14 -15 -14 -15 2 Z"/>` : `<path class="hr" d="M-40 0 C-38 -10 -22 -12 -17 -4 C-24 -8 -34 -6 -40 0 Z"/>`}
    ${sleep ? `<path class="ink-l" d="M-34 5 q3 2 5 0 M-26 5 q3 2 5 0"/>` : `<circle class="ink" cx="-32" cy="5" r="1.4"/><circle class="ink" cx="-24" cy="5" r="1.4"/>`}
  </g>`;
}
function hand(x, y, flip = false) {
  return `<g transform="translate(${x} ${y}) ${flip ? "scale(-1 1)" : ""}">
    <path class="sk" d="M-30 18 L-8 4 C-2 0 6 -2 12 -1 L34 -4 C38 -4 38 2 34 3 L16 6 L36 8 C40 9 40 15 36 15 L14 14 L32 18 C36 19 35 25 31 24 L12 22 L26 27 C30 29 28 34 24 33 L4 30 C-6 34 -18 34 -30 32 Z"/>
  </g>`;
}
function card(x, y, { ticks = 0, lbl = "MCP card" } = {}) {
  let rows = "";
  for (let i = 0; i < 4; i++) rows += `<rect class="ln-f" x="12" y="${30 + i * 16}" width="46" height="5" rx="2.5"/>${i < ticks ? `<path class="tick a-tick" style="--d:${i * 0.5}s" d="M66 ${31 + i * 16} l5 5 l9 -10"/>` : `<rect class="box" x="66" y="${27 + i * 16}" width="12" height="12" rx="3"/>`}`;
  return `<g transform="translate(${x} ${y})"><rect class="paper" x="0" y="0" width="92" height="104" rx="9"/><rect class="ac" x="0" y="0" width="92" height="20" rx="9"/><rect class="ac" x="0" y="10" width="92" height="10"/>${T(46, 14, lbl, "lbl-on")}${rows}</g>`;
}
const cross = (x, y, r = 30) => `<g class="a-cross" transform="translate(${x} ${y})"><circle class="no-ring" r="${r}"/><path class="no-line" d="M${-r * 0.7} ${r * 0.7} L${r * 0.7} ${-r * 0.7}"/></g>`;
const ring = (x, y, r = 46, cls = "alarm") => `<circle class="${cls} a-pulse" cx="${x}" cy="${y}" r="${r}"/>`;
const ground = `<rect class="floor" x="-400" y="172" width="1120" height="200"/>`;
const sun = (x, y) => `<g class="a-spin-slow" style="transform-origin:${x}px ${y}px"><circle class="sun" cx="${x}" cy="${y}" r="12"/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<rect class="sun" x="${x - 1.5}" y="${y - 22}" width="3" height="6" rx="1.5" transform="rotate(${a} ${x} ${y})"/>`).join("")}</g>`;
const moon = (x, y) => `<path class="moon" d="M${x} ${y - 13} a13 13 0 1 0 11 20 a10 10 0 1 1 -11 -20 Z"/>`;
const bottle = (x, y) => `<g transform="translate(${x} ${y})"><rect class="glass" x="-10" y="-18" width="20" height="36" rx="5"/><rect class="water" x="-8" y="0" width="16" height="16" rx="3"/></g>`;
const jar = (x, y) => `<g transform="translate(${x} ${y})"><rect class="honey" x="-12" y="-12" width="24" height="26" rx="6"/><rect class="lid" x="-13" y="-17" width="26" height="7" rx="3"/></g>`;
const spoon = (x, y) => `<g transform="translate(${x} ${y}) rotate(-30)"><ellipse class="metal" cx="0" cy="-12" rx="7" ry="10"/><rect class="metal" x="-2" y="-2" width="4" height="26" rx="2"/></g>`;
const drops = (x, y, n = 3) => Array.from({ length: n }, (_, i) => `<path class="water a-drop" style="--d:${i * 0.35}s" d="M${x + i * 12} ${y} q4 6 0 9 q-4 -3 0 -9 Z"/>`).join("");
const thermo = (x, y, hot) => `<g transform="translate(${x} ${y})"><rect class="glass" x="-5" y="-30" width="10" height="44" rx="5"/><circle class="${hot ? "dg" : "cold"}" cy="18" r="9"/><rect class="${hot ? "dg" : "cold"} a-rise" x="-2.5" y="${hot ? -24 : 2}" width="5" height="${hot ? 40 : 14}" rx="2.5"/></g>`;
const plate = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><ellipse class="thali" cx="0" cy="0" rx="58" ry="22"/><ellipse class="thali-in" cx="0" cy="-2" rx="50" ry="17"/><circle class="dal" cx="-26" cy="-4" r="10"/><circle class="green" cx="0" cy="-8" r="9"/><circle class="milk" cx="24" cy="-4" r="9"/><ellipse class="roti" cx="2" cy="6" rx="20" ry="7"/></g>`;
const tabletStrip = (x, y) => `<g transform="translate(${x} ${y})"><rect class="foil" x="0" y="0" width="70" height="36" rx="6"/>${[0, 1, 2, 3, 4, 5].map((i) => `<circle class="${i < 3 ? "pill-r" : "pill-w"}" cx="${12 + (i % 3) * 23}" cy="${11 + Math.floor(i / 3) * 14}" r="5"/>`).join("")}</g>`;
const bed = (x, y, w = 200) => `<g transform="translate(${x} ${y})"><rect class="bed" x="0" y="0" width="${w}" height="16" rx="5"/><rect class="bed-leg" x="6" y="16" width="8" height="14"/><rect class="bed-leg" x="${w - 14}" y="16" width="8" height="14"/><rect class="pillow" x="4" y="-12" width="42" height="14" rx="7"/></g>`;
const lyingWoman = (x, y) => `<g transform="translate(${x} ${y})" class="a-breathe"><path class="cl" d="M30 -2 C60 -26 120 -30 150 -10 L152 6 L30 6 Z"/><path class="cl2" d="M70 -18 C90 -34 112 -30 118 -18 C110 -10 84 -8 70 -18 Z"/><circle class="sk" cx="18" cy="-12" r="15"/><path class="hr" d="M4 -14 C4 -34 32 -32 32 -16 C24 -24 12 -22 4 -14 Z"/><path class="ink-l" d="M12 -11 q3 2 5 0"/></g>`;

// ---- scenes ----
const A = {
  firsthour: () => `${ground}${mother(120, 52)}${baby(150, 118, { s: 0.9 })}
    <g transform="translate(244 70)"><circle class="clock" r="32"/><path class="clock-arc a-arc" d="M0 -26 A26 26 0 0 1 26 0"/><rect class="hand-c a-spin" x="-1.5" y="-24" width="3" height="24" rx="1.5" style="transform-origin:0 0"/><circle class="ink" r="3"/></g>${T(244, 124, "Within 1 hour")}`,
  nowater: () => `${ground}${bottle(78, 120)}${cross(78, 120, 30)}${jar(160, 122)}${cross(160, 120, 30)}${spoon(242, 124)}${cross(242, 120, 30)}${T(78, 168, "Water")}${T(160, 168, "Honey")}${T(242, 168, "Ghutti")}`,
  clock: () => `${ground}<g transform="translate(160 92)"><circle class="clock" r="58"/>${Array.from({ length: 8 }, (_, i) => `<circle class="feed-dot a-pop" style="--d:${i * 0.3}s" cx="${Math.sin((i / 8) * 6.283) * 46}" cy="${-Math.cos((i / 8) * 6.283) * 46}" r="6"/>`).join("")}<rect class="hand-c a-spin" x="-2" y="-38" width="4" height="38" rx="2" style="transform-origin:0 0"/><circle class="ink" r="4"/></g>${sun(54, 56)}${moon(270, 56)}${T(160, 188, "8 or more feeds in 24 hours")}`,
  enough: () => `${ground}${baby(150, 112, { s: 1.4, sleep: true })}<g class="a-float"><text x="194" y="72" class="zz">z</text><text x="206" y="58" class="zz small">z</text></g>
    <g transform="translate(246 128)"><rect class="scale" x="-34" y="0" width="68" height="20" rx="6"/><rect class="scale-top" x="-40" y="-8" width="80" height="10" rx="5"/><path class="up a-pop" d="M0 -46 l12 14 h-7 v14 h-10 v-14 h-7 Z"/></g>${drops(48, 70, 3)}${T(62, 110, "Wets often")}${T(246, 176, "Gains weight")}`,
  skin: () => `${ground}${mother(160, 46)}<g class="a-breathe">${baby(178, 106, { s: 1, wrap: false })}</g><path class="blanket" d="M118 114 C140 100 196 98 214 112 L210 142 C186 150 140 150 120 140 Z"/><path class="heart a-beat" d="M232 64 c-6 -8 -18 -2 -12 8 l12 12 l12 -12 c6 -10 -6 -16 -12 -8 Z"/>`,
  cap: () => `${ground}<g class="a-warm">${[0, 1, 2].map((i) => `<path class="warmth" style="--d:${i * 0.4}s" d="M${110 + i * 40} 52 q8 -10 0 -20 q-8 -10 0 -20"/>`).join("")}</g>${baby(184, 118, { s: 2, cap: true, sleep: true })}<rect class="sock" x="218" y="118" width="14" height="14" rx="5"/><rect class="sock" x="218" y="134" width="14" height="14" rx="5"/>`,
  nobath: () => `${ground}<g transform="translate(110 126)"><path class="tub" d="M-56 -14 H56 C52 18 30 30 0 30 C-30 30 -52 18 -56 -14 Z"/>${drops(-14, -36, 3)}</g>${cross(110, 118, 50)}<g transform="translate(240 70)"><rect class="paper" x="-36" y="-30" width="72" height="72" rx="8"/><rect class="ac" x="-36" y="-30" width="72" height="16" rx="8"/><rect class="ac" x="-36" y="-22" width="72" height="8"/>${T(0, 18, "Wait", "lbl-big")}</g>${T(240, 140, "Ask the ASHA")}`,
  cord: () => `${ground}<g transform="translate(160 112)"><ellipse class="skb" rx="96" ry="52"/><circle class="navel" cx="0" cy="-4" r="9"/><path class="stump" d="M0 -4 c10 -6 18 -2 20 6"/><g class="a-shine">${[[-40, -30], [42, -26], [30, 24]].map(([x, y], i) => `<path class="spark" style="--d:${i * 0.4}s" d="M${x} ${y - 8} l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 l6 -2 Z"/>`).join("")}</g></g>${T(160, 188, "Clean and dry")}`,
  nothing: () => `${ground}${[["Oil", 56], ["Ash", 128], ["Dung", 200], ["Powder", 266]].map(([l, x]) => `<g transform="translate(${x} 110)"><rect class="${l === "Oil" ? "honey" : l === "Ash" ? "ash" : l === "Dung" ? "dung" : "powder"}" x="-16" y="-20" width="32" height="40" rx="8"/></g>${cross(x, 110, 28)}${T(x, 160, l)}`).join("")}`,
  cordred: () => `${ground}<g transform="translate(150 112)"><ellipse class="skb" rx="90" ry="50"/><circle class="redness a-pulse-soft" cx="0" cy="-4" r="24"/><circle class="navel" cx="0" cy="-4" r="9"/></g><g transform="translate(270 70)">${phone()}</g>${T(150, 188, "Pus or redness")}`,
  nofeed: () => `${ground}${ring(150, 96, 70)}${mother(130, 46)}${baby(162, 118, { s: 0.9, sleep: true })}${cross(250, 64, 22)}<g transform="translate(250 64)"><path class="milk-drop" d="M0 -12 q10 14 0 20 q-10 -6 0 -20 Z"/></g>`,
  breath: () => `${ground}${ring(160, 110, 70)}${baby(186, 120, { s: 1.8, wrap: false })}<g class="a-fast">${[0, 1, 2].map((i) => `<path class="breath-l" d="M${86 - i * 14} ${110 - i * 6} q-10 0 -16 -6"/>`).join("")}</g><path class="indraw a-draw" d="M150 118 q14 10 28 0"/>`,
  temp: () => `${ground}${baby(130, 120, { s: 1.6, sleep: true })}${thermo(232, 100, true)}${thermo(272, 100, false)}${T(232, 150, "Hot")}${T(272, 150, "Cold")}${ring(130, 116, 56)}`,
  fits: () => `${ground}${ring(160, 112, 66)}<g class="a-shake">${baby(190, 120, { s: 1.7, sleep: true, wrap: false })}</g><g transform="translate(272 60)">${phone(true)}</g>`,
  yellow: () => `${ground}${hand(110, 110)}<g transform="translate(110 110)"><ellipse class="yellowish a-pulse-soft" cx="2" cy="16" rx="26" ry="12"/></g><g transform="translate(220 116)"><path class="skb" d="M-18 -40 C-6 -46 10 -40 12 -24 L14 24 C14 36 -20 36 -20 24 Z"/><ellipse class="yellowish a-pulse-soft" cx="-3" cy="12" rx="13" ry="20"/></g>${T(110, 168, "Palms")}${T(218, 172, "Soles")}`,
  wash: () => `${ground}<g class="a-rub">${hand(130, 96)}${hand(190, 104, true)}</g>${[0, 1, 2, 3, 4].map((i) => `<circle class="bubble a-bubble" style="--d:${i * 0.3}s" cx="${128 + i * 16}" cy="${82 - (i % 2) * 10}" r="${5 + (i % 3)}"/>`).join("")}<g transform="translate(160 18)"><rect class="metal" x="-6" y="0" width="12" height="20" rx="3"/></g>${drops(156, 44, 2)}<rect class="soap" x="234" y="150" width="40" height="18" rx="8"/>`,
  washafter: () => `${ground}<g transform="translate(88 104)"><rect class="paper" x="-40" y="-44" width="80" height="88" rx="10"/><path class="ln-s" d="M-20 -10 h40 M-20 6 h28"/>${T(0, -22, "Toilet")}</g><g transform="translate(232 104)">${baby(30, 10, { s: 1.1, wrap: false })}<rect class="nappy" x="-4" y="10" width="26" height="14" rx="6"/></g><g class="a-rub">${hand(150, 150)}</g>${[0, 1, 2].map((i) => `<circle class="bubble a-bubble" style="--d:${i * 0.3}s" cx="${150 + i * 14}" cy="${138}" r="5"/>`).join("")}`,
  visitors: () => `${ground}${baby(110, 130, { s: 1.3, sleep: true })}<g transform="translate(250 60)" class="a-away"><circle class="sk2" r="16"/><path class="cl3" d="M-26 90 C-24 40 -16 22 0 20 C16 22 24 40 26 90 Z"/><path class="cough" d="M-22 4 q-8 -2 -12 -8 M-22 10 q-10 0 -16 -4"/></g><path class="keep-away" d="M180 70 V170"/>`,
  card: () => `${ground}${card(114, 42, { ticks: 3 })}${hand(118, 156)}`,
  vaccine: () => `${ground}${card(60, 48, { ticks: 4, lbl: "Vaccines" })}<g transform="translate(230 100)">${baby(20, 20, { s: 1.2 })}<g class="a-poke"><rect class="metal" x="-6" y="-56" width="10" height="36" rx="3"/><rect class="dark" x="-3" y="-20" width="4" height="12"/></g></g>`,
  vhnd: () => `${ground}<g transform="translate(160 100)"><path class="roof" d="M-80 -20 L0 -64 L80 -20 Z"/><rect class="wall" x="-66" y="-20" width="132" height="76"/><rect class="door" x="-14" y="16" width="28" height="40" rx="4"/><path class="plus" d="M-4 -46 h8 v-8 h8 v8 h8 v8 h-8 v8 h-8 v-8 h-8 Z" transform="translate(-8 4)"/></g>${T(160, 188, "Village health and nutrition day")}`,
  plate: () => `${ground}${plate(120, 128, 1.1)}<g class="a-pop" style="--d:.6s"><g transform="translate(246 124)"><ellipse class="thali" rx="34" ry="14"/><circle class="dal" cx="-8" cy="-4" r="8"/><circle class="green" cx="10" cy="-4" r="7"/></g>${T(246, 92, "+1 meal", "lbl-big")}</g>`,
  variety: () => `${ground}${[["grain", "Grains"], ["dal", "Dal"], ["green", "Greens"], ["milk", "Milk"], ["fruit", "Fruit"]].map(([c, l], i) => `<g class="a-pop" style="--d:${i * 0.35}s"><circle class="${c}" cx="${44 + i * 58}" cy="110" r="22"/>${T(44 + i * 58, 156, l)}</g>`).join("")}`,
  greens: () => `${ground}<g transform="translate(110 110)">${[0, 1, 2, 3].map((i) => `<path class="green" d="M0 40 C${-30 + i * 20} 0 ${-20 + i * 20} -36 ${-10 + i * 18} -40 C${10 + i * 6} -20 ${6 + i * 4} 10 0 40 Z" transform="rotate(${-30 + i * 20})"/>`).join("")}</g><g transform="translate(232 112)"><path class="jaggery" d="M-26 -10 L0 -26 L26 -10 L20 20 L-20 20 Z"/></g><path class="heart a-beat" d="M170 40 c-6 -8 -18 -2 -12 8 l12 12 l12 -12 c6 -10 -6 -16 -12 -8 Z"/>${T(110, 172, "Leafy greens")}${T(232, 160, "Jaggery")}`,
  tablets: () => `${ground}${card(56, 46, { ticks: 2 })}<g class="a-pop" style="--d:.4s">${tabletStrip(184, 84)}</g>${T(220, 140, "As on the card")}`,
  tabletsday: () => `${ground}<g transform="translate(40 60)">${Array.from({ length: 7 }, (_, i) => `<rect class="day" x="${i * 36}" y="0" width="30" height="44" rx="7"/><circle class="pill-r a-pop" style="--d:${i * 0.3}s" cx="${15 + i * 36}" cy="26" r="6"/>`).join("")}</g>${sun(80, 156)}${T(180, 160, "Every day")}`,
  tabletsask: () => `${ground}${mother(110, 50, { arm: "none" })}<g transform="translate(236 88)"><rect class="bubble-say" x="-56" y="-34" width="112" height="54" rx="14"/><path class="bubble-say" d="M-30 18 l-16 18 l28 -16 Z"/>${tabletStrip(-34, -24)}</g>`,
  checkups: () => `${ground}<g transform="translate(40 50)">${[1, 2, 3, 4].map((n, i) => `<g transform="translate(${i * 62} 0)"><rect class="paper" width="52" height="64" rx="8"/><rect class="ac" width="52" height="14" rx="7"/><rect class="ac" y="7" width="52" height="7"/><path class="tick a-tick" style="--d:${i * 0.5}s" d="M14 38 l8 8 l16 -18"/>${T(26, 84, `Visit ${n}`)}</g>`).join("")}</g>`,
  bp: () => `${ground}${mother(96, 50, { arm: "none" })}<g transform="translate(226 104)"><rect class="paper" x="-56" y="-48" width="112" height="96" rx="10"/><rect class="cuff a-squeeze" x="-38" y="-30" width="44" height="22" rx="6"/><circle class="gauge" cx="26" cy="-20" r="16"/><rect class="hand-c a-sweep" x="25" y="-34" width="2" height="14" style="transform-origin:26px -20px"/><path class="ln-s" d="M-38 14 h76 M-38 28 h52"/></g>`,
  rest: () => `${ground}${bed(60, 132, 200)}${lyingWoman(66, 130)}${sun(270, 40)}<g class="a-float"><text x="58" y="96" class="zz">z</text><text x="44" y="80" class="zz small">z</text></g>${T(160, 190, "2 hours in the day")}`,
  left: () => `${ground}${bed(60, 132, 200)}${lyingWoman(66, 130)}<path class="arrow a-nudge" d="M120 70 h-50 l10 -10 M70 70 l10 10"/>${T(96, 56, "Left side")}`,
  hospital: () => `${ground}<g transform="translate(160 104)"><rect class="wall" x="-90" y="-50" width="180" height="96" rx="4"/><rect class="ac" x="-90" y="-62" width="180" height="16" rx="4"/><path class="plus" d="M-6 -30 h12 v-12 h12 v12 h12 v12 h-12 v12 h-12 v-12 h-12 Z" transform="translate(-12 18)"/>${[-62, -36, 36, 62].map((x) => `<rect class="win" x="${x - 9}" y="-26" width="18" height="18" rx="3"/>`).join("")}<rect class="door" x="-16" y="12" width="32" height="34" rx="4"/></g><path class="pin a-bob" d="M270 30 c-12 0 -18 10 -14 20 l14 24 l14 -24 c4 -10 -2 -20 -14 -20 Z"/>`,
  ambulance: () => `${ground}<g class="a-drive"><g transform="translate(120 112)"><rect class="van" x="-70" y="-40" width="110" height="60" rx="10"/><path class="van" d="M40 -24 h26 l18 22 v22 h-44 Z"/><rect class="win" x="48" y="-18" width="18" height="16" rx="3"/><path class="plus-r" d="M-28 -22 h10 v-10 h10 v10 h10 v10 h-10 v10 h-10 v-10 h-10 Z"/><circle class="tyre" cx="-40" cy="22" r="12"/><circle class="tyre" cx="56" cy="22" r="12"/><rect class="siren a-blink" x="-10" y="-50" width="20" height="10" rx="4"/></g></g><g transform="translate(262 70)"><rect class="paper" x="-40" y="-36" width="80" height="72" rx="10"/>${T(0, -4, "102", "lbl-big")}${T(0, 24, "108", "lbl-big")}</g>`,
  bag: () => `${ground}<g transform="translate(150 118)"><path class="bagc" d="M-60 -36 H60 L52 44 H-52 Z"/><path class="bag-h" d="M-24 -36 C-24 -62 24 -62 24 -36"/></g><g class="a-pop" style="--d:.2s">${card(66, 46, { ticks: 0 }).replace('translate(66 46)', 'translate(76 54) scale(.5)')}</g><g class="a-pop" style="--d:.5s"><rect class="cash" x="150" y="66" width="46" height="26" rx="4"/><circle class="cash-c" cx="173" cy="79" r="7"/></g><g class="a-pop" style="--d:.8s"><path class="drop-red" d="M244 60 q16 22 0 32 q-16 -10 0 -32 Z"/>${T(244, 112, "Donor")}</g>`,
  companion: () => `${ground}${mother(120, 52, { arm: "none" })}<g transform="translate(212 52)"><circle class="sk2" r="19"/><path class="hr" d="M-19 -4 C-18 -22 18 -22 19 -4 C12 -12 -12 -12 -19 -4 Z"/><path class="cl3" d="M-40 110 C-38 60 -30 34 0 30 C30 34 38 60 40 110 Z"/></g>${moon(286, 40)}${sun(36, 40)}`,
  bleed: () => `${ground}${ring(150, 100, 70)}${mother(150, 46, { arm: "none" })}<path class="drop-red a-drop" style="--d:0s" d="M236 96 q14 18 0 26 q-14 -8 0 -26 Z"/>`,
  headache: () => `${ground}${ring(150, 100, 70)}${mother(150, 46, { arm: "none" })}<g class="a-jolt">${[0, 1, 2].map((i) => `<path class="zap" d="M${112 + i * 38} ${20 - (i % 2) * 6} l6 10 l-6 2 l6 10"/>`).join("")}</g><g class="a-blur"><circle class="blur" cx="256" cy="56" r="16"/><circle class="blur" cx="264" cy="56" r="16"/></g>`,
  fever: () => `${ground}${mother(130, 46, { arm: "none" })}${thermo(250, 96, true)}${ring(250, 90, 40)}`,
  kicks: () => `${ground}<g transform="translate(150 108)"><ellipse class="cl" rx="74" ry="56"/><g class="a-still">${baby(20, 0, { s: 1.1, wrap: false, sleep: true })}</g></g><g transform="translate(268 84)"><path class="down-r" d="M0 30 l12 -14 h-7 v-16 h-10 v16 h-7 Z"/></g>${T(268, 140, "Moves less")}`,
  water: () => `${ground}${mother(130, 46, { arm: "none" })}${drops(232, 100, 3)}<path class="water" d="M210 172 q30 -8 60 0 Z"/>`,
  meals: () => `${ground}<g transform="translate(32 72)">${[0, 1, 2, 3].map((i) => `<g class="a-pop" style="--d:${i * 0.4}s"><ellipse class="thali" cx="${36 + i * 66}" cy="30" rx="28" ry="12"/><circle class="${["dal", "green", "milk", "grain"][i]}" cx="${36 + i * 66}" cy="26" r="8"/>${T(36 + i * 66, 66, `Meal ${i + 1}`)}</g>`).join("")}</g>`,
  nofoodban: () => `${ground}${mother(96, 50, { arm: "none" })}${plate(220, 128, 0.9)}<path class="tick a-tick" d="M200 62 l12 12 l24 -26"/>`,
  restmother: () => `${ground}${bed(30, 140, 150)}${lyingWoman(36, 138)}${baby(160, 128, { s: 0.7, sleep: true })}<g transform="translate(252 52)"><circle class="sk2" r="17"/><path class="hr" d="M-17 -4 C-16 -20 16 -20 17 -4 C10 -12 -10 -12 -17 -4 Z"/><path class="cl3" d="M-34 120 C-32 60 -24 34 0 30 C24 34 32 60 34 120 Z"/><g class="a-sweep2"><rect class="broom" x="22" y="40" width="5" height="80" rx="2" transform="rotate(18 24 40)"/></g></g>`,
  position: () => `${ground}${mother(150, 50)}${baby(172, 112, { s: 1 })}<path class="line-acc a-draw" d="M110 116 L210 116"/>`,
  latch: () => `${ground}<g transform="translate(130 100)"><circle class="sk" cx="-30" cy="0" r="70"/></g><g transform="translate(206 100)" class="a-sway"><circle class="skb" r="44"/><path class="hr" d="M-20 -40 C10 -54 44 -30 40 0 C30 -24 0 -36 -20 -40 Z"/><circle class="ink" cx="10" cy="-6" r="2.5"/><path class="mouth-o" d="M-44 6 q10 -18 20 -2 q-10 22 -20 2 Z"/></g>${T(80, 186, "Chin touches")}${T(232, 186, "Mouth wide, lip out")}`,
  suck: () => `${ground}${mother(150, 50)}<g class="a-suck">${baby(172, 112, { s: 1 })}</g><g class="a-wave"><path class="line-acc" d="M226 60 q8 -8 16 0 t16 0 t16 0"/></g>${T(250, 90, "Slow, deep")}`,
  pads: () => `${ground}<g transform="translate(34 74)">${Array.from({ length: 6 }, (_, i) => `<g class="a-pop" style="--d:${i * 0.35}s"><rect class="${i >= 5 ? "pad-r" : "pad"}" x="${i * 44}" y="0" width="30" height="58" rx="14"/></g>`).join("")}<path class="dg-line" d="M206 -14 V76"/></g>${T(124, 170, "5 pads")}${T(264, 170, "More: go now", "lbl-dg")}`,
  sad: () => `${ground}${mother(130, 46, { arm: "none" })}<g class="a-float"><path class="cloud" d="M220 70 a16 16 0 0 1 26 -14 a18 18 0 0 1 32 6 a14 14 0 0 1 -4 28 h-48 a14 14 0 0 1 -6 -20 Z"/></g><path class="heart a-beat" d="M250 138 c-6 -8 -18 -2 -12 8 l12 12 l12 -12 c6 -10 -6 -16 -12 -8 Z"/>`,
};
function phone(red = false) {
  return `<rect class="${red ? "dg" : "ph"}" x="-20" y="-34" width="40" height="68" rx="8"/><rect class="ph-s" x="-15" y="-26" width="30" height="46" rx="3"/>${red ? T(0, 4, "108", "lbl-ph") : T(0, 4, "ASHA", "lbl-ph-s")}<path class="ring-w a-ring" d="M26 -20 q8 8 0 16 M32 -26 q14 14 0 28"/>`;
}

export function art(key) {
  const f = A[key];
  return `<svg viewBox="0 0 320 200" class="scene-svg" role="img" aria-hidden="true" focusable="false">${f ? f() : ""}</svg>`;
}
export const ART_KEYS = Object.keys(A);
