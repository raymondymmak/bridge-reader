// World-block validation glue for tools/library/validate.mjs.
// The generic story-world engine (site/js/world/engine.js, BRID-4) owns
// validateWorld; this module re-exports it so the validator can dynamic-
// import it without a hard dependency. Path matters: from tools/library/
// the engine is ../../site/js/world/engine.js (BRID-7: ../site/... silently
// degrades to a warning and leaves world blocks unvalidated).
export { validateWorld } from "../../site/js/world/engine.js";
