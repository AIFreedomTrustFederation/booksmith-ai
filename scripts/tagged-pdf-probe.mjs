import fs from "node:fs";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {sourceDigest,hash} from "./scholarly-gate.mjs";
import {audit} from "./pdf-quality.mjs";

const slug=process.argv[2]||"towards-a-unified-reality";
if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(slug))throw Error("Invalid slug");
const source=path.resolve("books",slug,"exports","latex");
const output=path.resolve("books",slug,"exports","pdf","tagged-candidate");
fs.mkdirSync(output,{recursive:true});
const work=fs.mkdtempSync(path.join(output,"build-"));
const report={schema:"aift.tagged-pdf-candidate.v1",status:"FAIL",releaseAuthorized:false,standardConformanceVerified:false,work};
try{
  const engine=spawnSync("lualatex",["--version"],{encoding:"utf8",timeout:15000});
  report.engine=engine.stdout?.trim()||null;
  if(engine.error||engine.status!==0||!/LuaHBTeX/i.test(report.engine||""))throw Error("LuaLaTeX must invoke LuaHBTeX; run scripts/probe-tagged-toolchain.sh");
  report.sourceDigest=sourceDigest(source);
  fs.cpSync(source,work,{recursive:true});
  if(sourceDigest(work)!==report.sourceDigest)throw Error("Candidate copy differs");
  const main=path.join(work,"main.tex");
  let tex=fs.readFileSync(main,"utf8");
  if(!/\\documentclass(?:\[[^\]]*\])?\{(?:book|article|report)\}/.test(tex))throw Error("Candidate requires a supported standard document class");
  if(!/\\DocumentMetadata\s*\{/.test(tex)){
    tex="\\DocumentMetadata{lang=en-US,tagging=on}\n"+tex;
  }else if(!/tagging\s*=\s*on/.test(tex)){
    throw Error("Existing DocumentMetadata requires a manual tagging configuration");
  }
  // Use native sectioning for this experimental accessibility edition.
  // The published manuscript remains untouched; record the exact candidate.
  tex=tex.replace(/^\\usepackage(?:\[[^\]]*\])?\{titlesec\}\s*$/m,"")
    .replace(/^\\titleformat\{\\chapter\}.*$/m,"")
    .replace(/^\\titlespacing\*?\{\\chapter\}.*$/m,"");
  fs.writeFileSync(main,tex);
  report.candidateSourceDigest=sourceDigest(work);
  const fd=fs.openSync(path.join(work,"compile.console.log"),"w");
  let result;
  try{
    result=spawnSync("latexmk",["-lualatex","-interaction=nonstopmode","-halt-on-error","-file-line-error","-latexoption=-no-shell-escape","main.tex"],{cwd:work,env:{...process.env,TZ:"UTC",FORCE_SOURCE_DATE:"1",SOURCE_DATE_EPOCH:process.env.SOURCE_DATE_EPOCH||"946684800"},stdio:["ignore",fd,fd],timeout:900000});
  }finally{fs.closeSync(fd);}
  if(result.error||result.status!==0)throw Error("LuaLaTeX candidate failed; inspect "+path.join(work,"compile.console.log"));
  report.quality=audit(work);
  report.pdfSha256=hash(fs.readFileSync(path.join(work,"main.pdf")));
  const structure=spawnSync("pdfinfo",["-struct",path.join(work,"main.pdf")],{encoding:"utf8",maxBuffer:32*1024*1024,timeout:120000});
  if(structure.status===0&&structure.stdout.trim())fs.writeFileSync(path.join(work,"structure.txt"),structure.stdout);
  report.structureExtracted=structure.status===0&&Boolean(structure.stdout?.trim());
  if(!report.quality.metadata?.tagged||!report.structureExtracted)throw Error("Tagged structure unavailable");
  report.status="TAGGED_CANDIDATE";
  report.manualReview=["Reading order","Heading hierarchy","MathML accuracy","Table headers","Alternate descriptions","Links","PDF/UA conformance","Candidate reproducibility"];
}catch(e){report.error=String(e);process.exitCode=2;}
finally{
  fs.writeFileSync(path.join(output,"report.json"),JSON.stringify(report,null,2)+"\n");
  console.log(JSON.stringify({status:report.status,work:report.work,quality:report.quality?.status,tagged:report.quality?.metadata?.tagged,error:report.error},null,2));
}
