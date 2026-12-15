/* Generic story-world art kit (plan D3).
   Deterministic inline-SVG scene builders keyed by world.style, in the same
   visual language as the bespoke NYT world in app.js (WART/WLOOK):
   1000x560 scenes, 1000x700 maps, flat shapes, #1B1530 ink outlines,
   Bricolage Grotesque labels, the same character-figure shapes.
   No external images, no network calls, no Math.random — every jitter is
   derived from a string seed, so the same place always draws the same art. */

const esc = (t) =>
  String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function hashStr(s) {
  let h = 2166136261;
  const str = String(s || "");
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
/* deterministic 0..1 jitter from a seed + index */
const jit = (seed, i) => (hashStr(seed + "#" + i) % 1000) / 1000;
const pick = (arr, seed, i = 0) => arr[Math.floor(jit(seed, i) * arr.length) % arr.length];

/* gradient ids must be unique across every inline SVG on the page */
let uidC = 0;
const uid = () => "wg" + ++uidC;

const INK = "#1B1530";
const FONT = "Bricolage Grotesque,system-ui,sans-serif";
const txt = (x, y, t, size, color, weight, anchor, rot) =>
  `<text x="${x}" y="${y}" font-family="${FONT}" font-weight="${weight || 800}" font-size="${size}" fill="${color}" text-anchor="${anchor || "middle"}"${rot ? ` transform="rotate(${rot} ${x} ${y})"` : ""}>${esc(t)}</text>`;
const clipLabel = (t, n = 26) => {
  const s = String(t || "");
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
};

/* ---------- character figures (same shapes as app.js wFig/wFace) ---------- */
function fig(o) {
  const s = o.skin || "#F1C9A5", hr = o.hair || "#3B2A20", top = o.top || "#3D6FD8", bot = o.bot || "#2B2F4A";
  let g = `<ellipse cx="0" cy="2" rx="30" ry="6" fill="rgba(0,0,0,.18)"/>`;
  g += `<rect x="-14" y="-46" width="11" height="46" rx="4" fill="${bot}"/><rect x="3" y="-46" width="11" height="46" rx="4" fill="${bot}"/>`;
  g += `<ellipse cx="-9" cy="-1" rx="9" ry="4" fill="#222"/><ellipse cx="9" cy="-1" rx="9" ry="4" fill="#222"/>`;
  g += `<rect x="-32" y="-98" width="11" height="48" rx="5" fill="${top}"/><circle cx="-26" cy="-48" r="6" fill="${s}"/>`;
  g += `<rect x="21" y="-98" width="11" height="48" rx="5" fill="${top}"/><circle cx="26" cy="-48" r="6" fill="${s}"/>`;
  if (o.cane) g += `<path d="M-26 -48 L-30 0" stroke="#5B3A29" stroke-width="5" stroke-linecap="round"/>`;
  g += `<rect x="-22" y="-104" width="44" height="64" rx="16" fill="${top}"/>`;
  if (o.apron) g += `<rect x="-16" y="-84" width="32" height="44" rx="6" fill="#fff"/>`;
  if (o.tie) {
    g += `<path d="M-8 -104 L0 -96 L8 -104 Z" fill="#fff"/><path d="M-3 -97 L3 -97 L5 -74 L0 -68 L-5 -74Z" fill="${o.tie}"/>`;
  }
  if (o.hood) g += `<path d="M-18 -104 q18 14 36 0" stroke="rgba(0,0,0,.25)" stroke-width="5" fill="none"/>`;
  if (o.clip) g += `<rect x="14" y="-80" width="22" height="28" rx="3" fill="#F7F1DE" stroke="${INK}" stroke-width="2"/>`;
  if (o.style === "long")
    g += `<path d="M-25 -128 q-6 34 2 50 l12 0 q-8 -22 -3 -44z M25 -128 q6 34 -2 50 l-12 0 q8 -22 3 -44z" fill="${hr}"/>`;
  g += `<circle cx="0" cy="-126" r="23" fill="${s}"/>`;
  const st = o.style || "short";
  if (st === "short" || st === "long" || st === "bun")
    g += `<path d="M-24 -128 a24 24 0 0 1 48 0 q-10 -12 -24 -10 q-15 -2 -24 10z" fill="${hr}"/>`;
  if (st === "bun") g += `<circle cx="0" cy="-153" r="10" fill="${hr}"/>`;
  if (st === "bald")
    g += `<path d="M-23 -122 q-2 -10 4 -16 l4 10z M23 -122 q2 -10 -4 16 l-4 10z" fill="${hr}"/>`;
  if (st === "curly")
    g += [[-18, -138], [-6, -146], [8, -146], [19, -137], [-22, -126], [22, -126]]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="${hr}"/>`).join("");
  if (st === "side") g += `<path d="M-24 -126 a24 24 0 0 1 48 -4 q-26 -16 -48 4z" fill="${hr}"/>`;
  if (o.beret) g += `<ellipse cx="2" cy="-146" rx="22" ry="8" fill="${o.beret}"/><circle cx="2" cy="-154" r="3" fill="${o.beret}"/>`;
  g += `<circle cx="-8" cy="-126" r="2.8" fill="${INK}"/><circle cx="8" cy="-126" r="2.8" fill="${INK}"/>`;
  g += `<circle cx="-13" cy="-117" r="4" fill="#F29B9B" opacity=".5"/><circle cx="13" cy="-117" r="4" fill="#F29B9B" opacity=".5"/>`;
  if (o.mood === "cross") {
    g += `<path d="M-13 -134 l9 3 M13 -134 l-9 3" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/><path d="M-6 -112 h12" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`;
  } else if (o.mood === "o") g += `<circle cx="0" cy="-112" r="4" fill="${INK}"/>`;
  else g += `<path d="M-7 -114 q7 6 14 0" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
  if (o.glasses) {
    g += `<circle cx="-8" cy="-126" r="7" fill="none" stroke="${INK}" stroke-width="2"/><circle cx="8" cy="-126" r="7" fill="none" stroke="${INK}" stroke-width="2"/><path d="M-1 -126 h2" stroke="${INK}" stroke-width="2"/>`;
  }
  if (o.wrinkle) g += `<path d="M-16 -132 q3 -2 6 0 M10 -132 q3 -2 6 0" stroke="#9A7B66" stroke-width="1.5" fill="none"/>`;
  return g;
}
export const figureSVG = (look, x, y, s) =>
  `<g transform="translate(${x} ${y}) scale(${s || 1})">${fig(look || {})}</g>`;
export const faceSVG = (look) =>
  `<svg viewBox="-34 -162 68 68" aria-hidden="true">${fig(Object.assign({}, look, { sign: null }))}</svg>`;

/* where the guide and critic stand in every generic scene (engine hotspots align to this) */
export const CAST_SPOTS = [
  { role: "guide", x: 185, y: 540, s: 1.12 },
  { role: "critic", x: 815, y: 540, s: 1.08 },
];

/* Default looks keep visual continuity with Nova/Quinn; a named cast member
   gets a deterministic varied look from their name; cast.look overrides. */
const SKINS = ["#F1C9A5", "#C99A74", "#8D5B3E", "#E8B88F", "#6E4526", "#F6D7B8"];
const HAIRS = ["#2B1E16", "#4A3524", "#1B1206", "#8A4B2A", "#3B2A20", "#6B3E1E"];
const HAIRSTYLES = ["short", "long", "bun", "curly", "side"];
const DEFAULT_LOOKS = {
  guide: { skin: "#8D5B3E", hair: "#1B1206", style: "curly", top: "#14A098", bot: "#2B2F4A", clip: true },
  critic: { skin: "#F1C9A5", hair: "#6B3E1E", style: "side", top: "#5B3FA8", bot: "#1E2A4A", glasses: true, tie: "#F2C14E" },
};
export function defaultLook(role, castEntry, style) {
  const base = Object.assign({}, DEFAULT_LOOKS[role === "critic" ? "critic" : "guide"]);
  const name = castEntry && castEntry.name;
  if (name) {
    const h = hashStr(name);
    base.skin = SKINS[h % SKINS.length];
    base.hair = HAIRS[(h >> 3) % HAIRS.length];
    base.style = HAIRSTYLES[(h >> 5) % HAIRSTYLES.length];
    const tops = style === "explainer" ? ["#2E86D6", "#14A098", "#5B3FA8", "#2FA67A"] : ["#14A098", "#2FA67A", "#F2A93B", "#E05D5D", "#8E5BD8"];
    base.top = tops[(h >> 8) % tops.length];
  }
  if (castEntry && castEntry.look && typeof castEntry.look === "object")
    Object.assign(base, castEntry.look);
  return base;
}

/* ---------- shared scene pieces ---------- */
function tree(x, y, s, seed, i) {
  const c1 = pick(["#2F7A55", "#3E9A68", "#256346"], seed, i);
  const c2 = pick(["#3E9A68", "#57B477", "#2F7A55"], seed, i + 40);
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <rect x="-9" y="-120" width="18" height="120" rx="6" fill="#6B4E3D"/>
    <path d="M0 -110 q26 -30 52 -26 M0 -90 q-26 -24 -48 -18" stroke="#6B4E3D" stroke-width="9" fill="none" stroke-linecap="round"/>
    <circle cx="0" cy="-150" r="58" fill="${c1}"/><circle cx="-42" cy="-118" r="38" fill="${c2}"/><circle cx="44" cy="-120" r="40" fill="${c1}"/>
    ${[0, 1, 2, 3].map((k) => `<circle cx="${-30 + jit(seed, i * 7 + k) * 60}" cy="${-168 + jit(seed, i * 7 + k + 3) * 70}" r="7" fill="#FFE07A"/>`).join("")}
  </g>`;
}
function fence(x, y, w) {
  let s = `<rect x="${x}" y="${y}" width="${w}" height="26" fill="#8B5E3C"/>`;
  for (let px = x; px < x + w; px += 46)
    s += `<rect x="${px}" y="${y - 16}" width="12" height="58" rx="3" fill="#7A5A46"/>`;
  return s;
}
function signBoard(x, y, label, icon, seed) {
  const w = 300;
  return `<g transform="translate(${x} ${y})">
    <rect x="18" y="34" width="14" height="86" fill="#6B4E3D"/><rect x="${w - 32}" y="34" width="14" height="86" fill="#6B4E3D"/>
    <rect x="0" y="0" width="${w}" height="52" rx="8" fill="#A8743F" stroke="#6B4E3D" stroke-width="4"/>
    ${icon ? txt(34, 35, icon, 26, "#fff") : ""}
    ${txt(icon ? w / 2 + 14 : w / 2, 36, clipLabel(label, icon ? 20 : 24), 23, "#FFF6E0")}
  </g>`;
}
function flowers(seed, n, y0, y1) {
  let s = "";
  for (let i = 0; i < n; i++) {
    const x = 30 + jit(seed, 100 + i) * 940, y = y0 + jit(seed, 200 + i) * (y1 - y0);
    s += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="4" fill="${pick(["#FF8FB5", "#FFE07A", "#FFFFFF", "#F2A93B"], seed, i)}"/>`;
  }
  return s;
}

