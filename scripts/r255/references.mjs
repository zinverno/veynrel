import fs from 'node:fs';
import assert from 'node:assert/strict';
export const cases=fs.readFileSync('/assets/ORG/cases.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s));
const q=JSON.stringify;
const fragments=[[''],['#Details'],['#Details','#^line'],['#Details','#^line','#Details','#^line']];
export async function inspect(ev,entry,target) {
  const links=await ev(`(()=>{
    const file=app.vault.getFileByPath(${q(target)}), cache=app.metadataCache;
    const dest=file && cache.getFileCache(file);
    const refs=${q(entry.dependencies)}.flatMap(path=>{
      const c=cache.getCache(path);
      return [...(c?.links??[]),...(c?.embeds??[])].map(({link})=>{
        const i=link.indexOf('#'), raw=i<0?link:link.slice(0,i);
        return {to:cache.getFirstLinkpathDest(raw,path)===physical,fragment:link.slice(raw.length)};
      });
    });
    return {refs,same:file===physical,
      edges:${q(entry.dependencies)}.reduce((n,k)=>n+(cache.resolvedLinks[k]?.[${q(target)}]??0),0),
      title:dest?.headings?.filter(x=>x.heading==='Details').length===1,
      block:!!dest?.blocks?.line};
  })()`);
  const expected=fragments[entry.style];
  links.ok=links.same&&links.edges===expected.length&&links.refs.every(r=>r.to)
    &&q(links.refs.map(r=>r.fragment).sort())===q([...expected].sort())
    &&(!expected.includes('#Details')||links.title)&&(!expected.includes('#^line')||links.block);
  return links;
}
export async function begin(ev,entry){
  await ev('window.physical=app.vault.getFileByPath('+q(entry.path)+');void 0');
  const before=await inspect(ev,entry,entry.path);
  assert(before.ok,entry.path+': '+q(before));
  return before;
}
export function others(before,after,entry,to){
  return [...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>![...entry.dependencies,entry.path,to].includes(k)&&before[k]!==after[k]);
}
