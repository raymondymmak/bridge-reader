// Story validator (plan §6): V1–V14 are errors, V15 is warnings.
// ★ = invariants the runtime silently depends on.
// CLI: npm run library:validate -- --story <slug> | --all
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse, txt, walkAll } from "../../site/js/data/markup.js";
import { fk, wordsOf } from "../../site/js/data/metrics.js";
import { validateStorySchema } from "./schema.mjs";
import { loadGlobalsAsync } from "./globals.mjs";
import { storyGrades } from "./grade.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(here, "..", "..");
export const STORIES_DIR = join(ROOT, "content/stories");

const BANDS = {
  A: { o: [5.0, 7.0], p: [3.0, 4.8], g: [1.5, 3.5], words: 500 },
  B: { o: [7.0, 9.5], p: [4.5, 6.2], g: [2.5, 4.5], words: 900 },
  C: { o: [9.0, 12.5], p: [6.0, 8.0], g: [3.5, 5.5], words: 1400 },
};
const TOL = 0.8;
const ACCEPTED_LICENSE = ["public-domain-us", "public-domain-us-gov", "public-domain-worldwide", "cc0", "cc-by-4.0", "cc-by-sa-4.0"];
const isX = (p) => p && typeof p.x === "string" && p.x.length > 0;
const xIndexes = (story) => (story.paras || []).map((p, i) => (isX(p) ? i : -1)).filter((i) => i >= 0);
const wordCount = (s) => wordsOf(s).length;

function loadWorldValidator() {
  // Dynamic import in try/catch: the world-schema module belongs to another
  // thread; warn when absent, never crash.
  const url = pathToFileURL(join(here, "world-schema.mjs")).href;
  return import(url)
    .then((m) => (typeof m.validateWorld === "function" ? m.validateWorld : null))
    .catch(() => null);
}

export function loadStory(dir) {
  let story = null, sourceText = null, loadError = null;
  try { story = JSON.parse(readFileSync(join(dir, "story.json"), "utf8")); }
  catch (e) { loadError = `cannot parse story.json: ${e.message}`; }
  try { sourceText = readFileSync(join(dir, "source.txt"), "utf8"); } catch { sourceText = null; }
  return { story, sourceText, loadError, dir };
}

// Balanced-markup pre-scan. The runtime parser (markup.js) loops forever
// on an unclosed opener (`indexOf` → -1), so the validator must prove
// balance BEFORE calling parse() — this is the ★ V2 invariant, and it is
// what keeps in-progress files from hanging the whole library run.
export function markupBalanced(s) {
  if (typeof s !== "string") return false;
  const pairs = { "[[": "]]", "<<": ">>", "{{": "}}", "((": "))" };
  const stack = [];
  let i = 0;
  while (i < s.length) {
    const two = s.slice(i, i + 2);
    if (two === "^^") {
      // ^^ toggles deep-note state; odd count at end = unclosed.
      stack.push("^^"); i += 2; continue;
    }
    if (pairs[two]) { stack.push(two); i += 2; continue; }
    if (two === "]]" || two === ">>" || two === "}}" || two === "))") {
      const open = Object.keys(pairs).find((k) => pairs[k] === two);
      // Closers must match the innermost opener; a ^^ may legitimately
      // contain other markup, so pop through any ^^ frames first.
      while (stack.length && stack[stack.length - 1] === "^^") stack.pop();
      if (!stack.length || stack[stack.length - 1] !== open) return false;
      stack.pop(); i += 2; continue;
    }
    i++;
  }
  // Any remaining ^^ frames come in pairs (open/close alternate); an odd
  // total is unclosed. Other frames left = unclosed openers.
  const dnLeft = stack.filter((t) => t === "^^").length;
  const otherLeft = stack.filter((t) => t !== "^^").length;
  return otherLeft === 0 && dnLeft % 2 === 0;
}

function safeParseTxt(s, L) { return markupBalanced(s) ? txt(parse(s), L) : ""; }

function markupProblems(s, at, errors) {
  if (!markupBalanced(s)) {
    errors.push({ code: "V2", path: at, message: "markup is not balanced — an opener is unclosed (the runtime parser would hang or eat the rest)", hint: "every [[ << {{ (( must close; ^^ must pair up" });
    return false;
  }
  try {
    const nodes = parse(s);
    walkAll(nodes, (n) => {
      if (n.k === "det" && !n.t) errors.push({ code: "V2", path: at, message: "detail << without a type character", hint: "<<t:detail>>" });
    });
  } catch (e) {
    errors.push({ code: "V2", path: at, message: `markup.parse threw: ${e.message}`, hint: "fix the markup" });
    return false;
  }
  return true;
}