/* ---------- fable scenes ---------- */
function fableGrove(seed, label, icon) {
  const g = uid();
  let s = `<defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#AEE0F5"/><stop offset="1" stop-color="#FFF3D6"/></linearGradient></defs>
  <rect width="1000" height="560" fill="url(#${g})"/>
  <circle cx="865" cy="82" r="42" fill="#FFE07A"/><circle cx="865" cy="82" r="58" fill="#FFE07A" opacity=".3"/>
  ${[0, 1, 2].map((i) => `<g fill="#FFFFFF" opacity=".85"><ellipse cx="${140 + i * 300}" cy="${64 + (i % 2) * 26}" rx="62" ry="20"/><ellipse cx="${176 + i * 300}" cy="${52 + (i % 2) * 26}" rx="44" ry="18"/></g>`).join("")}
  <path d="M0 380 Q 250 300 520 360 T 1000 340 V560 H0Z" fill="#8FD08A"/>
  <path d="M0 450 Q 300 400 600 445 T 1000 430 V560 H0Z" fill="#57B477"/>
  <path d="M430 560 Q 480 470 560 440 Q 640 470 690 560Z" fill="#E9DDB6"/>
  ${tree(96, 452, 1.15, seed, 1)}${tree(905, 446, 1.0, seed, 2)}${tree(jit(seed, 7) > .5 ? 760 : 240, 420, .8, seed, 3)}
  ${fence(560, 392, 330)}
  <g fill="#2F7A55"><ellipse cx="340" cy="470" rx="70" ry="22"/><ellipse cx="700" cy="486" rx="86" ry="24"/></g>
  ${flowers(seed, 26, 470, 545)}
  ${signBoard(46, 36, label, icon, seed)}`;
  return s;
}
function fableVineyard(seed, label, icon) {
  const g = uid();
  const row = (y, sc, c) => {
    let s = "";
    for (let i = 0; i < 7; i++) {
      const x = 70 + i * 145 + jit(seed, i + y) * 18;
      s += `<rect x="${x}" y="${y - 62 * sc}" width="${10 * sc}" height="${62 * sc}" fill="#6B4E3D"/>
        <circle cx="${x + 5 * sc}" cy="${y - 78 * sc}" r="${30 * sc}" fill="${c}"/><circle cx="${x - 18 * sc}" cy="${y - 62 * sc}" r="${22 * sc}" fill="${c}" opacity=".85"/>
        ${[0, 1, 2].map((k) => `<circle cx="${x + (jit(seed, i * 3 + k + y) * 36 - 12) * sc}" cy="${y - (58 + jit(seed, i * 3 + k + 9 + y) * 26) * sc}" r="${6 * sc}" fill="#7B3FA0"/>`).join("")}`;
    }
    return s;
  };
  let s = `<defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD9A0"/><stop offset="1" stop-color="#FFF0D9"/></linearGradient></defs>
  <rect width="1000" height="560" fill="url(#${g})"/>
  <circle cx="110" cy="76" r="38" fill="#FFC95E"/>
  <path d="M0 330 Q 500 290 1000 330 V560 H0Z" fill="#C9B083"/>
  ${row(360, .62, "#7FB069")}${row(430, .85, "#6FA85F")}${row(510, 1.12, "#5E9A52")}
  <rect y="486" width="1000" height="74" fill="#A98A5F"/>
  <path d="M465 560 Q 490 520 500 492 Q 512 520 538 560Z" fill="#E9DDB6"/>
  ${flowers(seed, 12, 500, 545)}
  ${signBoard(610, 34, label, icon, seed)}`;
  return s;
}
function fableClearing(seed, label, icon) {
  let s = `<rect width="1000" height="560" fill="#FFDFB0"/>
  <circle cx="500" cy="120" r="300" fill="#FFE9C4"/>
  <path d="M0 400 Q 320 350 640 395 T 1000 380 V560 H0Z" fill="#9AD67E"/>
  <path d="M0 470 Q 400 430 1000 460 V560 H0Z" fill="#6FB95C"/>
  ${tree(880, 452, 1.2, seed, 5)}${tree(70, 436, .95, seed, 6)}
  <ellipse cx="500" cy="512" rx="170" ry="30" fill="#8A6A46"/>
  <rect x="452" y="468" width="96" height="44" rx="8" fill="#A8743F"/>
  ${[0, 1, 2].map((i) => `<g transform="translate(${300 + i * 190} ${512})"><rect x="-7" y="-26" width="14" height="26" fill="#FFF6E0"/><path d="M-24 -26 a24 20 0 0 1 48 0z" fill="#D6453D"/><circle cx="-9" cy="-36" r="4" fill="#fff"/><circle cx="8" cy="-32" r="4" fill="#fff"/></g>`).join("")}
  ${fence(120, 430, 250)}
  ${flowers(seed, 30, 470, 548)}
  ${signBoard(330, 30, label, icon, seed)}`;
  return s;
}

