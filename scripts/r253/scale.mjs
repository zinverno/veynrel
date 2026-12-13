import fs from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
export async function run({vault,ev,result,wait,command,arm}){
 const source=fs.readFileSync(vault+'/Pine.md','utf8');
 assert.equal(source.match(/Station /g)?.length,1000);
 await ev('app.workspace.getLeaf().openFile(app.vault.getFileByPath("Pine.md")).then(()=>true)');
 await delay(800);
 const start=Date.now();
 if(arm==='candidate')await command('veynrel-recall-note');
 if(arm==='decks'){
   await command('open-review-modal');
   const sel='document.querySelector(\'[title="Click to review Pine"]\')';
   await wait('!!'+sel);
   await ev(sel+'.click()');
 }
 if(arm==='flashcard-studio')await command('review-flashcards-in-note');
 if(arm==='obsidian-spaced-repetition')await command('srs-review-flashcards-in-note');
 await wait('document.body.innerText.includes("Station ")&&/Show [Aa]nswer|Reveal|Show [Rr]esponse/i.test(document.body.innerText)');
 result.startMs=Date.now()-start;
 result.view=await ev('document.body.innerText.slice(-450)');
 result.heap=await ev('performance.memory.usedJSHeapSize');
 result.unchanged=fs.readFileSync(vault+'/Pine.md','utf8')===source;
}
