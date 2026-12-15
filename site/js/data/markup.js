/* Markup parsing: the single implementation shared by the reader (app.js)
   and the library validator (tools/library), so they cannot drift.
   Moved verbatim from app.js (plus the `strip` helper txt() depends on). */

const MARKS=["<<","[[","{{","((","^^"];
export function parse(s){
  const out=[]; let i=0;
  while(i<s.length){
    if(s.startsWith("<<",i)){const j=s.indexOf(">>",i+2);let body=s.slice(i+4,j),rep=null;const k=body.lastIndexOf("=>");if(k>=0){rep=body.slice(k+2);body=body.slice(0,k)}out.push({k:"det",t:s[i+2],rep,kids:parse(body)});i=j+2;continue}
    if(s.startsWith("[[",i)){const j=s.indexOf("]]",i);const f=s.slice(i+2,j).split("|");out.push({k:"ph",o:f[0],p:f[1],g:f[2]||f[1],card:f[3]||"",nu:f[4]||""});i=j+2;continue}
    if(s.startsWith("{{",i)){const j=s.indexOf("}}",i);const f=s.slice(i+2,j).split("|");out.push({k:"cw",w:f[0],card:f[1]});i=j+2;continue}
    if(s.startsWith("((",i)){const j=s.indexOf("))",i);const f=s.slice(i+2,j).split("|");out.push({k:"bg",w:f[0],id:f[1]});i=j+2;continue}
    if(s.startsWith("^^",i)){const j=s.indexOf("^^",i+2);out.push({k:"dn",s:s.slice(i+2,j)});i=j+2;continue}
    let j=i+1; while(j<s.length&&!MARKS.some(m=>s.startsWith(m,j))) j++;
    out.push({k:"t",s:s.slice(i,j)}); i=j;
  }
  return out;
}
export const strip=o=>o.replace(/\*(.+?)\*/g,"$1");

/* text of a node list at one layer: o original, p plain, g gist, d deep */
export function txt(ns,L){return ns.map(n=>n.k==="t"?n.s:n.k==="ph"?(L==="p"?n.p:L==="g"?n.g:strip(n.o)):n.k==="cw"||n.k==="bg"?n.w:n.k==="dn"?(L==="d"?" ("+n.s+")":""):n.k==="det"?(L==="g"?(n.rep||""):txt(n.kids,L)):"").join("")}
export function cardsOf(ns,out=[]){ns.forEach(n=>{if((n.k==="ph"||n.k==="cw")&&n.card)out.push(n.card);if(n.k==="det")cardsOf(n.kids,out)});return out}
export function walkAll(ns,f){ns.forEach(n=>{f(n);if(n.k==="det")walkAll(n.kids,f)})}