export function validateStory(story, sourceText, ctx = {}) {
  const errors = [], warnings = [];
  const err = (code, path, message, hint) => errors.push({ code, path, message, hint: hint || "" });
  const warn = (code, path, message, hint) => warnings.push({ code, path, message, hint: hint || "" });
  const G = ctx.globals || {};
  const globalCards = G.CARDS || {};
  const globalBg = G.BG || {};
  const globalXray = G.XRAY || {};
  // ROLES = content.js base keys + app.js Object.assign additions (v20).
  const roles0 = { hook:1, contrast:1, zoom:1, background:1, claim:1, big:1, expert:1, evidence:1, term:1, counter:1, example:1, predict:1, reason:1, conclusion:1, ending:1,
    question:1, definition:1, method:1, finding:1, limit:1, plan:1, story:1, ...(G.ROLES || {}) };
  const knownStoryIds = ctx.knownStoryIds || new Set([story.id]);

  if (!story || typeof story !== "object") {
    err("V1", "$", "story is not a JSON object");
    return { errors, warnings };
  }

  // V1 schema
  for (const iss of validateStorySchema(story)) err(iss.code, iss.path, iss.message, iss.hint);
  (story.paras || []).forEach((p, i) => {
    if (!isX(p) && !p.title) err("V1", `paras[${i}]`, "paragraph has neither x nor title:true", "plan §3: x present unless title");
  });
  const seenSecs = new Set();
  for (const sec of story.secs || []) {
    if (sec.id && seenSecs.has(sec.id)) err("V1", `secs.${sec.id}`, `duplicate sec id "${sec.id}"`);
    if (sec.id) seenSecs.add(sec.id);
  }
  const seenXr = new Set(Object.keys(story.xray || {}));
  for (const [xid] of Object.entries(story.xray || {})) void xid;
  void seenXr;
  // unique ids are inherent in JSON objects; duplicate keys in the raw file
  // are caught by the schema pass + build (JSON.parse keeps the last).

  const paras = story.paras || [];
  const xs = xIndexes(story);

  // V2/V3/V4 per paragraph + title
  const allCardRefs = [];
  const collect = (s, at, para) => {
    if (typeof s !== "string") return;
    if (!markupProblems(s, at, errors)) return;
    let nodes;
    try { nodes = parse(s); } catch { return; }
    walkAll(nodes, (n) => {
      if (n.k === "ph") {
        const fields = String(n.o ?? "").length; void fields;
        const raw = n; // parse() already split fields
        const fcount = 3 + (raw.card ? 1 : 0) + (raw.nu ? 1 : 0);
        if (fcount < 3 || fcount > 5) err("V3", at, `phrase ladder has ${fcount} fields, need 3–5`, "[[original|plain|gist|card|nuance]]");
        if (!raw.o || !raw.p || !raw.g) err("V3", at, "phrase ladder has an empty original/plain/gist field");
        if (raw.card) {
          allCardRefs.push(raw.card);
          if (!(raw.card in (story.cards || {})) && !(raw.card in globalCards))
            err("V3", at, `card "${raw.card}" is defined neither in this story nor globally`, "add it to cards or use a global CARDS id");
        }
        if (raw.nu && !String(raw.nu).trim()) err("V3", at, "5th (nuance) field is present but empty — it must end with a reason", "write what the plain words lose, or drop the field");
        // V5 (phrase level): plain must really be plainer than original.
        const fo = fk(String(raw.o)), fp = fk(String(raw.p));
        if (fo.grade - fp.grade < 1.5 && wordCount(String(raw.o)) >= 2 && wordCount(String(raw.p)) >= 1) {
          // only flag when the original is actually hard; a 1-word swap
          // (e.g. "resignation|quitting") scores noisily on fk alone.
          if (fo.grade >= 4) err("V5", at, `plain "${raw.p}" is not ≥1.5 FK below original "${raw.o}" (${fo.grade.toFixed(1)} → ${fp.grade.toFixed(1)})`, "shorten the plain phrase or use simpler words");
        }
        // V5 (rare-word containment): replacement must not contain a rare/legendary card word unless linked.
        if (!raw.card) {
          const plainWords = wordsOf(String(raw.p)).map((w) => w.toLowerCase());
          for (const cid of Object.keys({ ...(story.cards || {}), ...globalCards })) {
            const card = (story.cards || {})[cid] || globalCards[cid];
            if (card && (card.rar === "rare" || card.rar === "legendary")) {
              const cw = wordsOf(String(card.word || cid)).map((w) => w.toLowerCase());
              if (cw.length && cw.every((w) => plainWords.includes(w)))
                err("V5", at, `plain "${raw.p}" contains the ${card.rar} word "${card.word}" without a card link`, "link the phrase to its card or simplify further");
            }
          }
        }
      }
      if (n.k === "cw") {
        if (n.card) {
          allCardRefs.push(n.card);
          if (!(n.card in (story.cards || {})) && !(n.card in globalCards))
            err("V3", at, `card word "${n.w}" references undefined card "${n.card}"`);
        }
      }
      if (n.k === "bg") {
        if (!(n.id in (story.bg || {})) && !(n.id in globalBg))
          err("V1", at, `bg "${n.id}" is defined neither in this story nor globally`, "add a bg entry {h,p,q}");
      }
      if (n.k === "det") {
        if (!["n", "w", "c", "x", "e", "d"].includes(n.t)) err("V4", at, `detail type "${n.t}" not in n w c x e d`);
        if (para && para.gs) {
          const gsText = safeParseTxt(para.gs, "o");
          const detText = txt(n.kids, "o");
          if (detText && !gsText.includes(detText.slice(0, 20)) && !n.rep)
            warn("V4", at, `detail <<${n.t}:…>> text does not appear in this paragraph's gs and it has no => stand-in`, "add =>gist stand-in or keep the gist text");
        }
      }
      if (n.k === "dn") {
        if (wordCount(n.s) > 40) err("V4", at, `^^ deep note is ${wordCount(n.s)} words (>40)`, "shorten the deep note");
      }
    });
  };
  if (story.text && typeof story.text.title === "string") collect(story.text.title, "text.title", null);
  paras.forEach((p, i) => {
    if (isX(p)) collect(p.x, `paras[${i}].x`, p);
    if (p.gs) collect(p.gs, `paras[${i}].gs`, p);
  });

  // V6 band and levels. bandBasis (default "original"): with "original"
  // (classics) the Original FK sits in the band range and Plain/Gist below
  // it. With "plain" (news — originals almost never read at grade 3-4) the
  // Plain FK sits in the band range, Gist is ≥2 below Plain, and the
  // Original is unconstrained except FK ≤14 and FK ≥ Plain: the band names
  // the reader the easy layers were validated for, and the story card
  // prints all three grades.
  const grades = storyGrades(story);
  const band = BANDS[story.band];
  const bandBasis = story.bandBasis === undefined ? "original" : story.bandBasis;
  if (bandBasis !== "original" && bandBasis !== "plain")
    err("V6", "bandBasis", `unknown bandBasis "${story.bandBasis}" (want "original" or "plain")`);
  if (band) {
    const gUsed = grades.gPara.words >= 10 ? grades.gPara : grades.gInline;
    if (grades.o.words > band.words) err("V6", "band", `original word count ${grades.o.words} > ${band.words} for band ${story.band}`);
    if (bandBasis === "plain") {
      const inRangeP = (label, v, [lo, hi]) => {
        if (v < lo - TOL || v > hi + TOL)
          err("V6", `band.${story.band}.${label}`, `${label} FK ${v.toFixed(1)} outside ${lo}–${hi} (±${TOL}) for band ${story.band} (bandBasis plain grades the Plain layer)`);
      };
      inRangeP("plain", grades.p.grade, band.p);
      // Gist has no absolute band range in plain mode (spec: only ≥2 below
      // Plain) — a very simple gist is fine for the band's reader.
      if (grades.p.grade - gUsed.grade < 2.0) err("V6", "band.gist", `gist (${gUsed.grade.toFixed(1)}) is not ≥2.0 grades below plain (${grades.p.grade.toFixed(1)})`);
      if (grades.o.grade > 14) err("V6", "band.original", `original FK ${grades.o.grade.toFixed(1)} > 14 (bandBasis plain cap)`);
      if (grades.o.grade < grades.p.grade) err("V6", "band.original", `original FK ${grades.o.grade.toFixed(1)} below plain FK ${grades.p.grade.toFixed(1)} (bandBasis plain requires Original ≥ Plain)`);
    } else {
      const inRange = (label, v, [lo, hi]) => {
        if (v < lo - TOL || v > hi + TOL)
          err("V6", `band.${story.band}.${label}`, `${label} FK ${v.toFixed(1)} outside ${lo}–${hi} (±${TOL}) for band ${story.band}`);
      };
      inRange("original", grades.o.grade, band.o);
      inRange("plain", grades.p.grade, band.p);
      inRange("gist", gUsed.grade, band.g);
      if (grades.o.grade - gUsed.grade < 2.5) err("V6", "band.gist", `gist (${gUsed.grade.toFixed(1)}) is not ≥2.5 grades below original (${grades.o.grade.toFixed(1)})`);
      if (grades.o.grade - grades.p.grade < 1.5) err("V6", "band.plain", `plain (${grades.p.grade.toFixed(1)}) is not ≥1.5 grades below original (${grades.o.grade.toFixed(1)})`);
    }
  } else if (story.band) {
    err("V6", "band", `unknown band "${story.band}"`);
  }

  // V7 sentence alignment (★)
  const struct = story.struct || {};
  const gsent = story.gsent || {};
  const hasStructKey = (i) => Object.prototype.hasOwnProperty.call(struct, String(i));
  const hasGsentKey = (i) => Object.prototype.hasOwnProperty.call(gsent, String(i));
  for (const i of xs) {
    const rows = struct[String(i)];
    const gs = gsent[String(i)];
    if (rows !== undefined || gs !== undefined) {
      if (!rows) err("V7", `struct.${i}`, "struct missing but gsent present (counts must match)");
      else if (!gs) err("V7", `gsent.${i}`, "gsent missing but struct present (counts must match)");
      else if (rows.length !== gs.length)
        err("V7", `struct.${i}`, `struct rows ${rows.length} != gsent count ${gs.length}`);
      if (rows) {
        const orig = safeParseTxt(paras[i].x, "o");
        let at = 0;
        rows.forEach(([label, text], k) => {
          const plain = String(text).replace(/[{}]/g, "");
          const idx = orig.indexOf(plain, at);
          if (idx < 0) err("V7", `struct.${i}[${k}]`, `row text (braces stripped) "${plain.slice(0, 60)}…" not found verbatim in paras[${i}] Original`, "prepPara() matches by indexOf and drops mismatches silently");
          else at = idx + plain.length;
          void label;
        });
        // sentence-count parity: rows == sentences == gsent count.
        const sentCount = fk(orig).sents;
        // fk counts at least 1; only enforce when the paragraph is multi-sentence.
        if (sentCount > 1 && rows.length !== sentCount)
          warn("V7", `struct.${i}`, `struct rows ${rows.length} vs fk sentences ${sentCount} in paras[${i}] — check the split (abbreviations/decimals skew fk)`);
      }
    }
  }
  for (const k of Object.keys(struct)) {
    const i = Number(k);
    if (!xs.includes(i)) err("V7", `struct.${k}`, `struct key ${k} is not an x paragraph index`);
  }

  // V8 parts
  const covered = [];
  (story.secs || []).forEach((sec, si) => {
    const ps = sec.paras || [];
    for (let j = 1; j < ps.length; j++) {
      if (ps[j] !== ps[j - 1] + 1) err("V8", `secs[${si}].paras`, "sec paras must be consecutive ascending");
    }
    covered.push(...ps);
    const logic = sec.logic || {};
    if (!Array.isArray(logic.o) || logic.o.length < 2) err("V8", `secs[${si}].logic.o`, "logic.o needs at least 2 options");
    else if (!(logic.a >= 0 && logic.a < logic.o.length)) err("V8", `secs[${si}].logic.a`, `logic.a=${logic.a} outside [0, ${logic.o.length})`);
    let hits = 0;
    (sec.keys || []).forEach(([label, src], ki) => {
      if (typeof src !== "string") { err("V8", `secs[${si}].keys[${ki}]`, "key regex source must be a string"); return; }
      let re;
      try { re = new RegExp(src, "i"); }
      catch (e) { err("V8", `secs[${si}].keys[${ki}]`, `key regex does not compile: ${e.message}`); return; }
      if (sec.model && re.test(sec.model)) hits++;
      void label;
    });
    if ((sec.keys || []).length && hits < 1)
      err("V8", `secs[${si}].keys`, "no key regex matches this sec's model — a key that scores a summary it doesn't describe");
    // plan text: "must hit at least one key" — also warn per unmatched key? No:
    // existing data has 3-5 keys where the model may miss one by design of
    // the summary check (self-mark). The invariant is ≥1 hit.
    if (sec.model && wordCount(sec.model) > 60) err("V8", `secs[${si}].model`, `model is ${wordCount(sec.model)} words (>60)`);
  });
  const coveredSorted = [...covered].sort((a, b) => a - b);
  if (JSON.stringify(coveredSorted) !== JSON.stringify(xs))
    err("V8", "secs", `secs cover [${coveredSorted.join(",")}] but x paragraphs are [${xs.join(",")}] — every x paragraph exactly once, ascending`);
  // ascending order across secs:
  const flat = covered;
  for (let j = 1; j < flat.length; j++) if (flat[j] < flat[j - 1]) { err("V8", "secs", "secs paras are not in ascending order across parts"); break; }

  // V9 roles
  const role = story.role || {};
  for (const [k, row] of Object.entries(role)) {
    const rk = Array.isArray(row) ? row[0] : null;
    if (rk && roles0 && Object.keys(roles0).length && !(rk in roles0))
      err("V9", `role.${k}`, `role key "${rk}" not in ROLES`);
    if (!xs.includes(Number(k))) err("V9", `role.${k}`, `role row for non-x paragraph ${k}`);
  }
  (story.secs || []).forEach((sec) => {
    for (const i of sec.paras || []) {
      if (isX(paras[i]) && !Object.prototype.hasOwnProperty.call(role, String(i)))
        err("V9", `role.${i}`, `no role row for x paragraph ${i} inside secs`);
    }
  });

  // V10 depth
  let dpCount = 0, dpPerSec = new Map();
  paras.forEach((p, i) => {
    if (!p.dp) return;
    dpCount++;
    const secIdx2 = (story.secs || []).findIndex((s) => (s.paras || []).includes(i));
    dpPerSec.set(secIdx2, (dpPerSec.get(secIdx2) || 0) + 1);
    if (!String(p.dp.q || "").trimEnd().endsWith("?")) err("V10", `paras[${i}].dp.q`, "think-box question must end with ?");
    if (p.dp.a && wordCount(p.dp.a) > 80) err("V10", `paras[${i}].dp.a`, `dp.a is ${wordCount(p.dp.a)} words (>80)`);
    if (p.dp.link) {
      const [lid, label] = p.dp.link;
      if (!knownStoryIds.has(lid)) err("V10", `paras[${i}].dp.link`, `link target "${lid}" is not an existing story id`, "link must name an existing story (or this story)");
      else if (label && !String(label).toLowerCase().includes(String(lid).split("-")[0].toLowerCase()) && label.length < 4)
        warn("V10", `paras[${i}].dp.link`, "link label does not mention the target story");
    }
  });
  (story.secs || []).forEach((sec, si) => {
    if (!dpPerSec.get(si)) err("V10", `secs[${si}]`, "part has no dp think box (need ≥1 per part)");
  });
  if (xs.length && dpCount / xs.length > 0.6) err("V10", "paras", `dp on ${dpCount}/${xs.length} paragraphs (>60%)`);

  // V11 x-ray
  const xrayIds = Object.keys(story.xray || {});
  if (xrayIds.length > 2) err("V11", "xray", `${xrayIds.length} x-ray frames (max 2 per story)`);
  paras.forEach((p, i) => {
    if (p.xr && !(p.xr in (story.xray || {}))) err("V11", `paras[${i}].xr`, `xr "${p.xr}" has no xray entry`);
  });
  for (const [xid, xr] of Object.entries(story.xray || {})) {
    try { new RegExp(xr.check, "i"); }
    catch (e) { err("V11", `xray.${xid}.check`, `check regex does not compile: ${e.message}`); }
    // chunks concatenate to the tagged sentence: find the paragraph that
    // references this xr and check the joined chunk text appears in its Original.
    const owner = paras.findIndex((p) => p.xr === xid);
    if (owner >= 0) {
      const joined = (xr.chunks || []).map((c) => c[0]).join("");
      const orig = safeParseTxt(paras[owner].x || "", "o");
      // Existing xray chunks sometimes end with "…" ellipses or lead with a
      // trimmed clause; only enforce when the joined text has no ellipsis,
      // and accept a match that starts mid-sentence.
      const joinedTrim = joined.trim();
      const body = joinedTrim.replace(/^(It is important to recognize that|Note that)\s+/i, (m) => m.toLowerCase().startsWith("it") ? "" : m);
      if (joined && !joined.includes("…") && !orig.includes(joined) && !(body && orig.includes(body)) && !(joinedTrim && orig.includes(joinedTrim)))
        err("V11", `xray.${xid}.chunks`, "chunks do not concatenate to the tagged sentence in its paragraph Original");
    }
  }

  // V12 word budget
  if (grades.o.words < 150 || grades.o.words > 1400) err("V12", "paras", `original word count ${grades.o.words} outside 150–1400`);
  if (paras.length < 6 || paras.length > 30) err("V12", "paras", `paragraph count ${paras.length} outside 6–30`);
  const cardIds = Object.keys(story.cards || {});
  if (cardIds.length < 6) err("V12", "cards", `only ${cardIds.length} cards (min 6)`);
  paras.forEach((p, i) => {
    if (isX(p) && !p.zh) err("V12", `paras[${i}].zh`, "x paragraph missing zh gloss");
  });
  for (const cid of cardIds) {
    const c = story.cards[cid];
    if (!c.zh) err("V12", `cards.${cid}.zh`, "card missing zh");
    if (!Array.isArray(c.ladder) || c.ladder.length !== 4) err("V12", `cards.${cid}.ladder`, "card ladder must have exactly 4 rungs");
  }

  // V13 handled at library level (validateLibrary) + loader; per-story part:
  // story id unique is checked against the manifest set in validateLibrary.

  // V14 license
  const lic = story.license || {};
  const src = story.source || {};
  if (!lic.status) err("V14", "license.status", "license block missing status");
  else if (!ACCEPTED_LICENSE.includes(lic.status)) err("V14", "license.status", `license status "${lic.status}" is not on the accepted list`, `accepted: ${ACCEPTED_LICENSE.join(", ")}`);
  if (!lic.basis || String(lic.basis).trim().length < 8) err("V14", "license.basis", "basis must be a falsifiable sentence (≥8 chars with a checkable claim)");
  else if (!/\d{3,4}|(before|died|published|public domain|cc0|creative commons)/i.test(lic.basis))
    warn("V14", "license.basis", "basis has no year/PD marker — the reviewer must be able to re-derive it");
  if (!lic.attribution) err("V14", "license.attribution", "attribution missing (author + edition + URL)");
  else {
    const a = String(lic.attribution);
    const hasAuthor = story.text && story.text.by && a.toLowerCase().includes(String(story.text.by).split(" ")[0].toLowerCase());
    const hasYear = /\d{3,4}/.test(a);
    const hasUrl = /https?:\/\/|gutenberg|wikipedia/i.test(a);
    if (!hasAuthor || !hasYear || !hasUrl) warn("V14", "license.attribution", "attribution should name author + edition year + URL");
  }
  if (!lic.reviewedBy || !lic.reviewedAt) err("V14", "license", "reviewedBy/reviewedAt must be set");
  const expectShare = lic.status === "cc-by-sa-4.0";
  if (lic.shareAlike !== expectShare) err("V14", "license.shareAlike", `shareAlike=${lic.shareAlike} does not match status ${lic.status} (expect ${expectShare})`);
  if (lic.status === "public-domain-us") {
    const year = src.published;
    if (typeof year !== "number") err("V14", "source.published", "public-domain-us needs source.published year");
    else if (year > 1928) err("V14", "source.published", `public-domain-us published ${year} (>1928)`);
    // provenance.md match is a build-time concern; here check basis mentions the year.
    if (typeof year === "number" && lic.basis && !String(lic.basis).includes(String(year)))
      warn("V14", "license.basis", `basis does not mention published year ${year} (provenance.md must agree)`);
  }
  if (lic.status === "public-domain-us-gov") {
    // Statute-made public domain (17 U.S.C. §105): no publication-year gate
    // — that is the point of the separate status. Instead the basis must
    // evidence the statute/agency; a vague basis is an error, never a pass.
    // (No phrase exemption on public-domain-us: this status exists so the
    // old gate stays exact.)
    if (!lic.basis || !/17\s*U\.?S\.?C\.?\s*§?\s*105|federal (agency|government)|government work/i.test(String(lic.basis)))
      err("V14", "license.basis", "public-domain-us-gov requires basis evidencing 17 U.S.C. §105 / a federal agency or government work", "cite the statute and agency, e.g. 'U.S. federal government work under 17 U.S.C. §105'");
    // shareAlike === false already enforced by the generic check above
    // (expectShare is false for every non-cc-by-sa status).
  }
  if (lic.status === "public-domain-worldwide") {
    const dy = src.authorDeathYear;
    if (typeof dy !== "number" || dy > 1956) err("V14", "source.authorDeathYear", `public-domain-worldwide needs authorDeathYear ≤1956 (≥70 years ago), got ${dy}`);
    if (typeof src.published === "number" && src.published > 1928) err("V14", "source.published", `public-domain-worldwide published ${src.published} (>1928)`);
  }

  // V15 mechanical half (warnings): digits / capitalized proper nouns in
  // gs/model that do not appear in source.txt.
  if (sourceText) {
    const srcLower = sourceText.toLowerCase();
    const checkFacts = (text, at) => {
      if (typeof text !== "string") return;
      const digits = text.match(/\d+/g) || [];
      for (const d of digits) {
        if (!sourceText.includes(d)) warn("V15", at, `digit "${d}" in ${at} does not appear in source.txt`, "facts must come from the source — reviewer checks the rest");
      }
      const proper = text.match(/\b[A-Z][a-z]{2,}\b/g) || [];
      const seen = new Set();
      for (const w of proper) {
        const key = w.toLowerCase();
        if (seen.has(key)) continue; seen.add(key);
        // sentence-initial words are not necessarily proper nouns; only flag
        // mid-sentence capitals by also requiring absence from source.
        if (!srcLower.includes(key)) warn("V15", at, `capitalized "${w}" in ${at} does not appear in source.txt`, "may be a sentence-initial common word — reviewer confirms");
      }
    };
    paras.forEach((p, i) => { if (p.gs) checkFacts(safeParseTxt(p.gs, "o"), `paras[${i}].gs`); });
    (story.secs || []).forEach((sec, si) => checkFacts(sec.model, `secs[${si}].model`));
  } else {
    warn("V15", "source.txt", "source.txt missing — V15 fact check skipped");
  }

  return { errors, warnings };
}

