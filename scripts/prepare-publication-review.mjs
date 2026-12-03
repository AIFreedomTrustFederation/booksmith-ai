import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {sourceDigest,hash,files,citations,quotationOccurrences} from "./scholarly-gate.mjs";

const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const sha=p=>hash(fs.readFileSync(p));
function requireEvidence(ok,message){if(!ok)throw Error(message);}
const required=["candidateBuildsPassed","byteIdenticalBuilds","embeddingCoveragePassed",
  "artifactHashesVerified","independentBuildDirectories","identicalEffectiveInputs","pdfQualityPassed",
  "orderedAssociationPassed","pdfUAMachineChecksPassed","pdfUAMachineValidationRequested"];

export function verifyTechnical(evidence,source,inventoryFile,queueFile){
  const a=read(path.join(evidence,"acceptance-report.json"));
  requireEvidence(a.schema==="aift.accessible-publication-test.v1"&&required.every(k=>a[k]===true),"Complete technical acceptance required");
  requireEvidence(Array.isArray(a.builds)&&a.builds.length===2&&Array.isArray(a.audits)&&a.audits.length===2,"Two build records required");
  const current=sourceDigest(source);
  const inventorySha=sha(inventoryFile),queueSha=sha(queueFile);
  const queue=read(queueFile);
  requireEvidence(queue.schema==="aift.mathml-review-queue.v1"&&queue.inventorySha256===inventorySha&&queue.needsSpecialist===0&&
    queue.proposed===queue.uniqueFormulas&&queue.parsed===queue.slots&&queue.slots>0&&
    queue.entries.length===queue.uniqueFormulas,"Formula proposals incomplete");
  const seen=new Set();
  for(const entry of queue.entries){
    requireEvidence(/^[0-9A-F]{32}$/.test(entry.checksum)&&!seen.has(entry.checksum)&&entry.status==="PROPOSED","Invalid formula record");
    seen.add(entry.checksum);
    requireEvidence(sha(path.join(path.dirname(queueFile),entry.checksum+".mml"))===entry.mathmlSha256,"Formula fragment changed: "+entry.checksum);
  }
  const dirs=[],digests=[],companionHashes=[];
  for(const [i,run] of ["first","second"].entries()){
    const b=read(path.join(evidence,run+".json"));
    const ordered=read(path.join(evidence,run+"-occurrences.json"));
    const embedding=read(path.join(evidence,run+"-embedding.json"));
    const dir=fs.realpathSync(b.work);
    const pdfSha=sha(path.join(dir,"main.pdf"));
    requireEvidence(b.status==="EXTERNAL_MATHML_CANDIDATE"&&b.sourceDigest===current&&b.quality?.status==="PASS"&&b.targetStandard==="PDF/UA-2"&&
      b.pdfSha256===pdfSha&&a.builds[i].pdfSha256===pdfSha&&b.companion?.inventorySha256===inventorySha&&
      b.companion.reviewReportSha256===queueSha&&sha(path.join(dir,"main-mathml.html"))===b.companion.companionSha256,
      "Build provenance or companion changed: "+run);
    requireEvidence(embedding.status==="EMBEDDING_COVERAGE_PASS"&&embedding.pdfSha256===pdfSha&&embedding.formulaTags===queue.slots&&
      embedding.matchedOccurrences===queue.slots&&embedding.missingMathML===0&&embedding.multipleMathML===0&&
      ordered.status==="ORDERED_ASSOCIATION_PASS"&&ordered.pdfSha256===pdfSha&&ordered.inventorySha256===inventorySha&&
      ordered.expectedOccurrences===queue.slots&&ordered.actualOccurrences===queue.slots&&ordered.orderedMatches===queue.slots,
      "Attachment evidence mismatch: "+run);
    dirs.push(dir);digests.push(pdfSha);companionHashes.push(b.companion.companionSha256);
  }
  requireEvidence(dirs[0]!==dirs[1]&&digests[0]===digests[1]&&companionHashes[0]===companionHashes[1],"Independent identical artifacts required");
  const ua=read(path.join(evidence,"pdfua","report.json"));
  requireEvidence(ua.status==="MACHINE_CHECKS_PASS_REVIEW_REQUIRED"&&ua.pdfSha256===digests[0]&&ua.validatorExitStatus===0&&
    ua.counts?.failedRules===0&&ua.counts?.failedChecks===0&&ua.counts?.passedChecks>0&&
    sha(path.join(evidence,"pdfua","verapdf.xml"))===ua.rawReportSha256,"PDF/UA validation evidence changed");
  return {sourceDigest:current,pdfSha256:digests[0],pdf:path.join(dirs[0],"main.pdf"),
    inventorySha256:inventorySha,queueSha256:queueSha,companionSha256:companionHashes[0],
    acceptanceReportSha256:sha(path.join(evidence,"acceptance-report.json")),validatorReportSha256:ua.rawReportSha256,
    validatorVersion:ua.validatorVersion,validatorCounts:ua.counts,queue};
}

