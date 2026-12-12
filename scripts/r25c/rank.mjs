import fs from 'node:fs';
import {sha,write} from '../r25/api.mjs';
import {retrieve} from './retrieval.mjs';
const rows=['r24/dev','r25/selection','r25b/challenge','r25c/qualification','r25c/final-dev','r25c/property']
  .flatMap(file=>fs.readFileSync('research/'+file+'.tsv','utf8').trim().split('\n').map(r=>r.split('\t')));
const order=(a,b)=>sha(JSON.stringify(a)).localeCompare(sha(JSON.stringify(b)));
const separate=rows.flatMap(([label,q,a,r,b],i)=>[{i,label,question:q,answer:a},{i,label,question:r,answer:b}]).sort(order);
const dense=[];
for(const [i,name] of ['Willow','Reed','Birch'].entries()){
  const notes=[['What is the exact weight limit at '+name+' dock?','2 kg'],['What mass is allowed at '+name+' pier at most?','2000 g'],
    ['At '+name+' wharf, what is the weight ceiling?','3 kg'],['Which weight is maximal at '+name+' dock?','Two kilograms.'],
    ['What is the exact weight limit at '+name+' dock on holidays?','5 kg'],['What is the default speed at '+name+' dock?','5 km/h'],
    ['Which mass is the limit at '+name+' quay?','Two kg']];
  for(const [j,[question,answer]] of notes.entries())dense.push({question,answer,note:(j+2*i)%6,i,j});
}
dense.sort(order);
const pair=(a,b)=>a.i!==b.i?'unrelated':[a.j,b.j].some(j=>j===4||j===5)?'related':[a.j,b.j].includes(2)?'conflict':'duplicate';
async function measure(cards,truth){
  const {routes}=await retrieve(cards);
  const counts=()=>({pairs:0,duplicate:0,conflict:0,related:0,unrelated:0,unknown:0});
  const result={total:counts()};
  for(let i=0;i<cards.length;i++)for(let j=i+1;j<cards.length;j++){
    const label=truth(cards[i],cards[j]);
    result.total[label]++;result.total.pairs++;
    for(const [mode,flag] of Object.entries(routes[i+':'+j]??{}))if(flag===true){
      const x=result[mode]??=counts();x[label]++;x.pairs++;
    }
  }
  return result;
}
const results={separate:await measure(separate,(a,b)=>a.i===b.i?a.label:'unknown'),dense:await measure(dense,pair)};
write('research/r25c/rank.json',results);
for(const [arm,r] of Object.entries(results))console.log(arm,Object.entries(r).map(([k,v])=>[k,v.pairs,v.duplicate,v.conflict]));
