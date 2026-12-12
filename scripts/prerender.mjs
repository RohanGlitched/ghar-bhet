// Bakes the result blocks that pages render from public/data/*.json into the HTML itself, so
// a reader that doesn't run JavaScript (a crawler, a screen reader on a slow phone, a text-only
// fetch) sees the same numbers. On load the scripts render the same blocks again from the data.
// Usage: GB_PLAYWRIGHT=<path to playwright/index.mjs> node scripts/prerender.mjs [base=http://localhost:8090]
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const { chromium } = await import(process.env.GB_PLAYWRIGHT ? pathToFileURL(process.env.GB_PLAYWRIGHT).href : "playwright");
const BASE = process.argv[2] || "http://localhost:8090";
const PAGES = JSON.parse(readFileSync(new URL("./prerender.json", import.meta.url), "utf8"));
const b = await chromium.launch({ channel: "chrome" });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.route("**/api/tts**", (r) => r.fulfill({ status: 404, body: "{}" }));
let changed = 0;
for (const [page, ids] of Object.entries(PAGES)) {
  const file = new URL(`../public/${page}.html`, import.meta.url);
  let src = readFileSync(file, "utf8");
  await p.goto(`${BASE}/${page}?theme=light`, { waitUntil: "load" });
  await p.waitForTimeout(2500);
  for (const id of ids) {
    const html = await p.evaluate((id) => document.getElementById(id)?.innerHTML ?? null, id);
    if (!html) { console.log(`${page}#${id}: not rendered, skipped`); continue; }
    const clean = html.replace(/<!--\/?pre:[^>]*-->/g, "").trim();
    const mark = new RegExp(`<!--pre:${id}-->[\\s\\S]*?<!--/pre:${id}-->`);
    if (mark.test(src)) src = src.replace(mark, () => `<!--pre:${id}-->${clean}<!--/pre:${id}-->`);
    else {
      // first time: the element's opening tag, its old placeholder content and its closing tag
      const re = new RegExp(`(<([a-z0-9]+)\\b[^>]*\\bid="${id}"[^>]*>)([\\s\\S]*?)(</\\2>)`);
      const m = src.match(re);
      if (!m) { console.log(`${page}#${id}: not found in source`); continue; }
      if (new RegExp(`<${m[2]}\\b`).test(m[3])) { console.log(`${page}#${id}: placeholder holds a nested <${m[2]}>, skipped`); continue; }
      src = src.replace(re, (_, open, _t, _old, close) => `${open}<!--pre:${id}-->${clean}<!--/pre:${id}-->${close}`);
    }
    changed++; console.log(`${page}#${id}: baked (${clean.length} chars)`);
  }
  writeFileSync(file, src);
}
await b.close();
console.log(`${changed} blocks baked`);
