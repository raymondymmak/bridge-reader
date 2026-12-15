/* Generic story-world engine (plan D3) — one place per SEC part, driven by the
   plan §3 `world` block. Replaces the bespoke NYT world (WART/WLOOK/WHO/SCN/DUO
   in app.js) for library stories: an author writes ~15 lines per place instead
   of a hand-drawn scene + scripted dialogue.
 *
 *   mountWorld(story, { host, store?, root? }) -> { open, close, destroy, markRead, state, reset, el }
 *   validateWorld(world, ctx?) -> [{ code, path, message, hint }]
 *
 * story = { id?, text?: { title? }, secs: [{ id, paras: [numbers], t?, look?, model? }], world }
 * world = the §3 block: { style, map?, places: [{ sec, name, icon, pin, intro, quest, clue, talk }], cast? }
 * talk entries: [role, text] | { role, text, cq?, ask? }   role: "guide" | "critic"
 *   cq: one of the six CQT types; ask: [[label, replyText] | [label, "guide"|"critic", replyText], ...]
 *
 * host = { openPart(paraIndexes), toast?(message), openCard?(id), openBg?(key), onProgress?(state), onProblems?(issues) }
 *   openPart is REQUIRED. The engine hides itself, then calls host.openPart with the
 *   place's paragraph indexes (from its SEC part). When the host reader finishes, it
 *   calls api.markRead(placeIndex) — that is what marks the place solved and persists
 *   progress. The engine never imports app.js; integration passes the real reader in.
 *
 * Progress persists through the br4_* store (site/js/store.js shape: get/set) under
 * "worldgen:<storyId>" (fallback "worldgen"): { talk, clear, deck, hud, gen }.
 * It deliberately does NOT reuse the legacy "world" key, whose shape belongs to the
 * NYT world's seven fixed places.
 *
 * validateWorld is pure (no DOM, no network) so tools/library/validate.mjs can import
 * it. ctx = { secs?: [{id}] } — when secs are given, place.sec must name one of them.
 * Every returned issue is an error the runtime would otherwise fail on silently;
 * unknown/rejected fields are reported as WORLD_UNKNOWN_FIELD so authoring mistakes
 * (e.g. bespoke `npcs`) surface instead of vanishing.
 */
import { sceneSVG, mapSVG, faceSVG, defaultLook, CAST_SPOTS, WORLD_STYLE_KEYS } from "./art.js";

/* ---------- the six critical-question types (same text-agnostic set as app.js CQT) ---------- */
export const CQT = {
  evidence: { i: "🔎", n: "How do we know?", tip: "Ask for facts anyone could check." },
  source: { i: "🗣", n: "Who says so, and why?", tip: "Ask who is talking and what they want." },
  missing: { i: "👥", n: "Who is missing?", tip: "Ask whose voice we haven’t heard." },
  other: { i: "🔀", n: "What else could explain it?", tip: "Look for another cause." },
  fair: { i: "⚖️", n: "Fair for whom?", tip: "Ask who wins and who loses." },
  everywhere: { i: "🌍", n: "Is it true everywhere?", tip: "Ask if it holds in other places and times." },
};
export const CQORDER = Object.keys(CQT);
const ROLES_OK = ["guide", "critic"];
const WORLD_KEYS = ["style", "map", "places", "cast"];
const PLACE_KEYS = ["sec", "name", "icon", "pin", "intro", "quest", "clue", "talk"];
const CAST_KEYS = ["guide", "critic"];
const CAST_ENTRY_KEYS = ["name", "role", "look"];
const TALK_KEYS = ["role", "text", "cq", "ask"];

const esc = (t) =>
  String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const nonEmpty = (v) => typeof v === "string" && v.trim().length > 0;
const graphemes = (s) => [...String(s)].length;

