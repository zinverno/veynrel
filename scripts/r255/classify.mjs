import fs from 'node:fs';
import {buildSync} from 'esbuild';
import assert from 'node:assert/strict';
import {write} from '../r25/api.mjs';
const compiled=buildSync({stdin:{contents:`
 export * from "./classification/contract";
 export * from "./consolidation/routing";
 export * from "./consolidation/organizationProfile";
`,resolveDir:process.cwd()},bundle:true,format:'esm',platform:'node',write:false}).outputFiles[0].contents;
const api=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const folders=['Botany','Design','Music','Transport'];
const routing={version:1,inbox:'Inbox',types:folders.map(label=>({id:label.toLowerCase(),label})),
  rules:folders.map(folder=>({id:'r-'+folder.toLowerCase(),enabled:true,match:{typeId:folder.toLowerCase()},destination:{folder},properties:{},tags:[]}))};
const defs={version:2,profile:{version:1,categories:[]},tags:[],conventions:[],routing};
const registry=api.organizationDocument(null,defs);
api.parseOrganizationDocument(registry);
const catalog=api.catalogOf(routing);
const base=process.env.BASE+'/',root=base+'assets/ORG/vault/';
const read=f=>JSON.parse(fs.readFileSync(f));
const phase=process.env.BASE.split('/').pop();assert(/^org[0-3]$/.test(phase));
const rows=read(base+'runs/clip.json').records;
const instructions=fs.readFileSync('instructions/catalog.ts','utf8');
const system=instructions.match(/"(Identify the material’s purpose using the confirmed types\.)"/)[1]+'\n\n'+api.protocol;
const queue=[],answers={},decisions=[];
for(const {path,id,input} of rows){
 const text=fs.readFileSync(root+path,'utf8');
 const c=JSON.parse(input[1].content);
 assert.deepEqual(c.allowedFolders,folders);
 assert(c.path===path&&c.content===text&&c.candidates.every(x=>folders.some(f=>x.path===f+'/Index.md')));
 for(const arm of ['veynrel','clip-tidy']){
  const messages=arm==='veynrel'?[{role:'system',content:system},{role:'user',content:api.userRole(text,catalog,[])}]:input;
  queue.push({messages,input:Buffer.byteLength(JSON.stringify(messages))+192,max_tokens:512,arm,id,format:'object'});
  if(process.argv[2]==='results'){
    const file=base+'../secure/'+phase+'-'+queue.length+'.out';
    if(phase==='org0'&&queue.length===25){
      assert(!fs.existsSync(file)&&arm==='veynrel');
      decisions.push({id,path,status:'invalid',reason:'missing-body'});
      continue;
    }
    const {content,usable}=read(file);
    if(arm==='clip-tidy'){answers[id]={messages,content:usable?content:'{}'};continue}
    const row={id,path,status:'invalid'};
    try{
      assert(usable);
      const r=api.groundClassification(content,text,catalog,[]);
      row.status=r.status;
      if(r.status==='classified'){
        const {typeId,title,projectId}=r.primary;
        const route=api.resolveRoute(defs,1,1,{typeId,title,projectId},{kind:p=>fs.existsSync(root+p)?fs.statSync(root+p).isDirectory()?'folder':'file':'missing'});
        row.status=route.status;row.folder=route.folder;
        row.fields={typeId,title,projectId};
      }
    }catch{row.status='invalid'}
    decisions.push(row);
  }
 }
}
assert.equal(queue.length,48);
if(process.argv[2]==='results'){
 assert.deepEqual(queue,read(base+'../secure/'+phase+'.json'));
 write(base+'assets/answers.json',answers);
 write(base+'assets/decisions.json',{registry,decisions});
 write('research/r255/'+phase+'-outputs.json',decisions);
 console.log(decisions.map(d=>d.status).join(' '));
}else write(base+'../'+phase+'.json',queue);
