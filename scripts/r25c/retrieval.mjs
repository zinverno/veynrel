import {api,card,sha} from '../r25/api.mjs';
import {indexLeads,reviewNeighbors} from './semantic.mjs';
import assert from 'node:assert/strict';
const key=(i,j)=>Math.min(i,j)+':'+Math.max(i,j);
export async function retrieve(collection){
  const cards=collection.map((c,i)=>c.note===undefined?card(c,i):api.createRecallCandidate({
    question:c.question,answer:c.answer,path:sha(String(c.note))+'.md'}));
  assert.equal(new Set(cards.map(c=>c.id)).size,cards.length);
  const routes={},signal=new AbortController().signal;
  const hit=(i,j)=>routes[key(i,j)]??={local:api.classifyPair(cards[i],cards[j])};
  const counts=cards.map(()=>0);
  await api.visitPairs(cards,signal,(i,j,kind,exact,priority,expanded)=>{
    const x=hit(i,j);
    assert(++counts[i]<=12);
    assert.equal(priority,counts[i]<=2||kind==='duplicate'||kind==='conflict');
    assert(!priority||expanded);
    x.full=x.all=true;
    if(priority)x.focus=x.indexed=true;
    if(expanded)x.adaptive=x.deep=true;
    if(counts[i]<=6||priority)x.six=true;
  });
  const leads=indexLeads(cards);
  for(const [i,items] of leads.entries()){
    const lead=items[0]?.score>0?items[0]:undefined;
    for(const [n,c] of (lead?.cards.slice(1)??[]).entries()){
      const x=hit(i,cards.indexOf(c));
      if(!n)x.indexed=x.semantic=true;
      x.deep=x.all=true;
    }
    const siblings=cards.filter(c=>c!==cards[i]&&c.path===cards[i].path);
    for(const peer of api.rankPeers(cards[i],siblings)){
      const x=hit(i,cards.indexOf(peer));
      x.deep=x.all=true;
    }
  }
  // Check actual per-card UI queues on the small, fully annotated collections.
  if(cards.length<=32){
    for(const deep of [false,true]){
      const seen=new Set(),shown=new Set();
      for(const [i,c] of cards.entries()){
        for(const row of await reviewNeighbors(c,cards,signal,leads[i][0],deep)){
          const id=key(i,cards.indexOf(row.cards[1]));
          seen.add(id);
          if(row.priority)shown.add(id);
        }
      }
      const keys=k=>new Set(Object.keys(routes).filter(id=>routes[id][k]));
      assert.deepEqual(shown,keys(deep?'deep':'indexed'));
      if(deep)assert.deepEqual(seen,keys('all'));
    }
  }
  return {admitted:cards.length,routes};
}
