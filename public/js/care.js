// Ghar Bhet: "Ghar ke liye salah", the family advice the ASHA plays at the end of a visit.
// Each topic is a short voice story: scenes drawn on the phone, spoken in Hindi, Marathi or English,
// advancing like a video. Content: public/data/care.json (MoHFW sources on every topic).
import { mountChrome, esc, store } from "/js/ui.js";
import { speak, hush } from "/js/voice.js";
import { romanize } from "/js/understand.js";
import { art } from "/js/care-art.js";

mountChrome("/care");
const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const LANG_NAMES = { hi: "Hindi", mr: "Marathi", en: "English" };

let data = null;
let stage = ["newborn", "anc", "pnc"].includes(params.get("type")) ? params.get("type") : "newborn";
let lang = ["hi", "mr", "en"].includes(params.get("lang")) ? params.get("lang") : store.get("gb-lang") || "hi";
const day = Number.parseInt(params.get("day"), 10);
const month = Number.parseInt(params.get("month"), 10);
let topic = null, idx = 0, playing = false, token = 0;

// the order a family needs, from the visit: early newborns get feeding, warmth, cord and danger first;
// late pregnancy gets birth preparedness first
function order(st) {
  if (st === "newborn") return Number.isFinite(day) && day > 7 ? ["breastfeed", "danger", "vaccines", "hands", "warmth", "cord"] : ["breastfeed", "warmth", "cord", "danger", "hands", "vaccines"];
  if (st === "anc") return Number.isFinite(month) && month >= 8 ? ["birthprep", "ancdanger", "ancfood", "tablets", "checkups", "rest"] : ["ancfood", "tablets", "checkups", "rest", "ancdanger", "birthprep"];
  return ["pncfood", "attach", "pncdanger"];
}
const topicsFor = (st) => order(st).map((id) => data.topics.find((t) => t.id === id)).filter(Boolean);
const line = (sc) => sc[lang] || sc.en;
const shown = (sc) => (lang === "en" ? sc.en : cap(romanize(sc[lang])));
const cap = (s) => String(s || "").replace(/\s+([.,?!])/g, "$1").replace(/(^|[.?!]\s+)([a-z])/g, (m, a, b) => a + b.toUpperCase());

function contextLine() {
  if (stage === "newborn" && Number.isFinite(day)) return `For this visit: baby on day ${day}`;
  if (stage === "anc" && Number.isFinite(month)) return `For this visit: month ${month} of pregnancy`;
  if (params.get("type")) return `For this visit: ${data.stages[stage].label.toLowerCase()}`;
  return "";
}

