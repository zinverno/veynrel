import fs from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
const rows="Where is Cove?,North\nWhere is Rill?,East\nWhere is Vale?,West";
const body='document.body.innerText.slice(-650)';
async function load({command,click,btn,ev,wait,vault}) {
  await command('import-export');
  await click(btn('^Import Cards$'));
  await wait('!!document.querySelector(".modal textarea")');
  await ev('(()=>{const a=document.querySelector(".modal textarea");a.value='+JSON.stringify(rows)+';a.dispatchEvent(new Event("input",{bubbles:true}))})()');
  await click('document.querySelector(".modal .pdl-edit-footer button.mod-cta")');
  await delay(1100);
  const docs=fs.readdirSync(vault,{recursive:true}).filter(x=>x.endsWith('.md')&&x!=='Pine.md');
  const content=docs.map(d=>fs.readFileSync(vault+'/'+d,'utf8')).join('\n');
  return {newNotes:docs.length,counts:['Cove','Rill','Vale'].map(k=>content.split(k).length-1),ui:await ev(body)};
}
export async function act(ctx){
  const {arm,ev,result,click,btn}=ctx;
  if(arm==='pdl-flashcard')result.first=await load(ctx);
  if(arm==='flashcard-studio'){
    await click(btn('^Undo$'));
    await delay(800);
    result.undo=await ev(body);
  }
}
export async function reopen(ctx){
  const {arm,ev,result,command,click,btn}=ctx;
  if(arm==='pdl-flashcard')result.second=await load(ctx);
  if(arm==='flashcard-studio'){
    await command('review-flashcards-in-note');
    await delay(850);
    result.again=await ev(body);
    result.suspended=await ev('app.commands.executeCommandById("flashcard-studio:suspend-current-card")');
    await delay(650);
    result.afterSuspend=await ev(body);
  }
  if(arm==='true-recall'){
    result.undo=await ev('app.commands.executeCommandById("true-recall:undo-flashcard-action")');
    await delay(750);
    result.afterUndo=await ev(body);
    await command('review-todays-cards');
    await delay(850);
    result.again=await ev(body);
  }
}