export function prepareReview(slug,evidence,inventory,queueFile,output){
  requireEvidence(/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(slug),"Invalid slug");
  const source=path.resolve("books",slug,"exports","latex");
  const {queue,...technical}=verifyTechnical(evidence,source,inventory,queueFile);
  const sourceMap=new Map();
  for(const file of files(source).filter(f=>f.endsWith(".tex"))){
    const content=fs.readFileSync(file,"utf8");
    for(const key of new Set(citations(content))){
      if(!sourceMap.has(key))sourceMap.set(key,{key,files:[],reviewStatus:"pending"});
      sourceMap.get(key).files.push(path.relative(source,file));
    }
  }
  const formulas=queue.entries.map(e=>({checksum:e.checksum,tex:e.tex,conversionTex:e.conversionTex,
    transforms:e.transforms??[],mathmlSha256:e.mathmlSha256,fragment:path.join(path.dirname(queueFile),e.checksum+".mml"),
    reviewStatus:"pending",reviewer:null,decision:null,notes:null}));
  const accessibility=["Logical reading order and navigation","Heading hierarchy","Table headers and relationships",
    "Meaningful alternative descriptions","Link purpose and keyboard navigation","Language and changes of language",
    "Assistive technology rendering and mathematical speech","Visual layout, contrast and zoom"];
  const report={schema:"aift.publication-human-review.v1",slug,status:"REVIEW_REQUIRED",technical,
    machineValidationPassed:true,semanticAcceptance:false,humanAccessibilityReviewPassed:false,
    scholarlyAcceptance:false,publicationAuthorized:false,
    formulas,accessibility:accessibility.map(task=>({task,reviewStatus:"pending",reviewer:null,notes:null})),
    sources:[...sourceMap.values()],passages:quotationOccurrences(source).map(p=>({...p,classification:null,reviewStatus:"pending"})),
    claimReview:{status:"pending",sourceDigest:technical.sourceDigest}};
  fs.mkdirSync(output,{recursive:false,mode:0o700});
  fs.writeFileSync(path.join(output,"review-queue.json"),JSON.stringify(report,null,2)+"\n",{flag:"wx",mode:0o600});
  const summary=["# Publication review queue","", "Status: REVIEW_REQUIRED","",
    "PDF SHA-256: "+technical.pdfSha256,"Canonical source SHA-256: "+technical.sourceDigest,"",
    "Machine checks: "+technical.validatorCounts.passedChecks+" passed, zero failed.","",
    "## Human review workload","",
    "- Unique mathematical representations: "+formulas.length,
    "- Accessibility tasks: "+accessibility.length,
    "- Cited source records: "+report.sources.length,
    "- Quoted passage occurrences: "+report.passages.length,
    "- Claim-by-claim editorial review: pending","",
    "Open the original PDF at: "+technical.pdf,"",
    "Review exact TeX and MathML together; do not infer semantic correctness from machine validation.",
    "Authenticate cited editions and locators against published sources; record actual reviewer identity and evidence.",
    "This queue records pending work only. It does not grant publication authorization."].join("\n")+"\n";
  fs.writeFileSync(path.join(output,"README.md"),summary,{flag:"wx",mode:0o600});
  return {status:report.status,output,pdfSha256:technical.pdfSha256,formulaCount:formulas.length,
    sourceCount:report.sources.length,passageCount:report.passages.length,accessibilityTasks:accessibility.length};
}

if(import.meta.url===pathToFileURL(process.argv[1]||"").href){
  try{
    if(process.argv.length!==7)throw Error("Usage: node scripts/prepare-publication-review.mjs SLUG ACCEPTANCE_DIR INVENTORY QUEUE_JSON NEW_OUTPUT_DIR");
    const [slug,evidence,inventory,queue,output]=process.argv.slice(2);
    console.log(JSON.stringify(prepareReview(slug,path.resolve(evidence),path.resolve(inventory),path.resolve(queue),path.resolve(output)),null,2));
  }catch(e){console.error(String(e));process.exitCode=2;}
}
