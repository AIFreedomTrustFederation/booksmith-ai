import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {audit,citations,quotations,quotationOccurrences,hash,sourceDigest} from "../scripts/scholarly-gate.mjs";

test("optional citation locators, multi-key references and comments",()=>{
 assert.deepEqual(citations(String.raw`\citep[see][p. 4]{a,b}
% \cite{ignored}`),["a","b"]);
});
test("recognizes direct quotations",()=>assert.deepEqual(quotations(String.raw`\begin{quote}Exact words\end{quote}`),["Exact words"]));
test("fail closed; valid evidence then altered quote, PDF and review",()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"scholar-test-"));
 try {
 const l=path.join(root,"exports","latex"),p=path.join(root,"exports","pdf"),b=path.join(root,"bibliography");
 for(const d of [l,p,b])fs.mkdirSync(d,{recursive:true});
 assert.equal(audit(root).status,"DRAFT_ONLY");
 const write=(f,v)=>fs.writeFileSync(f,typeof v==="string"?v:JSON.stringify(v));
 write(path.join(l,"main.tex"),String.raw`\cite[p. 1]{a}\begin{quote}Exact words\end{quote}`);
 write(path.join(l,"refs.bib"),"@book{a,title={Example}}");
 write(path.join(p,"main.pdf"),"%PDF-1.7\nfixture\n%%EOF");write(path.join(p,"main.log"),"clean");
 write(path.join(p,"booksmith-bibliography-audit-v2.json"),{status:"PASS"});
 const digest=sourceDigest(l), pdfHash=hash("%PDF-1.7\nfixture\n%%EOF");
 const evidence={schema:"aift.source-evidence.v1",sources:[{key:"a",author:"A. Author",title:"Example",year:"2020",publisher:"Press",locator:"p. 1",reviewer:"Editor",reviewedAt:"2026-12-02",url:"https://example.org/book",access:"full-text",kind:"published-book",reviewStatus:"human-reviewed"}],quotations:[{key:"a",latex:"Exact words",verbatim:"Exact words",sourceExcerpt:"Exact words",excerptSha256:hash("Exact words"),locator:"p. 1",reviewer:"Editor",reviewStatus:"human-reviewed"}],claimReview:{status:"human-reviewed",reviewer:"Editor",sourceDigest:digest}};
 const ef=path.join(b,"source-evidence.json");
 write(ef,evidence);
 write(path.join(p,"booksmith-reproducible-build.json"),{status:"PASS",sourceDigest:digest,pdfSha256:pdfHash,firstSha256:pdfHash,secondSha256:pdfHash,logSha256:hash("clean")});
 assert.deepEqual(audit(root).errors,[]);
 assert.equal(audit(root,{preflight:true}).status,"READY_TO_COMPILE");
 fs.rmSync(path.join(p,"main.pdf"));
 assert.equal(audit(root,{preflight:true}).status,"READY_TO_COMPILE");
 assert.equal(audit(root).status,"DRAFT_ONLY");
 write(path.join(p,"main.pdf"),"%PDF-1.7\nfixture\n%%EOF");
 evidence.sources[0].access="abstract-only";write(ef,evidence);
 assert.equal(audit(root).status,"DRAFT_ONLY");
 evidence.sources[0].access="full-text";write(ef,evidence);
 write(path.join(p,"main.pdf"),"changed");
 assert.equal(audit(root).status,"DRAFT_ONLY");
 write(path.join(l,"main.tex"),"changed");
 assert.equal(audit(root).status,"DRAFT_ONLY");
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test("repeated terminology needs separate reviewed occurrence records",()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"scholar-terms-"));
 try {
  const l=path.join(root,"exports","latex"),p=path.join(root,"exports","pdf"),b=path.join(root,"bibliography");
  for(const d of [l,p,b])fs.mkdirSync(d,{recursive:true});
  fs.writeFileSync(path.join(l,"main.tex"),String.raw`\cite{a} \enquote{same} \enquote{same}`);
  fs.writeFileSync(path.join(l,"refs.bib"),"@book{a,title={Fixture}}");
  fs.writeFileSync(path.join(p,"booksmith-bibliography-audit-v2.json"),JSON.stringify({status:"PASS"}));
  const occurrences=quotationOccurrences(l);
  assert.equal(occurrences.length,2);
  assert.notEqual(occurrences[0].id,occurrences[1].id);
  const evidence={schema:"aift.source-evidence.v1",sources:[{key:"a",author:"Fixture Author",title:"Fixture",year:"2020",publisher:"Fixture Press",locator:"p. 1",reviewer:"Fixture Editor",reviewedAt:"2026-12-02",url:"https://example.org/book",access:"full-text",kind:"published-book",reviewStatus:"human-reviewed"}],quotations:occurrences.map(o=>({...o,classification:"terminology",rationale:"Synthetic test term",reviewer:"Fixture Editor",reviewedAt:"2026-12-02",reviewStatus:"human-reviewed"})),claimReview:{status:"human-reviewed",reviewer:"Fixture Editor",sourceDigest:sourceDigest(l)}};
  const ef=path.join(b,"source-evidence.json");
  const check=()=>{fs.writeFileSync(ef,JSON.stringify(evidence));return audit(root,{preflight:true})};
  assert.deepEqual(check().errors,[]);
  evidence.quotations[1].reviewStatus="pending";
  assert.equal(check().status,"DRAFT_ONLY");
  evidence.quotations[1].reviewStatus="human-reviewed";
  evidence.quotations[1].id=occurrences[0].id;
  assert.equal(check().status,"DRAFT_ONLY");
 } finally {fs.rmSync(root,{recursive:true,force:true})}
});
