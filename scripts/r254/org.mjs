import fs from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
export async function run({arm,vault,ev,result,wait}){
  const q=JSON.stringify;
  const cases=fs.readFileSync('/assets/ORG/cases.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s));
  assert.equal(arm,'clip-tidy');
  await ev("app.vault.setConfig('alwaysUpdateLinks',true);void 0");
  const replay=fs.existsSync('/assets/answers.json')?JSON.parse(fs.readFileSync('/assets/answers.json')):null;
  await wait('app.vault.getMarkdownFiles().length===44');
  await delay(800);
  await ev(`window.clip=app.plugins.plugins['clip-tidy'];Object.assign(clip.config,{inbox:'Inbox',destinations:'Botany\\nDesign\\nMusic\\nTransport',enabled:true,onStartup:false,watch:false,batchSize:20,model:'deepseek/deepseek-v4-pro-0813',endpoint:'http://127.0.0.1:8000/v1'});void 0`);
  result.records=[];
  for(const {path,id} of cases){
    const snap=()=>Object.fromEntries(fs.readdirSync(vault,{recursive:true}).filter(p=>p.endsWith('.md')&&!p.startsWith('.obsidian/')).sort().map(p=>[p,fs.readFileSync(vault+'/'+p,'utf8')]));
    const before=snap();
    await ev('window.physical=app.vault.getFileByPath('+q(path)+');void 0');
    const original=fs.readFileSync(vault+'/'+path,'utf8');
    const link='Links/'+path.split('/')[1];
    const snapshot=fs.readFileSync(vault+'/'+link,'utf8');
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
      if(row.history.length){
        await delay(340);
        row.copies=await ev('app.vault.getMarkdownFiles().map(f=>f.path).filter(x=>x.endsWith('+q('/'+path.split('/')[1])+'))');
        row.written=row.copies.find(p=>!p.startsWith('Links/'));
        if(row.written){
          const after=fs.readFileSync(vault+'/'+row.written,'utf8');
          const now=snap();
          row.others=[...new Set([...Object.keys(before),...Object.keys(now)])].filter(k=>![link,row.written,path].includes(k)&&before[k]!==now[k]);
          row.linkAfter=now[link];
          row.physical=await ev('app.vault.getFileByPath('+q(row.written)+')===physical');
          row.references=await ev('app.metadataCache.resolvedLinks['+q(link)+']?.['+q(row.written)+']??0');
          row.kept=after.includes(original.trim());
          row.byteEqual=after===original;
          row.resolved=await ev('!!app.metadataCache.resolvedLinks['+q(link)+']?.['+q(row.written)+']');
        }
        await ev('clip.undo(clip.data.history.find(t=>t.original==='+q(path)+'))');
        await delay(380);
        row.undo=fs.existsSync(vault+'/'+path)&&fs.readFileSync(vault+'/'+path,'utf8')===original;
        row.exactRestore=JSON.stringify(before)===JSON.stringify(snap());
        row.linksRestored=await ev('app.metadataCache.resolvedLinks['+q(link)+']?.['+q(path)+']??0');
        row.linkUndo=fs.readFileSync(vault+'/'+link,'utf8')===snapshot;
      }
    }
    result.records.push({id,path,...row});
  }
}
