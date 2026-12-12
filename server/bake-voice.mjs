// Make the danger lines once, ahead of time, so the first alert anyone hears is in the natural voice.
//   GB_TTS=google GB_TTS_PROJECT=<project> GCS_BUCKET=<bucket> node server/bake-voice.mjs
// Each line is made with Google Cloud Text-to-Speech (Chirp 3 HD) and stored in the bucket the
// server reads from (server/tts.js). Lines already stored are skipped, so it is safe to run again.
import { synth } from "./tts.js";
import { urgentLines, firstAidLines } from "../public/js/rules.js";

const lines = [];
for (const lang of ["hi", "mr", "en"]) {
  for (const type of ["newborn", "anc", "pnc"]) for (const t of urgentLines(type, lang)) lines.push([t, lang]);
  for (const t of firstAidLines(lang)) lines.push([t, lang]);
}
const seen = new Set(), todo = lines.filter(([t, l]) => !seen.has(l + t) && seen.add(l + t));
let chars = 0, made = 0;
for (const [text, lang] of todo) {
  try { await synth(text, lang, { persist: true }); made++; chars += text.length; process.stdout.write("."); }
  catch (e) { console.log(`\n${lang}: ${e.message} (${text.slice(0, 40)}…)`); }
  await new Promise((r) => setTimeout(r, 400)); // let the bucket upload finish and stay well under rate limits
}
console.log(`\n${made} of ${todo.length} lines ready (${chars} characters at most; lines already stored cost nothing).`);
