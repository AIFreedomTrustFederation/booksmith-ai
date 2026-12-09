import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {spawnSync} from "node:child_process";

const renderer=pathToFileURL(path.resolve("src/lib/publishing/latex-renderer.ts")).href;
const tsx=pathToFileURL(path.resolve("node_modules/tsx/dist/loader.mjs")).href;
for(const [name,roots,valid] of [["manuscript",["manuscript"],true],["native latex",["latex"],true],["empty",[],false],["ambiguous",["latex","manuscript"],false]]){
 test(name,async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"booksmith-renderer-"));
  try{
   const book=path.join(dir,"books","fixture");
   await fs.mkdir(book,{recursive:true});
   await fs.writeFile(path.join(book,"book.config.json"),JSON.stringify({title:"Fixture",version:"1"}));
   for(const root of roots){
    await fs.mkdir(path.join(book,root),{recursive:true});
    await fs.writeFile(path.join(book,root,"main.tex"),"\\documentclass{article}\n\\begin{document}Fixture\\end{document}");
   }
   const script='import {loadBookProject,renderLatexProject} from '+JSON.stringify(renderer)+'; const book=await loadBookProject("fixture"); await renderLatexProject(book);';
   const result=spawnSync(process.execPath,["--import",tsx,"--input-type=module","-e",script],{cwd:dir,encoding:"utf8",timeout:30000});
   assert.ifError(result.error);
   if(valid){
    assert.equal(result.status,0,result.stderr);
    assert.match(await fs.readFile(path.join(book,"exports","latex","main.tex"),"utf8"),/Fixture/);
   }else{
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/Expected one canonical LaTeX root/);
   }
  }finally{await fs.rm(dir,{recursive:true,force:true});}
 });
}
