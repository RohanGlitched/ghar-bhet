// LLM reader benchmark: Gemini 2.5 Flash (Vertex AI) reads each visit in place of
// understand.js; its record goes through the SAME rules.js and is scored by the SAME
// score() code as eval/run.js (typed mode: the visit type is given).
//
//   node eval/llm.js <set>[,<set>...] [--runs=N] [--limit=N] [--budget=0.75]
//       Calls the model, saves each run to eval/llm-runs/<set>-run<k>.json and the
//       spend to eval/llm-runs/ledger.json. Stops before a request that could take the
//       total spend (all invocations) past the budget.
//   node eval/llm.js --report
//       No calls. Scores every saved run, compares with the deterministic reader and
//       writes eval/llm-results.json and public/data/eval-llm.json.
//
// Auth: `gcloud auth print-access-token` (refreshed every 30 min). No key is stored.
// Price: see PRICE_IN_M / PRICE_OUT_M below.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { understand } from "../public/js/understand.js";
import { checkRecord, RULESET } from "../public/js/rules.js";
import { score, fieldsUsed, readJsonl } from "./run.js";

const PROJECT = "project-5523359e-5941-4df4-998";
// gemini-2.5-flash (the model asked for) returns 404 on this project on 12 Dec 2026 in us-central1
// and global (retired); gemini-3.5-flash on the global endpoint is the current Flash model here.
const MODEL = process.env.LLM_MODEL || "gemini-3.5-flash";
const URL_ = `https://aiplatform.googleapis.com/v1/projects/${PROJECT}/locations/global/publishers/google/models/${MODEL}:generateContent`;
// Gemini 3.5 Flash list price could not be confirmed (not on the pricing pages read on 12 Dec 2026).
// Assume the highest current Flash list price seen (Gemini 3.8 Flash: $0.75 in, $3.75 out per M),
// so the running cost is an upper bound and the budget stop is conservative.
const PRICE_IN_M = 0.75, PRICE_OUT_M = 3.75;
const PRICE_IN = PRICE_IN_M / 1e6, PRICE_OUT = PRICE_OUT_M / 1e6;
const CONCURRENCY = 4;
const THINKING = JSON.parse(process.env.LLM_THINKING || '{"thinkingBudget":0}');
const THINKING_NOTE = `thinkingConfig ${JSON.stringify(THINKING)}`;

const dir = fileURLToPath(new URL(".", import.meta.url));
const runsDir = `${dir}/llm-runs`;
const ledgerPath = `${runsDir}/ledger.json`;
const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };

/* ---------------- fields (copy of FIELDS / SYMPTOMS in eval/check_gold.py) ---------------- */
const I = "int", N = "num", B = "bool";
const FIELDS = {
  anc: { weeks: I, month: I, bp_sys: I, bp_dia: I, hb: N, weight_kg: N, albumin: ["nil", "trace", "1", "2", "3", "4"],
    fetal_movement: ["normal", "reduced", "absent", "not_yet"], ifa_tablets: I, age: I, height_cm: I, labour_hours: I,
    twins: B, prev_caesarean: B, prev_pph: B, prev_aph: B, prev_eclampsia: B, temp_c: N, temp_f: N, prev_stillbirth: B,
    prev_preterm: B, diabetes: B, heart_disease: B, rh_negative: B, hiv_syphilis: B, previous_births: I, malpresentation: B,
    td_doses: I, pulse: I, bp_source: ["today", "card", "earlier"], bp_date: "str", hb_source: ["today", "card", "earlier"],
    hb_date: "str", pain_severe: B, epilepsy: B },
  pnc: { day: I, pads: I, temp_c: N, temp_f: N, bp_sys: I, bp_dia: I, hb: N, bp_source: ["today", "card", "earlier"],
    bp_date: "str", hb_source: ["today", "card", "earlier"], hb_date: "str" },
  newborn: { day: I, weight_g: I, temp_c: N, resp_rate: I, feeding: ["good", "poor", "none"], temp_f: N, birth_weight_g: I,
    weeks_at_birth: I, preterm: B, birth_place: ["home", "facility"], prev_weight_g: I },
};
const SYMPTOMS = {
  anc: ["bleeding", "leaking_fluid", "convulsions", "severe_headache", "blurred_vision", "vision_dark", "swelling_face_hands",
    "swelling_feet", "fever", "high_fever", "breathless", "breathless_rest", "palpitations", "abdominal_pain", "epigastric_pain",
    "vomiting", "dizziness", "burning_urine", "foul_discharge", "labour_pain", "pallor", "jaundice", "self_harm", "calf_pain"],
  pnc: ["heavy_bleeding", "fever", "high_fever", "foul_discharge", "convulsions", "blurred_vision", "vision_dark",
    "abnormal_speech", "severe_headache", "breathless", "breathless_rest", "palpitations", "abdominal_pain", "epigastric_pain",
    "burning_urine", "swelling_face_hands", "breast_problem", "dizziness", "jaundice", "incontinence", "pallor",
    "wound_infection", "calf_pain", "low_mood", "self_harm"],
  newborn: ["convulsions", "chest_indrawing", "difficulty_breathing", "cyanosis", "lethargy", "weak_cry", "jaundice",
    "jaundice_palms_soles", "blood_stool", "cord_pus", "cord_bleeding", "skin_pustules", "eye_discharge", "cold_to_touch",
    "hot_to_touch", "vomiting", "diarrhoea", "abdominal_distension"],
};

