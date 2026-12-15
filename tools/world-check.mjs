#!/usr/bin/env node
/**
 * Playwright smoke for the generic story-world engine harness (site/world-test.html).
 *
 * Serves the repo root on an ephemeral port, loads the harness, and proves the
 * engine end-to-end without app.js: validateWorld is clean on the fixture,
 * every place is visited, guide + critic dialogue runs, one authored critic
 * question and one generated critic question are answered, each part's reader
 * opens through host.openPart, progress persists in br4_worldgen:*, and there
 * are zero console errors. Screenshots land in renders/ (and, when present,
 * the Captain artifacts renders dir).
 *
 * Usage: node tools/world-check.mjs [--headed]
 * Exit code 0 = pass, 1 = failure (details on stdout as JSON-ish lines).
 */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { dirname, join, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const headed = process.argv.includes("--headed");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };

const server = createServer((req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    const path = join(ROOT, decodeURIComponent(url.pathname === "/" ? "/site/world-test.html" : url.pathname));
    if (!path.startsWith(ROOT) || !existsSync(path)) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "Content-Type": MIME[extname(path)] || "application/octet-stream" });
    res.end(readFileSync(path));
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const fails = [];
const check = (cond, label) => { console.log(`${cond ? "ok  " : "FAIL"} ${label}`); if (!cond) fails.push(label); };

async function advanceDlg(page, label) {
  for (let i = 0; i < 12; i++) {
    const next = page.locator("[data-wl-next]").first();
    if (!(await next.isVisible().catch(() => false))) return;
    await next.click();
    await page.waitForTimeout(120);
  }
  throw new Error(`dialogue did not finish: ${label}`);
}

const browser = await chromium.launch({ headless: !headed });
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
const consoleErrors = [];
page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text()); });
page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));

try {
  await page.goto(`${base}/site/world-test.html`, { waitUntil: "networkidle", timeout: 30000 });
  await page.waitForSelector('[data-wl-go="0"]', { timeout: 10000 });
  const vIssues = await page.evaluate(() => window.__worldIssues);
  check(Array.isArray(vIssues) && vIssues.length === 0, `validateWorld(fixture) is clean (got ${JSON.stringify(vIssues)})`);
  const pinCount = await page.locator("[data-wl-go]").count();
  check(pinCount === 3, `map shows 3 place pins (got ${pinCount})`);

  async function talk(page, role) {
    await page.locator(`[data-wl-talk="${role}"]`).click();
    await page.waitForTimeout(200);
    await advanceDlg(page, `talk:${role}`);
  }
  async function answerFirstAsk(page) {
    const ask = page.locator("[data-wl-ask]").first();
    const visible = await ask.isVisible().catch(() => false);
    if (visible) await ask.click();
    await page.waitForTimeout(200);
    return visible;
  }

  for (let i = 0; i < 3; i++) {
    /* pins bob forever (.pin.new animation) — scripted clicks, like demo-check's jsClick */
    await page.evaluate((idx) => document.querySelector(`[data-wl-go="${idx}"]`)?.click(), i);
    await page.waitForSelector(".stage.scn", { timeout: 10000 });
    await page.waitForTimeout(400);
    check(await page.locator(`[data-wl-talk="guide"]`).isVisible(), `place ${i + 1}: scene with guide hotspot`);
    if (i === 0) {
      await page.screenshot({ path: join(ROOT, "renders", "world-test-scene.png") });
      console.log("shot renders/world-test-scene.png");
    }

    await talk(page, "guide");

    /* critic: place 0 proves an authored CQT question; place 2 proves a generated one via the team bar */
    if (i === 0) {
      await page.locator('[data-wl-talk="critic"]').click();
      await page.waitForTimeout(250);
      await page.locator("[data-wl-next]").first().click(); // intro line -> the question
      await page.waitForTimeout(200);
      const answered = await answerFirstAsk(page);
      check(answered, "place 1: answered an authored critic question (CQT source)");
      await advanceDlg(page, "critic-question:0");
    } else {
      await talk(page, "critic");
      if (i === 2) {
        await page.locator("[data-wl-quinn]").click();
        await page.waitForTimeout(250);
        await page.locator("[data-wl-next]").first().click();
        await page.waitForTimeout(200);
        const answered = await answerFirstAsk(page);
        check(answered, "place 3: answered a generated critic question (team bar)");
        await advanceDlg(page, "critic-question:gen");
      }
    }

    /* open this part's reader through the host, then finish it */
    await page.locator("[data-wl-read]").first().click();
    await page.waitForSelector("#readerPanel:not([hidden])", { timeout: 10000 });
    const paraCount = await page.locator("#readerParas p").count();
    check(paraCount >= 1, `place ${i + 1}: reader opened ${paraCount} paragraph(s) via host.openPart`);
    await page.locator("#readerDoneBtn").click();
    await page.waitForTimeout(400);
    const dlgText = (await page.locator("#wl-dlg").innerText().catch(() => "")) || "";
    check(dlgText.includes("We read it"), `place ${i + 1}: debrief shown after reading`);

    await page.locator("[data-wl-map]").first().click({ timeout: 5000 }).catch(async () => {
      await page.evaluate(() => document.querySelector("[data-wl-map]")?.click());
    });
    await page.waitForSelector('[data-wl-go="0"]', { timeout: 10000 });
    await page.waitForTimeout(250);
  }

  const persisted = await page.evaluate(() => {
    try { return JSON.parse(localStorage.getItem("br4_worldgen:world-test-fox") || "null"); }
    catch { return null; }
  });
  const nClear = persisted ? Object.values(persisted.clear || {}).filter(Boolean).length : 0;
  const nDeck = persisted ? Object.keys(persisted.deck || {}).length : 0;
  const nGen = persisted ? Object.values(persisted.gen || {}).reduce((n, a) => n + (Array.isArray(a) ? a.length : 0), 0) : 0;
  check(nClear === 3, `progress persisted: 3 places cleared (got ${nClear})`);
  check(nDeck >= 2, `critic deck persisted: >=2 answered questions (got ${nDeck})`);
  check(nGen >= 1, `generated question persisted (got ${nGen})`);

  const donePins = await page.locator(".pin.done").count();
  check(donePins === 3, `map shows 3 solved pins (got ${donePins})`);
  await page.screenshot({ path: join(ROOT, "renders", "world-test-map.png") });
  console.log("shot renders/world-test-map.png");

  const artifacts = process.env.WORLD_CHECK_ARTIFACTS || "/home/user/.capy/artifacts/captain-bridge-reader/renders/BRID-4";
  try {
    if (existsSync(dirname(artifacts))) {
      mkdirSync(artifacts, { recursive: true });
      for (const f of ["world-test-scene.png", "world-test-map.png"]) {
        const src = join(ROOT, "renders", f);
        if (existsSync(src)) copyFileSync(src, join(artifacts, f));
      }
      console.log(`shots copied to ${artifacts}`);
    }
  } catch (e) { console.log(`artifact copy skipped: ${e.message}`); }
} catch (e) {
  fails.push(`exception: ${e.message}`);
  console.log(`FAIL exception: ${e.message}`);
  try { await page.screenshot({ path: join(ROOT, "renders", "world-test-fail.png") }); } catch {}
} finally {
  check(consoleErrors.length === 0, `zero console errors (got ${consoleErrors.length}${consoleErrors.length ? ": " + consoleErrors.slice(0, 3).join(" | ") : ""})`);
  await browser.close();
  server.close();
}
console.log(fails.length ? `\nWORLD CHECK FAILED (${fails.length})` : "\nWORLD CHECK PASSED");
process.exit(fails.length ? 1 : 0);
