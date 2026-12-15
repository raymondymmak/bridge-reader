/* Reading-level metrics: the single implementation shared by the reader
   (app.js) and the library validator (tools/library), so they cannot drift.
   Moved verbatim from app.js; bandForGrade is new (plan §6 V6 bands). */

export function syl(w){w=w.toLowerCase().replace(/[^a-z]/g,"");if(!w)return 0;if(w.length<=3)return 1;w=w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/,"").replace(/^y/,"");const m=w.match(/[aeiouy]{1,2}/g);return m?m.length:1}
export const wordsOf=t=>t.match(/[A-Za-z0-9][A-Za-z0-9’'%-]*/g)||[];
export function fk(t){const w=wordsOf(t),s=Math.max(1,(t.match(/[.!?](?=["”’)]?(\s|$))/g)||[]).length);return {words:w.length,sents:s,grade:0.39*w.length/s+11.8*w.reduce((a,x)=>a+syl(x),0)/Math.max(1,w.length)-15.59}}
export function gradeLabel(g){return g>=16?"college+":g>=13?"college":"grade "+Math.max(1,Math.round(g))}
/* Band by Original grade (plan §6 V6): A grades 3–4, B 5–6, C 7–9 readers;
   the Original ranges are A 5.0–7.0, B 7.0–9.5, C 9.0–12.5 (±0.8 tolerance
   is the validator's, bandForGrade itself is the plain midpoint rule). */
export function bandForGrade(grade){return grade<7?"A":grade<9.5?"B":"C"}