function renderTabs() {
  $("#stage-tabs").innerHTML = Object.entries(data.stages).map(([k, s]) => `<button class="seg-b" role="tab" aria-selected="${k === stage}" data-stage="${k}"><b>${esc(s.label)}</b><small>${esc(s.sub)}</small></button>`).join("");
  $("#lang-tabs").innerHTML = Object.entries(LANG_NAMES).map(([k, l]) => `<button class="lang-b" aria-pressed="${k === lang}" data-lang="${k}">${l}</button>`).join("");
  const c = contextLine();
  $("#ctx").textContent = c; $("#ctx").hidden = !c;
}
function renderList() {
  const list = topicsFor(stage);
  $("#topics").innerHTML = list.map((t, i) => `<li><button class="topic${t === topic ? " on" : ""}${t.danger ? " is-danger" : ""}" data-topic="${t.id}" aria-current="${t === topic}">
      <span class="t-thumb">${art(t.scenes[0].art)}</span>
      <span class="t-body"><span class="t-n">${String(i + 1).padStart(2, "0")}${t.danger ? `<em>Danger signs</em>` : ""}</span><b>${esc(t.title)}</b><span class="t-ro">${esc(t.roman)}</span><span class="t-meta">${t.scenes.length} scenes · ${esc(t.src)}</span></span>
    </button></li>`).join("");
}
function renderStory() {
  const t = topic, sc = t.scenes[idx];
  $("#player").classList.toggle("is-danger", !!t.danger);
  $("#p-title").textContent = t.title;
  $("#p-roman").textContent = t.roman;
  $("#p-src").textContent = t.src;
  $("#p-bars").innerHTML = t.scenes.map((_, i) => `<span class="bar${i < idx ? " done" : ""}${i === idx ? " now" : ""}"><i></i></span>`).join("");
  const st = $("#p-stage");
  st.innerHTML = art(sc.art);
  st.classList.toggle("play", playing && !reduce);
  $("#p-cap").textContent = sc.cap;
  $("#p-line").textContent = shown(sc);
  $("#p-count").textContent = `${idx + 1} / ${t.scenes.length}`;
  $("#p-prev").disabled = idx === 0;
  $("#p-next").disabled = idx === t.scenes.length - 1;
  const pb = $("#p-play");
  pb.dataset.state = playing ? "playing" : idx === t.scenes.length - 1 && pb.dataset.ended === "1" ? "ended" : "paused";
  pb.setAttribute("aria-label", playing ? "Pause" : "Play");
  $("#p-play-l").textContent = playing ? "Pause" : "Play";
  document.body.dataset.careScene = `${t.id}:${idx}`;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// speak a scene; the caption holds at least a readable time even if the voice fails or is missing
async function playScene(my) {
  const sc = topic.scenes[idx];
  const bar = document.querySelector("#p-bars .now i");
  const minMs = Math.max(2800, shown(sc).length * 55);
  if (bar && !reduce) { bar.style.transition = "none"; bar.style.width = "0"; bar.getBoundingClientRect(); bar.style.transition = `width ${minMs}ms linear`; bar.style.width = "100%"; }
  await Promise.all([speak(line(sc), lang).catch(() => {}), wait(minMs)]);
  if (my !== token) return false;
  if (bar) { bar.style.transition = "width .2s"; bar.style.width = "100%"; }
  await wait(450);
  return my === token;
}
async function play() {
  const my = ++token;
  playing = true; $("#p-play").dataset.ended = "0"; renderStory();
  while (my === token) {
    const ok = await playScene(my);
    if (!ok) return;
    if (reduce) break; // reduced motion: one scene at a time, she taps next
    if (idx < topic.scenes.length - 1) { idx++; renderStory(); } else { $("#p-play").dataset.ended = "1"; break; }
  }
  if (my === token) { playing = false; renderStory(); }
}
function stop() { token++; playing = false; hush(); if (topic) renderStory(); }
function go(i, keepPlaying = playing) {
  token++; hush();
  idx = Math.max(0, Math.min(topic.scenes.length - 1, i));
  playing = false; renderStory();
  if (keepPlaying) play();
}
function pick(id, autoplay = false) {
  stop();
  topic = data.topics.find((t) => t.id === id) || topicsFor(stage)[0];
  idx = 0; renderList(); renderStory();
  if (autoplay) play();
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.stage) { stage = b.dataset.stage; renderTabs(); pick(topicsFor(stage)[0].id); return; }
  if (b.dataset.lang) { lang = b.dataset.lang; store.set("gb-lang", lang); const was = playing; stop(); renderTabs(); renderList(); if (was) play(); return; }
  if (b.dataset.topic) { pick(b.dataset.topic, true); if (innerWidth < 900) $("#player").scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); return; }
  if (b.id === "p-play") { if (playing) stop(); else { if ($("#p-play").dataset.ended === "1") idx = 0; play(); } return; }
  if (b.id === "p-prev") return go(idx - 1);
  if (b.id === "p-next") return go(idx + 1);
  if (b.id === "p-again") return go(0, true);
  if (b.id === "p-nexttopic") { const l = topicsFor(stage); const i = l.indexOf(topic); pick(l[(i + 1) % l.length].id, true); }
});
document.addEventListener("keydown", (e) => {
  if (!topic || e.target.closest("input,textarea")) return;
  if (e.key === "ArrowRight") go(idx + 1); else if (e.key === "ArrowLeft") go(idx - 1);
});
addEventListener("pagehide", () => hush());

(async () => {
  try {
    data = await (await fetch("/data/care.json")).json();
  } catch {
    $("#player").innerHTML = `<p class="faint">The advice could not load. Check the signal and reload.</p>`;
    return;
  }
  $("#note").textContent = data.note;
  $("#n-topics").textContent = data.topics.length;
  $("#n-scenes").textContent = data.topics.reduce((n, t) => n + t.scenes.length, 0);
  renderTabs();
  pick(params.get("topic") || topicsFor(stage)[0].id);
  document.body.dataset.careReady = "1";
})();
