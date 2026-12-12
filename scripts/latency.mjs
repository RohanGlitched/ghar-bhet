// Usage: node scripts/latency.mjs https://gharbhet.in 30  (saves N danger visits under a private session id and times each until it arrives on a live board)
// Measures: a danger visit saved by the phone -> the referral event arriving on a nurse's live board (SSE).
const BASE = process.argv[2] || "https://gharbhet.in", N = +(process.argv[3] || 20);
const sid = "latency-" + Math.random().toString(36).slice(2, 10);
const ac = new AbortController();
const res = await fetch(`${BASE}/api/stream?sid=${sid}`, { signal: ac.signal, headers: { accept: "text/event-stream" } });
const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = ""; const waiters = [];
(async () => { try { for (;;) { const { value, done } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true });
  let i; while ((i = buf.indexOf("\n\n")) >= 0) { const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
    if (chunk.startsWith("event: visit")) { const d = JSON.parse(chunk.split("\ndata: ")[1]); const w = waiters.findIndex((x) => x.name === d.name); if (w >= 0) waiters.splice(w, 1)[0].res(d); } } } } catch {} })();
const times = []; let fail = 0;
for (let k = 0; k < N; k++) {
  const name = ["Aarti","Bhavna","Chitra","Deepa","Esha","Fatima","Gauri","Hema","Indu","Jyoti","Kavya","Lalita","Mamta","Nandini","Ojaswi","Pallavi","Qamar","Rupali","Sangeeta","Tanuja","Usha","Vandana","Wahida","Yamini","Zarina","Bharati","Charu","Dhanashree","Ekta","Gulnaz"][k];
  const got = new Promise((res) => waiters.push({ name, res }));
  const t0 = performance.now();
  const r = await fetch(`${BASE}/api/visits`, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ sid, type: "newborn", lang: "hi", said: ["latency test"], record: { name, day: 7, weight_g: 1600, symptoms: { chest_indrawing: true } } }) });
  const ok = r.ok && await Promise.race([got.then(() => true), new Promise((z) => setTimeout(() => z(false), 10000))]);
  if (ok) times.push(performance.now() - t0); else { fail++; const j = await r.clone().json().catch(() => ({})); console.log("fail", k, name, r.status, j.name, j.matched); }
  await new Promise((z) => setTimeout(z, +(process.env.GAP || 3500)));
}
ac.abort();
times.sort((a, b) => a - b);
const q = (p) => Math.round(times[Math.min(times.length - 1, Math.floor(p * times.length))]);
console.log(JSON.stringify({ base: BASE, n: N, arrived: times.length, failed: fail, median_ms: q(0.5), p90_ms: q(0.9), max_ms: Math.round(times.at(-1)), at: new Date().toISOString() }));
process.exit(0);
