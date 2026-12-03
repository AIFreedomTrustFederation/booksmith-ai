import fs from "node:fs";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {sourceDigest,hash} from "./scholarly-gate.mjs";
import {audit} from "./pdf-quality.mjs";

const slug=process.argv[2]||"towards-a-unified-reality";
if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(slug))throw Error("Invalid slug");
const source=path.resolve("books",slug,"exports","latex");
const external=process.argv.includes("--external-mathml");
const externalIndex=process.argv.indexOf("--external-mathml");
const inventory=external||process.argv.includes("--math-inventory");
const structureOnly=inventory||process.argv.includes("--structure-only");
const output=path.resolve("books",slug,"exports","pdf",external?"tagged-external-mathml":inventory?"tagged-math-inventory":structureOnly?"tagged-structure-only":"tagged-candidate");
fs.mkdirSync(output,{recursive:true});
const reportIndex=process.argv.indexOf("--report-file");
const explicitReport=reportIndex>=0?path.resolve(process.argv[reportIndex+1]):null;
if(explicitReport&&fs.existsSync(explicitReport))throw Error("Explicit report must be fresh");
const work=fs.mkdtempSync(path.join(output,"build-"));
const report={schema:"aift.tagged-pdf-candidate.v1",status:"FAIL",releaseAuthorized:false,standardConformanceVerified:false,mathMLMode:external?"external-proposals-diagnostic":structureOnly?"disabled-diagnostic":"automatic",mathMLVerified:false,work};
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
    tex=(structureOnly?"\\DocumentMetadata{lang=en-US,tagging=on,tagging-setup={math/mathml/luamml/load=false}}\n":"\\DocumentMetadata{lang=en-US,tagging=on}\n")+tex;
  }else if(structureOnly||!/tagging\s*=\s*on/.test(tex)){
    throw Error("Existing DocumentMetadata requires a manual tagging configuration");
  }
  // Use native sectioning for this experimental accessibility edition.
  // The published manuscript remains untouched; record the exact candidate.
  tex=tex.replace(/^\\usepackage(?:\[[^\]]*\])?\{titlesec\}\s*$/m,"")
    .replace(/^\\titleformat\{\\chapter\}.*$/m,"")
    .replace(/^\\titlespacing\*?\{\\chapter\}.*$/m,"");
  if(inventory) tex=tex.replace("\\begin{document}","\\tagpdfsetup{math/mathml/write-dummy}\n\\begin{document}");
  fs.writeFileSync(main,tex);
  report.candidateTransforms=["native chapter headings"];
  // Replace only the known failing, unboxed nested display in this monograph.
  // The canonical export is unchanged; both alternatives preserve the symbols.
  if(slug==="towards-a-unified-reality"){
    const reader=path.join(work,"frontmatter","reader-map.tex");
    const original=fs.readFileSync(reader,"utf8");
    const before="\\[\n\\begin{gathered}\n\\text{form}\\longrightarrow\\text{resolution}\\longrightarrow\\text{orientation}\\\\\n\\longrightarrow\\text{predication}\\longrightarrow\\text{ontology}.\n\\end{gathered}\n\\]";
    const after="\\begin{gather*}\n\\text{form}\\longrightarrow\\text{resolution}\\longrightarrow\\text{orientation}\\\\\n\\longrightarrow\\text{predication}\\longrightarrow\\text{ontology}.\n\\end{gather*}";
    if(original.split(before).length===2){
      fs.writeFileSync(reader,original.replace(before,after));
      report.candidateTransforms.push("reader-map: nested gathered -> top-level gather*");
    }else if(!original.includes(after)){
      throw Error("Reader-map compatibility target changed; inspect exact candidate source");
    }
  }
  report.candidateSourceDigest=sourceDigest(work);
  if(external){
    const inventoryReport=JSON.parse(fs.readFileSync(process.argv[externalIndex+1],"utf8"));
    const queueReport=path.resolve(process.argv[externalIndex+2]);
    if(inventoryReport.status!=="FORMULA_INVENTORY_READY"||
       inventoryReport.sourceDigest!==report.sourceDigest||
       inventoryReport.candidateSourceDigest!==report.candidateSourceDigest||
       hash(fs.readFileSync(inventoryReport.formulaInventory))!==inventoryReport.formulaInventorySha256)
      throw Error("External MathML requires an exact verified inventory and matching candidate inputs");
    const assembled=spawnSync("python3",[path.resolve("scripts/assemble-mathml-candidate.py"),inventoryReport.formulaInventory,queueReport,path.join(work,"main-mathml.html")],{encoding:"utf8",timeout:120000});
    if(assembled.error||assembled.status!==0)throw Error("MathML companion assembly failed: "+assembled.stderr);
    report.companion=JSON.parse(assembled.stdout);
  }
  // Target UA-2 only on complete external-MathML candidates. The identification
  // is a build target, not a conformance assertion by Booksmith. Inventory-only
  // builds stay unchanged so previously verified formula inventories can be reused.
  if(external){
    const metadata="\\DocumentMetadata{lang=en-US,tagging=on,tagging-setup={math/mathml/luamml/load=false}}";
    if(tex.split(metadata).length!==2)throw Error("Unexpected metadata preamble; cannot set UA-2 target safely");
    tex=tex.replace(metadata,"\\DocumentMetadata{lang=en-US,tagging=on,pdfstandard=ua-2,tagging-setup={math/mathml/luamml/load=false}}");
    report.targetStandard="PDF/UA-2";
    report.candidateTransforms.push("PDF/UA-2 identification in compilation preamble");
  }
  report.effectiveCandidateInputSha256=hash(Buffer.from(tex));
  // Bind reproducibility controls to the exact logical candidate, companion,
  // and epoch, never to a temporary directory or wall clock.
  const epoch=process.env.SOURCE_DATE_EPOCH||"946684800";
  if(!/^\d+$/.test(epoch)||!Number.isSafeInteger(Number(epoch)))throw Error("Invalid SOURCE_DATE_EPOCH");
  const identity=hash(Buffer.from(JSON.stringify({
    profile:"aift.tagged-reproducibility.v1",source:report.candidateSourceDigest,
    companion:report.companion?.companionSha256||null,epoch,effectiveInput:report.effectiveCandidateInputSha256
  })));
  const seed=1+(parseInt(identity.slice(0,8),16)%2147483646);
  const trailer=identity.slice(0,32).toUpperCase();
  const preamble="\\UseName{sys_gset_rand_seed:n}{"+seed+"}\n";
  const trailerCommand="\\pdfvariable trailerid{[<"+trailer+"><"+trailer+">]}\n";
  // Seed before DocumentMetadata initializes the tagging namespace.
  // Set the trailer after the preamble, without stripping accessibility metadata.
  if(tex.split("\\begin{document}").length!==2)throw Error("Ambiguous document start");
  const effective=preamble+tex.replace("\\begin{document}",trailerCommand+"\\begin{document}");
  fs.writeFileSync(main,effective);
  report.reproducibilityProfile={schema:"aift.tagged-reproducibility.v1",epoch,seed,trailer,
    effectiveMainSha256:hash(Buffer.from(effective)),identity};
  const fd=fs.openSync(path.join(work,"compile.console.log"),"w");
  let result;
  try{
    result=spawnSync("latexmk",["-lualatex","-interaction=nonstopmode","-halt-on-error","-file-line-error","-latexoption=-no-shell-escape","main.tex"],{cwd:work,env:{...process.env,TZ:"UTC",FORCE_SOURCE_DATE:"1",SOURCE_DATE_EPOCH:process.env.SOURCE_DATE_EPOCH||"946684800"},stdio:["ignore",fd,fd],timeout:900000});
  }finally{fs.closeSync(fd);}
  const consoleLog=fs.readFileSync(path.join(work,"compile.console.log"),"utf8");
  report.compilerMathMLWarningCount=(consoleLog.match(/mathml missing for hash/gi)||[]).length;
  if(result.error||result.status!==0)throw Error("LuaLaTeX candidate failed; inspect "+path.join(work,"compile.console.log"));
  report.quality=audit(work);
  report.pdfSha256=hash(fs.readFileSync(path.join(work,"main.pdf")));
  const structure=spawnSync("pdfinfo",["-struct",path.join(work,"main.pdf")],{encoding:"utf8",maxBuffer:32*1024*1024,timeout:120000});
  if(structure.status===0&&structure.stdout.trim())fs.writeFileSync(path.join(work,"structure.txt"),structure.stdout);
  report.structureExtracted=structure.status===0&&Boolean(structure.stdout?.trim());
  if(!report.quality.metadata?.tagged||!report.structureExtracted)throw Error("Tagged structure unavailable");
  const finalLog=fs.readFileSync(path.join(work,"main.log"),"utf8");
  report.mathMLMissingWarnings=finalLog.split("\n").filter(line=>/mathml missing for hash/i.test(line));
  if(inventory){
    const dummy=path.join(work,"main-mathml-dummy.html");
    if(!fs.existsSync(dummy)||!fs.statSync(dummy).size)throw Error("Missing formula inventory");
    report.formulaInventory=dummy;
    report.formulaInventorySha256=hash(fs.readFileSync(dummy));
  }
  if(external){
    if(report.formulaInventorySha256!==report.companion.inventorySha256)throw Error("Regenerated formula inventory differs from the supplied inventory");
    if(report.compilerMathMLWarningCount||report.mathMLMissingWarnings.length)throw Error("Compiler reported missing mathematical representations");
    if(report.quality.status!=="PASS")throw Error("External MathML candidate failed PDF quality");
  }
  report.status=external?"EXTERNAL_MATHML_CANDIDATE":inventory?"FORMULA_INVENTORY_READY":structureOnly?"STRUCTURE_ONLY_CANDIDATE":"TAGGED_CANDIDATE";
  if(structureOnly||report.mathMLMissingWarnings.length||report.quality.status!=="PASS")process.exitCode=2;
  report.manualReview=["Reading order","Heading hierarchy","MathML accuracy","Table headers","Alternate descriptions","Links","PDF/UA conformance","Candidate reproducibility"];
}catch(e){report.error=String(e);process.exitCode=2;}
finally{
  fs.writeFileSync(path.join(work,"candidate-report.json"),JSON.stringify(report,null,2)+"\n");
  fs.writeFileSync(explicitReport||path.join(output,"report.json"),JSON.stringify(report,null,2)+"\n",explicitReport?{flag:"wx"}:{});
  console.log(JSON.stringify({status:report.status,work:report.work,quality:report.quality?.status,tagged:report.quality?.metadata?.tagged,error:report.error},null,2));
}
