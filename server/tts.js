// The phone's voice: Google Cloud Text-to-Speech, Chirp 3 HD (natural Hindi,
// Marathi and Indian English). Off unless GB_TTS=google. No API key: on Cloud
// Run the service's own identity is used; locally, the gcloud sign-in. Every
// line is cached, and a daily character cap keeps it inside the free tier.
// When this is off or fails, the browser's own voice speaks instead.
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";

const ON = process.env.GB_TTS === "google";
const VOICE = (process.env.GB_TTS_VOICE || "Aoede").replace(/[^A-Za-z]/g, "");
const PROJECT = process.env.GB_TTS_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || "";
const DAILY_CHARS = Number(process.env.GB_TTS_DAILY_CHARS) || 25_000; // ~750k a month at most; the free tier is 1M
const LANG = { hi: "hi-IN", mr: "mr-IN", en: "en-IN" };
const MAX_TEXT = 600;

let token = null, tokenUntil = 0, tokenWait = null;
async function accessToken() {
  if (token && Date.now() < tokenUntil) return token;
  if (tokenWait) return tokenWait;
  tokenWait = (async () => {
    try {
      if (process.env.K_SERVICE) {
        const r = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", { headers: { "Metadata-Flavor": "Google" } });
        const j = await r.json();
        token = j.access_token; tokenUntil = Date.now() + Math.max(60, (j.expires_in || 600) - 120) * 1000;
      } else {
        token = await new Promise((ok, fail) => execFile("gcloud", ["auth", "print-access-token"], { shell: true, timeout: 20_000 }, (e, out) => (e ? fail(e) : ok(String(out).trim()))));
        tokenUntil = Date.now() + 40 * 60_000;
      }
      return token;
    } finally { tokenWait = null; }
  })();
  return tokenWait;
}

const cache = new Map(); // key -> Buffer; Map order = least recently used first
// Lines made once are also kept in the register's Cloud Storage bucket, so a restart (or a new
// Cloud Run instance) reuses them instead of paying for them again. Best effort: any error here
// just means the line is made again.
const BUCKET = process.env.GCS_BUCKET || "";
const objectOf = (key) => `tts/${VOICE}/${key}.mp3`;
async function bucketGet(key) {
  if (!BUCKET) return null;
  try {
    const r = await fetch(`https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(BUCKET)}/o/${encodeURIComponent(objectOf(key))}?alt=media`, { headers: { authorization: `Bearer ${await accessToken()}` }, signal: AbortSignal.timeout(3000) });
    return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
  } catch { return null; }
}
function bucketPut(key, buf) {
  if (!BUCKET) return;
  (async () => {
    const q = new URLSearchParams({ uploadType: "media", name: objectOf(key), ifGenerationMatch: "0" });
    await fetch(`https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(BUCKET)}/o?${q}`, { method: "POST", headers: { authorization: `Bearer ${await accessToken()}`, "content-type": "audio/mpeg" }, body: buf, signal: AbortSignal.timeout(8000) });
  })().catch(() => {});
}
const MAX_CACHE = 800;
let day = "", used = 0;
export const tts = { on: ON, voice: VOICE };
const keyOf = (text, lang) => createHash("sha1").update(`${VOICE}|${lang}|${String(text || "").replace(/\s+/g, " ").trim()}`).digest("hex");
/** The line if it is already made (memory, then the bucket), else null. Serving it costs nothing. */
export async function stored(text, lang) {
  if (!ON) return null;
  text = String(text || "").replace(/\s+/g, " ").trim();
  if (!text || text.length > MAX_TEXT || !LANG[lang]) return null;
  const key = keyOf(text, lang);
  if (cache.has(key)) return cache.get(key);
  const b = await bucketGet(key);
  if (b) { cache.set(key, b); while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value); }
  return b || null;
}
/** True when this line is already made: serving it costs nothing, so it isn't rate-limited. */
export const isCached = (text, lang) => ON && cache.has(keyOf(text, lang));

/** MP3 bytes for one line, or throws { status }. Only fixed shared lines (persist) are kept in the bucket;
 *  a read-back, which holds a person's name and values, stays in memory only. */
export async function synth(text, lang, { persist = false } = {}) {
  if (!ON) throw Object.assign(new Error("The cloud voice is off."), { status: 404 });
  text = String(text || "").replace(/\s+/g, " ").trim();
  if (!text || text.length > MAX_TEXT || !LANG[lang]) throw Object.assign(new Error("Send text (at most 600 characters) and lang hi, mr or en."), { status: 400 });
  const key = keyOf(text, lang);
  if (cache.has(key)) { const b = cache.get(key); cache.delete(key); cache.set(key, b); return b; }
  const stored = await bucketGet(key);
  if (stored) { cache.set(key, stored); while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value); return stored; }
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; used = 0; }
  if (used + text.length > DAILY_CHARS) throw Object.assign(new Error("Today's cloud voice allowance is used up; the phone's own voice speaks instead."), { status: 429 });
  const auth = await accessToken();
  const r = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
    method: "POST",
    headers: { authorization: `Bearer ${auth}`, "content-type": "application/json", ...(PROJECT ? { "x-goog-user-project": PROJECT } : {}) },
    body: JSON.stringify({ input: { text }, voice: { languageCode: LANG[lang], name: `${LANG[lang]}-Chirp3-HD-${VOICE}` }, audioConfig: { audioEncoding: "MP3" } }),
    signal: AbortSignal.timeout(8000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.audioContent) { console.error(`cloud voice: ${r.status} ${String(j?.error?.message || "").slice(0, 200)}`); if (r.status === 401 || r.status === 403) token = null; throw Object.assign(new Error("The cloud voice didn't answer."), { status: 502 }); }
  used += text.length;
  const buf = Buffer.from(j.audioContent, "base64");
  cache.set(key, buf);
  while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
  if (persist) bucketPut(key, buf);
  return buf;
}
