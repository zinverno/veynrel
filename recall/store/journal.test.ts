import {expect, test} from "vitest";
import {candidate,request} from "../testSupport";
import {RecallStore} from "./recallStore";
import {ObsidianRecallStorage} from "./obsidianRecallStorage";
import {decodeRecall} from "./codec";
import {previewHistory} from "./memory";

async function setup(grade=false) {
  const files=new Map<string,string>(), directories=new Set<string>();
  const root=".obsidian/plugins/hub/recall/", path=root+"cards.json";
  let fail="";
  const adapter={
    async exists(p:string){return files.has(p)||directories.has(p);},
    async read(p:string){if (!files.has(p)) throw Error();return files.get(p)!;},
    async write(p:string,text:string){
      if(fail==="copy-torn" && p.endsWith("confirmed.json")) text=text.slice(0,40);
      if(fail==="copy" && p.endsWith("confirmed.json"))throw Error("disk full");
      if(fail==="block" && p.startsWith(root+"log-"))text=text.slice(0,20);
      files.set(p,text);
    },
    async mkdir(p:string){directories.add(p);},
    async stat(p:string){return directories.has(p)||files.has(p) ? {mtime:0,ctime:0,type:directories.has(p)?"folder" as const:"file" as const,size:files.get(p)?.length??0}:null;},
    async process(p:string,fn:(v:string)=>string) {
      if(fail==="before") throw Error("offline");
      if(fail==="race") files.set(p,files.get(p)!+" ");
      const data=fn(files.get(p)!);
      files.set(p,fail==="torn"?data.slice(0,36):data);
      if(fail==="after") throw Error("interrupted");
      return data;
    },
  };
  const make=()=>new RecallStore(new ObsidianRecallStorage(adapter,".obsidian","hub"));
  const reopen=async()=>{const owner=make();await owner.load();return owner;};
  const store=await reopen(), id=candidate().id;
  await store.reconcile(request([candidate()]));
  if(grade) await store.reviewCard(id,"good",200);
  const old=files.get(path)!;
  return {files,root,path,store,id,reopen,old,inject:(phase:string)=>{fail=phase;}};
}

test.each([false,true])("explicit migration and rollback across page and checkpoint, v5=%s",async v5=>{
  const f=await setup(v5), before=f.store.getCard(f.id), history=await f.store.fullHistory();
  await f.store.enableJournal(f.store.getRevision());
  expect([...f.files.entries()].some(([p,b])=>p.includes("cards.pre-v5-") && b===f.old)).toBe(true);
  expect(decodeRecall(f.files.get(f.path)!).data).toBeUndefined();
  const next=await f.reopen();
  expect(next.getCard(f.id)).toEqual(before);
  expect((await next.fullHistory()).memory).toEqual(history.memory);
  for(let n=0;n<512;n++) await next.reviewCard(f.id,"good",300+n,{activeMs:1000});
  const final=await f.reopen(), previous=final.lastEvent()!;
  expect(final.availability(900).activeMs).toBe(512000);
  expect(final.journalInfo().events).toBe(512+Number(v5));
  await final.undo(previous.id,1000);
  const restored=await f.reopen();
  expect(restored.getCard(f.id)?.schedule).toEqual(previous.before);
  expect(restored.availability(1000).activeMs).toBe(511000);
  expect((await restored.fullHistory()).memory.events).toHaveLength(513+Number(v5));
  await expect(restored.undo(previous.id,1001)).rejects.toThrow();
  expect(restored.undoId()).toBeUndefined();
});

test.each(["before","after","copy","copy-torn","torn","race"])("recover after %s, no double publication",async fail=>{
  const f=await setup(true);
  await f.store.enableJournal(f.store.getRevision());
  f.inject(fail);
  await expect(f.store.reviewCard(f.id,"again",300)).rejects.toThrow();
  expect(f.store.getLoadResult().writable).toBe(false);
  f.inject("");
  let owner=await f.reopen();
  if (fail==="race") {
    expect(owner.getLoadResult().writable).toBe(false);
    expect(f.files.get(f.path)).toBe(f.files.get(f.root+"log-confirmed.json")+" ");
    f.files.set(f.path,f.files.get(f.root+"log-confirmed.json")!);
    owner=await f.reopen();
  }
  if (fail==="torn") {
    expect(owner.journalInfo().recoverable).toBe(true);
    expect(owner.getLoadResult().writable).toBe(false);
    await owner.restoreConfirmed(); owner=await f.reopen();
  }
  expect(owner.getLoadResult().writable).toBe(true);
  const committed=fail==="after"||fail==="copy"||fail==="copy-torn";
  expect((await owner.fullHistory()).memory.events).toHaveLength(committed?2:1);
  if(committed) await expect(owner.reviewCard(f.id,"again",300)).rejects.toThrow();
  else await owner.reviewCard(f.id,"again",300);
  expect((await (await f.reopen()).fullHistory()).memory.events).toHaveLength(2);
});

