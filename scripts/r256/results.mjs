import fs from 'node:fs';
import assert from 'node:assert/strict';
import {write,sha} from '../r25/api.mjs';
import {root,panel,batch,json} from './queue.mjs';
import {inspect} from './classify.mjs';

const [mode,name]=process.argv.slice(2);
const old=['dense','stability'].includes(name);
const config=old?null:batch(name);
const rows=old?panel(name):config.rows;
const path=root+name+'-responses.json';
const prev=name==='dense'?json('research/r253/dense-outputs.json').out:name==='stability'?json('research/r252/predictions.json'):null;
if(!old)assert.equal(sha(JSON.stringify(rows,null,2)+'\n'),json(root+name+'-plan.json').sha);
if(mode==='export'){
 const dir=process.env.BASE+'/secure/';
 const phase=old?(name==='dense'?'dense':'audit'):name;
 const queue=json(dir+phase+'.json');
 const saved=rows.map(({id,messages},i)=>{
   assert.equal(queue[i].id,id);
   assert.equal(queue[i].messages[1].content,messages[1].content);
   if((name==='glm-dev-72'&&i===5)||(name==='glm-stability-24'&&i===20)){
    assert(!fs.existsSync(dir+phase+'-'+(i+1)+'.out'));
    return {id,content:'',usable:false,finish:'error'};
   }
   const {content,usable,finish}=json(dir+phase+'-'+(i+1)+'.out');
   assert(typeof usable==='boolean'&&typeof content==='string'&&content.length<4000&&!/Bearer |sk-[a-zA-Z0-9]{12}|\/home\/|api[_-]?key|gen-[0-9]{5}/i.test(content));
   if(old)assert.equal(sha(content),prev[i].sha);
   else assert(['length','stop','content_filter','error'].includes(finish));
   return {id,content,usable,finish};
 });
 write(path,saved);
}
const saved=json(path);
assert.equal(saved.length,rows.length);
const result=saved.map((v,i)=>{
 assert.equal(v.id,rows[i].id);
 if(old)assert.equal(sha(v.content),prev[i].sha);
 return {id:v.id,...inspect(v,rows[i].messages[1].content,old?'current':'joint')};
});
console.log(JSON.stringify(result));
