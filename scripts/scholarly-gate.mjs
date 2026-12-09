import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";

export const hash = value => crypto.createHash("sha256").update(value).digest("hex");
export const normalize = value => value.normalize("NFC").replace(/\s+/g, " ").trim();
const clean = text => text.replace(/(^|[^\\])%[^\n]*/g, "$1");
export function citations(text) {
  return [...clean(text).matchAll(/\\(?:cite|parencite|textcite|autocite|footcite|citep|citet|nocite)\*?(?:\s*\[[^\]]*\]){0,2}\s*\{([^}]+)\}/g)]
    .flatMap(m => m[1].split(",").map(k => k.trim()));
}
export function quotations(text) {
  return [...clean(text).matchAll(/\\begin\{(?:quote|quotation)\}([\s\S]*?)\\end\{(?:quote|quotation)\}|\\enquote\{([^{}]+)\}|``([\s\S]*?)''|“([^”]+)”/g)]
    .map(m => normalize(m.slice(1).find(v => v !== undefined)));
}
// Bind a review to one exact occurrence, not merely a repeated string.
export function quotationOccurrences(dir) {
  return files(dir).filter(f=>f.endsWith(".tex")).flatMap(file=>{
    const relative=path.relative(dir,file).split(path.sep).join("/");
    return quotations(fs.readFileSync(file,"utf8")).map((latex,index)=>({
      id:hash(JSON.stringify([relative,index,latex])),file:relative,ordinal:index+1,latex
    }));
  });
}
export function files(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, {withFileTypes:true}).flatMap(e => {
    const p = path.join(dir,e.name);
    if (e.isSymbolicLink()) throw Error("Symlink not allowed in publication inputs: "+p);
    return e.isDirectory() ? files(p) : [p];
  }).sort();
}
export function sourceDigest(dir) {
  return hash(JSON.stringify(files(dir).filter(f=>!/^booksmith-.*\.(?:json|md)$/.test(path.basename(f)))
    .map(f=>[path.relative(dir,f),hash(fs.readFileSync(f))])));
}
const read = f => JSON.parse(fs.readFileSync(f,"utf8"));
const validUrl = s => typeof s === "string" && /^https:\/\/[^/\s]+\/\S+$/i.test(s);
const nonempty = s => typeof s === "string" && s.trim().length>0;
const fields = ["author","title","year","publisher","locator","reviewer","reviewedAt"];
const bad = /(?:\bTODO\b|\bTBD\b|placeholder|unverified|citation needed)/i;
export function audit(book, {preflight=false}={}) {
  const latex=path.join(book,"exports","latex"), pdf=path.join(book,"exports","pdf");
  const errors=[];
  let evidence={}, build={}, bibAudit={};
  for (const [file,set] of [
    [path.join(book,"bibliography","source-evidence.json"),v=>evidence=v],
    ...(!preflight?[[path.join(pdf,"booksmith-reproducible-build.json"),v=>build=v]]:[]),
    [path.join(pdf,"booksmith-bibliography-audit-v2.json"),v=>bibAudit=v]
  ]) {try {set(read(file));} catch {errors.push("Missing or invalid "+path.basename(file));}}
  const tex=files(latex).filter(f=>f.endsWith(".tex"));
  if (!fs.existsSync(path.join(latex,"main.tex"))) errors.push("Missing LaTeX root");
  const manuscript=tex.map(f=>fs.readFileSync(f,"utf8")).join("\n");
  const keys=[...new Set(citations(manuscript))];
  const bibFiles=files(latex).filter(f=>f.endsWith(".bib"));
  const bibText=bibFiles.map(f=>fs.readFileSync(f,"utf8")).join("\n");
  const bibKeys=[...bibText.matchAll(/@\w+\s*\{\s*([^,\s]+)\s*,/g)].map(m=>m[1]);
  if (!keys.length) errors.push("No citations: scholarly release requires citations");
  if (bibAudit.status!=="PASS") errors.push("Bibliography audit did not pass");
  if (evidence.schema!=="aift.source-evidence.v1") errors.push("Missing evidence schema");
  const sources=Array.isArray(evidence.sources)?evidence.sources:[];
  const quotes=Array.isArray(evidence.quotations)?evidence.quotations:[];
  const byKey=new Map();
  for(const s of sources) {
    if (!s || !nonempty(s.key)) {errors.push("Invalid evidence source");continue;}
    if (byKey.has(s.key)) errors.push("Duplicate evidence: "+s.key);
    byKey.set(s.key,s);
  }
  for(const k of keys) {
    if (k==="*" || bad.test(k) || bibKeys.filter(x=>x===k).length!==1) {errors.push("Unresolved, wildcard, placeholder or duplicate citation: "+k);continue;}
    const s=byKey.get(k);
    if(!s || !fields.every(f=>nonempty(s[f])&&!bad.test(s[f])) || !validUrl(s.url) ||
      !["full-text","abstract-only","primary-document","internal-primary"].includes(s.access) ||
      s.reviewStatus!=="human-reviewed" || !/^\d{4}-\d{2}-\d{2}$/.test(s.reviewedAt) ||
      !["peer-reviewed","published-book","official-primary","internal-primary"].includes(s.kind)) {
      errors.push("Incomplete source evidence: "+k);
    }
  }
  const occurrences=quotationOccurrences(latex);
  const nonExternalKinds=["author-proposition","terminology","hypothetical","paraphrase"];
  for(const occurrence of occurrences) {
    const q=occurrence.latex;
    const matches=quotes.filter(x=>x && nonempty(x.latex) && normalize(x.latex)===q &&
      (x.id===occurrence.id || (!x.id && !x.classification && occurrences.filter(o=>o.latex===q).length===1)));
    if(matches.length!==1) {errors.push("Unregistered or duplicate quotation: "+q.slice(0,80));continue;}
    const item=matches[0], s=byKey.get(item.key);
    if(nonExternalKinds.includes(item.classification)){
      if(item.id!==occurrence.id || item.file!==occurrence.file ||
         item.ordinal!==occurrence.ordinal || item.reviewStatus!=="human-reviewed" ||
         !nonempty(item.reviewer)||!nonempty(item.rationale)||
         !/^\d{4}-\d{2}-\d{2}$/.test(item.reviewedAt||"")||
         (item.classification==="paraphrase" && (!keys.includes(item.key)||!s)))
        errors.push("Unverified passage classification: "+occurrence.file+":"+occurrence.ordinal);
      continue;
    }
    if(item.classification && item.classification!=="external-verbatim"){
      errors.push("Unknown passage classification: "+occurrence.id);continue;
    }
    if(!keys.includes(item.key)||!s||!["full-text","primary-document","internal-primary"].includes(s.access)||
       !nonempty(item.locator)||!nonempty(item.reviewer)||item.reviewStatus!=="human-reviewed"||
       !nonempty(item.verbatim)||!nonempty(item.sourceExcerpt)||
       !normalize(item.sourceExcerpt).includes(normalize(item.verbatim))||
       item.excerptSha256!==hash(item.sourceExcerpt)) errors.push("Unverified quotation: "+q.slice(0,80));
    // Require literal matching for this conservative first version. Complex TeX quotations stay draft.
    const literal=normalize(item.latex.replace(/\\(?:cite|parencite|textcite|autocite|footcite|citep|citet)\*?(?:\s*\[[^\]]*\]){0,2}\s*\{[^}]+\}/g,""));
    if(literal!==normalize(item.verbatim||"") || !citations(item.latex).every(k=>k===item.key))
      errors.push("Quotation text differs from registered verbatim source: "+q.slice(0,80));
  }
  if(evidence.claimReview?.status!=="human-reviewed" || !nonempty(evidence.claimReview?.reviewer) ||
     evidence.claimReview?.sourceDigest!==sourceDigest(latex)) errors.push("Claim-by-claim editorial review missing or stale");
  const pdfFile=path.join(pdf,"main.pdf"), logFile=path.join(pdf,"main.log");
  if(preflight) { /* Build evidence is not expected before compilation. */ }
  else if(!fs.existsSync(pdfFile)||!fs.existsSync(logFile)) errors.push("Missing PDF or log");
  else {
    const bytes=fs.readFileSync(pdfFile);
    if(!bytes.subarray(0,5).equals(Buffer.from("%PDF-")) || !bytes.subarray(-2048).includes(Buffer.from("%%EOF"))) errors.push("Invalid PDF artifact");
    const log=fs.readFileSync(logFile,"utf8");
    if (/undefined (?:citations|references)|(?:Citation|Reference).{0,160}undefined|Please \(re\)run Biber|Rerun to get cross-references right/i.test(log)) errors.push("Unresolved final LaTeX references");
    if(build.status!=="PASS"||build.sourceDigest!==sourceDigest(latex)||
       build.pdfSha256!==hash(fs.readFileSync(pdfFile))||
       build.logSha256!==hash(fs.readFileSync(logFile))||
       build.firstSha256!==build.secondSha256||build.firstSha256!==build.pdfSha256)
      errors.push("Missing or stale two-build reproducibility evidence");
  }
  return {schema:"aift.scholarly-gate.v1",status:errors.length?"DRAFT_ONLY":preflight?"READY_TO_COMPILE":"PASS",sourceDigest:sourceDigest(latex),citationCount:keys.length,quotationCount:occurrences.length,errors};
}
if(import.meta.url===pathToFileURL(process.argv[1]||"").href) {
  const slug=process.argv[2]||"fhqcm";
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(slug)) throw Error("Invalid slug");
  const book=path.resolve("books",slug);
  const preflight=process.argv.includes("--preflight");
  const out=path.join(book,"exports","pdf",preflight?"booksmith-scholarly-preflight.json":"booksmith-scholarly-gate.json");
  fs.mkdirSync(path.dirname(out),{recursive:true});
  let result;
  try {result=audit(book,{preflight});} catch(e){result={status:"DRAFT_ONLY",errors:[String(e)]};}
  fs.writeFileSync(out,JSON.stringify(result,null,2)+"\n");
  console.log(JSON.stringify(result,null,2));
  if(!["PASS","READY_TO_COMPILE"].includes(result.status)) process.exitCode=2;
}
