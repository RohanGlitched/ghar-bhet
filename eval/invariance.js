// Invariance: the same visit said another way must give the same danger decision.
//
//   node eval/invariance.js [--list]     (--list prints every change, except heldout2's)
//
// For every item of every eval set (heldout2 is reported, never tuned on) the reader runs on the
// sentence as written and on three variants of it:
//   strip   punctuation removed (decimals kept), the way browser speech engines write it
//   name    the woman's name swapped to Kamla, Sheela and Nirmala (कमला, शीला, निर्मला in Devanagari),
//           where the gold name is found in the sentence
//   filler  "na" and "matlab" said at a clause boundary ("... hai na, matlab ...")
// The decision is the referral level (go / refer / watch / ok) and the set of refer-now flags from
// rules.js checkRecord. A variant "changes" when either differs from the sentence as written.
// --list prints every change. test/invariance.test.js uses the same functions as a gate.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { understand } from "../public/js/understand.js";
import { checkRecord } from "../public/js/rules.js";

export const SETS = ["dev", "dev2", "dev3", "dev4", "dev5", "heldout", "heldout2", "adversarial", "adversarial2", "vignettes", "vignettes2"];
export const SEALED = new Set(["heldout2"]);
const dir = fileURLToPath(new URL(".", import.meta.url));
export const readSet = (name) => readFileSync(`${dir}/${name}.jsonl`, "utf8").split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));

/** The danger decision for a sentence: "level|refer codes". */
export function decision(said, type) {
  const f = checkRecord(understand(said, type).record);
  const level = f.some((x) => x.urgent) ? "go" : f.some((x) => x.severity === "refer_now") ? "refer" : f.length ? "watch" : "ok";
  return `${level}|${f.filter((x) => x.severity === "refer_now").map((x) => x.code).sort().join(",")}`;
}

