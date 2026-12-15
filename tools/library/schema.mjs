// JSON Schema (draft 2020-12) for the story document in plan §3.
// The canonical copy lives at content/schema/story.schema.json; this module
// loads it (falling back to the embedded copy) and reports structural
// violations as V1 issues. Validation here is dependency-free on purpose:
// the site stays buildless and the validator must run with plain node.
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const SCHEMA_PATH = join(here, "..", "..", "content", "schema", "story.schema.json");

export function loadSchema() {
  try {
    if (existsSync(SCHEMA_PATH)) return JSON.parse(readFileSync(SCHEMA_PATH, "utf8"));
  } catch { /* fall through */ }
  return EMBEDDED_SCHEMA;
}

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const typeOf = (v) => (Array.isArray(v) ? "array" : v === null ? "null" : typeof v);

// Minimal 2020-12 subset: $ref (#/$defs/...), enum, const, type, required,
// properties, additionalProperties(false), items, pattern, min/maxLength,
// min/maxItems, minimum. Unknown keywords are ignored (validator V-checks
// own the deeper invariants).
export function validateAgainstSchema(instance, schema, path = "$", issues = [], root = schema) {
  const push = (code, p, message, hint) => issues.push({ code, path: p, message, hint: hint || "see plan §3/§6" });
  let sch = schema;
  if (sch && typeof sch.$ref === "string" && sch.$ref.startsWith("#/$defs/")) {
    const name = sch.$ref.slice("#/$defs/".length);
    sch = root.$defs?.[name];
    if (!sch) { push("V1", path, `unresolved $ref ${schema.$ref}`); return issues; }
  }
  if (!sch || typeof sch !== "object") return issues;
  if (sch.const !== undefined && instance !== sch.const) push("V1", path, `expected constant ${JSON.stringify(sch.const)}, got ${JSON.stringify(instance)}`);
  if (Array.isArray(sch.enum) && !sch.enum.includes(instance)) push("V1", path, `value ${JSON.stringify(instance)} not in enum ${JSON.stringify(sch.enum)}`);
  if (sch.type) {
    const types = Array.isArray(sch.type) ? sch.type : [sch.type];
    const ok = types.some((t) => {
      if (t === "object") return isObj(instance);
      if (t === "array") return Array.isArray(instance);
      if (t === "string") return typeof instance === "string";
      if (t === "number") return typeof instance === "number";
      if (t === "integer") return Number.isInteger(instance);
      if (t === "boolean") return typeof instance === "boolean";
      if (t === "null") return instance === null;
      return false;
    });
    if (!ok) { push("V1", path, `expected type ${types.join("|")}, got ${typeOf(instance)}`); return issues; }
  }
  if (typeof instance === "string") {
    if (sch.pattern && !new RegExp(sch.pattern).test(instance)) push("V1", path, `string ${JSON.stringify(instance)} does not match pattern ${sch.pattern}`);
    if (sch.minLength !== undefined && instance.length < sch.minLength) push("V1", path, `string shorter than ${sch.minLength} chars`);
    if (sch.maxLength !== undefined && instance.length > sch.maxLength) push("V1", path, `string longer than ${sch.maxLength} chars`);
  }
  if (typeof instance === "number") {
    if (sch.minimum !== undefined && instance < sch.minimum) push("V1", path, `value ${instance} below minimum ${sch.minimum}`);
    if (sch.maximum !== undefined && instance > sch.maximum) push("V1", path, `value ${instance} above maximum ${sch.maximum}`);
  }
  if (Array.isArray(instance)) {
    if (sch.minItems !== undefined && instance.length < sch.minItems) push("V1", path, `array has ${instance.length} items, min ${sch.minItems}`);
    if (sch.maxItems !== undefined && instance.length > sch.maxItems) push("V1", path, `array has ${instance.length} items, max ${sch.maxItems}`);
    if (sch.items) instance.forEach((item, i) => validateAgainstSchema(item, sch.items, `${path}[${i}]`, issues, root));
    if (sch.prefixItems && Array.isArray(sch.prefixItems)) {
      sch.prefixItems.forEach((s2, i) => { if (i < instance.length) validateAgainstSchema(instance[i], s2, `${path}[${i}]`, issues, root); });
    }
  }
  if (isObj(instance) && (sch.properties || sch.required)) {
    for (const req of sch.required || []) {
      if (!(req in instance)) push("V1", path, `missing required field "${req}"`);
    }
    const props = sch.properties || {};
    for (const [k, sub] of Object.entries(props)) {
      if (k in instance) validateAgainstSchema(instance[k], sub, `${path}.${k}`, issues, root);
    }
    if (sch.additionalProperties === false) {
      for (const k of Object.keys(instance)) {
        if (!(k in props)) push("V1", path, `unexpected field "${k}" (additionalProperties:false)`);
      }
    } else if (isObj(sch.additionalProperties)) {
      for (const k of Object.keys(instance)) {
        if (!(k in props)) validateAgainstSchema(instance[k], sch.additionalProperties, `${path}.${k}`, issues, root);
      }
    }
  }
  return issues;
}

export function validateStorySchema(story) {
  const schema = loadSchema();
  return validateAgainstSchema(story, schema);
}

