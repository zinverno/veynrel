// Retain the original journey and mouse driver. Verify the resumed leaf can
// receive the physical click and count the event before judging the outcome.
import assert from 'node:assert/strict';
import {run as journey} from '../r252/ux.mjs';
export async function run(ctx) {
  const {ev,wait,result,action}=ctx;
  await journey({...ctx,action:async name=>{
    if(name!=='recall-undo')return action(name);
    await ev(`window.undoHit=0;window.undoControl='[data-health-action=recall-undo]';
      document.addEventListener("click", e=>{if(e.target.closest(undoControl)) window.undoHit++},true);
      document.querySelector(undoControl).scrollIntoView({block:"center",behavior:"instant"});void 0`);
    await wait(`(async()=>{
      const b=document.querySelector(undoControl);
      if(!b||b.disabled)return false;
      const r=b.getBoundingClientRect();
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const s=b.getBoundingClientRect();
      return b.isConnected && s.width>0 && s.y===r.y && s.x===r.x &&
        b.contains(document.elementFromPoint(s.x+s.width/2,s.y+s.height/2));
    })()`);
    await action(name);
    result.undoClicks=await ev('window.undoHit');
    assert.equal(result.undoClicks,1);
  }});
}
