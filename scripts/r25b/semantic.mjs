import {buildSync} from "esbuild";
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
import {sha} from "../r25/api.mjs";
const code=buildSync({stdin:{contents:`
  export {SemanticDiscoveryService} from "./semantic/semanticDiscoveryService";
  export {sourceLeads} from "./recall/quality";
`,resolveDir:process.cwd()},bundle:true,format:"esm",platform:"node",write:false}).outputFiles[0].contents;
export const engine=sha(code);
const {SemanticDiscoveryService,sourceLeads}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
export function indexLeads(cards){
  const metadata=cards.map(({question,answer,path},i)=>{
    const preview="## Flashcards\n"+question+"::"+answer;
    return {path,contentHash:sha(preview),ordinal:0,headingPath:["Flashcards"],id:String(i),
      source:{startOffset:0,endOffset:preview.length,startLine:0,endLine:1},preview};
  });
  const vectors=execFileSync(process.env.OLD+"/bench-venv/bin/python",["-I","-B","scripts/r25b/embed.py",process.env.LOCAL_MINILM],{
    input:JSON.stringify(metadata.map(x=>x.preview)),maxBuffer:1024*1024,
    env:{PATH:"/usr/bin:/bin",HOME:process.env.BASE+"/temp",TMPDIR:process.env.TMPDIR,HF_HUB_OFFLINE:"1",TRANSFORMERS_OFFLINE:"1"}});
  assert.equal(vectors.length,384*4*cards.length);
  const snapshot={generation:1,dimensions:384,embeddingSpaceId:"r25b-minilm",metadata,
    vectors:new Float32Array(vectors.buffer,vectors.byteOffset,vectors.length/4)};
  const service=new SemanticDiscoveryService({readSnapshot:()=>snapshot},384);
  return cards.map(c=>sourceLeads(c,cards,service.findSimilarNotes(c.path,{limit:8,matchesPerDocument:1}))
    .map(x=>({j:cards.indexOf(x.cards[1]),score:x.score})));
}