/* ---------- explainer scenes ---------- */
function explainerStudio(seed, label, icon) {
  let s = `<rect width="1000" height="560" fill="#E8ECF5"/>
  <rect y="440" width="1000" height="120" fill="#C5CDDE"/>
  <rect x="230" y="70" width="540" height="300" rx="12" fill="#FFFFFF" stroke="#2B3550" stroke-width="6"/>
  <path d="M270 320 L380 250 L480 285 L600 170 L730 205" stroke="#2E86D6" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M270 320 L380 290 L520 310 L730 260" stroke="#D6453D" stroke-width="5" fill="none" stroke-dasharray="10 8" stroke-linecap="round"/>
  ${[270, 380, 480, 600, 730].map((x, i) => `<circle cx="${x}" cy="${[320, 250, 285, 170, 205][i]}" r="8" fill="#1B1530"/>`).join("")}
  ${txt(500, 120, clipLabel(label, 24), 30, "#1B1530")}
  ${txt(352, 348, "check it", 17, "#2E86D6", 700)}${txt(648, 240, "so what?", 17, "#D6453D", 700)}
  <rect x="120" y="430" width="760" height="26" rx="6" fill="#8B5E3C"/>
  <rect x="170" y="456" width="16" height="52" fill="#6B4E3D"/><rect x="814" y="456" width="16" height="52" fill="#6B4E3D"/>
  <rect x="300" y="404" width="110" height="26" rx="3" fill="#F7F1DE" stroke="#bbb" transform="rotate(-5 355 417)"/>
  <g transform="translate(680 400)"><rect x="-8" y="0" width="16" height="34" fill="#2B3550"/><path d="M-30 2 a34 26 0 0 1 60 0z" fill="#F2C14E"/><circle cx="0" cy="6" r="6" fill="#FFF3C4"/></g>
  <rect x="40" y="60" width="130" height="180" rx="6" fill="#9CC3E0" stroke="#fff" stroke-width="5"/><path d="M105 60 V240 M40 150 H170" stroke="#fff" stroke-width="4"/>
  <rect x="830" y="60" width="130" height="180" rx="6" fill="#FFF4CC" stroke="#fff" stroke-width="5"/>
  ${txt(895, 150, icon || "?", 44, "#1B1530")}${txt(895, 196, clipLabel(label, 14), 15, "#6B5320", 700)}
  ${signBoard(46, 300, "", "", seed).replace(/<rect x="0" y="0"[^>]*><\/rect>/, "").replace(/<text[^>]*><\/text>/g, "")}`;
  return s;
}
function explainerLab(seed, label, icon) {
  const flask = (x, y, c, sc) =>
    `<g transform="translate(${x} ${y}) scale(${sc})"><path d="M-8 -52 h16 l4 22 l20 52 a8 8 0 0 1 -8 11 h-48 a8 8 0 0 1 -8 -11 l20 -52z" fill="#DCEFFB" stroke="#2B3550" stroke-width="4"/><path d="M-22 12 h44 l8 18 a8 8 0 0 1 -8 11 h-44 a8 8 0 0 1 -8 -11z" fill="${c}"/><circle cx="-8" cy="26" r="4" fill="#fff" opacity=".7"/><circle cx="9" cy="18" r="3" fill="#fff" opacity=".7"/></g>`;
  let s = `<rect width="1000" height="560" fill="#DDE8F2"/>
  <rect y="430" width="1000" height="130" fill="#93A5BC"/>
  ${[0, 1, 2].map((r) => `<rect x="60" y="${70 + r * 96}" width="240" height="12" fill="#6B7FA8"/>${[0, 1, 2, 3].map((c) => flask(96 + c * 62, 66 + r * 96, ["#2FA67A", "#2E86D6", "#F2A93B", "#D6453D"][(c + r) % 4], .62)).join("")}`).join("")}
  <rect x="640" y="70" width="300" height="280" rx="12" fill="#FFFFFF" stroke="#2B3550" stroke-width="6"/>
  <circle cx="790" cy="190" r="62" fill="none" stroke="#C9A227" stroke-width="16"/>
  ${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="778" y="${108 + (i % 2) * 140}" width="24" height="30" rx="6" fill="#C9A227" transform="rotate(${i * 60} 790 190)"/>`).join("")}
  <circle cx="790" cy="190" r="20" fill="#2B3550"/>
  ${txt(790, 300, clipLabel(label, 20), 24, "#1B1530")}
  ${flask(480, 452, "#2FA67A", 1.25)}${flask(560, 470, "#2E86D6", .95)}
  <rect x="380" y="488" width="240" height="20" rx="5" fill="#8B5E3C"/>
  ${txt(430, 140, icon || "?", 40, "#1B1530")}`;
  return s;
}
function explainerRoute(seed, label, icon) {
  let s = `<rect width="1000" height="560" fill="#F2EAD8"/>
  <rect x="90" y="50" width="820" height="360" rx="14" fill="#FFFFFF" stroke="#2B3550" stroke-width="6"/>
  <path d="M150 330 C 300 220 380 300 500 210 C 620 120 700 200 850 130" stroke="#D6453D" stroke-width="6" fill="none" stroke-dasharray="12 10" stroke-linecap="round"/>
  ${[[150, 330], [380, 268], [540, 196], [850, 130]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="13" fill="#F2C14E" stroke="#1B1530" stroke-width="3"/><text x="${x}" y="${y + 6}" text-anchor="middle" font-size="15" font-weight="800" font-family="${FONT}" fill="#1B1530">${i + 1}</text>`).join("")}
  ${txt(500, 100, clipLabel(label, 26), 28, "#1B1530")}
  <rect y="445" width="1000" height="115" fill="#C9B083"/>
  <g transform="translate(90 360)"><rect x="0" y="0" width="10" height="110" fill="#6B4E3D"/><rect x="-8" y="-34" width="150" height="34" rx="6" fill="#A8743F"/>${txt(67, -12, "START", 18, "#FFF6E0")}</g>
  <g transform="translate(848 356)"><rect x="0" y="0" width="10" height="114" fill="#6B4E3D"/><path d="M-6 -34 h110 l-18 17 18 17 h-110z" fill="#D6453D"/>${txt(52, -12, "NEXT ▸", 17, "#fff")}</g>
  ${txt(500, 500, icon || "", 34, "#1B1530")}`;
  return s;
}

const SCENES = {
  fable: [fableGrove, fableVineyard, fableClearing],
  explainer: [explainerStudio, explainerLab, explainerRoute],
};
export const WORLD_STYLE_KEYS = Object.keys(SCENES);

/* Full 1000x560 scene <svg> including guide/critic figures.
   opts: {seed, label, icon, variant, guideLook, criticLook} */
export function sceneSVG(style, opts = {}) {
  const key = SCENES[style] ? style : "fable";
  const seed = String(opts.seed || opts.label || style);
  const variants = SCENES[key];
  let idx;
  if (typeof opts.variant === "number") idx = opts.variant;
  else {
    const named = variants.findIndex((f) => f.name.replace(/^(fable|explainer)/, "").toLowerCase() === String(opts.variant || "").toLowerCase());
    idx = named >= 0 ? named : hashStr(seed) % variants.length;
  }
  const bg = variants[((idx % variants.length) + variants.length) % variants.length](seed, opts.label || "", opts.icon || "");
  const figs = CAST_SPOTS.map((sp) =>
    figureSVG(sp.role === "critic" ? opts.criticLook : opts.guideLook, sp.x, sp.y, sp.s)).join("");
  return `<svg viewBox="0 0 1000 560" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${bg}${figs}</svg>`;
}

/* ---------- maps (1000x700) ---------- */
function dottedPath(pins) {
  if (!pins.length) return "";
  if (pins.length === 1) return `<circle cx="${pins[0].x}" cy="${pins[0].y}" r="10" fill="none" stroke="#F2C14E" stroke-width="4"/>`;
  let d = `M${pins[0].x} ${pins[0].y}`;
  for (let i = 1; i < pins.length - 1; i++) {
    const mx = (pins[i].x + pins[i + 1].x) / 2, my = (pins[i].y + pins[i + 1].y) / 2;
    d += ` Q ${pins[i].x} ${pins[i].y} ${mx.toFixed(0)} ${my.toFixed(0)}`;
  }
  const last = pins[pins.length - 1];
  d += ` L${last.x} ${last.y}`;
  return `<path d="${d}" stroke="#FFF3C4" stroke-width="7" fill="none" stroke-dasharray="2 16" stroke-linecap="round"/><path d="${d}" stroke="#8A6A10" stroke-width="2.5" fill="none" stroke-dasharray="2 16" stroke-linecap="round" opacity=".55"/>`;
}
function fableMap(seed, label, pins) {
  const g = uid();
  let trees = "";
  for (let i = 0; i < 16; i++)
    trees += tree(40 + jit(seed, 300 + i) * 920, 660 - jit(seed, 400 + i) * 560, .34 + jit(seed, 500 + i) * .3, seed, 20 + i);
  return `<defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7EC4DE"/><stop offset="1" stop-color="#4D97C2"/></linearGradient>
  <pattern id="${g}w" width="60" height="30" patternUnits="userSpaceOnUse"><path d="M0 15 q15 -10 30 0 t30 0" stroke="rgba(255,255,255,.25)" stroke-width="2" fill="none"/></pattern></defs>
  <rect width="1000" height="700" fill="url(#${g})"/><rect width="1000" height="700" fill="url(#${g}w)"/>
  <path d="M90 640 C 60 480 120 380 220 330 C 300 290 280 200 360 160 C 430 125 560 140 640 190 C 760 140 900 190 920 300 C 950 440 880 540 790 590 C 700 660 560 640 470 670 C 320 710 150 700 90 640Z" fill="#E9DDB6" stroke="#B9A77A" stroke-width="4"/>
  <path d="M180 560 C 320 500 520 520 700 460" stroke="#B9A77A" stroke-width="3" stroke-dasharray="8 8" fill="none"/>
  ${dottedPath(pins)}
  ${trees}
  ${pins.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="7" fill="#1B1530" opacity=".35"/>`).join("")}
  <circle cx="888" cy="86" r="34" fill="#FFE07A"/>
  ${label ? txt(500, 64, clipLabel(label, 34), 32, "#FFFFFF") : ""}
  ${txt(930, 660, "✦ made-up friends", 17, "#FFFFFF", 700, "end")}`;
}
function explainerMap(seed, label, pins) {
  const g = uid();
  let dots = "";
  for (let r = 0; r < 14; r++)
    for (let c = 0; c < 20; c++) dots += `<circle cx="${30 + c * 50 + (r % 2) * 24}" cy="${30 + r * 50}" r="2.4" fill="rgba(255,255,255,.18)"/>`;
  return `<defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#232B57"/><stop offset="1" stop-color="#151A40"/></linearGradient></defs>
  <rect width="1000" height="700" fill="url(#${g})"/>${dots}
  <rect x="80" y="130" width="840" height="500" rx="28" fill="#2E4A7A" stroke="#7FB0D6" stroke-width="4"/>
  <rect x="110" y="160" width="300" height="190" rx="18" fill="#3D6FD8" opacity=".45"/>
  <rect x="560" y="400" width="320" height="200" rx="18" fill="#2FA67A" opacity=".4"/>
  ${dottedPath(pins)}
  <g transform="translate(922 92)"><circle r="34" fill="none" stroke="#F2C14E" stroke-width="3"/><path d="M0 -30 L8 0 L0 30 L-8 0Z" fill="#F2C14E"/><path d="M-30 0 L0 -8 L30 0 L0 8Z" fill="#7FB0D6"/>${txt(0, -44, "N", 20, "#F2C14E")}</g>
  ${label ? txt(500, 88, clipLabel(label, 34), 32, "#FFFFFF") : ""}
  ${pins.map((p, i) => `${txt(p.x, p.y + 30, String(i + 1), 20, "#FFFFFF", 700)}`).join("")}`;
}
/* Full 1000x700 map <svg>. opts: {seed, label, pins:[{x,y}] in story order} */
export function mapSVG(style, opts = {}) {
  const pins = (opts.pins || []).filter((p) => p && isFinite(p.x) && isFinite(p.y));
  const body = style === "explainer"
    ? explainerMap(String(opts.seed || "map"), opts.label || "", pins)
    : fableMap(String(opts.seed || "map"), opts.label || "", pins);
  return `<svg viewBox="0 0 1000 700" aria-hidden="true">${body}</svg>`;
}