/** (a) No punctuation, decimals and digit groups kept (the build-r3 judge's meta.mjs rule). */
export const strip = (s) => s.replace(/(?<!\d)\.|\.(?!\d)/g, " ").replace(/(?<!\d),|,(?!\d)/g, " ").replace(/[!?;:।"“”'()…]+/g, " ").replace(/\s+/g, " ").trim();

// Names have many Roman spellings: compare by sound (as eval/run.js does)
const sound = (x) => String(x).toLowerCase().replace(/ee|ii/g, "i").replace(/oo|uu/g, "u").replace(/w/g, "v").replace(/x/g, "ksh").replace(/ph/g, "f").replace(/([kgcjtdpb])h/g, "$1").replace(/(.)\1+/g, "$1").replace(/y$/, "i").replace(/(?!^)a/g, "");
// a tiny Devanagari-to-Roman reading, enough to find a name said in Devanagari
const DV = { "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n", "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "ळ": "l", "व": "v", "श": "sh", "ष": "sh", "स": "s", "ह": "h" };
const DM = { "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "अ": "a", "आ": "a", "इ": "i", "ई": "i", "उ": "u", "ऊ": "u", "ए": "e", "ओ": "o", "ं": "n", "ँ": "n" };
const roughRoman = (w) => [...w].map((c) => DV[c] ?? DM[c] ?? "").join("");
const DEV_SUFFIX = /(च्या|चं|चे|ची|चा|ला|ना|ने|ने|की|का)$/;
export const NAMES = [["Kamla", "कमला"], ["Sheela", "शीला"], ["Nirmala", "निर्मला"]];

/** (b) The gold name swapped to `to` ([Roman, Devanagari]); null when the name is not found. */
export function swapName(said, name, to) {
  if (!name) return null;
  if (said.includes(name)) return said.split(name).join(to[0]);
  // Devanagari: a word (or a word with a Marathi/Hindi ending) that sounds like the gold name
  let found = false;
  const out = said.replace(/[ऀ-ॿ]+/g, (w) => {
    if (sound(roughRoman(w)) === sound(name)) { found = true; return to[1]; }
    const m = w.match(DEV_SUFFIX);
    if (m && w.length > m[0].length + 1 && sound(roughRoman(w.slice(0, -m[0].length))) === sound(name)) { found = true; return to[1] + m[0]; }
    return w;
  });
  return found ? out : null;
}

/** (c) "na" and "matlab" at the first clause boundary after a copula ("hai na, matlab ..."), else "matlab" at the first boundary. */
const COPULA = /(?:^|\s)(hai|hain|है|हैं|aahe|ahe|आहे|tha|thi|था|थी|raha|rahi|रहा|रही)\s*$/i;
export function filler(said) {
  const re = /(?<!\d)[,.।?!](?!\d)/g;
  let m, first = null;
  while ((m = re.exec(said))) {
    if (m.index + 1 >= said.trimEnd().length) break; // the last mark ends the sentence
    if (first == null) first = m.index;
    if (COPULA.test(said.slice(0, m.index))) return `${said.slice(0, m.index)} na${said[m.index]} matlab${said.slice(m.index + 1)}`;
  }
  if (first != null) return `${said.slice(0, first + 1)} matlab${said.slice(first + 1)}`;
  return null;
}

/** Every variant of every item in a set: [{ id, kind, base, got, text }] for the ones that change. */
export function changes(set) {
  const out = [];
  let n = 0, named = 0, filled = 0;
  for (const it of readSet(set)) {
    const type = it.record?.type || it.type;
    if (!type || !it.said) continue;
    n++;
    const base = decision(it.said, type);
    const check = (kind, text) => { const got = decision(text, type); if (got !== base) out.push({ id: it.id, kind, base, got, text }); };
    check("strip", strip(it.said));
    const swaps = NAMES.map((to) => swapName(it.said, it.record?.name, to)).filter(Boolean);
    if (swaps.length) named++;
    swaps.forEach((s, q) => check("name:" + NAMES[q][0], s));
    const f = filler(it.said);
    if (f) { filled++; check("filler", f); }
  }
  return { set, items: n, named, filled, changes: out };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const list = process.argv.includes("--list");
  const tot = { items: 0, named: 0, filled: 0, strip: 0, name: 0, filler: 0 };
  console.log("set            items  strip changed   name changed (items named)   filler changed (items)");
  for (const set of SETS) {
    const r = changes(set);
    const c = (k) => new Set(r.changes.filter((x) => x.kind.startsWith(k)).map((x) => x.id)).size;
    const s = c("strip"), nm = c("name"), fl = c("filler");
    tot.items += r.items; tot.named += r.named; tot.filled += r.filled; tot.strip += s; tot.name += nm; tot.filler += fl;
    const pc = (a, b) => (b ? ((100 * a) / b).toFixed(1) : "0.0") + "%";
    console.log(`${(set + (SEALED.has(set) ? " (sealed)" : "")).padEnd(14)} ${String(r.items).padStart(5)}  ${String(s).padStart(4)} ${pc(s, r.items).padStart(6)}   ${String(nm).padStart(4)} ${pc(nm, r.named).padStart(6)} (${r.named})              ${String(fl).padStart(4)} ${pc(fl, r.filled).padStart(6)} (${r.filled})`);
    // heldout2 is sealed: its counts are published, its sentences are not printed (never tune on them)
    if (list && (!SEALED.has(set) || process.argv.includes("--list-sealed"))) for (const x of r.changes) console.log(`   ${x.id} ${x.kind}: ${x.base} -> ${x.got}\n      ${x.text}`);
  }
  const pc = (a, b) => (b ? ((100 * a) / b).toFixed(1) : "0.0") + "%";
  console.log(`${"all".padEnd(14)} ${String(tot.items).padStart(5)}  ${String(tot.strip).padStart(4)} ${pc(tot.strip, tot.items).padStart(6)}   ${String(tot.name).padStart(4)} ${pc(tot.name, tot.named).padStart(6)} (${tot.named})              ${String(tot.filler).padStart(4)} ${pc(tot.filler, tot.filled).padStart(6)} (${tot.filled})`);
}
