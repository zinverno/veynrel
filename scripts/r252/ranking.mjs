import fs from 'node:fs';
import assert from 'node:assert/strict';
const dir=process.env.BASE+'/';
const read=p=>JSON.parse(fs.readFileSync(dir+p+'.json'));
export function vectors(panel,engine){
  const key=panel+'-'+engine;
  const {texts}=read(key),data=fs.readFileSync(dir+key+'.bin');
  const dim=data.length/texts.length/4;
  assert(Number.isInteger(dim)&&dim>0);
  return new Map(texts.map((t,i)=>{
    const v=new Float32Array(data.buffer,data.byteOffset+i*dim*4,dim);
    const norm=Math.hypot(...v);
    assert(norm>0&&Number.isFinite(norm));
    return [t,v.map(x=>x/norm)];
  }));
}
export function cos(a,b){
  assert.equal(a.length,b.length);
  let result=0;
  for(let i=0;i<a.length;i++)result+=a[i]*b[i];
  return result;
}
const terms=s=>s.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter(w=>w.length>=2)??[];
export function lexical(q,docs){
  const words=[...new Set(terms(q))].slice(0,32);
  const fields=docs.map(d=>terms(d.preview??''));
  const mean=fields.reduce((s,f)=>s+f.length,0)/fields.length;
  const scores=fields.map(()=>0);
  if(!mean)return scores;
  for(const w of words){
    const freq=fields.map(f=>f.reduce((n,x)=>n+Number(x===w),0)),df=freq.filter(Boolean).length;
    const idf=Math.log(1+(fields.length-df+.5)/(df+.5));
    freq.forEach((f,i)=>{if(f)scores[i]+=idf*f*2.2/(f+1.2*(.25+.75*fields[i].length/mean));});
  }
  return scores;
}
const order=(a,b)=>b.score-a.score||(a.p<b.p?-1:a.p>b.p?1:0);
export function runs(queries,frags,vec,pools){
  const result={};
  for(const {id,query} of queries){
    const subset=frags.filter(f=>!pools||pools[id].includes(f.p));
    const dense=subset.map(f=>({...f,score:cos(vec.get(query),vec.get(f.t)),preview:Array.from(f.t.replace(/\s+/gu,' ').trim()).slice(0,240).join('')})).sort(order);
    const seen=new Set(),docs=dense.filter(f=>!seen.has(f.p)&&seen.add(f.p));
    const bm=lexical(query,docs);
    const lex=docs.map((d,i)=>({...d,score:bm[i]})).filter(d=>d.score>0).sort(order);
    const rank=new Map(lex.map((d,i)=>[d.p,i+1]));
    const sets={dense:docs,bm25:lex};
    for(const [k,w] of [[10,1],[60,1],[10,.5],[10,.25]]){
      const blend=docs.map((d,i)=>({...d,score:1/(k+i+1)+(rank.has(d.p)?w/(k+rank.get(d.p)):0)})).sort(order);
      sets['rrf'+k+'x'+w]=blend;
    }
    for(const [name,rows] of Object.entries(sets)){
      (result[name]??=[]).push({id,paths:rows.slice(0,30).map(d=>d.p),top:rows[0]?.score??null});
    }
  }
  return result;
}
if(process.argv[1]?.endsWith('/ranking.mjs')){
  const [, ,panel,engine]=process.argv;
  const data=read(panel+'-chunks'),v=vectors(panel,engine),out={};
  for(const [group,{fragments,queries}] of Object.entries(data)){
    if(fragments.some(d=>!v.has(d.t)))continue;
    out[group]=runs(queries,fragments,v);
  }
  fs.writeFileSync(dir+panel+'-'+engine+'-ranks.json',JSON.stringify(out),{flag:'wx'});
}
