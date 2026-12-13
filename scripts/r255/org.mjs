import {cases,inspect,begin,others} from './references.mjs';
import fs from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
export async function run({arm,vault,ev,result,wait}){
  const q=JSON.stringify;
  assert.equal(arm,'clip-tidy');
  await ev("app.vault.setConfig('alwaysUpdateLinks',true);void 0");
  const replay=fs.existsSync('/assets/answers.json')?JSON.parse(fs.readFileSync('/assets/answers.json')):null;
  await wait('app.vault.getMarkdownFiles().length===64');
  await delay(800);
  await ev(`window.clip=app.plugins.plugins['clip-tidy'];Object.assign(clip.config,{inbox:'Inbox',destinations:'Botany\\nDesign\\nMusic\\nTransport',enabled:true,onStartup:false,watch:false,batchSize:20,model:'deepseek/deepseek-v4-pro-0813',endpoint:'http://127.0.0.1:8000/v1'});void 0`);
  result.records=[];
  for(const entry of cases){
    const {path,id}=entry;
    const snap=()=>Object.fromEntries(fs.readdirSync(vault,{recursive:true}).filter(p=>p.endsWith('.md')&&!p.startsWith('.obsidian/')).sort().map(p=>[p,fs.readFileSync(vault+'/'+p,'utf8')]));
    const before=snap();
    const initial=await begin(ev,entry);
    const original=before[path];
    const answer=replay?.[id];
    const row=await ev(`(async()=>{
      const path=${q(path)};
      let input;
      clip.request=async(_,messages)=>{if(input)throw Error('second');input=messages;return ${q(answer?.content??'{}')}};
      await clip.run(true,path);
      const txn=clip.data.history.find(t=>t.original===path);
      return {input,state:clip.data.outcomes[path]?.state??txn?.status,to:txn?.target??txn?.destination,history:txn?Object.keys(txn):[]}
    })()`);
    assert(row.input&&JSON.parse(row.input[1].content).content===original);
    if(answer){
      assert.deepEqual(answer.messages,row.input);
      delete row.input;
      row.initial=initial;
      try{row.proposal=JSON.parse(answer.content).folder??null}catch{row.proposal=null}
      if(row.history.length){
        await delay(340);
        row.copies=await ev('app.vault.getMarkdownFiles().map(f=>f.path).filter(x=>x.endsWith('+q('/'+path.split('/')[1])+'))');
        row.written=row.copies.find(p=>!p.startsWith('Links/'));
        if(row.written){
          const after=fs.readFileSync(vault+'/'+row.written,'utf8');
          const now=snap();
          row.others=others(before,now,entry,row.written);
          row.dependencies=entry.dependencies.map(path=>({path,before:before[path],after:now[path]}));
          row.after=await inspect(ev,entry,row.written);
          row.kept=after.includes(original.trim());
          row.byteEqual=after===original;
        }
        await ev('clip.undo(clip.data.history.find(t=>t.original==='+q(path)+'))');
        await delay(380);
        row.undo=fs.existsSync(vault+'/'+path)&&fs.readFileSync(vault+'/'+path,'utf8')===original;
        row.exactRestore=JSON.stringify(before)===JSON.stringify(snap());
        row.restored=await inspect(ev,entry,path);
      }else row.exactRestore=JSON.stringify(before)===JSON.stringify(snap());
    }
    result.records.push({id,path,...row});
  }
}