/* ================= validateWorld ================= */
export function validateWorld(world, ctx = {}) {
  const issues = [];
  const err = (code, path, message, hint) => issues.push({ code, path, message, hint });
  const unknown = (obj, allowed, path) => {
    for (const k of Object.keys(obj))
      if (!allowed.includes(k))
        err("WORLD_UNKNOWN_FIELD", `${path}.${k}`, `Unknown field "${k}" — the generic world engine ignores it.`,
          `Remove it, or extend the §3 world block and this validator together. Supported here: ${allowed.join(", ")}.`);
  };
  const strField = (obj, key, path, max) => {
    const v = obj[key];
    if (!nonEmpty(v)) err("WORLD_FIELD", `${path}.${key}`, `"${key}" must be a non-empty string.`, `Write the ${key} for this place (see the §3 example).`);
    else if (graphemes(v) > max) err("WORLD_FIELD", `${path}.${key}`, `"${key}" is ${graphemes(v)} characters; the limit is ${max}.`, "Shorten it — the dialogue box and pins have room for about this much.");
  };

  if (!isObj(world)) {
    err("WORLD_NOT_OBJECT", "world", "The story has no usable `world` block.", "Add world: { style, places: [...] } per plan §3, or omit the world entirely (reader-first).");
    return issues;
  }
  unknown(world, WORLD_KEYS, "world");
  const styles = Array.isArray(ctx.styles) && ctx.styles.length ? ctx.styles : WORLD_STYLE_KEYS;
  if (!nonEmpty(world.style) || !styles.includes(world.style))
    err("WORLD_STYLE", "world.style", `world.style must be one of: ${styles.join(", ")}.`, `Got ${JSON.stringify(world.style)}. Styles pick the shared scene templates in art.js.`);
  if (world.map !== undefined && (!nonEmpty(world.map) || graphemes(world.map) > 60))
    err("WORLD_MAP", "world.map", "world.map must be a short non-empty string (the map title).", "Example: \"grove\". Omit it to use the story title.");
  if (world.cast !== undefined) {
    if (!isObj(world.cast)) err("WORLD_CAST", "world.cast", "world.cast must be an object like { guide: {...}, critic: {...} }.", "See the §3 example. Omit cast entries to use the defaults (Nova / Quinn).");
    else {
      unknown(world.cast, CAST_KEYS, "world.cast");
      for (const role of ROLES_OK) {
        const c = world.cast[role];
        if (c === undefined) continue;
        const p = `world.cast.${role}`;
        if (!isObj(c)) { err("WORLD_CAST", p, `cast.${role} must be an object { name, role }.`, "Example: { name: \"Nova\", role: \"Reporter\" }."); continue; }
        unknown(c, CAST_ENTRY_KEYS, p);
        if (!nonEmpty(c.name)) err("WORLD_CAST_NAME", `${p}.name`, `cast.${role}.name must be a non-empty string.`, role === "guide" ? "The guide's display name, e.g. \"Nova\"." : "The critic's display name, e.g. \"Quinn\".");
        if (c.role !== undefined && !nonEmpty(c.role)) err("WORLD_CAST", `${p}.role`, `cast.${role}.role must be a non-empty string when present.`, "The job label shown under the name, e.g. \"Reporter\".");
        if (c.look !== undefined && !isObj(c.look)) err("WORLD_CAST", `${p}.look`, `cast.${role}.look must be an object of figure colors/styles.`, "Optional colors: { skin, hair, style, top, bot, glasses, tie, ... } — see art.js defaultLook.");
      }
    }
  }

  const places = world.places;
  if (!Array.isArray(places) || places.length === 0) {
    err("WORLD_PLACES_EMPTY", "world.places", "world.places must be a non-empty array — one place per SEC part.", "Add one entry per part: { sec, name, icon, pin, intro, quest, clue, talk }.");
    return issues;
  }
  const secIds = Array.isArray(ctx.secs) ? ctx.secs.map((s) => (s && typeof s === "object" ? s.id : s)) : null;
  const seenSec = new Set();
  const pins = [];
  places.forEach((place, i) => {
    const p = `world.places[${i}]`;
    if (!isObj(place)) { err("WORLD_PLACE_NOT_OBJECT", p, "Each place must be an object.", "Copy the §3 place shape: { sec, name, icon, pin, intro, quest, clue, talk }."); return; }
    unknown(place, PLACE_KEYS, p);
    if (!nonEmpty(place.sec)) err("WORLD_PLACE_SECS", `${p}.sec`, "place.sec must name a SEC part id.", "Example: \"f1\". The engine opens that part's paragraphs from this place.");
    else {
      if (seenSec.has(place.sec)) err("WORLD_PLACE_SEC_DUP", `${p}.sec`, `Two places point at SEC part "${place.sec}" — one place per part.`, "Give the second place its own sec, or merge the places.");
      seenSec.add(place.sec);
      if (secIds && !secIds.includes(place.sec))
        err("WORLD_PLACE_SEC_UNKNOWN", `${p}.sec`, `No SEC part with id "${place.sec}" exists in this story.`, `Known part ids: ${secIds.join(", ") || "(none)"}.`);
    }
    strField(place, "name", p, 60);
    if (place.icon !== undefined && (!nonEmpty(place.icon) || graphemes(place.icon) > 2))
      err("WORLD_PLACE_ICON", `${p}.icon`, "place.icon must be a single emoji (one or two characters).", "Example: \"🍇\". It sits inside the map pin.");
    const pin = place.pin;
    if (!Array.isArray(pin) || pin.length < 2 || !pin.slice(0, 2).every((n) => typeof n === "number" && isFinite(n)))
      err("WORLD_PLACE_PIN", `${p}.pin`, "place.pin must be [x, y] or [x, y, side] on the 1000x700 map.", "Example: [180, 320, \"l\"]. x in 0..1000, y in 0..700; side \"l\"/\"r\" puts the label beside the pin.");
    else {
      const [x, y, side] = pin;
      if (x < 0 || x > 1000 || y < 0 || y > 700)
        err("WORLD_PLACE_PIN", `${p}.pin`, `Pin [${x}, ${y}] is outside the 1000x700 map.`, "Keep x in 0..1000 and y in 0..700 so the pin stays on the map.");
      if (side !== undefined && !["l", "r", "c"].includes(side))
        err("WORLD_PLACE_PIN", `${p}.pin[2]`, `Pin side must be "l", "r" or "c", got ${JSON.stringify(side)}.`, "\"c\" (or omitting it) puts the label under the pin.");
      pins.push({ i, x, y });
    }
    strField(place, "intro", p, 400);
    strField(place, "quest", p, 220);
    strField(place, "clue", p, 400);
    validateTalk(place.talk, p, err, unknown);
  });
  for (let a = 0; a < pins.length; a++)
    for (let b = a + 1; b < pins.length; b++) {
      const d = Math.hypot(pins[a].x - pins[b].x, pins[a].y - pins[b].y);
      if (d < 70)
        err("WORLD_PLACE_PIN_CLOSE", `world.places[${pins[b].i}].pin`,
          `Pins for places ${pins[a].i + 1} and ${pins[b].i + 1} are ${Math.round(d)} units apart — their labels will collide on the map.`,
          "Spread the pins at least ~70 units apart (they are also tap targets).");
    }
  return issues;
}

