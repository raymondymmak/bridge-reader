/* Library loader seam (plan §5): merge one JSON story into the reader's
   live globals (TEXTS/CARDS/BG/SEC/ROLE/STRUCT/GSENT/XRAY/VIEWS/TITLE_ZH),
   compiling regex sources (secs[].keys[][1], xray[*].check) with "i".
   A story-local `gs`/`dp` lives on the paragraph itself, so GIST/DEEP are
   accepted in the bag for symmetry but only written when a paragraph has
   no gs/dp of its own. Collisions follow V13: duplicate story id, or a
   card id redefined with a different `def`, throws. */

const clonePara = p => ({ ...p, dp: p.dp ? { ...p.dp, link: p.dp.link ? [...p.dp.link] : p.dp.link } : p.dp });

export function applyStory(story, bag) {
  const { TEXTS, CARDS, BG, SEC, ROLE, STRUCT, GSENT, XRAY, VIEWS, TITLE_ZH, GIST, DEEP } = bag || {};
  if (!story || typeof story.id !== "string" || !story.id) throw new Error("applyStory: story has no id");
  if (TEXTS[story.id]) throw new Error(`applyStory(${story.id}): duplicate story id (already in TEXTS)`);
  const text = story.text || {};
  for (const [cid, card] of Object.entries(story.cards || {})) {
    const prior = CARDS[cid];
    if (prior && prior.def !== card.def)
      throw new Error(`applyStory(${story.id}): card "${cid}" collides with a different def (V13)`);
  }
  Object.assign(CARDS, story.cards || {});
  Object.assign(BG, story.bg || {});
  for (const [xid, xr] of Object.entries(story.xray || {})) {
    if (XRAY[xid]) throw new Error(`applyStory(${story.id}): xray id "${xid}" already exists`);
    XRAY[xid] = { ...xr, check: new RegExp(xr.check, "i") };
  }
  TEXTS[story.id] = {
    id: story.id,
    genre: text.genre, short: text.short, gcol: text.gcol, src: text.src,
    title: text.title, by: text.by, note: text.note,
    paras: (story.paras || []).map(clonePara),
  };
  if (text.titleZh) TITLE_ZH[story.id] = text.titleZh;
  if (story.views) Object.assign(VIEWS, story.views);
  const secs = (story.secs || []).map(sec => ({
    ...sec,
    keys: (sec.keys || []).map(([label, src]) => [label, new RegExp(src, "i")]),
  }));
  if (secs.length) SEC[story.id] = secs;
  if (story.role) ROLE[story.id] = story.role;
  if (story.struct) STRUCT[story.id] = story.struct;
  if (story.gsent) GSENT[story.id] = story.gsent;
  (TEXTS[story.id].paras || []).forEach((p, i) => {
    if (GIST && p.gs === undefined && GIST[story.id + i] !== undefined) p.gs = GIST[story.id + i];
    if (DEEP && p.dp === undefined && DEEP[story.id + i] !== undefined) p.dp = DEEP[story.id + i];
  });
  return [story.id];
}

export function applyAll(stories, bag) {
  const ids = [], errors = [];
  for (const story of stories || []) {
    try { ids.push(...applyStory(story, bag)); }
    catch (e) { errors.push({ code: "V13", path: story && story.id ? story.id : "?", message: String(e && e.message || e), hint: "fix the story JSON or remove the collision, then rebuild" }); }
  }
  return { ids, errors };
}
