import {setTimeout as delay} from 'node:timers/promises';
import fs from 'node:fs';
import assert from 'node:assert/strict';
export async function run({ev,result,wait,arm,vault}) {
 const cases=fs.readFileSync('/assets/ORG/cases.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s));
 await wait('app.vault.getMarkdownFiles().filter(x=>x.path.startsWith("Inbox/")).length===20');
 result.count=await ev('app.vault.getMarkdownFiles().length');
 result.methods=await ev(`(()=>{const p=app.plugins.plugins[${JSON.stringify(arm)}],methods=o=>Object.getOwnPropertyNames(Object.getPrototypeOf(o)).filter(k=>/move|sort|undo|organize|route|apply/i.test(k));
 return Object.fromEntries([['plugin',methods(p)],...Object.keys(p).filter(k=>p[k]&&typeof p[k]==='object'&&Object.getPrototypeOf(p[k])&&!['app','vault'].includes(k)).map(k=>[k,methods(p[k])]).filter(x=>x[1].length)])})()`);
 if(arm==='note-mover-shortcut'){
   await ev(`window.mover=app.plugins.plugins['note-mover-shortcut'];app.vault.setConfig("alwaysUpdateLinks",true);
     mover.pluginData.settings.rulesV2=[{name:"Transfer",active:true,destination:"Design",aggregation:"all",triggers:[{criteriaType:"folder",operator:"is",value:"Inbox"}]}];
     mover.advancedNoteMover.updateRuleManager();void 0`);
 }else if(!['ai-organizer','fileorganizer2000'].includes(arm))return;
 await ev('app.vault.setConfig("alwaysUpdateLinks",true);void 0');
 await delay(700);
 result.records=[];
 for(const {path,id} of cases) {
   const source=fs.readFileSync(vault+'/'+path),name=path.split('/')[1],dest='Design/'+name,link='Links/'+name;
   const move=arm==='fileorganizer2000'?await ev(`(async()=>{const p=app.plugins.plugins['fileorganizer2000'];
    window.original=app.vault.getFileByPath(${JSON.stringify(path)});
    return (await p.moveFile(original,original.basename,'Design')).path})()`):arm==='note-mover-shortcut'?await ev(`(async()=>{window.original=app.vault.getFileByPath(${JSON.stringify(path)});
    return mover.advancedNoteMover.moveFileBasedOnTags(original,"/",false)})()`):await ev(`(async()=>{const p=app.plugins.plugins["ai-organizer"];window.original=app.vault.getFileByPath(${JSON.stringify(path)});
   return p.inboxOrganizer.executeMoves([{fileName:original.path,targetFolder:'Design',reason:'Manual target'}])})()`);
   await delay(450);
   const moved=fs.existsSync(vault+'/'+dest);
   result.records.push({id,path,move,moved,byteEqual:moved&&source.equals(fs.readFileSync(vault+'/'+dest)),
    physical:await ev('original.path==='+JSON.stringify(dest)),resolved:await ev('app.metadataCache.resolvedLinks['+JSON.stringify(link)+']?.['+JSON.stringify(dest)+']===1')});
   if(arm==='note-mover-shortcut'&&moved){
     const row=result.records.at(-1);
     row.undo=await ev(`(async()=>{const h=mover.historyManager,entry=h.getHistory().find(v=>v.sourcePath===${JSON.stringify(path)});
        return entry?await h.undoEntry(entry.id):null})()`);
     await delay(460);
     row.restored=fs.existsSync(vault+'/'+path)&&source.equals(fs.readFileSync(vault+'/'+path))&&await ev('app.metadataCache.resolvedLinks['+JSON.stringify(link)+']?.['+JSON.stringify(path)+']===1');
   }
 }
 assert.equal(result.records.length,20);
}