/* ---------------- prompt (no examples from any test set) ---------------- */
const SRC = "bp_source/hb_source: card (read off the MCP card), today (measured today), earlier (past reading, no card word); bp_date/hb_date: date as said.";
const FIELD_TEXT = {
  anc: `weeks only if said in weeks, month (1-10) only if said in months, never convert; bp_sys/bp_dia mmHg; hb g/dl; albumin ("plus plus" = 2, "nahi" = nil); labour_hours (hours of labour pain); prev_pph (heavy bleeding after a past delivery); prev_aph (bleeding in a past pregnancy); prev_stillbirth (stillbirth or newborn death before); prev_preterm (earlier baby early or small); diabetes ("sugar"); hiv_syphilis (positive true, negative false); previous_births (births before this pregnancy; "fourth child" = 3); malpresentation (breech or lying across); td_doses 0-3; pain_severe (stomach pain said as severe); epilepsy (known epilepsy or fits on medicine, not a fit today); ${SRC}
Symptoms: bleeding (bare "khoon" counts; a blood test, Hb level or transfusion does not); leaking_fluid; convulsions (fits now); vision_dark (darkness before eyes); swelling_face_hands (face, hands or whole body); swelling_feet (feet/legs only); high_fever (tez/bahut/high; also fever); breathless_rest (at rest); palpitations (racing heart); abdominal_pain (severe); epigastric_pain (upper stomach); dizziness (giddiness, weakness); pallor (pale eyelids, palms, nails); jaundice (yellow eyes/skin); self_harm (suicidal thoughts).`,
  pnc: `day (days since delivery); pads (per day); bp_sys/bp_dia mmHg; hb g/dl; ${SRC}
Symptoms: heavy_bleeding (bare "khoon" after birth is not heavy unless heavy, clots or many pads); high_fever (tez/bahut/high; also fever); vision_dark (darkness before eyes); breathless_rest (at rest); palpitations (racing heart); epigastric_pain (upper stomach); jaundice (her eyes/skin yellow); incontinence (cannot hold urine/stool); wound_infection (pus, redness or smell at stitches); calf_pain (pain or swelling); low_mood (sad, hopeless, no interest); self_harm (thoughts of harming herself or the baby).`,
  newborn: `name: the mother's name ("Sunita ka baby" = Sunita); day (day of life; "2 days of diarrhoea" is a duration, not the day); weight_g (weight now; "1.6 kilo" = 1600; leave out under 800 or over 6000); resp_rate (breaths/min); feeding ("not breastfeeding" = none); preterm (before 37 weeks or "early"); prev_weight_g (leave out).
Symptoms: cyanosis (blue lips/tongue); jaundice (any yellow); cord_pus (pus, redness or bleeding at the cord); hot_to_touch (fever said with no reading, or hot body; "no fever" = false; a temperature word alone is not hot; a reading decides); never both hot and cold true.`,
};
const TYPE_NAME = { anc: "pregnancy (anc)", pnc: "mother after delivery (pnc)", newborn: "newborn baby, day 0-42 (newborn)" };
const promptFor = (type) => `Read one note an ASHA health worker in India spoke after a home visit (Hindi, Marathi, English or mixed; Devanagari or Roman; often speech-to-text without punctuation). Visit type: ${TYPE_NAME[type]}. Return the JSON record.

Rules:
- Fill only what was said; leave out every field and symptom not mentioned. Never guess.
- Symptom true = present now; false = said absent ("no fever", "bukhar nahi", "denies X"). One negation covers a whole list ("no fever, fits or vomiting"; "bukhar, ulti kuch nahi").
- Only the patient: leave out signs and readings of anyone else (relatives like saas, pati; the baby in a mother's visit; the mother in a baby's visit). A relative's word is never the name.
- Now beats past: if a value is said for now and for the past (pehle, kal, pichli baar, tha, was, at birth), keep now. A sign said only for the past is not present. After a self-correction ("nahi", "galat bola", "I mean") keep the corrected value.
- Ranges: keep the more dangerous end (higher BP, temperature, pads, breaths; lower weight, Hb).
- Headache or stomach pain said as mild ("halka", "thoda"): leave out.
- Numbers may be words in any language ("saadhe aath" = 8.5).
- temp_c in °C, one decimal. If said in °F (or a bare 95-107 after a fever word), give temp_f as said and temp_c = (F-32)×5/9.${type === "newborn" ? "" : "\n- Fever said (even with a reading): fever true."}
- name: her first name as said, Roman letters.

Field notes (others mean what their names say): ${FIELD_TEXT[type]}`;
const userText = (said) => `Visit note: ${said}`;

