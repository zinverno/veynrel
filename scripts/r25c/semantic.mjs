import {buildSync} from "esbuild";
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
import {sha} from "../r25/api.mjs";
const code=buildSync({stdin:{contents:`
  export {SemanticDiscoveryService} from "./semantic/semanticDiscoveryService";
  export {sourceLeads, reviewNeighbors} from "./recall/quality";
`,resolveDir:process.cwd()},bundle:true,format:"esm",platform:"node",write:false}).outputFiles[0].contents;
export const engine=sha(code);
export const {SemanticDiscoveryService,sourceLeads,reviewNeighbors}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
export function indexLeads(cards){
  const groups=new Map();
  for(const c of cards)groups.set(c.path,[...(groups.get(c.path)??[]),c]);
  const metadata=cards.map(({question,answer,path},i)=>{
    const preview="## Flashcards\n"+question+"::"+answer;
    const group=groups.get(path),ordinal=group.indexOf(cards[i]);
    return {path,contentHash:sha(group.map(c=>c.question+"::"+c.answer).join("\n")),ordinal,headingPath:["Flashcards"],id:String(i),
      source:{startOffset:0,endOffset:preview.length,startLine:0,endLine:1},preview};
  });
  const vectors=execFileSync(process.env.OLD+"/bench-venv/bin/python",["-I","-B","scripts/r25b/embed.py",process.env.LOCAL_MINILM],{
    input:JSON.stringify(metadata.map(x=>x.preview)),maxBuffer:1024*1024,
    env:{PATH:"/usr/bin:/bin",HOME:process.env.BASE+"/temp",TMPDIR:process.env.TMPDIR,HF_HUB_OFFLINE:"1",TRANSFORMERS_OFFLINE:"1"}});
  assert.equal(vectors.length,384*4*cards.length);
  const snapshot={generation:1,dimensions:384,embeddingSpaceId:"r25c-minilm",metadata,
    vectors:new Float32Array(vectors.buffer,vectors.byteOffset,vectors.length/4)};
  const service=new SemanticDiscoveryService({readSnapshot:()=>snapshot},384);
  return cards.map(c=>sourceLeads(c,cards,service.findSimilarNotes(c.path,{limit:8,matchesPerDocument:1}))
  );
}
