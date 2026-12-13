// Family advice (/care): the page loads for a visit's context, plays a story scene by scene
// (the voice is stubbed so captions advance on their timer), shows no Devanagari, and the
// visit page's saved box links here. Run: node test/e2e/care.e2e.mjs [base]
if (process.env.NODE_TEST_CONTEXT) { console.log("care.e2e.mjs: run it directly with node; skipped under node --test"); process.exit(0); }
import { pathToFileURL } from "url";
const pw = await import("playwright").catch(async () => {
  if (process.env.GB_PLAYWRIGHT) return import(pathToFileURL(process.env.GB_PLAYWRIGHT).href);
  console.error("Playwright is not installed."); process.exit(1);
});
const { chromium } = pw.default || pw;
const BASE = (process.argv.slice(2).find((a) => /^https?:/.test(a)) || "http://localhost:8091").replace(/\/$/, "");
const b = await chromium.launch({ channel: process.env.GB_CHANNEL ?? "chrome" });
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };
try {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route("**/api/tts**", (r) => r.fulfill({ status: 503, body: "{}" })); // no cloud voice: the timer carries the story
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto(`${BASE}/care?type=newborn&day=3&lang=hi`);
  await p.waitForFunction(() => document.body.dataset.careReady === "1", null, { timeout: 10000 });
  const first = await p.evaluate(() => [...document.querySelectorAll(".topic b")].slice(0, 4).map((x) => x.textContent));
  ok(JSON.stringify(first) === JSON.stringify(["Only mother's milk", "Keep the baby warm", "Cord care", "Danger signs"]), `day 3 newborn order: ${first.join(", ")}`);
  ok(/day 3/.test(await p.textContent("#ctx")), "visit context shown");
  ok(await p.locator("#p-stage svg").count() === 1, "scene drawn");
  await p.click("#p-play");
  await p.waitForFunction(() => document.body.dataset.careScene === "breastfeed:1", null, { timeout: 15000 });
  ok(true, "Play advances to the next scene");
  ok(await p.getAttribute("#p-play", "data-state") === "playing", "playing state");
  await p.click("#p-play");
  ok(await p.getAttribute("#p-play", "data-state") === "paused", "pause");
  await p.click("#p-prev");
  ok(await p.evaluate(() => document.body.dataset.careScene) === "breastfeed:0", "previous scene");
  ok(!/[\u0900-\u097F]/.test(await p.evaluate(() => document.body.innerText)), "no Devanagari on screen");
  await p.click('[data-stage="anc"]');
  ok((await p.textContent(".topic b")) === "Food in pregnancy", "pregnancy stage");
  await p.goto(`${BASE}/care?type=anc&month=8&lang=mr`);
  await p.waitForFunction(() => document.body.dataset.careReady === "1");
  ok((await p.textContent(".topic b")) === "Get ready for the birth", "month 8: birth preparedness first");
  ok(errs.length === 0, `no page errors ${errs.join(" | ")}`);
  const src = await (await fetch(`${BASE}/js/visit.js`)).text();
  ok(/Ghar ke liye salah · Family advice/.test(src) && /\/care\?/.test(src), "visit saved box links to family advice");
} finally { await b.close(); }
console.log(fails ? `${fails} failed` : "all passed");
process.exit(fails ? 1 : 0);