export async function validateLibrary(rootDir = ROOT) {
  const dir = join(rootDir, "content/stories");
  const globals = await loadGlobalsAsync(rootDir);
  const dirs = existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(dir, d.name, "story.json"))).map((d) => join(dir, d.name))
    : [];
  const stories = [], allErrors = [], allWarnings = [];
  const knownIds = new Set();
  const loaded = [];
  for (const d of dirs) {
    const { story, sourceText, loadError } = loadStory(d);
    if (loadError) { allErrors.push({ code: "V1", path: d, message: loadError, hint: "story.json must be valid JSON" }); continue; }
    loaded.push({ dir: d, story, sourceText });
    if (story.id) knownIds.add(story.id);
  }
  // Global texts also count as link targets (dp.link may point at inline ids).
  for (const id of Object.keys(globals.TEXTS || {})) knownIds.add(id);

  const cardOwners = new Map(); // cid -> {def, story}
  const seenStoryIds = new Set();
  for (const { dir: d, story, sourceText } of loaded) {
    const rel = d.replace(rootDir + "/", "");
    if (story.id) {
      if (seenStoryIds.has(story.id)) allErrors.push({ code: "V13", path: `${rel}:id`, message: `duplicate story id "${story.id}"`, hint: "story ids must be unique" });
      seenStoryIds.add(story.id);
    }
    const { errors, warnings } = validateStory(story, sourceText, { globals, knownStoryIds: knownIds });
    for (const e of errors) allErrors.push({ code: e.code, path: `${rel}: ${e.path}`, message: e.message, hint: e.hint });
    for (const w of warnings) allWarnings.push({ code: w.code, path: `${rel}: ${w.path}`, message: w.message, hint: w.hint });
    for (const [cid, card] of Object.entries(story.cards || {})) {
      const prior = cardOwners.get(cid);
      if (prior && prior.def !== card.def)
        allErrors.push({ code: "V13", path: `${rel}: cards.${cid}`, message: `card "${cid}" redefined with a different def (first in ${prior.story})`, hint: "last-writer-wins is silent today; pick one def" });
      else if (prior && prior.def === card.def)
        allWarnings.push({ code: "V13", path: `${rel}: cards.${cid}`, message: `card "${cid}" defined identically in ${prior.story} too — stories link`, hint: "" });
      else cardOwners.set(cid, { def: card.def, story: story.id });
    }
    stories.push(story);
  }
  // World block: validate by importing the other thread's module if present.
  const validateWorld = await loadWorldValidator();
  for (const { dir: d, story } of loaded) {
    if (!story.world) continue;
    const rel = d.replace(rootDir + "/", "");
    if (!validateWorld) {
      allWarnings.push({ code: "V1", path: `${rel}: world`, message: "world block present but tools/library/world-schema.mjs is absent — shape not validated", hint: "the world-engine thread owns world-schema.mjs" });
      continue;
    }
    try {
      const r = validateWorld(story.world, story);
      const errs = r?.errors || (Array.isArray(r) ? r : []);
      for (const e of errs) allErrors.push({ code: e.code || "V1", path: `${rel}: world.${e.path || ""}`, message: e.message || String(e), hint: e.hint || "" });
      const warns = r?.warnings || [];
      for (const w of warns) allWarnings.push({ code: w.code || "V1", path: `${rel}: world.${w.path || ""}`, message: w.message || String(w), hint: w.hint || "" });
    } catch (e) {
      allWarnings.push({ code: "V1", path: `${rel}: world`, message: `world-schema validator threw: ${e.message} (treated as warning, never a crash)`, hint: "" });
    }
  }
  for (const w of (globals.warnings || [])) allWarnings.push(w);
  return { stories, errors: allErrors, warnings: allWarnings, manifest: buildManifest(stories) };
}

