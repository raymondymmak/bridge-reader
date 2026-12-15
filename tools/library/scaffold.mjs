// Scaffold a new story directory: stub story.json + source.txt + provenance.md.
// CLI: npm run library:scaffold -- <slug>
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(here, "..", "..");

export function scaffoldStory(slug, { root = ROOT, force = false } = {}) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug || "")) throw new Error(`invalid slug "${slug}" (need [a-z0-9-])`);
  const dir = join(root, "content/stories", slug);
  if (existsSync(join(dir, "story.json")) && !force) throw new Error(`story dir already exists: ${dir} (use --force to overwrite)`);
  mkdirSync(dir, { recursive: true });
  const card = (word) => ({ word, pos: "noun", rar: "common", def: `TODO: define ${word}`, zh: "TODO", ex: `TODO: example sentence with ${word}`, parts: "TODO", ladder: ["TODO", "TODO", "TODO", word] });
  const para = () => ({ x: "TODO: paragraph markup [[original|plain|gist|card]]", gs: "TODO: gist retelling", zh: "TODO" });
  const story = {
    schema: "bridge-reader.story/1",
    id: slug,
    band: "B",
    text: { genre: "TODO", short: "TODO", gcol: "--l2", src: "TODO", title: "TODO title", titleZh: "TODO", by: "TODO", note: "TODO" },
    paras: [para(), para(), para(), para(), para(), para()],
    cards: { todo: card("todo"), w1: card("w1"), w2: card("w2"), w3: card("w3"), w4: card("w4"), w5: card("w5") },
    bg: { todo: { h: "TODO?", p: "TODO", q: "TODO explained for kids" } },
    secs: [{ id: "s1", t: "TODO", paras: [0, 1, 2], look: "TODO?", logic: { q: "TODO?", o: ["TODO", "TODO"], a: 0, why: "TODO" }, keys: [["TODO", "todo"]], model: "TODO model summary." },
           { id: "s2", t: "TODO", paras: [3, 4, 5], look: "TODO?", logic: { q: "TODO?", o: ["TODO", "TODO"], a: 0, why: "TODO" }, keys: [["TODO", "todo"]], model: "TODO model summary." }],
    struct: {}, role: {}, gsent: {}, xray: {}, views: {},
    source: { url: "https://TODO", publisher: "TODO", edition: "TODO", authorDeathYear: 1900, published: 1900, excerptNote: "TODO" },
    license: { status: "public-domain-us", basis: "TODO: published YEAR, before the 1929 US line", attribution: "TODO", shareAlike: false, reviewedBy: "SCO-xxxx", reviewedAt: "2026-12-16" },
  };
  writeFileSync(join(dir, "story.json"), `${JSON.stringify(story, null, 2)}\n`);
  if (!existsSync(join(dir, "source.txt"))) writeFileSync(join(dir, "source.txt"), "TODO: exact excerpt from the licensed edition, byte-for-byte.\n");
  if (!existsSync(join(dir, "provenance.md"))) writeFileSync(join(dir, "provenance.md"), `# Provenance — ${slug}\n\n- Title:\n- Author:\n- Author death year:\n- Edition / publisher / year:\n- URL:\n- PD basis:\n- What was excerpted:\n`);
  return dir;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const args = process.argv.slice(2).filter((a) => a !== "--force");
  const slug = args[0];
  if (!slug) { console.error("usage: npm run library:scaffold -- <slug>"); process.exit(2); }
  try {
    const dir = scaffoldStory(slug, { force: process.argv.includes("--force") });
    console.log(`scaffolded ${dir}`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
