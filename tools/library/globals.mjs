// Global catalogs the validator checks story references against (CARDS, BG,
// ROLES, XRAY ids, existing texts). app.js/content.js touch `document` and
// `localStorage` at module scope, so they cannot be imported in Node; this
// loader extracts the literal maps from source with a vm sandbox instead.
// A failed extraction degrades to {} plus a warning — never a crash.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";

function extractLiteral(file, names) {
  const out = {};
  if (!existsSync(file)) return out;
  let src = "";
  try { src = readFileSync(file, "utf8"); } catch { return out; }
  const sandbox = { console, Object, JSON, Array, Math, encodeURIComponent, decodeURIComponent };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  // Keep only top-level const/let/var declarations and Object.assign calls.
  const stmts = [];
  let depth = 0, start = -1, inStr = null, esc = false;
  const lineStart = (idx) => idx === 0 || src[idx - 1] === "\n";
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (esc) { esc = false; continue; }
      if (ch === "\\") { esc = true; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") { inStr = ch; continue; }
    if (ch === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (ch === "/" && src[i + 1] === "*") { i += 2; while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++; i++; continue; }
    if (depth === 0 && lineStart(i) && (src.startsWith("const ", i) || src.startsWith("let ", i) || src.startsWith("var ", i) || src.startsWith("Object.assign(", i))) {
      if (start < 0) start = i;
    }
    if (ch === "{" || ch === "(" || ch === "[") depth++;
    else if (ch === "}" || ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    if (depth === 0 && start >= 0 && ch === ";") { stmts.push(src.slice(start, i + 1)); start = -1; }
    else if (depth === 0 && start >= 0 && ch === "\n") {
      const chunk = src.slice(start, i);
      if (/;\s*$/.test(chunk) || chunk.trimEnd().endsWith("}")) { stmts.push(chunk); start = -1; }
    }
  }
  if (start >= 0) stmts.push(src.slice(start));
  const keep = stmts.filter((s) => names.some((n) => new RegExp(`\\b${n}\\b`).test(s)));
  // Multi-line const declarations may have been split per line; run each
  // statement and harvest whatever landed in the sandbox.
  for (const s of keep) { try { vm.runInContext(s, sandbox, { timeout: 2000 }); } catch { /* partial */ } }
  for (const n of names) {
    if (sandbox[n] && typeof sandbox[n] === "object") out[n] = sandbox[n];
  }
  // Assignment-style texts (TEXTS["idp"] = ...) in app.js.
  if (names.includes("TEXTS")) {
    try {
      const appSrc = readFileSync(join(process.cwd(), "site/js/app.js"), "utf8");
      const re = /TEXTS\[["']([\w-]+)["']\]\s*=\s*\{/g;
      let m; out.TEXTS = out.TEXTS || {};
      while ((m = re.exec(appSrc))) out.TEXTS[m[1]] = out.TEXTS[m[1]] || { id: m[1] };
    } catch { /* ignore */ }
  }
  return out;
}

let cache = null;
export function loadGlobals(root = process.cwd()) {
  if (cache) return cache;
  const file = join(root, "site/js/data/content.js");
  const app = join(root, "site/js/app.js");
  const fromContent = extractLiteral(file, ["CARDS", "BG", "ROLES", "XRAY", "TEXTS", "VIEWS"]);
  const fromApp = extractLiteral(app, ["CARDS", "BG", "ROLES", "XRAY", "TEXTS", "VIEWS"]);
  const merged = { CARDS: {}, BG: {}, XRAY: {}, TEXTS: {}, ROLES: {}, VIEWS: {} };
  for (const src of [fromContent, fromApp]) {
    for (const k of Object.keys(merged)) {
      if (src[k]) Object.assign(merged[k], src[k]);
    }
  }
  const warnings = [];
  if (!Object.keys(merged.CARDS).length) warnings.push({ code: "V1", path: "globals", message: "global CARDS catalog empty or unreadable; V3/V5 fall back to story-local cards", hint: "check site/js/data/content.js" });
  // (warnings computed after the fallback import below; see cache assignment)
  // The vm extractor sees content.js's literal maps but not app.js's
  // assignment-style texts (TEXTS["idp"] = ...) beyond a shallow stub, and
  // app.js cannot run in Node (document at module scope). TEXTS ids are
  // still harvested from a source scan so dp.link targets resolve.
  try {
    const appSrc = readFileSync(join(root, "site/js/app.js"), "utf8");
    const re = /TEXTS\[["']([\w-]+)["']\]\s*=/g;
    let m; merged.TEXTS = merged.TEXTS || {};
    while ((m = re.exec(appSrc))) merged.TEXTS[m[1]] = merged.TEXTS[m[1]] || { id: m[1] };
  } catch { /* ignore */ }
  // Fallback: import the real content module with DOM stubs (it only needs
  // localStorage at module scope for MINE).
  if (!Object.keys(merged.CARDS).length) {
    try {
      globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };
      return import(pathToFileURL(file).href).then((m) => {
        const cards = m.CARDS || merged.CARDS;
        const w2 = Object.keys(cards).length ? [] : warnings;
        cache = { CARDS: cards, BG: m.BG || merged.BG, XRAY: m.XRAY || merged.XRAY, TEXTS: m.TEXTS || merged.TEXTS, ROLES: m.ROLES || merged.ROLES, VIEWS: m.VIEWS || merged.VIEWS, warnings: w2 };
        return cache;
      }).catch(() => { cache = { ...merged, warnings }; return cache; });
    } catch { /* fall through */ }
  }
  cache = { ...merged, warnings: Object.keys(merged.CARDS).length ? [] : warnings };
  return cache;
}

export async function loadGlobalsAsync(root = process.cwd()) {
  const r = loadGlobals(root);
  if (r && typeof r.then === "function") return r;
  return r;
}
