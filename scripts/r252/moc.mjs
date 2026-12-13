import fs from 'node:fs';
import assert from 'node:assert/strict';

// Only saved descriptions, no key, isolated profile. Include the stale confirmation path.
export async function run({ev,wait,action,command,vault,result}) {
  const sources=['Pine.md','Other.md'];
  const original=sources.map(p=>fs.readFileSync(vault+'/'+p));
  const folder=vault+'/MOCs';
  const seed=text=>ev(`(async()=>{const plugin=app.plugins.plugins['ai-knowledge-hub'];
    const index=await plugin.getIndex();
    index.setClusters([{name:'Synthetic topic',description:${JSON.stringify(text)},filePaths:['Pine.md','Other.md']}]);
    await index.save();return true;})()`);
  const prepare=async()=>{
    await command('ai-generate-mocs');
    await wait('!!document.querySelector("[data-health-action=moc-confirm]")');
  };
  const finish=async key=>{
    await action(key);
    await wait('!app.plugins.plugins["ai-knowledge-hub"].mocTask');
  };
  const checks=result.checks=[];
  await seed('Saved description');
  await prepare();
  await finish('moc-cancel');
  assert(!fs.existsSync(folder));
  checks.push('Cancel leaves the target absent');
  await prepare();
  await seed('Changed description');
  await finish('moc-confirm');
  assert(!fs.existsSync(folder));
  checks.push('Changed cluster prevents stale confirmation');
  await prepare();
  await finish('moc-confirm');
  await wait("app.vault.getMarkdownFiles().some(f=>f.path.startsWith('MOCs/')&&app.metadataCache.getFileCache(f)?.frontmatter?.type==='moc')");
  const names=fs.readdirSync(folder);
  assert.equal(names.length,1);
  const target=folder+'/'+names[0];
  assert(fs.readFileSync(target,'utf8').includes('Changed description'));
  checks.push('Current confirmation creates one map using the saved description');
  await seed('Updated local description');
  await prepare();
  await finish('moc-confirm');
  assert.deepEqual(fs.readdirSync(folder),names);
  assert(fs.readFileSync(target,'utf8').includes('Updated local description'));
  checks.push('Confirmed update changes only the same map');
  sources.forEach((p,i)=>assert.deepEqual(fs.readFileSync(vault+'/'+p),original[i]));
  checks.push('Both source files remain byte identical');
}
