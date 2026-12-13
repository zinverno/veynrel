import {run as apply} from './linked.mjs';
import {run as clip} from './org.mjs';
import {setTimeout as delay} from 'node:timers/promises';
export async function run(ctx){
 const {ev,wait,arm}=ctx;
 await wait('app.vault.getMarkdownFiles().length===44');
 await ev(`(async()=>{for(const f of app.vault.getMarkdownFiles().filter(x=>x.path.startsWith('Links/'))){
 const p="Inbox/"+f.basename;
 await app.vault.modify(f,"See [source](../"+p+".md) and ![embed]("+p+".md)\\n![["
   +p+"|sample]] and [["+p+"|alias]]\\n");
 }})()`);
 await wait('app.vault.getMarkdownFiles().filter(x=>x.path.startsWith("Links/")).every(x=>app.metadataCache.resolvedLinks[x.path]?.["Inbox/"+x.name]===4)');
 await delay(800);
 await (arm==='candidate'?apply:clip)(ctx);
}