const EMBEDDED_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "bridge-reader.story/1",
  title: "Bridge Reader story",
  type: "object",
  required: ["schema", "id", "band", "text", "paras", "cards", "bg", "secs", "struct", "role", "gsent", "xray", "views", "source", "license"],
  additionalProperties: false,
  properties: {
    schema: { const: "bridge-reader.story/1" },
    id: { type: "string", pattern: "^[a-z0-9][a-z0-9-]*$", minLength: 1 },
    band: { enum: ["A", "B", "C"] },
    bandBasis: { enum: ["original", "plain"], default: "original" },
    text: {
      type: "object", additionalProperties: false,
      required: ["genre", "short", "gcol", "src", "title", "titleZh", "by", "note"],
      properties: {
        genre: { type: "string", minLength: 1 }, short: { type: "string", minLength: 1 },
        gcol: { enum: ["--l1", "--l2", "--accent", "--coin", "--legend", "--bad", "--hi", "--old"] },
        src: { type: "string", minLength: 1 }, title: { type: "string", minLength: 1 },
        titleZh: { type: "string", minLength: 1 }, by: { type: "string", minLength: 1 }, note: { type: "string" },
      },
    },
    paras: {
      type: "array", minItems: 6, maxItems: 30,
      items: {
        type: "object", additionalProperties: false,
        properties: {
          x: { type: "string" }, gs: { type: "string" }, zh: { type: "string" },
          h: { type: "string" }, kicker: { type: "string" }, omitBefore: { type: "string" },
          xr: { type: "string" }, title: { type: "boolean" },
          dp: {
            type: "object", additionalProperties: false, required: ["q"],
            properties: {
              q: { type: "string" }, a: { type: "string" }, more: { type: "string" },
              link: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 2 },
            },
          },
          views: { type: "string" }, dlg: { type: "boolean" },
        },
      },
    },
    cards: {
      type: "object",
      additionalProperties: {
        type: "object", additionalProperties: false,
        required: ["word", "pos", "rar", "def", "zh", "ex", "parts", "ladder"],
        properties: {
          word: { type: "string", minLength: 1 }, pos: { type: "string", minLength: 1 },
          rar: { enum: ["common", "rare", "legendary"] },
          def: { type: "string", minLength: 1 }, zh: { type: "string", minLength: 1 },
          ex: { type: "string" }, parts: { type: "string" },
          ladder: { type: "array", items: { type: "string" }, minItems: 4, maxItems: 4 },
        },
      },
    },
    bg: {
      type: "object",
      additionalProperties: {
        type: "object", additionalProperties: false, required: ["h", "p", "q"],
        properties: { h: { type: "string", minLength: 1 }, p: { type: "string", minLength: 1 }, q: { type: "string", minLength: 1 } },
      },
    },
    secs: {
      type: "array", minItems: 1,
      items: {
        type: "object", additionalProperties: false,
        required: ["id", "t", "paras", "look", "logic", "keys", "model"],
        properties: {
          id: { type: "string", pattern: "^[a-z0-9][a-z0-9-]*$" }, t: { type: "string", minLength: 1 },
          paras: { type: "array", items: { type: "integer", minimum: 0 }, minItems: 1 },
          look: { type: "string", minLength: 1 },
          logic: {
            type: "object", additionalProperties: false, required: ["q", "o", "a", "why"],
            properties: {
              q: { type: "string", minLength: 1 },
              o: { type: "array", items: { type: "string" }, minItems: 2 },
              a: { type: "integer", minimum: 0 }, why: { type: "string", minLength: 1 },
            },
          },
          keys: { type: "array", items: { type: "array", prefixItems: [{ type: "string" }, { type: "string" }], minItems: 2, maxItems: 2 }, minItems: 1 },
          model: { type: "string", minLength: 1 },
        },
      },
    },
    struct: {
      type: "object",
      additionalProperties: { type: "array", items: { type: "array", prefixItems: [{ type: "string" }, { type: "string" }], minItems: 2, maxItems: 2 } },
    },
    role: {
      type: "object",
      additionalProperties: { type: "array", prefixItems: [{ type: "string" }, { type: "string" }], minItems: 2, maxItems: 2 },
    },
    gsent: {
      type: "object",
      additionalProperties: { type: "array", items: { type: "string" } },
    },
    xray: {
      type: "object",
      additionalProperties: {
        type: "object", additionalProperties: false,
        required: ["name", "chunks", "pattern", "tip", "try", "check"],
        properties: {
          name: { type: "string", minLength: 1 },
          chunks: { type: "array", items: { type: "array", prefixItems: [{ type: "string" }, { type: "string" }, { type: "integer", minimum: 0 }], minItems: 3, maxItems: 3 }, minItems: 1 },
          pattern: { type: "string", minLength: 1 }, tip: { type: "string", minLength: 1 },
          try: { type: "string" }, check: { type: "string", minLength: 1 },
        },
      },
    },
    views: { type: "object", additionalProperties: { type: "array", items: { type: "array", prefixItems: [{ type: "string" }, { type: "string" }], minItems: 2, maxItems: 2 } } },
    world: { type: "object" },
    source: {
      type: "object", additionalProperties: false,
      required: ["url", "publisher", "edition", "authorDeathYear", "published", "excerptNote"],
      properties: {
        url: { type: "string" }, publisher: { type: "string" }, edition: { type: "string" },
        authorDeathYear: { type: "integer" }, published: { type: "integer" }, excerptNote: { type: "string" },
      },
    },
    license: {
      type: "object", additionalProperties: false,
      required: ["status", "basis", "attribution", "shareAlike", "reviewedBy", "reviewedAt"],
      properties: {
        status: { enum: ["public-domain-us", "public-domain-us-gov", "public-domain-worldwide", "cc0", "cc-by-4.0", "cc-by-sa-4.0"] },
        basis: { type: "string", minLength: 8 }, attribution: { type: "string", minLength: 1 },
        shareAlike: { type: "boolean" }, reviewedBy: { type: "string", minLength: 1 }, reviewedAt: { type: "string", minLength: 1 },
      },
    },
    review: {
      type: "object", additionalProperties: false,
      properties: {
        pass: { type: "integer", minimum: 0 }, by: { type: "string" }, at: { type: "string" },
        findingsClosed: { type: "integer", minimum: 0 },
      },
    },
  },
};