const schemaFor = (type) => {
  const t = (v) => v === I ? { type: "INTEGER" } : v === N ? { type: "NUMBER" } : v === B ? { type: "BOOLEAN" } : Array.isArray(v) ? { type: "STRING", enum: v } : { type: "STRING" };
  const properties = { name: { type: "STRING" } };
  for (const [k, v] of Object.entries(FIELDS[type])) properties[k] = t(v);
  properties.symptoms = { type: "OBJECT", properties: Object.fromEntries(SYMPTOMS[type].map((s) => [s, { type: "BOOLEAN" }])), propertyOrdering: SYMPTOMS[type] };
  // Without propertyOrdering the API emits keys in alphabetical order (bp_dia, bp_sys, hb before month, name),
  // and the model skipped BP/Hb and later put those numbers into weight_kg. Natural order fixes that.
  return { type: "OBJECT", properties, propertyOrdering: ["name", ...Object.keys(FIELDS[type]), "symptoms"] };
};

const PROMPT_FILE = ["anc", "pnc", "newborn"].map((t) => `===== system prompt, type ${t} =====\n${promptFor(t)}\n`).join("\n")
  + `\n===== user message =====\n${userText("<the said text>")}\n\n===== generationConfig =====\nmodel ${MODEL} (Vertex AI, global), temperature 0, responseMimeType application/json, ${THINKING_NOTE}, maxOutputTokens 2048,\nresponseSchema: OBJECT with optional properties name, every field of the visit type (INTEGER / NUMBER / BOOLEAN / STRING enum) and symptoms (OBJECT of BOOLEAN per symptom code), propertyOrdering = name, the fields in the order above, symptoms; as in schemaFor() in eval/llm.js.\n`;
const PROMPT_HASH = createHash("sha256").update(PROMPT_FILE).digest("hex");

/* ---------------- record cleanup (types only; no reading logic) ---------------- */
function clean(type, raw) {
  const rec = { type };
  if (!raw || typeof raw !== "object") return rec;
  if (typeof raw.name === "string" && raw.name.trim()) rec.name = raw.name.trim();
  for (const [k, kind] of Object.entries(FIELDS[type])) {
    const v = raw[k];
    if (v === null || v === undefined || v === "") continue;
    if (kind === I && typeof v === "number") rec[k] = Math.round(v);
    else if (kind === N && typeof v === "number") rec[k] = v;
    else if (kind === B && typeof v === "boolean") rec[k] = v;
    else if (Array.isArray(kind) && kind.includes(String(v))) rec[k] = String(v);
    else if (kind === "str" && typeof v === "string") rec[k] = v;
  }
  const sy = {};
  for (const s of SYMPTOMS[type]) if (raw.symptoms && typeof raw.symptoms[s] === "boolean") sy[s] = raw.symptoms[s];
  if (Object.keys(sy).length) rec.symptoms = sy;
  return rec;
}

