import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
export async function run({ev,result,wait}){
 const all={'Links/Entry.md':'[[Inbox/Item A#Details|desc]]\n![[Inbox/Item A#^line|small]]\n[one](../Inbox/Item%20A.md#Details)\n![two](Inbox/Item%20A.md#%5Eline)\n[three](../Inbox/Item%20A.md#^line)\n[[Item A]]',
 'Inbox/Item A.md':'# Details\n\nHello ^line\n\n[read](../Links/Entry.md)\n[[#Details]]\n[[Links/Entry]]'};
 await ev('app.vault.setConfig("alwaysUpdateLinks",true);void 0');
 for(const [p,s] of Object.entries(all))await ev('app.vault.create('+JSON.stringify(p)+','+JSON.stringify(s)+').then(()=>true)');
 await wait('app.metadataCache.resolvedLinks["Links/Entry.md"]?.["Inbox/Item A.md"]');
 const shot=()=>ev(`(async()=>{const v=app.vault,c=app.metadataCache,out=[];
 for(const p of ['Links/Entry.md','Inbox/Item A.md','Design/Moved A.md']){
 const f=v.getFileByPath(p);
 if(!f)continue;
 const m=c.getFileCache(f);
 out.push({p,text:await v.read(f),idx:c.resolvedLinks[p],un:c.unresolvedLinks[p],links:[...m.links??[],...m.embeds??[]].map(l=>({...l,actual:c.getFirstLinkpathDest(l.link.split('#')[0],p)?.path}))})}
 return out})()`);
 await delay(500);result.initial=await shot();
 await ev('window.startItem=app.vault.getFileByPath("Inbox/Item A.md");app.vault.rename(startItem,"Design/Moved A.md")');
 await delay(500);result.moved=await shot();
 assert.equal(await ev('startItem===app.vault.getFileByPath("Design/Moved A.md")'),true);
}
