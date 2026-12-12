import fs from "node:fs";
import {api,card,sha} from "../r25/api.mjs";
const dev=["r24/dev","r25/selection","r25b/challenge"].flatMap(file=>
  fs.readFileSync("research/"+file+".tsv","utf8").trim().split("\n").map(row=>row.split("\t")));
const rows=dev.flatMap(([,q,a,r,b],i)=>[{i,question:q,answer:a},{i,question:r,answer:b}]).sort((a,b)=>sha(JSON.stringify(a)).localeCompare(sha(JSON.stringify(b))));
const links=new Map(),n=rows.map(()=>0);
await api.visitPairs(rows.map(card),new AbortController().signal,(a,b,kind,exact)=>{
  const key=Math.min(a,b)+":"+Math.max(a,b);
  const x=links.get(key)??{kind,exact,label:rows[a].i===rows[b].i?dev[rows[a].i][0]:null,ranks:[]};
  x.ranks.push(++n[a]);
  links.set(key,x);
});
const labels=["duplicate","conflict","related","unrelated"];
const counts=values=>labels.map(label=>values.filter(x=>x.label===label).length);
const result={cards:rows.length,order:labels,total:counts(dev.map(([label])=>({label}))),variants:{}};
for(const k of [1,2,3,4,6,12])for(const mode of ["either","mutual","mixed"]){
  const q=[...links.values()].filter(x=>x.kind==="duplicate"||x.kind==="conflict"||
    (mode!=="mutual"&&Math.min(...x.ranks)<=k)||
    (mode!=="either"&&x.ranks.length===2&&Math.max(...x.ranks)<=(mode==="mixed"?k*2:k)));
  result.variants[mode+k]={pairs:q.length,known:counts(q)};
}
if(process.env.LOCAL_MINILM){
  const {indexLeads}=await import("./semantic.mjs");
  const neighbors=indexLeads(rows.map(card));
  for(const k of [1,2,8])for(const min of [0,.45,.6]){
    const q=new Map([...links].filter(([,x])=>x.kind==="duplicate"||x.kind==="conflict"||Math.min(...x.ranks)<=2));
    for(const [a,items] of neighbors.entries())for(const {j:b,score} of items.slice(0,k)){
      if(score>=min)q.set(Math.min(a,b)+":"+Math.max(a,b),{label:rows[a].i===rows[b].i?dev[rows[a].i][0]:null});
    }
    result.variants["either2-index"+k+"-"+min]={pairs:q.size,known:counts([...q.values()])};
  }
}
console.log(JSON.stringify(result,null,2));
