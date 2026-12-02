import fs from "node:fs";
import path from "node:path";
import {citations,quotations,files,sourceDigest,hash} from "./scholarly-gate.mjs";
const slug=process.argv[2]||"towards-a-unified-reality";
if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(slug))throw Error("Invalid slug");
const root=path.resolve("books",slug,"exports","latex");
if(!fs.existsSync(path.join(root,"main.tex")))throw Error("Render canonical sources first");
const sources=new Map(), passages=[];
for(const file of files(root).filter(f=>f.endsWith(".tex"))){
 const text=fs.readFileSync(file,"utf8"), relative=path.relative(root,file);
 for(const key of new Set(citations(text))){
  if(!sources.has(key))sources.set(key,{key,files:[],reviewStatus:"pending"});
  sources.get(key).files.push(relative);
 }
 for(const [index,latex] of quotations(text).entries()){
  passages.push({id:hash(JSON.stringify([relative,index,latex])),file:relative,ordinal:index+1,latex,classification:null,reviewStatus:"pending"});
 }
}
const queue={schema:"aift.scholarly-review-queue.v1",sourceDigest:sourceDigest(root),sources:[...sources.values()],passages,claimReview:{status:"pending"},classificationOptions:["external-verbatim","author-proposition","terminology","hypothetical","paraphrase","other"]};
const output=path.resolve("books",slug,"exports","pdf","booksmith-scholarly-review-queue.json");
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output,JSON.stringify(queue,null,2)+"\n");
console.log(JSON.stringify({output,sourceCount:sources.size,passageCount:passages.length,status:"REVIEW_REQUIRED"},null,2));
