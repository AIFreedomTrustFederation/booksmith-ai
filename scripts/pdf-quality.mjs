import fs from "node:fs";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";

export function inspectBounds(xml) {
  const pages=[...xml.matchAll(/<page\b([^>]*)>([\s\S]*?)<\/page>/g)];
  if (!pages.length) throw Error("No page geometry");
  const attr=(s,k)=>{const m=s.match(new RegExp('\\b'+k+'="([^"]+)"')); if(!m || !Number.isFinite(Number(m[1]))) throw Error("Invalid geometry: "+k); return Number(m[1]);};
  const violations=[];
  let words=0;
  const sparsePages=[];
  for(const [i,p] of pages.entries()){
    const w=attr(p[1],"width"),h=attr(p[1],"height");
    if(w<=0||h<=0) throw Error("Invalid page size");
    let bodyWords=0, top=Infinity, bottom=-Infinity;
    for(const m of p[2].matchAll(/<word\b([^>]*)>([\s\S]*?)<\/word>/g)){
      words++;
      const [x,y,X,Y]=["xMin","yMin","xMax","yMax"].map(k=>attr(m[1],k));
      // Exclude running folios and headers from body density; flag for review,
      // not automatic rejection (title, artwork, and deliberate blank pages exist).
      if(y>=h*0.075&&Y<=h*0.9){bodyWords++;top=Math.min(top,y);bottom=Math.max(bottom,Y);}
      if(X<x||Y<y) throw Error("Inverted word bounds");
      if(x<0||y<0||X>w||Y>h) violations.push({page:i+1,bounds:[x,y,X,Y],pageSize:[w,h],text:m[2].slice(0,160)});
    }
    if(i>0&&bodyWords<35) sparsePages.push({page:i+1,bodyWords,bodyHeight:bodyWords?Math.round(bottom-top):0});
  }
  if(!words) throw Error("No extractable text");
  return {pages:pages.length,words,violations,sparsePages};
}
export function inspectLog(log){
  if(!log.trim()) throw Error("Empty TeX log");
  const overflow=[...log.matchAll(/Overfull \\[hv]box[^\n]*/g)].map(m=>({diagnostic:m[0],line:log.slice(0,m.index).split("\n").length}));
  return {overfull:overflow.length,overflow,
    unresolved:/There were undefined references|Citation[^\n]*undefined|Reference[^\n]*undefined|Missing character:|destination with the same identifier|Object @page\.[^\n]*already defined/i.test(log)};
}
function command(name,args){
  const r=spawnSync(name,args,{encoding:"utf8",maxBuffer:128*1024*1024,timeout:120000});
  if(r.error||r.status!==0) throw Error(name+" failed: "+(r.error?.message||r.status));
  return r.stdout;
}
export function audit(dir){
  const pdf=path.join(dir,"main.pdf"),log=path.join(dir,"main.log");
  const report={schema:"aift.pdf-quality.v1",status:"FAIL",errors:[]};
  try{
    report.pdfSha256=createHash("sha256").update(fs.readFileSync(pdf)).digest("hex");
    const bytes=fs.readFileSync(log);
    report.logSha256=createHash("sha256").update(bytes).digest("hex");
    report.diagnostics=inspectLog(bytes.toString("utf8"));
    report.geometry=inspectBounds(command("pdftotext",["-bbox","-cropbox",pdf,"-"]));
    const info=command("pdfinfo",[pdf]);
    const pageCount=Number(info.match(/^Pages:\s*(\d+)\s*$/m)?.[1]);
    if(!Number.isInteger(pageCount)||pageCount!==report.geometry.pages) report.errors.push("PDF page inventory differs from extracted geometry");
    report.editorialReview={status:report.geometry.sparsePages.length?"REVIEW_REQUIRED":"NO_SPARSE_PAGES_DETECTED",sparsePages:report.geometry.sparsePages,method:"body words in central page region; intentional sparse pages need human classification"};
    report.metadata={title:/^Title:[ \t]*\S/m.test(info),author:/^Author:[ \t]*\S/m.test(info),tagged:/^Tagged:[ \t]*yes\s*$/mi.test(info)};
    if(report.geometry.violations.length) report.errors.push("Text outside page bounds");
    if(report.diagnostics.overfull||report.diagnostics.unresolved) report.errors.push("Unresolved TeX diagnostics");
    if(Object.values(report.metadata).some(v=>!v)) report.errors.push("Missing title, author or tagging");
    if(!report.errors.length) report.status="PASS";
  }catch(e){report.errors.push(String(e));}
  return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const slug=process.argv[2]||"fhqcm";
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(slug)) throw Error("Invalid slug");
  const dir=path.resolve("books",slug,"exports","pdf");
  const report=audit(dir);
  fs.writeFileSync(path.join(dir,"booksmith-pdf-quality.json"),JSON.stringify(report,null,2)+"\n");
  console.log(JSON.stringify(report,null,2));
  if(report.status!=="PASS") process.exitCode=2;
}
