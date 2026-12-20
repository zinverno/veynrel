import fs from 'node:fs';
import {write,sha,api} from '../r25/api.mjs';
import {buildSync} from 'esbuild';
import assert from 'node:assert/strict';
import {vectors,cos} from './ranking.mjs';
const dir=process.env.BASE+'/',dev=process.argv[2]==='carddev',panel=dev?'carddev':'card';
const root='research/r252/',read=p=>JSON.parse(fs.readFileSync(p+'.json'));
const input=dev?process.env.PREV+'/independent/':dir+'inputs/';
const groups=dev?['dense','mixed','collection']:['rec-cards'];
const code=buildSync({stdin:{contents:`
  export {SemanticDiscoveryService} from "./semantic/semanticDiscoveryService";
  export {cardNeighbors} from "./recall/transient";
  export {MarkdownChunker} from "./chunking/markdownChunker";
  export {sourceLeads, reviewNeighbors} from "./recall/quality";
`,resolveDir:process.cwd()},bundle:true,format:'esm',platform:'node',write:false}).outputFiles[0].contents;
const {cardNeighbors,SemanticDiscoveryService,MarkdownChunker,sourceLeads,reviewNeighbors}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const data={},result={},make=process.argv[3]==='prepare',vec=make?null:vectors(panel,'mini');
for(const name of groups){
  const rows=read(input+name);
  const cards=rows.map(({question,answer,note},i)=>api.createRecallCandidate({path:sha(String(note??i))+'.md',question,answer}));
  assert.equal(new Set(cards.map(c=>c.id)).size,cards.length);
  const notes=[...new Set(cards.map(c=>c.path))];
  const parts=notes.flatMap(path=>new MarkdownChunker().chunk({path,content:'## Flashcards\n\n'+cards.filter(c=>c.path===path).map(c=>c.question+'::'+c.answer).join('\n')}));
  const texts=cards.map(c=>c.question+' '+c.answer);
  data[name]={fragments:[...parts.map(c=>c.text),...texts,...cards.map(c=>c.question)].map(t=>({t})),queries:[]};
  if(make)continue;
  const snapshot={generation:1,dimensions:384,embeddingSpaceId:'r252-minilm',metadata:parts.map(({text,...m})=>({...m,preview:text.slice(0,240)})),vectors:Float32Array.from(parts.flatMap(c=>Array.from(vec.get(c.text))))};
  const svc=new SemanticDiscoveryService({readSnapshot:()=>snapshot},384);
  const routes={},signal=new AbortController().signal;
  function add(i,j,key){
    assert(i!==j && i>=0 && j>=0);
    const k=Math.min(i,j)+':'+Math.max(i,j);
    (routes[k]??={local:api.classifyPair(cards[i],cards[j])})[key]=true;
  }
  await api.visitPairs(cards,signal,(i,j,kind,exact,priority,expanded)=>{
    if(priority)add(i,j,'quick');
    if(expanded)add(i,j,'adaptive');
  });
  const neighbors=cardNeighbors(cards,texts.map(t=>vec.get(t)));
  const cache=new Map(notes.map(path=>[path,svc.findSimilarNotes(path,{limit:8,matchesPerDocument:1})]));
  for(const [i,c] of cards.entries()){
    for(const f of neighbors(i))add(i,cards.indexOf(f.cards[1]),"transient");
    const leads=sourceLeads(c,cards,cache.get(c.path)).filter(l=>l.score>0);
    for(const [n,lead] of leads.entries())for(const peer of lead.cards.slice(1)){
      for(const size of [1,3,5,8])if(n<size)add(i,cards.indexOf(peer),'notes'+size);
    }
    for(const peer of api.rankPeers(c,cards.filter(x=>x!==c&&x.path===c.path)))add(i,cards.indexOf(peer),'same');
    for(const peer of api.rankPeers(c,cards.filter(x=>x!==c&&x.path===c.path),8))add(i,cards.indexOf(peer),'same8');
    for(const [key,field] of [['qa',texts],['q',cards.map(x=>x.question)]]){
      const list=field.map((t,j)=>({j,s:cos(vec.get(field[i]),vec.get(t))})).filter(x=>x.j!==i).sort((a,b)=>b.s-a.s);
      for(const k of [1,3,5,8])for(const x of list.slice(0,k))add(i,x.j,key+k);
    }
    if(!dev){
      const hits=await reviewNeighbors(c,cards,signal,leads,true);
      assert(hits.length<=100);
      for(const x of hits)if(x.priority)add(i,cards.indexOf(x.cards[1]),'product');
    }
  }
  for(const v of Object.values(routes)){
    for(const k of [1,3,5,8])v['deep'+k]=!!(v.adaptive||v.same||v['notes'+k]);
    assert.equal(!!v.transient,!!v.qa8);
    v.expanded=!!(v.deep5||v.same8);
    if(!dev)assert.equal(!!v.product,v.expanded);
  }
  result[name]={notes:notes.length,chunks:parts.length,routes};
}
if(make)write(dir+panel+'-chunks.json',data);
else write(dir+panel+'-routes.json',result);
