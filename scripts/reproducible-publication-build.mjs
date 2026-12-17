import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {spawnSync} from "node:child_process";
import {hash,sourceDigest} from "./scholarly-gate.mjs";

const slug=process.argv[2]||"fhqcm";
if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(slug)) throw Error("Invalid slug");
const latex=path.resolve("books",slug,"exports","latex");
const pdf=path.resolve("books",slug,"exports","pdf");
fs.mkdirSync(pdf,{recursive:true});
const report=path.join(pdf,"booksmith-reproducible-build.json");
fs.rmSync(report,{force:true});
const temp=fs.mkdtempSync(path.join(os.tmpdir(),"booksmith-repro-"));
const out={schema:"aift.reproducible-build.v1",status:"FAIL"};
try {
  const epoch=process.env.SOURCE_DATE_EPOCH || "946684800";
  if(!/^\d+$/.test(epoch)) throw Error("Invalid SOURCE_DATE_EPOCH");
  const env={...process.env,SOURCE_DATE_EPOCH:epoch,FORCE_SOURCE_DATE:"1",TZ:"UTC"};
  out.sourceDateEpoch=epoch;
  for(const name of ["first","second"]) for(const ext of ["pdf","log","bbl","blg","fls","console.log"]) fs.rmSync(path.join(pdf,"repro-"+name+"."+ext),{force:true});
  for(const ext of ["pdf","log"]) fs.rmSync(path.join(pdf,"main."+ext),{force:true});
  out.sourceDigest=sourceDigest(latex);
  const version=spawnSync("latexmk",["-v"],{encoding:"utf8",env});
  if(version.status!==0) throw Error("latexmk unavailable");
  out.toolchain=version.stdout.trim();
  const engineVersion=spawnSync("xelatex",["--version"],{encoding:"utf8",env});
  if(engineVersion.status!==0) throw Error("XeLaTeX unavailable");
  out.engine=engineVersion.stdout.trim();
  for(const name of ["first","second"]) {
    const dir=path.join(temp,name);
    fs.cpSync(latex,dir,{recursive:true});
    if(sourceDigest(dir)!==out.sourceDigest) throw Error("Independent input copy differs: "+name);
    const fd=fs.openSync(path.join(pdf,"repro-"+name+".console.log"),"w");
    let r;
    try {
      r=spawnSync("latexmk",["-xelatex","-interaction=nonstopmode","-halt-on-error","-file-line-error","-latexoption=-no-shell-escape","main.tex"],{cwd:dir,env,stdio:["ignore",fd,fd],timeout:900000});
    } finally {fs.closeSync(fd);}
    for(const ext of ["pdf","log","bbl","blg","fls"]){
      const artifact=path.join(dir,"main."+ext);
      if(fs.existsSync(artifact)) fs.copyFileSync(artifact,path.join(pdf,"repro-"+name+"."+ext));
    }
    if(r.error||r.status!==0) throw Error("Clean build failed: "+name+"; inspect repro-"+name+".console.log");
    const consoleLog=fs.readFileSync(path.join(pdf,"repro-"+name+".console.log"),"utf8");
    out[name+"ConverterWarnings"]=consoleLog.split("\n").filter(line=>/xdvipdfmx:warning/i.test(line));
    out[name+"Sha256"]=hash(fs.readFileSync(path.join(dir,"main.pdf")));
  }
  if(out.sourceDigest!==sourceDigest(latex)) throw Error("LaTeX inputs changed during build");
  for(const name of ["main.pdf","main.log"]) fs.copyFileSync(path.join(temp,"first",name),path.join(pdf,name));
  out.pdfSha256=hash(fs.readFileSync(path.join(pdf,"main.pdf")));
  out.logSha256=hash(fs.readFileSync(path.join(pdf,"main.log")));
  if(out.firstSha256!==out.secondSha256) throw Error("Independent builds differ");
  out.status="PASS";
} catch(e){out.error=String(e);process.exitCode=2;}
finally {fs.rmSync(temp,{recursive:true,force:true});fs.writeFileSync(report,JSON.stringify(out,null,2)+"\n");console.log(JSON.stringify(out,null,2));}
