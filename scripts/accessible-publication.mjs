import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {sourceDigest,hash} from "./scholarly-gate.mjs";

const slug=process.argv[2];
if(!slug||!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(slug))throw Error("A valid book slug is required");
const pdf=path.resolve("books",slug,"exports","pdf");
const source=path.resolve("books",slug,"exports","latex");
const index=process.argv.indexOf("--evidence-dir");
if(index>=0&&!process.argv[index+1])throw Error("Missing evidence directory");
const evidence=index>=0?path.resolve(process.argv[index+1]):fs.mkdtempSync(path.join(os.homedir(),"booksmith-accessible-"));
if(index>=0)fs.mkdirSync(evidence,{mode:0o700});
const report={schema:"aift.accessible-publication-pipeline.v1",slug,evidence,status:"FAIL",
  semanticAcceptance:false,pdfUAConformanceVerified:false,publicationAuthorized:false,steps:[]};
const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const run=(label,command,args,allowed=[0],timeout=900000)=>{
  console.log("\n== "+label+" ==");
  const logfile=path.join(evidence,label+".log");
  const fd=fs.openSync(logfile,"wx");
  let result;
  try{result=spawnSync(command,args,{stdio:["ignore",fd,fd],timeout,env:process.env});}
  finally{fs.closeSync(fd);}
  report.steps.push({label,exitStatus:result.status,error:result.error?.message,logfile});
  if(result.error||!allowed.includes(result.status))throw Error(label+" failed; inspect "+logfile);
  return fs.readFileSync(logfile,"utf8");
};
try{
  const repro=read(path.join(pdf,"booksmith-reproducible-build.json"));
  const digest=sourceDigest(source);
  if(repro.status!=="PASS"||repro.sourceDigest!==digest)throw Error("Current canonical reproducibility evidence required");
  report.sourceDigest=digest;
  const epoch=String(repro.sourceDateEpoch);
  if(!/^\d+$/.test(epoch))throw Error("Canonical build epoch required");
  process.env.SOURCE_DATE_EPOCH=epoch;
  process.env.FORCE_SOURCE_DATE="1";
  process.env.TZ="UTC";
  const invReport=path.join(evidence,"inventory.json");
  run("inventory",process.execPath,["scripts/tagged-pdf-probe.mjs",slug,"--math-inventory","--report-file",invReport],[2]);
  const inv=read(invReport);
  if(inv.status!=="FORMULA_INVENTORY_READY"||inv.sourceDigest!==digest||
      inv.formulaInventorySha256!==hash(fs.readFileSync(inv.formulaInventory)))throw Error("Formula inventory rejected");
  const log=run("conversion","python3",["scripts/mathml-review-queue.py",inv.formulaInventory],[2],1800000);
  const matches=[...log.matchAll(/^Report: (.+)$/gm)];
  if(matches.length!==1)throw Error("Unique fresh conversion report required");
  const queue=path.resolve(matches[0][1]);
  if(path.dirname(path.dirname(queue))!==path.dirname(inv.formulaInventory))throw Error("Unexpected conversion report location");
  const proposals=read(queue);
  if(proposals.inventorySha256!==inv.formulaInventorySha256||proposals.status!=="REVIEW_REQUIRED"||
     proposals.needsSpecialist!==0||proposals.uniqueFormulas!==proposals.proposed||
     proposals.slots!==proposals.parsed||!proposals.proposed)throw Error("Incomplete MathML proposals");
  report.queue=queue;
  report.uniqueFormulas=proposals.uniqueFormulas;
  report.formulaOccurrences=proposals.slots;
  const acceptance=path.join(evidence,"embedding");
  run("embedding","bash",["scripts/accept-mathml-embedding.sh",slug,invReport,queue,acceptance],[0],2400000);
  const result=read(path.join(acceptance,"acceptance-report.json"));
  if(!["candidateBuildsPassed","byteIdenticalBuilds","embeddingCoveragePassed","artifactHashesVerified",
    "independentBuildDirectories","identicalEffectiveInputs","pdfQualityPassed"].every(k=>result[k]===true))
    throw Error("Technical acceptance incomplete");
  report.embeddingEvidence=path.join(acceptance,"acceptance-report.json");
  report.pdfSha256=result.builds[0].pdfSha256;
  report.orderedAssociationPassed=result.orderedAssociationPassed===true;
  if(!report.orderedAssociationPassed)throw Error("Ordered association evidence missing");
  if(process.env.BOOKSMITH_VALIDATE_PDFUA==="1"){
    const validation=result.pdfUAMachineEvidence;
    const raw=path.join(acceptance,"pdfua","verapdf.xml");
    report.pdfUAMachineValidation=validation?.status;
    report.pdfUAMachineEvidence=path.join(acceptance,"pdfua","report.json");
    report.pdfUAMachineChecksPassed=result.pdfUAMachineChecksPassed===true &&
      validation?.status==="MACHINE_CHECKS_PASS_REVIEW_REQUIRED" &&
      validation.pdfSha256===report.pdfSha256 && validation.validatorExitStatus===0 &&
      validation.counts?.failedRules===0 && validation.counts?.failedChecks===0 &&
      hash(fs.readFileSync(raw))===validation.rawReportSha256;
    if(!report.pdfUAMachineChecksPassed)throw Error("PDF/UA machine validation evidence rejected");
    const review=path.join(evidence,"human-review");
    run("prepare-human-review",process.execPath,["scripts/prepare-publication-review.mjs",slug,acceptance,inv.formulaInventory,queue,review]);
    report.humanReviewQueue=path.join(review,"review-queue.json");
  }
  report.status="TECHNICAL_PASS_REVIEW_REQUIRED";
}catch(error){report.error=String(error);process.exitCode=2;}
finally{
  const file=path.join(evidence,"pipeline-report.json");
  fs.writeFileSync(file,JSON.stringify(report,null,2)+"\n",{flag:"wx"});
  console.log(JSON.stringify(report,null,2));
  console.log("Evidence: "+file);
}
