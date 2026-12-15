// Parity proof (plan §8 / brief step 5): the JSON-loaded copy of `help`
// (tools/library/fixtures/help-parity/story.json, temporary id) must render
// identical text at layers o/p/g and expose the same card ids as the inline
// TEXTS.help. The inline copy is never deleted or modified; this script
// only reads it. Exit 0 = identical, 1 = diff (printed).
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse, txt, cardsOf } from "../../site/js/data/markup.js";
import { applyStory } from "../../site/js/data/library.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem() {}, removeItem() {}, clear() {} };

const content = await import(pathToFileURL(join(root, "site/js/data/content.js")).href);
const story = JSON.parse(readFileSync(join(root, "tools/library/fixtures/help-parity/story.json"), "utf8"));

// Fresh bags seeded from the real globals (shallow copies of the maps).
const bag = {
  TEXTS: { ...content.TEXTS }, CARDS: { ...content.CARDS }, BG: { ...content.BG },
  SEC: { ...content.SEC }, ROLE: { ...content.ROLE }, STRUCT: { ...content.STRUCT },
  GSENT: {}, XRAY: { ...content.XRAY }, VIEWS: { ...content.VIEWS },
  TITLE_ZH: { ...content.TITLE_ZH }, GIST: content.GIST, DEEP: content.DEEP,
};
const ids = applyStory(story, bag);
const loaded = bag.TEXTS["help-parity"];
const inline = content.TEXTS.help;

function layerText(paras, L) {
  return paras.filter((p) => p.x).map((p) => txt(parse(p.x), L)).join("\n");
}
function cardSet(paras, extra) {
  const out = new Set();
  for (const p of paras) if (p.x) for (const c of cardsOf(parse(p.x))) out.add(c);
  if (extra) for (const p of paras) if (p.gs) for (const c of cardsOf(parse(p.gs))) out.add(c);
  return [...out].sort();
}

let failures = 0;
for (const L of ["o", "p", "g"]) {
  const a = layerText(inline.paras, L), b = layerText(loaded.paras, L);
  if (a === b) console.log(`layer ${L}: identical (${a.length} chars)`);
  else {
    failures++;
    console.log(`layer ${L}: DIFF inline=${a.length} chars loaded=${b.length} chars`);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i] !== b[i]) { console.log(`  first diff at ${i}: inline …${JSON.stringify(a.slice(Math.max(0, i - 40), i + 60))} vs loaded …${JSON.stringify(b.slice(Math.max(0, i - 40), i + 60))}`); break; }
    }
  }
}
const aCards = cardSet(inline.paras, true), bCards = cardSet(loaded.paras, true);
if (JSON.stringify(aCards) === JSON.stringify(bCards)) console.log(`card ids: identical (${aCards.join(", ")})`);
else { failures++; console.log(`card ids DIFF inline=[${aCards}] loaded=[${bCards}]`); }
const aTitle = txt(parse(inline.title), "o"), bTitle = txt(parse(loaded.title), "o");
if (aTitle === bTitle) console.log("title (o): identical");
else { failures++; console.log(`title DIFF inline=${JSON.stringify(aTitle)} loaded=${JSON.stringify(bTitle)}`); }
console.log(`applied ids: ${ids.join(", ")}`);
console.log(failures ? `PARITY FAIL (${failures} diffs)` : "PARITY OK");
process.exit(failures ? 1 : 0);