/* ---------------- calls ---------------- */
let token = null, tokenAt = 0;
const getToken = () => {
  if (!token || Date.now() - tokenAt > 30 * 60 * 1000) { token = execSync("gcloud auth print-access-token", { encoding: "utf8" }).trim(); tokenAt = Date.now(); }
  return token;
};
const ledger = existsSync(ledgerPath) ? JSON.parse(readFileSync(ledgerPath, "utf8")) : { spent_usd: 0, calls: 0, input_tokens: 0, output_tokens: 0, thought_tokens: 0, entries: [] };
const saveLedger = () => { mkdirSync(runsDir, { recursive: true }); writeFileSync(ledgerPath, JSON.stringify(ledger, null, 1)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function callOnce(type, said) {
  const body = {
    systemInstruction: { parts: [{ text: promptFor(type) }] },
    contents: [{ role: "user", parts: [{ text: userText(said) }] }],
    generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: schemaFor(type), thinkingConfig: THINKING, maxOutputTokens: 2048 },
  };
  const r = await fetch(URL_, { method: "POST", headers: { Authorization: `Bearer ${getToken()}`, "x-goog-user-project": PROJECT, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const text = await r.text();
  return { status: r.status, json: (() => { try { return JSON.parse(text); } catch { return null; } })(), text };
}

async function read(type, said) {
  const t0 = Date.now();
  let res = await callOnce(type, said), retried = false;
  if (res.status === 429 || res.status >= 500) { retried = true; await sleep(res.status === 429 ? 8000 : 3000); res = await callOnce(type, said); }
  const ms = Date.now() - t0;
  const u = res.json?.usageMetadata || {};
  const usage = { in: u.promptTokenCount || 0, out: u.candidatesTokenCount || 0, thought: u.thoughtsTokenCount || 0 };
  const cost = usage.in * PRICE_IN + (usage.out + usage.thought) * PRICE_OUT;
  ledger.spent_usd += cost; ledger.calls++; ledger.input_tokens += usage.in; ledger.output_tokens += usage.out; ledger.thought_tokens += usage.thought;
  if (res.status !== 200) return { record: { type }, error: `HTTP ${res.status}: ${res.text.slice(0, 200)}`, ms, usage, cost, retried };
  const part = res.json?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  let raw = null, error = null;
  try { raw = JSON.parse(part); } catch { error = `bad JSON (finish ${res.json?.candidates?.[0]?.finishReason})`; }
  return { record: clean(type, raw), raw, error, ms, usage, cost, retried };
}

async function runSet(set, k, limit, budget) {
  const ids = opt("ids", "").split(",").filter(Boolean);
  const items = readJsonl(set).filter((it) => !ids.length || ids.includes(it.id)).slice(0, limit || undefined);
  const out = new Array(items.length);
  let next = 0, stopped = false, perCall = 0.0012; // first estimate; replaced by the running mean
  const worker = async () => {
    while (next < items.length && !stopped) {
      if (ledger.spent_usd + perCall * CONCURRENCY > budget) { stopped = true; break; }
      const i = next++, it = items[i];
      const r = await read(it.record.type, it.said);
      out[i] = { id: it.id, type: it.record.type, ...r };
      saveLedger();
      perCall = Math.max(perCall, ledger.spent_usd / Math.max(1, ledger.calls));
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  saveLedger();
  if (stopped || out.some((x) => !x)) { console.log(`${set} run ${k}: STOPPED at the budget ($${ledger.spent_usd.toFixed(4)} spent); run not saved`); return false; }
  const cost = out.reduce((a, x) => a + x.cost, 0);
  const errors = out.filter((x) => x.error).length;
  ledger.entries.push({ set, run: k, items: out.length, cost_usd: cost, errors, prompt_hash: PROMPT_HASH, at: new Date().toISOString() });
  saveLedger();
  writeFileSync(limit || ids.length ? `${runsDir}/${set}-probe-${Date.now()}.json` : `${runsDir}/${set}-run${k}.json`, JSON.stringify({ set, run: k, model: MODEL, prompt_hash: PROMPT_HASH, limit: limit || (ids.length ? ids.length : null), at: new Date().toISOString(), cost_usd: cost, rows: out }, null, 1));
  console.log(`${set} run ${k}: ${out.length} items, ${errors} errors, ${out.filter((x) => x.retried).length} retried, cost $${cost.toFixed(4)} · running total $${ledger.spent_usd.toFixed(4)}`);
  return true;
}

/* ---------------- report ---------------- */
const METRICS = {
  fields_recall: (r) => r.fields.recall, fields_precision: (r) => r.fields.precision,
  danger_caught_pct: (r) => r.danger.caught_pct, danger_caught: (r) => r.danger.caught,
  false_alarms: (r) => r.danger.false_alarms, false_alarm_pct: (r) => r.danger.false_alarm_pct,
  flags_recall: (r) => r.flags.recall, flags_precision: (r) => r.flags.precision,
  refer_now_flag_recall: (r) => r.flags.refer_now_recall, exact_visits: (r) => r.exact_visits,
};
const pick = (r) => Object.fromEntries(Object.entries(METRICS).map(([k, f]) => [k, f(r)]));
const r1 = (x) => Math.round(x * 10) / 10;
const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const decision = (rec) => { const f = checkRecord(rec); return { refer: f.some((x) => x.severity === "refer_now"), urgent: f.some((x) => x.urgent), flags: f.map((x) => x.code).sort().join(",") }; };
const canon = (o) => JSON.stringify(o, Object.keys(flatKeys(o)).sort());
const flatKeys = (o, acc = {}) => { for (const [k, v] of Object.entries(o)) { acc[k] = 1; if (v && typeof v === "object") flatKeys(v, acc); } return acc; };

function report() {
  const files = existsSync(runsDir) ? readdirSync(runsDir).filter((f) => /-run\d+\.json$/.test(f)) : [];
  const allRuns = files.map((f) => JSON.parse(readFileSync(`${runsDir}/${f}`, "utf8"))).filter((r) => !r.limit);
  const result = {
    model: `Vertex AI ${MODEL} (global endpoint), temperature 0, ${THINKING_NOTE}, JSON schema output`, model_requested: "gemini-2.5-flash (404 on this project: retired)", date: new Date().toISOString().slice(0, 10),
    ruleset: RULESET.id, prompt_file: "eval/llm-prompt.txt", prompt_hash_sha256: PROMPT_HASH,
    price_assumed: { input_per_m_usd: PRICE_IN_M, output_per_m_usd: PRICE_OUT_M, note: "Gemini 3.5 Flash list price not confirmed; assumed the highest current Flash list price (Gemini 3.8 Flash) so cost is an upper bound; thinking tokens billed as output" },
    cost: { total_usd: Math.round(ledger.spent_usd * 10000) / 10000, calls: ledger.calls, input_tokens: ledger.input_tokens, output_tokens: ledger.output_tokens, thought_tokens: ledger.thought_tokens, note: "all calls made, including any discarded runs" },
    scoring: "eval/run.js score() in typed mode (visit type given), same rules.js, same field counting rule",
    sets: null,
  };
  console.log(`prompt ${PROMPT_HASH.slice(0, 12)} · ruleset ${RULESET.id} · total spend $${ledger.spent_usd.toFixed(4)} (${ledger.calls} calls)`);
  console.log(`\n=== harness v2: schema keys in natural order (prompt ${PROMPT_HASH.slice(0, 12)}) ===`);
  result.sets = scoreGroup(allRuns.filter((r) => r.prompt_hash === PROMPT_HASH));
  const old = allRuns.filter((r) => r.prompt_hash !== PROMPT_HASH);
  if (old.length) {
    const h = old[0].prompt_hash;
    console.log(`\n=== harness v1: schema keys in alphabetical order (prompt ${h.slice(0, 12)}); flawed, kept for the record ===`);
    result.harness_v1_alphabetical_keys = { prompt_hash_sha256: h, note: "Same system prompt and settings, but the responseSchema had no propertyOrdering, so the API made the model write keys alphabetically (bp_dia, bp_sys, hb before month and name). The model then often skipped BP/Hb and later wrote those numbers into weight_kg. This is a harness flaw, so these numbers understate the LLM, mostly on pregnancy visits. Run-to-run consistency within v1 is still a valid measure of the model's own variance.", sets: scoreGroup(old.filter((r) => r.prompt_hash === h)) };
  }
  writeFileSync(`${dir}/llm-results.json`, JSON.stringify(result, null, 1));
  writeFileSync(`${dir}/../public/data/eval-llm.json`, JSON.stringify(result, null, 1));
  console.log("\nwrote eval/llm-results.json and public/data/eval-llm.json");
}

function scoreGroup(runs) {
  const out = {};
  const order = ["heldout2", "adversarial", "adversarial2"];
  const sets = [...new Set(runs.map((r) => r.set))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  for (const set of sets) {
    const items = readJsonl(set), used = fieldsUsed(items);
    const mine = runs.filter((r) => r.set === set).sort((a, b) => a.run - b.run);
    const scored = mine.map((run) => {
      const byId = new Map(run.rows.map((x) => [x.id, x.record]));
      return score("typed", items, used, undefined, (_t, _h, it) => ({ record: byId.get(it.id) || { type: it.record.type } }));
    });
    const det = score("typed", items, used); // understand.js, exactly as `node eval/run.js <set>` typed
    const llm = {};
    for (const k of Object.keys(METRICS)) { const v = scored.map((s) => METRICS[k](s)); llm[k] = { mean: r1(v.reduce((a, b) => a + b, 0) / v.length), min: Math.min(...v), max: Math.max(...v), runs: v }; }
    // consistency across runs
    let recChanged = 0, flagsChanged = 0, referChanged = 0, urgentChanged = 0;
    for (const it of items) {
      const recs = mine.map((run) => run.rows.find((x) => x.id === it.id)?.record || { type: it.record.type });
      const ds = recs.map(decision);
      if (new Set(recs.map(canon)).size > 1) recChanged++;
      if (new Set(ds.map((d) => d.flags)).size > 1) flagsChanged++;
      if (new Set(ds.map((d) => d.refer)).size > 1) referChanged++;
      if (new Set(ds.map((d) => d.urgent)).size > 1) urgentChanged++;
    }
    const pctOf = (n) => r1((n / items.length) * 100);
    const lat = mine.flatMap((run) => run.rows.map((x) => x.ms));
    const s = {
      items: items.length, runs: mine.length,
      llm, deterministic_typed: pick(det),
      deterministic_counts: { danger_visits: det.danger.visits, normal_visits: det.danger.normal_visits },
      consistency: mine.length > 1 ? { record_changed_pct: pctOf(recChanged), flags_changed_pct: pctOf(flagsChanged), refer_decision_changed_pct: pctOf(referChanged), urgent_decision_changed_pct: pctOf(urgentChanged), record_changed: recChanged, flags_changed: flagsChanged, refer_decision_changed: referChanged } : null,
      latency_ms: { median_per_visit: median(lat), p90: [...lat].sort((a, b) => a - b)[Math.floor(lat.length * 0.9)] },
      errors: mine.reduce((a, r) => a + r.rows.filter((x) => x.error).length, 0),
      cost_usd: r1(mine.reduce((a, r) => a + r.cost_usd, 0) * 1000) / 1000,
    };
    if (set === "heldout2" && existsSync(`${dir}/heldout2-run1.json`)) {
      const h = JSON.parse(readFileSync(`${dir}/heldout2-run1.json`, "utf8"));
      s.deterministic_sealed_run1 = { ruleset: h.ruleset, run_at: h.run_at, ...pick(h.typed), note: "frozen first run of the deterministic reader on heldout2 (eval/heldout2-run1.json), before any fix learned from it; scored with that ruleset's rules and gold flags, so flag numbers are not strictly comparable" };
    }
    out[set] = s;
    console.log(`\n${set}: ${items.length} items, ${mine.length} LLM runs`);
    for (const k of Object.keys(METRICS)) console.log(`  ${k.padEnd(22)} LLM ${String(llm[k].mean).padStart(6)} [${llm[k].min}–${llm[k].max}]   deterministic ${s.deterministic_typed[k]}${s.deterministic_sealed_run1 ? ` (sealed run 1: ${s.deterministic_sealed_run1[k]})` : ""}`);
    if (s.consistency) console.log(`  consistency: record changed ${s.consistency.record_changed_pct}% · flags changed ${s.consistency.flags_changed_pct}% · refer decision changed ${s.consistency.refer_decision_changed_pct}%`);
    console.log(`  latency median ${s.latency_ms.median_per_visit} ms/visit · errors ${s.errors}`);
  }
  return out;
}

/* ---------------- main ---------------- */
writeFileSync(`${dir}/llm-prompt.txt`, PROMPT_FILE);
if (args.includes("--report")) report();
else if (args.includes("--prompt")) { for (const t of ["anc", "pnc", "newborn"]) console.log(t, promptFor(t).length, "chars"); console.log("hash", PROMPT_HASH); }
else {
  const sets = (args.find((a) => !a.startsWith("--")) || "").split(",").filter(Boolean);
  const runsN = Number(opt("runs", 1)), limit = Number(opt("limit", 0)), budget = Number(opt("budget", 0.75));
  if (!sets.length) { console.error("usage: node eval/llm.js <set>[,<set>] [--runs=N] [--limit=N] [--budget=0.75] | --report"); process.exit(2); }
  outer: for (const set of sets) {
    const have = existsSync(runsDir) ? readdirSync(runsDir).filter((f) => new RegExp(`^${set}-run\\d+\\.json$`).test(f)).length : 0;
    for (let k = have + 1; k <= have + runsN; k++) if (!(await runSet(set, k, limit, budget))) break outer;
  }
  console.log(`total spend so far $${ledger.spent_usd.toFixed(4)} of $${budget} budget`);
}