function validateTalk(talk, p, err, unknown) {
  const tp = `${p}.talk`;
  if (!Array.isArray(talk) || talk.length === 0) {
    err("WORLD_TALK", tp, "place.talk must be a non-empty array of guide/critic lines.", "Write 2–3 lines: [[\"guide\", \"…\"], [\"critic\", \"…\"]] (plan §3).");
    return;
  }
  talk.forEach((entry, j) => {
    const ep = `${tp}[${j}]`;
    let e = null;
    if (Array.isArray(entry)) {
      if (entry.length !== 2) { err("WORLD_TALK_ENTRY", ep, "A talk entry array must be [role, text].", "Example: [\"guide\", \"Welcome!\"] — or use the object form { role, text, cq, ask }."); return; }
      e = { role: entry[0], text: entry[1] };
    } else if (isObj(entry)) {
      unknown(entry, TALK_KEYS, ep);
      e = entry;
    } else { err("WORLD_TALK_ENTRY", ep, "A talk entry must be [role, text] or { role, text, ... }.", "Example: [\"critic\", \"Who says so?\"]"); return; }
    if (!ROLES_OK.includes(e.role))
      err("WORLD_TALK_ROLE", `${ep}.role`, `Talk role must be "guide" or "critic", got ${JSON.stringify(e.role)}.`, "The generic engine has exactly two speakers per place; per-cast NPCs are the bespoke world's job.");
    if (!nonEmpty(e.text))
      err("WORLD_TALK_TEXT", `${ep}.text`, "Talk text must be a non-empty string.", "One short spoken line (the dialogue box shows one at a time).");
    else if (graphemes(e.text) > 600)
      err("WORLD_TALK_TEXT", `${ep}.text`, `Talk text is ${graphemes(e.text)} characters; the limit is 600.`, "Split long lines into two talk entries.");
    else if (/\[{1,2}[^\]]*$/.test(e.text) || /\}\}[^}]*$/.test(e.text) && (e.text.match(/\{\{/g) || []).length !== (e.text.match(/\}\}/g) || []).length)
      err("WORLD_TALK_TEXT", `${ep}.text`, "Talk text has unbalanced [[ ]] or {{ }} word markup.", "Close every [[word|card]] and {{word|bg}} — unbalanced markup renders literally.");
    if (e.cq !== undefined && !CQORDER.includes(e.cq))
      err("WORLD_TALK_CQ", `${ep}.cq`, `Unknown critical-question type ${JSON.stringify(e.cq)}.`, `Use one of the six CQT types: ${CQORDER.join(", ")}.`);
    if (e.ask !== undefined) {
      const ap = `${ep}.ask`;
      if (!Array.isArray(e.ask) || e.ask.length < 2)
        err("WORLD_TALK_ASK", ap, "ask must offer at least two choices.", "Each choice: [label, reply] or [label, \"guide\"|\"critic\", reply].");
      else e.ask.forEach((opt, k) => {
        const op = `${ap}[${k}]`;
        if (!Array.isArray(opt) || opt.length < 2 || opt.length > 3 || !opt.every((s) => nonEmpty(s)))
          err("WORLD_TALK_ASK", op, "Each ask option must be [label, reply] or [label, who, reply] with non-empty strings.", "Example: [\"The dots on the map\", \"critic\", \"A start! But let's check them.\"]");
        else if (opt.length === 3 && !ROLES_OK.includes(opt[1]))
          err("WORLD_TALK_ASK", `${op}[1]`, `Reply voice must be "guide" or "critic", got ${JSON.stringify(opt[1])}.`, "The generic engine voices replies with the guide or the critic only.");
      });
    }
  });
}

