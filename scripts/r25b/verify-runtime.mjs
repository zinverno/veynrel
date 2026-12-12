/** Compare the frozen and final review buffer on development cases only. */
import fs from "node:fs";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {buildSync} from "esbuild";
import {card,runtime,sha,write} from "../r25/api.mjs";
import {engine} from "./semantic.mjs";
const freeze=JSON.parse(fs.readFileSync("research/r25b/freeze.json"));
assert.equal(runtime,freeze.proof.runtime);
assert.equal(engine,freeze.proof.engine);
for(const [file,h] of Object.entries(freeze.proof.files))assert.equal(sha(fs.readFileSync(file)),h);
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const changes=git("diff","--name-only",freeze.head,"HEAD","--","*.ts","styles.css","package-lock.json","manifest.json").split("\n");
assert.deepEqual(changes,["recall/pairs.test.ts","recall/quality.ts"]);
async function load(contents){
  const build=buildSync({stdin:{contents,loader:"ts",resolveDir:process.cwd()+"/recall"},bundle:true,format:"esm",platform:"node",write:false});
  return (await import("data:text/javascript;base64,"+Buffer.from(build.outputFiles[0].contents).toString("base64"))).reviewNeighbors;
}
const old=await load(git("show",freeze.head+":recall/quality.ts"));
const current=await load(fs.readFileSync("recall/quality.ts","utf8"));
const cards=["r24/dev","r25/selection","r25b/challenge"].flatMap(file=>
  fs.readFileSync("research/"+file+".tsv","utf8").trim().split("\n").flatMap(line=>{
    const [,q,a,r,b]=line.split("\t");
    return [{question:q,answer:a},{question:r,answer:b}];
  })).map(card);
const dense=Array.from({length:118},(_,i)=>card({question:"Which example is allowed?",answer:"Section "+i},i));
const signal=new AbortController().signal;
const tested=[];
for(const group of [cards,dense]){
  for(const i of [0,1,2,5,12,25,48,60,90,group.length-1]){
    for(const lead of [undefined,{cards:[group[i],group[(i+23)%group.length]],score:0.72,kind:"similar"}]){
      const compare=fn=>fn(group[i],group,signal,lead);
      const actual=await compare(current);
      assert.deepEqual(actual,await compare(old));
      tested.push(sha(JSON.stringify(actual)));
    }
  }
}
const data={runtime,engine,changes,compared:tested.length,comparison:sha(JSON.stringify(tested)),
  original:freeze.proof.build,final:sha(fs.readFileSync("main.js"))};
if(process.argv[2]==="record")write("research/r25b/runtime.json",data);
else assert.deepEqual(data,JSON.parse(fs.readFileSync("research/r25b/runtime.json")));
console.log(data);
