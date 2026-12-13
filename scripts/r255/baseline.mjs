import fs from 'node:fs';
import assert from 'node:assert/strict';
import {api,card,sha,write} from '../r25/api.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const lab='research/r255/',old='research/r253/';
const rows=read(old+'audit-outputs.json').out;
const expected=read('research/r254/diagnosis.json');
const cards=new Map(read(old+'panel/rec-cards.json').map(c=>[c.id,c]));
const pairs=read(old+'panel/rec-pairs.json');
const path=lab+'current-outputs.json';
if(process.argv[2]==='export'){
  const output=rows.map(({id,sha:digest},i)=>{
    const {content,usable}=read(process.env.ARCHIVE+'/secure/audit-'+(i+1)+'.out');
    assert.equal(sha(content),digest);
    assert(typeof usable==='boolean' && content.length<4000 && !/Bearer |sk-[a-zA-Z0-9]{12}|\/home\/|api[_-]?key|gen-[0-9]{5}/i.test(content));
    return {id,content,usable};
  });
  write(path,output);
}
const saved=read(path);
assert.equal(saved.length,120);
rows.forEach(({id,sha:digest},i)=>{
  const {leftId,rightId}=pairs[i];
  const material=api.pairMaterial([cards.get(leftId),cards.get(rightId)].map(card));
  const {content,usable}=saved[i];
  assert(id===saved[i].id&&id===pairs[i].id&&id===expected[i].id&&sha(content)===digest);
  let label='invalid';
  if(usable)try{label=api.readAdvice(content,material).kind}catch{/* included in denominator */}
  assert.equal(label,expected[i].guarded);
});
