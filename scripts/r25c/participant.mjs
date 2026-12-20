import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
const digest=path=>createHash("sha256").update(fs.readFileSync(path)).digest("hex");
const inventory=(vault,plugins)=>Object.fromEntries(fs.readdirSync(vault,{recursive:true}).filter(p=>
  fs.statSync(vault+'/'+p).isFile()&&(p.endsWith('.md')||plugins.some(id=>p.startsWith('.obsidian/plugins/'+id+'/'))))
  .map(p=>[p,digest(vault+'/'+p)]));
const identify='window.study=app.plugins.plugins["ai-knowledge-hub"].recallAuthoring.recall;void 0';
const review='(()=>({reviewed:study.history().memory.events.length,undo:!!study.getSnapshot().undoId,schedule:study.library().find(c=>c.path==="Pine.md")?.schedule}))()';
const csv="Where is Cove?,North\nWhere is Rill?,East\nWhere is Vale?,West";
export async function afterGrade({arm,vault,plugins,ev,result,command}){
  if(arm==='candidate'){
    await ev(identify);
    result.history=await ev(review);
  }
  if(arm==='pdl-flashcard')await command('quick-review');
  if(arm==='spaced-repetition-ai')await command('review-toggle-window');
  if(!result.good){
    await delay(800);
    result.entry=await ev('document.body.innerText.slice(-450)');
  }
  result.files=inventory(vault,plugins);
  result.controls=await ev('[...document.querySelectorAll("button,[aria-label]")].filter(x=>x.offsetWidth).map(x=>x.getAttribute("aria-label")||x.innerText).filter(t=>/undo|last rating|suspend|reschedule|history|previous card/i.test(t)).slice(0,20)');
}
export async function reopen({arm,vault,plugins,ev,result,command,action,wait}){
  const files=inventory(vault,plugins);
  result.restart.sameFiles=Object.keys(result.files).filter(p=>files[p]===result.files[p]);
  const stock=async name=>{if(result.registered.includes(plugins[0]+':'+name))await command(name)};
  if(arm==='candidate'){
    await ev(identify);await ev('study.initialize()');
    result.restart.history=await ev(review);
    await ev('study.undoRating(study.getSnapshot().undoId)');
    result.restart.undo=await ev(review);
    await command('veynrel-open-health');
    await action('overview-recall');
    await ev('study.refreshCards()');
    for(let i=0;i<2;i++){
      await action('recall-portability');
      await wait('!!document.querySelector("[data-recall-import=source]")');
      await ev('(()=>{const e=document.querySelector("[data-recall-import=source]");e.value='+JSON.stringify(csv)+';e.dispatchEvent(new Event("input",{bubbles:true}))})()');
      await action('recall-import-preview');
      await wait('!!document.querySelector(".modal pre")');
      const can=await ev('!!document.querySelector("[data-health-action=recall-import-apply]")');
      if(!i&&can)await action('recall-import-apply');
      await delay(600);
      (result.csv??=[]).push({can,count:await ev('study.library().length')});
      await action('recall-import-close');
    }
    await ev('document.querySelector("[data-recall-panel=library]").open=true;void 0');
    await delay(250);
    result.search=await ev('(()=>{const box=document.querySelector("[data-recall-panel=library]"),e=box.querySelector("input[type=search]");e.value="Cove";e.dispatchEvent(new Event("input"));return [box.textContent.includes("North"),box.textContent.includes("Rill")]})()');
    return;
  }
  if(arm==='decks')await stock('open-flashcard-manager');
  if(arm==='true-recall')await stock('open-flashcard-panel');
  if(arm==='pdl-flashcard')await stock('import-export');
  if(arm==='obsidian-spaced-repetition'||arm==='flashcard-studio')await stock('srs-open-deck-stats');
  await delay(850);
  result.restart.panel=await ev('document.body.innerText.slice(-600)');
  result.restart.search=await ev(`(async()=>{const e=[...document.querySelectorAll('input[type=search],input[placeholder]')].find(x=>x.offsetWidth&&/search|filter/i.test(x.placeholder));if(!e)return null;
    const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;setter.call(e,'Oriel');e.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,500));return document.body.innerText.split('Which signal marks station Oriel?').length-1})()`);
}
export async function other({arm,vault,plugins,ev,result,track,command,wait}){
  const before=inventory(vault,plugins);
  result.input=Object.keys(before).filter(p=>p.endsWith('.md'));
  const start=Date.now();
  if(track==='HLT'){
    await wait('app.vault.getMarkdownFiles().length===72');
    await delay(600);
    if(arm==='candidate'){
      await command('veynrel-open-health');
      await wait('!!app.workspace.getLeavesOfType("veynrel-health")[0]?.view?.controller');
      await ev('window.hc=app.workspace.getLeavesOfType("veynrel-health")[0].view.controller;void 0');
      await ev('hc.runLocalScan()');
      result.predictions=await ev('hc.listFindings().filter(x=>["broken-link","orphan-note"].includes(x.type)).map(x=>[x.type,x.notePaths[0]])');
    }else if(arm==='find-unlinked-files'){
      for(const [name,out] of [['find-unlinked-files','orphaned files output.md'],['find-unresolved-link','broken links output.md']]){
        await command(name);
        await wait('!!app.vault.getFileByPath('+JSON.stringify(out)+')');
        result[out]=fs.readFileSync(vault+'/'+out,'utf8');
      }
    }
  }else if(arm==='host'){
    await wait('app.vault.getMarkdownFiles().length===72');
    const rows=fs.readFileSync('/assets/RET/cases.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s));
    result.queries=[];
    for(const {id,query} of rows){
      const t=Date.now();
      await ev('app.internalPlugins.plugins["global-search"].instance.openGlobalSearch('+JSON.stringify(query)+');void 0');
      await delay(900);
      const data=await ev(`(()=>{const v=app.workspace.getLeavesOfType('search')[0].view;const m=v.dom.resultDomLookup;
        return {paths:Array.from(m.keys(),k=>k.path??k.file?.path??String(k)),status:v.containerEl.innerText.slice(0,90)}})()`);
      result.queries.push({id,...data,ms:Date.now()-t});
    }
  }else result.surface=await ev('document.body.innerText.slice(-450)');
  result.duration=Date.now()-start;
  result.modified=result.input.filter(p=>!fs.existsSync(vault+'/'+p)||digest(vault+'/'+p)!==before[p]);
}
