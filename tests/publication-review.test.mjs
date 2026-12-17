import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {hash,sourceDigest} from "../scripts/scholarly-gate.mjs";
import {verifyTechnical} from "../scripts/prepare-publication-review.mjs";

test("technical evidence is bound to exact artifacts before human review",()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"review-test-"));
  try{
    const source=path.join(root,"source"), evidence=path.join(root,"evidence"), qdir=path.join(root,"queue");
    for(const dir of [source,evidence,qdir,path.join(evidence,"pdfua")])fs.mkdirSync(dir);
    const write=(p,v)=>fs.writeFileSync(p,typeof v==="string"?v:JSON.stringify(v));
    const sha=p=>hash(fs.readFileSync(p));
    write(path.join(source,"main.tex"),"fixture source");
    const inventory=path.join(root,"inventory.html"),queue=path.join(qdir,"report.json"),key="A".repeat(32);
    write(inventory,"fixture inventory");
    const fragment=path.join(qdir,key+".mml");
    write(fragment,"fixture MathML");
    write(queue,{schema:"aift.mathml-review-queue.v1",inventorySha256:sha(inventory),needsSpecialist:0,
      proposed:1,uniqueFormulas:1,parsed:1,slots:1,entries:[{checksum:key,status:"PROPOSED",mathmlSha256:sha(fragment)}]});
    const buildRecords=[],audits=[];
    for(const run of ["first","second"]){
      const work=path.join(root,run);
      fs.mkdirSync(work);
      write(path.join(work,"main.pdf"),"synthetic artifact; not a real PDF");
      write(path.join(work,"main-mathml.html"),"fixture companion");
      const pdfSha256=sha(path.join(work,"main.pdf"));
      const b={work,pdfSha256,status:"EXTERNAL_MATHML_CANDIDATE",sourceDigest:sourceDigest(source),
        quality:{status:"PASS"},targetStandard:"PDF/UA-2",companion:{inventorySha256:sha(inventory),
          reviewReportSha256:sha(queue),companionSha256:sha(path.join(work,"main-mathml.html"))}};
      const a={status:"EMBEDDING_COVERAGE_PASS",pdfSha256,formulaTags:1,matchedOccurrences:1,missingMathML:0,multipleMathML:0};
      write(path.join(evidence,run+".json"),b);
      write(path.join(evidence,run+"-embedding.json"),a);
      write(path.join(evidence,run+"-occurrences.json"),{status:"ORDERED_ASSOCIATION_PASS",pdfSha256,
        inventorySha256:sha(inventory),expectedOccurrences:1,actualOccurrences:1,orderedMatches:1});
      buildRecords.push(b);audits.push(a);
    }
    const a={schema:"aift.accessible-publication-test.v1",builds:buildRecords,audits};
    for(const key of ["candidateBuildsPassed","byteIdenticalBuilds","embeddingCoveragePassed","artifactHashesVerified",
      "independentBuildDirectories","identicalEffectiveInputs","pdfQualityPassed","orderedAssociationPassed",
      "pdfUAMachineChecksPassed","pdfUAMachineValidationRequested"])a[key]=true;
    write(path.join(evidence,"acceptance-report.json"),a);
    const raw=path.join(evidence,"pdfua","verapdf.xml");
    write(raw,"synthetic report");
    write(path.join(evidence,"pdfua","report.json"),{status:"MACHINE_CHECKS_PASS_REVIEW_REQUIRED",
      pdfSha256:buildRecords[0].pdfSha256,validatorExitStatus:0,
      counts:{failedRules:0,failedChecks:0,passedChecks:12},rawReportSha256:sha(raw)});
    const verify=()=>verifyTechnical(evidence,source,inventory,queue);
    assert.equal(verify().pdfSha256,buildRecords[0].pdfSha256);
    for(const [file,message] of [[path.join(source,"main.tex"),/Build provenance/],
      [path.join(root,"second","main.pdf"),/Build provenance/],[fragment,/Formula fragment changed/],
      [raw,/PDF\/UA validation evidence changed/],[inventory,/Formula proposals incomplete/]]){
      const saved=fs.readFileSync(file);
      fs.appendFileSync(file," changed");
      assert.throws(verify,message);
      fs.writeFileSync(file,saved);
    }
    assert.equal(verify().queue.slots,1);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
