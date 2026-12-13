import fs from 'node:fs';
import {api,write,sha} from '../r25/api.mjs';
import {buildSync} from 'esbuild';
import assert from 'node:assert/strict';
const dir=process.env.BASE+'/secure/',root='research/r252/';
const read=p=>JSON.parse(fs.readFileSync(p));
const evalCode=buildSync({stdin:{loader:'ts',contents:fs.readFileSync('recall/pairAdvice.ts','utf8')+'\nexport {reversed,distinctIdentifiers,bareAlternatives};',resolveDir:process.cwd()+'/recall'},bundle:true,format:'esm',platform:'node',write:false}).outputFiles[0].contents;
const check=await import('data:text/javascript;base64,'+Buffer.from(evalCode).toString('base64'));
const assignments=read(dir+'audit.json');
const predictions=read(root+'predictions.json');
const rejected=[];
for(const [i,row] of assignments.entries()){
  const {content,usable}=read(dir+'audit-'+(i+1)+'.out');
  assert.equal(sha(content),predictions[i].sha);
  assert.equal(row.id,predictions[i].id);
  if(predictions[i].label!=='invalid')continue;
  const material=row.messages[1].content;
  assert.throws(()=>api.readAdvice(content,material));
  const parsed=JSON.parse(content),cards=JSON.parse(material);
  const fields=cards.flatMap(c=>[[c.question],c.answers]);
  const {targets,goal,scope,label}=parsed;
  rejected.push({id:row.id,usable,goal,scope,label,sameType:targets[0]===targets[1],
    grounded:parsed.quotes.every((q,i)=>fields[i].some(field=>field.includes(q))),
    reversed:check.reversed(cards),identifiers:check.distinctIdentifiers(cards),alternatives:check.bareAlternatives(cards)});
}
console.table(rejected.map(({id,...flags})=>flags));
write(root+'rejections.json',rejected);