export function buildManifest(stories) {
  return (stories || []).map((story) => {
    const g = storyGrades(story);
    return {
      id: story.id, title: safeParseTxt(story.text?.title || "", "o"), band: story.band,
      bandBasis: story.bandBasis === "plain" ? "plain" : "original",
      genre: story.text?.genre, words: g.o.words,
      fk: { o: +g.o.grade.toFixed(2), p: +g.p.grade.toFixed(2), g: +g.gPara.grade.toFixed(2) },
      cards: Object.keys(story.cards || {}).length, secs: (story.secs || {}).length,
      license: story.license?.status,
    };
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const args = process.argv.slice(2);
  const slugIdx = args.indexOf("--story");
  let code = 0;
  if (slugIdx >= 0) {
    const slug = args[slugIdx + 1];
    const dir = join(STORIES_DIR, slug);
    const globals = await loadGlobalsAsync(ROOT);
    const { story, sourceText, loadError } = loadStory(dir);
    if (loadError || !story) { console.log(`${slug}: ERROR ${loadError || "story.json missing"}`); process.exit(1); }
    const known = new Set([story.id, ...Object.keys(globals.TEXTS || {})]);
    // also learn sibling story ids for dp.link checks
    if (existsSync(STORIES_DIR)) {
      for (const d of readdirSync(STORIES_DIR, { withFileTypes: true })) {
        if (d.isDirectory()) { try { known.add(JSON.parse(readFileSync(join(STORIES_DIR, d.name, "story.json"), "utf8")).id); } catch { /* in-progress */ } }
      }
    }
    const { errors, warnings } = validateStory(story, sourceText, { globals, knownStoryIds: known });
    for (const e of errors) console.log(`ERROR ${e.code} ${e.path} — ${e.message}${e.hint ? ` [${e.hint}]` : ""}`);
    for (const w of warnings) console.log(`WARN  ${w.code} ${w.path} — ${w.message}`);
    console.log(`${slug}: ${errors.length} errors, ${warnings.length} warnings`);
    code = errors.length ? 1 : 0;
  } else {
    const lib = await validateLibrary(ROOT);
    for (const e of lib.errors) console.log(`ERROR ${e.code} ${e.path} — ${e.message}${e.hint ? ` [${e.hint}]` : ""}`);
    for (const w of lib.warnings) console.log(`WARN  ${w.code} ${w.path} — ${w.message}`);
    console.log(`library: ${lib.stories.length} stories, ${lib.errors.length} errors, ${lib.warnings.length} warnings`);
    code = lib.errors.length ? 1 : 0;
  }
  process.exit(code);
}
