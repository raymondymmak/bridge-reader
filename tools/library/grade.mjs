// Reading-level report for a story (plan §6 V6 bands), using the shared
// metrics module so the validator can never drift from the reader.
// CLI: npm run library:grade -- [--story <slug> | --all]
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse, txt } from "../../site/js/data/markup.js";
import { fk, gradeLabel, bandForGrade } from "../../site/js/data/metrics.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

// parse() loops forever on unbalanced markup (closer indexOf → -1), so
// grade computation must use the same balance pre-scan as the validator.
export function markupBalanced(s) {
  if (typeof s !== "string") return false;
  const pairs = { "[[": "]]", "<<": ">>", "{{": "}}", "((": "))" };
  const stack = [];
  let i = 0;
  while (i < s.length) {
    const two = s.slice(i, i + 2);
    if (two === "^^") { stack.push("^^"); i += 2; continue; }
    if (pairs[two]) { stack.push(two); i += 2; continue; }
    if (two === "]]" || two === ">>" || two === "}}" || two === "))") {
      const open = Object.keys(pairs).find((k) => pairs[k] === two);
      while (stack.length && stack[stack.length - 1] === "^^") stack.pop();
      if (!stack.length || stack[stack.length - 1] !== open) return false;
      stack.pop(); i += 2; continue;
    }
    i++;
  }
  const dnLeft = stack.filter((t) => t === "^^").length;
  const otherLeft = stack.filter((t) => t !== "^^").length;
  return otherLeft === 0 && dnLeft % 2 === 0;
}

const safeTxt = (s, L) => (markupBalanced(s) ? txt(parse(s), L) : "");

export function storyGrades(story) {
  const body = (L) => (story.paras || []).filter((p) => p.x).map((p) => safeTxt(p.x, L)).join("\n");
  const gists = (story.paras || []).filter((p) => p.gs).map((p) => safeTxt(p.gs, "o")).join("\n");
  const o = fk(body("o")), p = fk(body("p")), gInline = fk(body("g")), gPara = gists ? fk(gists) : gInline;
  return { o, p, gInline, gPara, band: bandForGrade(o.grade) };
}

export function loadStoryJson(dir) {
  const file = join(dir, "story.json");
  return JSON.parse(readFileSync(file, "utf8"));
}

export function listStoryDirs(base = join(root, "content/stories")) {
  if (!existsSync(base)) return [];
  return readdirSync(base, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(base, d.name, "story.json")))
    .map((d) => join(base, d.name));
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const args = process.argv.slice(2);
  const slugIdx = args.indexOf("--story");
  const dirs = slugIdx >= 0 ? [join(root, "content/stories", args[slugIdx + 1])] : listStoryDirs();
  for (const dir of dirs) {
    let story;
    try { story = loadStoryJson(dir); } catch (e) { console.log(`${dir}: cannot read story.json (${e.message})`); continue; }
    const r = storyGrades(story);
    console.log(`${story.id} [band ${story.band}] original ${r.o.grade.toFixed(1)} (${gradeLabel(r.o.grade)}, ${r.o.words} words) · plain ${r.p.grade.toFixed(1)} · gist(inline) ${r.gInline.grade.toFixed(1)} · gist(para.gs) ${r.gPara.grade.toFixed(1)} · computed band ${r.band}`);
  }
}