/* ================= shared text helpers ================= */
const plainTitle = (t) =>
  String(t || "")
    .replace(/\[\[([^\]|]+)[^\]]*\]\]/g, "$1")
    .replace(/\{\{([^}|]+)[^}]*\}\}/g, "$1")
    .replace(/[*_`]/g, "")
    .trim();
const normAsk = (ask, defaultWho) =>
  (Array.isArray(ask) ? ask : []).map((a) => {
    const arr = Array.isArray(a) ? a : [String(a ?? "")];
    const who = arr.length >= 3 && ROLES_OK.includes(arr[1]) ? arr[1] : defaultWho;
    return { label: String(arr[0] ?? ""), who, text: String(arr[arr.length - 1] ?? "") };
  });
const normTalk = (talk) =>
  (Array.isArray(talk) ? talk : []).map((entry, idx) => {
    const e = Array.isArray(entry)
      ? { role: entry[0], text: entry[1] }
      : isObj(entry) ? entry : { role: "guide", text: "" };
    const role = ROLES_OK.includes(e.role) ? e.role : "guide";
    return { idx, role, text: String(e.text ?? ""), cq: CQORDER.includes(e.cq) ? e.cq : null, ask: e.ask ? normAsk(e.ask, role) : null };
  });

/* generated critic questions (deterministic; same six CQT kinds as the bespoke world) */
const GEN_PROMPT = {
  evidence: (n) => `In ${n}, how could we check that? What fact could anyone look up?`,
  source: (n) => `Who says so in ${n} — and what do they want?`,
  missing: (n) => `Who is missing from ${n}? Whose voice haven't we heard?`,
  other: (n) => `What else could explain it in ${n}?`,
  fair: (n) => `In ${n}, who wins and who loses? Is that fair?`,
  everywhere: (n) => `Would that still be true somewhere else, or at another time?`,
};
const GEN_ASK = {
  evidence: [["Find a fact we can check", "critic", "Good instinct. A checkable fact beats a strong opinion."], ["Ask someone who was there", "guide", "A witness helps — then we check their story too."], ["Trust the teller", "critic", "Tellers can be wrong. Checking is how we find out."]],
  source: [["Ask who is speaking and why", "critic", "Exactly. Every teller has a reason; spotting it helps."], ["Only listen to experts", "guide", "Experts know a lot — and still have a point of view."], ["Ignore the teller, just listen", "critic", "The teller shapes the tale. Worth noticing, not ignoring."]],
  missing: [["Ask whose voice is missing", "critic", "Yes — the missing voice often changes the story."], ["Ask the loudest voice more", "guide", "Loud isn't always complete. Keep listening around."], ["There is no missing voice", "critic", "Maybe. Checking is how we'd know."]],
  other: [["Look for another cause", "guide", "Another explanation is a good test of the first one."], ["Stick with the first explanation", "critic", "The first idea might be right — testing it makes it stronger."], ["Say nobody knows yet", "guide", "“Not yet” is fine. Then we go and find out."]],
  fair: [["Ask who wins and who loses", "critic", "That's the fairness question exactly."], ["If it helped me, it's fair", "guide", "Fair for whom? That's the question to keep asking."], ["Fairness doesn't matter here", "critic", "It usually matters most when nobody is asking."]],
  everywhere: [["Test it in another place or time", "guide", "Comparing places is how a claim earns its keep."], ["Assume it's true everywhere", "critic", "One place is a clue, not a verdict."], ["Assume it's only true here", "guide", "Could be! The way to know is to compare."]],
};
const CRIT_INTROS = ["Not so fast. I have a question.", "Before we believe it, let’s poke it.", "Hmm. Something’s bugging me."];

/* ================= mountWorld ================= */
function memoryStore() {
  const m = new Map();
  return {
    get(k, d) { return m.has(k) ? structuredClone(m.get(k)) : d; },
    set(k, v) { m.set(k, structuredClone(v)); },
  };
}
function adaptStore(raw) {
  if (!raw) return memoryStore();
  if (typeof raw.get === "function" && typeof raw.set === "function") return raw;
  if (typeof raw.getItem === "function")
    return {
      get(k, d) { try { const v = raw.getItem("br4_" + k); return v ? JSON.parse(v) : d; } catch { return d; } },
      set(k, v) { try { raw.setItem("br4_" + k, JSON.stringify(v)); } catch {} },
    };
  return memoryStore();
}

export function mountWorld(story, options = {}) {
  const host = options.host || {};
  if (typeof host.openPart !== "function")
    throw new Error("mountWorld: host.openPart(paraIndexes) is required — the engine never reads the story itself.");
  const world = (story && story.world) || {};
  const places = (Array.isArray(world.places) ? world.places : []).filter(isObj);
  if (!places.length) throw new Error("mountWorld: story.world.places is empty — nothing to mount. Run validateWorld first.");
  const style = WORLD_STYLE_KEYS.includes(world.style) ? world.style : "fable";
  const storyId = nonEmpty(story && story.id) ? story.id : "story";
  const store = adaptStore(options.store || host.store);
  const storeKey = "worldgen:" + storyId;
  const secs = Array.isArray(story.secs) ? story.secs : [];
  const secById = (id) => secs.find((s) => s && s.id === id) || {};
  const placeParas = (p) => {
    const paras = secById(p.sec).paras;
    return Array.isArray(paras) ? paras.filter((n) => Number.isInteger(n) && n >= 0) : [];
  };
  const castOf = (role) => (isObj(world.cast) && isObj(world.cast[role]) ? world.cast[role] : {});
  const castName = (role) => {
    const n = castOf(role).name;
    return nonEmpty(n) ? n : role === "critic" ? "Quinn" : "Nova";
  };
  const castRole = (role) => {
    const r = castOf(role).role;
    return nonEmpty(r) ? r : role === "critic" ? "Critic" : "Guide";
  };
  const looks = {
    guide: defaultLook("guide", castOf("guide"), style),
    critic: defaultLook("critic", castOf("critic"), style),
  };
  const talkOf = places.map((p) => normTalk(p.talk));

  let state = store.get(storeKey, null);
  if (!isObj(state) || state.v !== 1)
    state = { v: 1, talk: {}, clear: {}, deck: {}, hud: {}, gen: {} };
  state.talk ||= {}; state.clear ||= {}; state.deck ||= {}; state.hud ||= {}; state.gen ||= {};
  const save = () => { try { store.set(storeKey, state); } catch {} };
  const progress = () => { if (typeof host.onProgress === "function") { try { host.onProgress(structuredClone(state)); } catch {} } };
  const toast = (m) => { if (typeof host.toast === "function") { try { host.toast(m); } catch {} } };

  const issues = validateWorld(world, { secs });
  if (issues.length) {
    if (typeof host.onProblems === "function") { try { host.onProblems(issues); } catch {} }
    else if (typeof console !== "undefined") console.warn(`[world] ${storyId}: ${issues.length} world-block issue(s); first: ${issues[0].code} at ${issues[0].path}`);
  }

  let el = document.getElementById("world");
  const createdEl = !el;
  if (!el) { el = document.createElement("div"); el.id = "world"; }
  let embedded = false;
  if (options.root) {
    embedded = true;
    el.classList.add("wl-embedded");
    (options.root.appendChild ? options.root : document.body).appendChild(el);
  } else document.body.appendChild(el);
  el.hidden = true;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Story world");

  let view = "map";
  let placeIdx = 0;
  let dlg = null; /* {steps, i, src} */
  let modalOpen = false;
  let destroyed = false;
  const pKey = (i) => String(i);
  const nClear = () => places.filter((_, i) => state.clear[pKey(i)]).length;
  const pct = (v, t) => (v / t * 100).toFixed(2) + "%";

  /* ---------- dialogue step builders ---------- */
  const entryStep = (i, e) => {
    if (e.cq && e.ask?.length)
      return { kind: "cq", cq: e.cq, w: "critic", t: e.text, ask: e.ask, cqid: `${pKey(i)}.t${e.idx}` };
    if (e.ask?.length)
      return { kind: "choice", w: "you", t: e.text, ask: e.ask };
    return { kind: "plain", w: e.role, t: e.text };
  };
  const roleSteps = (i, role) => talkOf[i].filter((e) => e.role === role && e.text).map((e) => entryStep(i, e));
  const authoredCqs = (i) => talkOf[i].filter((e) => e.role === "critic" && e.cq && e.ask?.length).map((e) => entryStep(i, e));
  const genLeft = (i) => CQORDER.filter((t) => !(state.gen[pKey(i)] || []).includes(t));
  const genStep = (i, type) => ({
    kind: "cq", cq: type, w: "critic",
    t: GEN_PROMPT[type](places[i].name || "this place"),
    ask: normAsk(GEN_ASK[type], "critic"),
    cqid: `gen.${pKey(i)}.${type}`,
  });
  const nextUncleared = (except) => places.findIndex((_, i) => i !== except && !state.clear[pKey(i)]);
  const nextLine = (i) => {
    if (nClear() === places.length) return "That’s every place. We read the whole story together.";
    const nx = nextUncleared(i);
    return nx >= 0 ? `Next in the story: ${nx + 1} · ${places[nx].name}. Or pick any place on the map.` : "Pick our next place on the map.";
  };
  const guideSteps = (i) => {
    const p = places[i];
    const steps = [];
    if (state.clear[pKey(i)]) {
      const lead = [];
      if (authoredCqs(i).some((q) => !state.deck[q.cqid]) || genLeft(i).length) lead.push([`Hear ${castName("critic")}’s question`, "quinn"]);
      lead.push(["Back to the map", "map"]);
      steps.push({ kind: "lead", w: "guide", t: `We solved this place. ${nextLine(i)}`, lead });
      return steps;
    }
    if (talkOf[i].some((e) => e.role === "critic" && e.text) && !state.talk[pKey(i) + ".critic"])
      steps.push({ kind: "lead", w: "guide", t: `We could also hear ${castName("critic")} before we read. Or check the story now.`, lead: [[`Talk to ${castName("critic")}`, "talk:critic"], ["Read the story", "read"]] });
    else
      steps.push({ kind: "lead", w: "guide", t: `We’ve heard the voices. Now let’s check them against the real story. Our question: ${p.quest || ""}`, lead: [["Read the story", "read"]] });
    return steps;
  };
  const criticSteps = (i) => {
    const open = authoredCqs(i).filter((q) => !state.deck[q.cqid]);
    if (open.length)
      return [{ kind: "plain", w: "critic", t: CRIT_INTROS[i % CRIT_INTROS.length] }, open[0]];
    if (!state.talk[pKey(i) + ".critic"]) {
      const lines = talkOf[i].filter((e) => e.role === "critic" && e.text && !e.cq).map((e) => entryStep(i, e));
      if (lines.length) return lines;
    }
    const left = genLeft(i);
    if (left.length)
      return [{ kind: "plain", w: "critic", t: "Before we believe it, let’s poke it." }, genStep(i, left[0])];
    if (authoredCqs(i).length)
      return [{ kind: "plain", w: "critic", t: `I’m out of authored questions here — you answered all ${authoredCqs(i).length}. Talk to ${castName("guide")} about where next.` }];
    return [{ kind: "plain", w: "critic", t: "Keep reading first. Once you know this part of the story, I’ll have hard questions for you." }];
  };
  const debriefSteps = (i) => {
    const p = places[i];
    const steps = [{ kind: "plain", w: "guide", t: `We read it! Our question was: ${p.quest || ""} The answer: ${p.clue || ""}` }];
    const cq = authoredCqs(i).find((q) => !state.deck[q.cqid]);
    if (cq) steps.push({ kind: "plain", w: "critic", t: "Good. But don’t close the notebook yet." }, cq);
    steps.push({ kind: "end" });
    return steps;
  };

  /* ---------- HTML builders ---------- */
  const hasCard = typeof host.openCard === "function";
  const hasBg = typeof host.openBg === "function";
  const fmt = (t) =>
    esc(t)
      .replace(/\[\[([^\]|]+)\|([a-z0-9-]+)\]\]/g, (_, w, c) =>
        hasCard ? `<button type="button" class="wchip" data-wl-card="${c}">${w}</button>` : `<span class="wchip">${w}</span>`)
      .replace(/\{\{([^}|]+)\|([a-z0-9-]+)\}\}/g, (_, w, c) =>
        hasBg ? `<button type="button" class="wchip bg" data-wl-bg="${c}">${w}</button>` : `<span class="wchip bg">${w}</span>`);
  const faceFor = (w) => {
    if (w === "you") return `<svg viewBox="0 0 64 64"><text x="32" y="44" text-anchor="middle" font-size="34">🧒</text></svg>`;
    return faceSVG(looks[w === "critic" ? "critic" : "guide"]);
  };
  const nameFor = (w) =>
    w === "you" ? ["You", "on the team"]
    : w === "critic" ? [castName("critic"), `${castRole("critic")} · asks the hard questions`]
    : [castName("guide"), `${castRole("guide")} · your guide`];
  const sayHTML = (w, text, whoExtra = "", sayExtra = "") => {
    const [nm, sub] = nameFor(w);
    return `<div class="face">${faceFor(w)}</div><div class="who">${esc(nm)}${sub ? `<small>${esc(sub)}</small>` : ""}${whoExtra}</div><div class="say">${fmt(text)}${sayExtra}</div>`;
  };
  const readBtn = (i) =>
    `<button class="dbtn gold" data-wl-read>📖 ${state.clear[pKey(i)] ? "Read this part again" : "Enter the story: read this part"}</button>`;
  const dlgHTML = (i) => {
    const p = places[i];
    if (!dlg) {
      const line = state.clear[pKey(i)]
        ? "You’ve solved this place. Talk to your guides, or head back to the map."
        : `Your question here: ${p.quest || ""} The answer is in the real story.`;
      return `<div class="dlg">${sayHTML("nar", line)}<div class="acts">${readBtn(i)}</div></div>`;
    }
    const st = dlg.steps[dlg.i];
    if (!st || st.kind === "end")
      return `<div class="dlg">${sayHTML("guide", `Place solved! ${p.quest || ""}`)}<div class="clue">📒 <b>New clue:</b> ${esc(p.clue || "")}</div><div class="acts"><button class="dbtn" data-wl-nb>📒 Notebook</button><button class="dbtn go" data-wl-map>Back to the map ▸</button></div></div>`;
    if (st.kind === "cq") {
      const T = CQT[st.cq];
      return `<div class="dlg crit">${sayHTML("critic", st.t, `<span class="cqb">${T.i} ${esc(T.n)}</span>`, `<span class="cqhint">No wrong answers. Pick what you think.</span>`)}<div class="acts choices">${st.ask.map((a, k) => `<button class="dbtn ask" data-wl-ask="${k}">${esc(a.label)}</button>`).join("")}</div></div>`;
    }
    if (st.kind === "choice")
      return `<div class="dlg you">${sayHTML("you", st.t)}<div class="acts choices">${st.ask.map((a, k) => `<button class="dbtn ask" data-wl-ask="${k}">${esc(a.label)}</button>`).join("")}</div></div>`;
    if (st.kind === "lead")
      return `<div class="dlg">${sayHTML(st.w, st.t)}<div class="acts choices">${(st.lead || []).map(([label, action]) => `<button class="dbtn ask lead" data-wl-lead="${esc(action)}">${esc(label)}</button>`).join("")}</div></div>`;
    return `<div class="dlg${st.w === "you" ? " you" : ""}">${sayHTML(st.w, st.t)}<div class="acts"><button class="dbtn go" data-wl-next>Next ▸</button></div></div>`;
  };
  const teamHTML = (i) => {
    const open = authoredCqs(i).filter((q) => !state.deck[q.cqid]).length + (genLeft(i).length ? 1 : 0);
    const allDone = authoredCqs(i).length > 0 && authoredCqs(i).every((q) => state.deck[q.cqid]) && !genLeft(i).length;
    const badge = open ? `<i>${open}</i>` : allDone ? `<i class="done">✓</i>` : "";
    return `<div class="team">
      <button class="tm nova" data-wl-guide><span class="tf">${faceSVG(looks.guide)}</span><span class="tt"><b>${esc(castName("guide"))}</b><small>${esc(castRole("guide"))}</small></span><span class="tb">🧭 <span class="lg">Where next?</span><span class="sm">Guide</span></span></button>
      <button class="tm quinn" data-wl-quinn><span class="tf">${faceSVG(looks.critic)}</span><span class="tt"><b>${esc(castName("critic"))}</b><small>${esc(castRole("critic"))}</small></span><span class="tb">❓ <span class="lg">${open ? "Hard questions" : "Hard question"}</span><span class="sm">Ask</span>${badge}</span></button>
      <button class="tminfo" data-wl-cast aria-label="About your guides">ⓘ</button>
    </div>`;
  };
  const questHTML = (i) => {
    const item = (done, label, main) =>
      `<li class="${done ? "ok" : ""}${main && !done ? " main" : ""}"><i>${done ? "✓" : "○"}</i>${esc(label)}</li>`;
    const cqTotal = authoredCqs(i).length;
    const cqDone = authoredCqs(i).filter((q) => state.deck[q.cqid]).length;
    const nx = nextUncleared(i);
    const next = state.clear[pKey(i)]
      ? (nx >= 0 ? `Next in the story: <b>${nx + 1} · ${esc(places[nx].name)}</b>. Or pick any place on the map.` : "Pick our next place on the map.")
      : `<b>${esc(places[i].name)}</b> is next — read its part of the story.`;
    return `<div class="quest"><div class="qhead"><b>Chapter ${i + 1} goals</b></div><ol>
      ${item(!!state.talk[pKey(i) + ".guide"], `💬 ${castName("guide")}`)}
      ${item(!!state.talk[pKey(i) + ".critic"], `💬 ${castName("critic")}`)}
      ${item(!!state.clear[pKey(i)], "📖 Read the story", true)}
      ${item(!!state.clear[pKey(i)], "📒 Get the clue", true)}
      ${cqTotal ? `<li class="${cqDone === cqTotal ? "ok" : ""} crit"><i>${cqDone === cqTotal ? "✓" : "○"}</i>❓ Hard questions ${cqDone}/${cqTotal}</li>` : ""}
      </ol><p class="qnext">👉 ${next}</p></div>`;
  };
  const topHTML = (title, sub, left) =>
    `<div class="wtop">${left}<h2>${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ""}</h2><button class="wbtn" data-wl-nb>📒 Clues ${nClear()}/${places.length}</button></div>`;
  const modalHTML = () => {
    const kinds = new Set(Object.values(state.deck).map((x) => x.t));
    return `<div class="wmodal" data-wl-modal><div class="wmcard"><span class="eyebrow">Your team</span><h3>${esc(castName("guide"))} and ${esc(castName("critic"))}</h3>
      <div class="castduo">
        <div><span class="tf">${faceSVG(looks.guide)}</span><b>${esc(castName("guide"))}</b><small>${esc(castRole("guide"))}</small><p>Points the way, finds the facts, and sums up what we learned.</p></div>
        <div><span class="tf">${faceSVG(looks.critic)}</span><b>${esc(castName("critic"))}</b><small>${esc(castRole("critic"))}</small><p>Pushes back and asks the hard questions. Never accepts “because I said so”.</p></div>
      </div>
      <p class="chsub">${esc(castName("critic"))}’s six hard questions</p>
      <ul class="cqkinds">${CQORDER.map((t) => `<li class="${kinds.has(t) ? "on" : ""}"><span>${CQT[t].i}</span><div><b>${esc(CQT[t].n)}</b><small>${esc(CQT[t].tip)}</small></div></li>`).join("")}</ul>
      <p class="castnote">The same pair travels to every story. Look for the purple ❓ box.</p>
      <div class="wmacts"><button class="dbtn go gold" data-wl-modal-close>Let’s go ▸</button></div></div></div>`;
  };

  function render() {
    if (destroyed) return;
    let h = "";
    if (view === "map") {
      const firstOpen = places.findIndex((_, i) => !state.clear[pKey(i)]);
      const pins = places.map((p, i) => {
        const [x, y, side] = Array.isArray(p.pin) ? p.pin : [500, 350];
        const autoSide = side === "l" || side === "r" ? side : x >= 660 ? "l" : x <= 340 ? "r" : "";
        const label = `${i + 1} · ${plainTitle(p.name) || p.name}`;
        return `<button class="pin ${state.clear[pKey(i)] ? "done" : "new"} ${autoSide}${i === firstOpen ? " next" : ""}" style="left:${pct(x, 1000)};top:${pct(y, 700)}" data-wl-go="${i}" aria-label="${esc(label)}"><span class="pb"><span>${state.clear[pKey(i)] ? "✓" : esc(p.icon || "📍")}</span></span><span class="pl">${esc(label)}</span></button>`;
      }).join("");
      const intro = nClear() === 0
        ? `🧭 <span>New explorer! Start at <b>1 · ${esc(places[0].name)}</b>. After that, go anywhere you like. Each place hides one part of the real story.</span>`
        : nClear() < places.length
          ? `🧭 <span><b>${nClear()} of ${places.length}</b> places solved. Go anywhere. The dotted path follows the story’s order.</span>`
          : `🏆 <span><b>All ${places.length} places solved!</b> You have read the whole story, piece by piece.</span>`;
      const rawMapLabel = nonEmpty(world.map) ? world.map : plainTitle(story.text && story.text.title) || "Story world";
      const mapLabel = rawMapLabel.charAt(0).toUpperCase() + rawMapLabel.slice(1);
      const pinPts = places.map((p) => {
        const [x, y] = Array.isArray(p.pin) ? p.pin : [500, 350];
        return { x, y };
      });
      h = topHTML(mapLabel, "the story world", `<button class="wbtn" data-wl-home>◂ Story</button>`)
        + `<div class="wbody wfade"><div class="mapwrap"><p class="mapintro">${intro}</p>
        <div class="stage map">${mapSVG(style, { seed: storyId, label: mapLabel, pins: pinPts })}${pins}</div>
        <div class="legendw"><span>✊ ? = not visited</span><span>✓ = solved (read)</span><span>✦ = made-up characters</span></div></div></div>`;
    } else if (view === "notebook") {
      const E = Object.keys(state.deck).map((id) => Object.assign({ id }, state.deck[id])).sort((a, b) => (a.at || 0) - (b.at || 0));
      const kinds = new Set(E.map((e) => e.t));
      const nm = (w) => (w === "critic" ? castName("critic") : w === "guide" ? castName("guide") : "You");
      h = topHTML("Clue notebook", "", `<button class="wbtn" data-wl-map>◂ Map</button>`)
        + `<div class="wbody wfade"><div class="nb"><h3>${nClear()} of ${places.length} clues</h3><p style="color:#AEB5DA;margin:0">Each clue is the answer to a place’s question. You get it by reading that part of the real story.</p><ol>`
        + places.map((p, i) => state.clear[pKey(i)]
          ? `<li><small>${i + 1} · ${esc(p.name)}</small><b>${esc(p.quest || "")}</b><br>${esc(p.clue || "")}</li>`
          : `<li class="miss"><small>${i + 1} · ${esc(p.name)}</small>${esc(p.quest || "")}<br><i>Not solved yet.</i></li>`).join("")
        + `</ol><div class="nbsec deck"><h4>❓ ${esc(castName("critic"))}’s question deck <small>${E.length} answered · ${kinds.size} of 6 kinds</small></h4>
          <div class="cqchips">${CQORDER.map((t) => `<span class="${kinds.has(t) ? "on" : ""}" title="${esc(CQT[t].tip)}">${CQT[t].i} ${esc(CQT[t].n)}</span>`).join("")}</div>
          ${E.length ? `<ol class="cqlist">${E.map((e) => `<li><span class="cqi">${CQT[e.t] ? CQT[e.t].i : "❓"}</span><div><small>${esc(places[e.k] ? places[e.k].name : "")} · ${esc(nm(e.w))} asked</small><b>${esc(e.q)}</b><span>You: “${esc(e.a)}”</span></div></li>`).join("")}</ol>` : `<p>No hard questions yet. ${esc(castName("critic"))} will find you.</p>`}
        </div></div></div>`;
    } else {
      const i = placeIdx, p = places[i];
      const spots = Object.fromEntries(CAST_SPOTS.map((s) => [s.role, s]));
      const hs = ROLES_OK.map((role) => {
        const sp = spots[role];
        const w = 90 * sp.s, ht = 175 * sp.s;
        return `<button class="hs" data-wl-talk="${role}" style="left:${pct(sp.x - w / 2, 1000)};top:${pct(sp.y - ht, 560)};width:${pct(w, 1000)};height:${pct(ht, 560)}" aria-label="Talk to ${esc(castName(role))}"><span class="tag${state.talk[pKey(i) + "." + role] ? " talked" : ""}">${esc(castName(role))} 💬</span></button>`;
      }).join("");
      const read = `<button class="hs read${state.clear[pKey(i)] ? " cleared" : ""}" data-wl-read style="left:${pct(500 - 54, 1000)};top:${pct(458 - 54, 560)};width:${pct(108, 1000)};height:${pct(108, 560)}" aria-label="Read this part of the story"><span class="ring"></span><span class="ico">📖</span><span class="tag">${state.clear[pKey(i)] ? "✓ Read again" : "Enter the story"}</span></button>`;
      const scene = sceneSVG(style, {
        seed: `${storyId}:${p.sec || i}`, label: p.name, icon: p.icon || "",
        guideLook: looks.guide, criticLook: looks.critic,
      });
      h = topHTML(p.name, `Place ${i + 1} of ${places.length}`, `<button class="wbtn" data-wl-map>◂ Map</button>`)
        + `<div class="wbody wfade"><div class="scnwrap"><div class="stage scn">${scene}${hs}${read}</div>`
        + `<div id="wl-dlg">${dlgHTML(i)}</div>${teamHTML(i)}${questHTML(i)}
        <p class="realnote">✦ marks a made-up character. 📖 opens this part of the real story.</p></div></div>`;
    }
    el.innerHTML = h + (modalOpen ? modalHTML() : "");
    if (view === "place" && dlg && dlg.i > 0) {
      const nb = el.querySelector("[data-wl-next]");
      if (nb) nb.focus({ preventScroll: true });
    }
  }

  /* ---------- actions ---------- */
  const startDlg = (steps, src) => { dlg = { steps: steps.slice(), i: 0, src: src || null }; render(); };
  const finishDlg = () => {
    const src = dlg && dlg.src;
    dlg = null;
    if (src === "guide" || src === "critic") {
      state.talk[pKey(placeIdx) + "." + src] = 1;
      save(); progress();
    }
    render();
  };
  const showMap = () => { view = "map"; dlg = null; modalOpen = false; render(); };
  const showNotebook = () => { view = "notebook"; dlg = null; modalOpen = false; render(); };
  const enterPlace = (i) => {
    view = "place"; placeIdx = i; modalOpen = false;
    if (!state.hud[pKey(i)]) {
      state.hud[pKey(i)] = 1; save(); progress();
      const p = places[i];
      const intro = nonEmpty(p.intro) ? p.intro : (secById(p.sec).t || p.name || "");
      const steps = [{ kind: "plain", w: "nar", t: intro }, ...roleSteps(i, "guide")];
      dlg = { steps, i: 0, src: "guide" };
    } else dlg = null;
    render();
    const body = el.querySelector(".wbody");
    if (body) body.scrollTop = 0;
  };
  const openPartFlow = () => {
    const p = places[placeIdx];
    api.close();
    try {
      host.openPart(placeParas(p));
      toast(`📖 ${plainTitle(p.name) || p.name}`);
    } catch (e) {
      api.open("place", placeIdx);
    }
  };
  const answerAsk = (k) => {
    if (!dlg) return;
    const st = dlg.steps[dlg.i];
    if (!st || !st.ask || !st.ask[k]) return;
    const a = st.ask[k];
    if (st.kind === "cq") {
      const first = !state.deck[st.cqid];
      const newKind = first && !Object.values(state.deck).some((x) => x.t === st.cq);
      state.deck[st.cqid] = { t: st.cq, q: st.t, a: a.label, k: placeIdx, w: st.w, at: Date.now() };
      if (String(st.cqid).startsWith("gen.")) {
        const arr = state.gen[pKey(placeIdx)] ||= [];
        if (!arr.includes(st.cq)) arr.push(st.cq);
      }
      save(); progress();
      if (first) toast(newKind ? `New kind of question: ${CQT[st.cq].n}` : "❓ Hard question answered");
    }
    dlg.steps.splice(dlg.i + 1, 0,
      { kind: "plain", w: "you", t: a.label },
      { kind: "plain", w: a.who, t: a.text });
    dlg.i++;
    render();
  };
  const leadAction = (action) => {
    const [kind, arg] = String(action).split(":");
    if (kind === "read") { openPartFlow(); return; }
    if (kind === "map") { showMap(); return; }
    if (kind === "quinn") { startDlg(criticSteps(placeIdx), "critic"); return; }
    if (kind === "talk") {
      if (arg === "critic") startDlg(criticSteps(placeIdx), "critic");
      else startDlg(roleSteps(placeIdx, "guide"), "guide");
    }
  };

  const onClick = (e) => {
    const t = e.target;
    const q = (s) => (t.closest ? t.closest(s) : null);
    const card = q("[data-wl-card]");
    if (card) { try { host.openCard(card.dataset.wlCard); } catch {} return; }
    const bg = q("[data-wl-bg]");
    if (bg) { try { host.openBg(bg.dataset.wlBg); } catch {} return; }
    if (q("[data-wl-modal-close]")) { modalOpen = false; render(); return; }
    if (q("[data-wl-modal]") && t === q("[data-wl-modal]")) { modalOpen = false; render(); return; }
    if (q("[data-wl-home]")) { api.close(); if (typeof host.onExit === "function") { try { host.onExit(); } catch {} } return; }
    if (q("[data-wl-nb]")) { showNotebook(); return; }
    if (q("[data-wl-map]")) { showMap(); return; }
    const go = q("[data-wl-go]");
    if (go) { enterPlace(+go.dataset.wlGo); return; }
    const talk = q("[data-wl-talk]");
    if (talk) {
      const role = talk.dataset.wlTalk;
      if (role === "critic") startDlg(criticSteps(placeIdx), "critic");
      else startDlg(roleSteps(placeIdx, "guide").length ? roleSteps(placeIdx, "guide") : guideSteps(placeIdx), "guide");
      return;
    }
    if (q("[data-wl-guide]")) { startDlg(guideSteps(placeIdx), "guide"); return; }
    if (q("[data-wl-quinn]")) { startDlg(criticSteps(placeIdx), "critic"); return; }
    if (q("[data-wl-cast]")) { modalOpen = true; render(); return; }
    if (q("[data-wl-read]")) { openPartFlow(); return; }
    const lead = q("[data-wl-lead]");
    if (lead) { leadAction(lead.dataset.wlLead); return; }
    const ask = q("[data-wl-ask]");
    if (ask) { answerAsk(+ask.dataset.wlAsk); return; }
    if (q("[data-wl-next]")) {
      if (!dlg) return;
      if (dlg.i < dlg.steps.length - 1) { dlg.i++; render(); }
      else finishDlg();
      return;
    }
  };
  const onKey = (e) => {
    if (el.hidden || destroyed) return;
    if (e.key !== "Escape") return;
    if (modalOpen) { modalOpen = false; render(); return; }
    if (view === "place") showMap();
    else if (view === "notebook") showMap();
    else api.close();
  };
  el.addEventListener("click", onClick);
  document.addEventListener("keydown", onKey);

  const api = {
    el,
    open(viewArg, idx) {
      if (destroyed) return;
      if (viewArg === "place" || viewArg === "scene") enterPlace(Number.isInteger(idx) ? idx : placeIdx);
      else if (viewArg === "notebook") { view = "notebook"; dlg = null; }
      else if (viewArg === "map") { view = "map"; dlg = null; }
      el.hidden = false;
      if (!embedded) {
        document.documentElement.style.overflow = "hidden";
        document.documentElement.classList.add("worldon");
      }
      render();
    },
    close() {
      el.hidden = true;
      if (!embedded) {
        document.documentElement.style.overflow = "";
        document.documentElement.classList.remove("worldon");
      }
    },
    destroy() {
      destroyed = true;
      el.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      api.close();
      if (createdEl) el.remove();
    },
    markRead(i) {
      const idx = Number.isInteger(i) ? i : placeIdx;
      if (idx < 0 || idx >= places.length) return false;
      const first = !state.clear[pKey(idx)];
      if (first) {
        state.clear[pKey(idx)] = 1;
        save(); progress();
        toast(`📒 New clue: ${plainTitle(places[idx].name) || places[idx].name}`);
      }
      if (view === "place" && placeIdx === idx && !el.hidden) {
        dlg = { steps: debriefSteps(idx), i: 0, src: null };
        render();
      } else if (!el.hidden) render();
      return first;
    },
    state() { return structuredClone(state); },
    reset() {
      state = { v: 1, talk: {}, clear: {}, deck: {}, hud: {}, gen: {} };
      dlg = null; modalOpen = false;
      save(); progress(); render();
    },
  };

  render();
  return api;
}