test("incomplete migration leaves legacy bytes intact and immutable segments detect corruption",async()=>{
  const f=await setup(true);
  f.inject("block");
  await expect(f.store.enableJournal(f.store.getRevision())).rejects.toThrow();
  expect(f.files.get(f.path)).toBe(f.old);
  const g=await setup(true);
  await g.store.enableJournal(g.store.getRevision());
  const {link,snapshot}=JSON.parse(g.files.get(g.path)!) as {link:string;snapshot:string};
  g.files.set(g.root+"log-"+link+".json","{}");
  await expect(g.store.fullHistory()).rejects.toThrow();
  await expect(g.store.reviewCard(g.id,"good",300)).rejects.toThrow("write-blocked");
  expect((await g.reopen()).getLoadResult().writable).toBe(false);
  g.files.set(g.root+"log-"+snapshot+".json","{}");
  expect((await g.reopen()).getLoadResult().writable).toBe(false);
});

test("compare-and-swap rejects another owner before the same grade can be applied twice",async()=>{
  const f=await setup();
  await f.store.enableJournal(f.store.getRevision());
  const other=await f.reopen();
  const results=await Promise.allSettled([other.reviewCard(f.id,"good",300),f.store.reviewCard(f.id,"good",300)]);
  expect(results.filter(x=>x.status==="fulfilled")).toHaveLength(1);
  const owner=await f.reopen();
  await expect(owner.reviewCard(f.id,"again",301,{activeMs:-1})).rejects.toThrow();
  expect((await owner.fullHistory()).memory.events).toHaveLength(1);
});

test("non-grade schedule change and its inverse preserve history, reject a stale revision",async()=>{
  const f=await setup();
  await f.store.reviewCard(f.id,"easy",200);
  await f.store.enableJournal(f.store.getRevision());
  const before=f.store.getCard(f.id)!.schedule, after={...before,dueAt:before.dueAt+86400000};
  const a={id:crypto.randomUUID(),position:1,before:f.store.policy(),after:{...f.store.policy(),retention:.8},changes:[{id:f.id,before,after}]};
  const rev=f.store.getRevision();
  await f.store.applyAdjustment(a,rev,{});
  await expect(f.store.applyAdjustment(a,rev,{})).rejects.toThrow();
  const newStore=await f.reopen();
  expect(newStore.undoId()).toBeUndefined();
  expect(newStore.getCard(f.id)?.schedule).toEqual(after);
  expect(newStore.previousAdjustment()?.id).toBe(a.id);
  await newStore.applyAdjustment({id:crypto.randomUUID(),position:1,reverses:a.id,before:newStore.policy(),after:a.before,
    changes:[{id:f.id,before:after,after:before}]},newStore.getRevision(),{});
  const owner=await f.reopen(), data=await owner.fullHistory();
  expect(owner.policy()).toEqual(a.before);
  expect(owner.getCard(f.id)?.schedule).toEqual(before);
  expect(data.adjustments).toHaveLength(2);
  expect(previewHistory(JSON.stringify({version:2,events:data.memory.events,adjustments:data.adjustments}),[]).additions).toBe(1);
});

test("late v4 inventory cannot overwrite a migrated generation, even with no shared service queue",async()=>{
  const f=await setup();
  const stale=await f.reopen();
  await f.store.enableJournal(f.store.getRevision());
  await f.store.reviewCard(f.id,"good",300);
  const bytes=f.files.get(f.path);
  await expect(stale.reconcile(request([candidate()],350))).rejects.toThrow();
  expect(f.files.get(f.path)).toBe(bytes);
  expect((await f.reopen()).journalInfo().events).toBe(1);
});

test("valid but stale synced root and lost root require explicit recovery from verified newer log",async()=>{
  const f=await setup();
  await f.store.enableJournal(f.store.getRevision());
  const old=f.files.get(f.path)!;
  await f.store.reviewCard(f.id,"easy",301);
  for(const stale of [old,undefined]){
    if(stale!==undefined) f.files.set(f.path,stale);else f.files.delete(f.path);
    const owner=await f.reopen();
    expect(owner.getLoadResult().writable).toBe(false);
    expect(owner.journalInfo().recoverable).toBe(true);
    await owner.restoreConfirmed();
    expect((await f.reopen()).journalInfo().events).toBe(1);
  }
  f.files.set(f.root+"log-confirmed.json",old+" ");
  await expect(f.store.reviewCard(f.id,"good",400)).rejects.toThrow();
});

test("retry after a partial block preserves the fragment and repairs only the matching hash",async()=>{
  const f=await setup(true);f.inject("block");
  await expect(f.store.enableJournal(f.store.getRevision())).rejects.toThrow();
  f.inject("");
  await f.store.enableJournal(f.store.getRevision());
  expect([...f.files.keys()].some(k=>k.includes("cards.fragment-"))).toBe(true);
  expect((await (await f.reopen()).fullHistory()).memory.events).toHaveLength(1);
});
