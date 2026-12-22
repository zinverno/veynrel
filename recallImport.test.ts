import { describe, expect, it, vi } from "vitest";
import type { App } from "obsidian";
import type { RecallProductPort } from "./recall/product/types";
import type { RecallCardCandidate } from "./recall/domain/card";
import { parseMarkdownFlashcards } from "./recall/parser/markdownFlashcards";
import { setInstructionScope } from "./utils/knowledgeScope";

const mocks=vi.hoisted(()=>({TFile:class {constructor(public path:string){} stat={mtime:1,size:20};}}));
vi.mock("obsidian",()=>mocks);
import { inspectRecallImport } from "./recallImport";

const mapping={mode:"csv",delimiter:",",header:false,swap:false} as const;
const source="Q,A\nOther,Answer";
function fixture() {
  let revision=0, complete=true;
  const abort=new AbortController();
  const leaves:{view:{file:{path:string}}}[]=[];
  const files=new Map<string,InstanceType<typeof mocks.TFile>>();
  const disk=new Map<string,string>();
  let cards:(RecallCardCandidate & {state:string})[]=[];
  const get=(path:string)=>files.get(path)??null;
  const vault={
    configDir:".custom",getAbstractFileByPath:get,getFileByPath:get,getMarkdownFiles:()=>[...files.values()],
    read:vi.fn(async(file:{path:string})=>disk.get(file.path)),
    adapter:{exists:vi.fn(async(path:string)=>disk.has(path))},
    create:vi.fn(async(path:string,text:string)=>{
      if(files.has(path)) throw Error();
      const f=new mocks.TFile(path);
      files.set(path,f);disk.set(path,text);return f;
    }),
  };
  const trashFile=vi.fn(async(file:{path:string})=>{ files.delete(file.path);disk.delete(file.path); });
  const app={vault,fileManager:{trashFile},workspace:{getLeavesOfType:()=>leaves}} as unknown as App;
  const refreshNote=vi.fn(async(path:string)=>{
    const text=disk.get(path);
    cards=text ? (await parseMarkdownFlashcards(path,text)).cards.map(c=>({...c,state:"active"})) :
      cards.map(c=>({...c,state:"retired"}));
    revision++;
    return "updated";
  });
  const port={
    getSnapshot:()=>({inventoryEstablished:complete}),
    importInventory:()=>({cards,revision,units:100}),
    refreshNote,
    containsCards:async(path:string,ids:string[])=>ids.every(id=>cards.some(c=>c.id===id && c.path===path)),
  } as unknown as RecallProductPort;
  const preview=()=>inspectRecallImport(app,port,source,mapping,abort.signal);
  const ready=async()=>{
    const plan=await preview();
    if (!("apply" in plan)) throw Error("Unexpected collision");
    return plan;
  };
  return {app,port,vault,disk,files,refreshNote,trashFile,abort,preview,ready,leaves,
    bump:()=>{ revision++; },partial:()=>{ complete=false; }};
}
const raw=()=>Promise.resolve(source);

describe("owner-mediated Recall import",()=>{
  it("does not create a note if the dialog disappears during the Anki reread",async()=>{
    const f=fixture(), anki="Q\tA";
    let open=true;
    const plan=await inspectRecallImport(f.app,f.port,anki,{...mapping,mode:"anki",delimiter:"\t"},f.abort.signal,()=>open);
    if (!("apply" in plan)) throw Error("Unexpected collision");
    await expect(plan.apply(async()=>{open=false;return anki;})).rejects.toMatchObject({problem:"stale"});
    expect(f.vault.create).not.toHaveBeenCalled();
  });

  it("previews exact bytes without writes, confirms once and preserves the archive on Undo",async()=>{
    const f=fixture(), plan=await f.ready();
    expect(plan.sourceHash).toMatch(/^[a-f0-9]{64}$/u);
    expect(f.vault.create).not.toHaveBeenCalled();
    const [one,two]=await Promise.allSettled([plan.apply(raw),plan.apply(raw)]);
    expect(two.status).toBe("rejected");
    if (one.status!=="fulfilled") throw Error();
    expect(f.vault.create).toHaveBeenCalledExactlyOnceWith(plan.path,plan.content);
    expect(f.disk.size).toBe(1);
    expect((await f.preview()).rows.every(r=>r.problem==="repeat")).toBe(true);
    await one.value();
    expect(f.trashFile).toHaveBeenCalledOnce();expect(f.disk.size).toBe(0);
    expect((await f.preview()).rows.every(r=>r.problem==="repeat")).toBe(true);
    await expect(one.value()).rejects.toThrow("stale");
  });
  it.each(["source","vault","revision","editor","reserved","abort","disk","coverage"])("blocks changed %s before creating anything",async cause=>{
    const f=fixture(),plan=await f.ready();
    if(cause==="vault") f.files.set("other",new mocks.TFile("other"));
    if(cause==="revision") f.bump();
    if(cause==="editor") f.leaves.push({view:{file:{path:plan.path}}});
    if(cause==="abort") f.abort.abort();
    if(cause==="reserved") setInstructionScope(f.vault,path=>path===plan.path);
    if(cause==="disk") f.disk.set(plan.path,"human");
    if(cause==="coverage") f.partial();
    await expect(plan.apply(cause==="source" ? ()=>Promise.resolve("Q,new") : raw)).rejects.toThrow();
    expect(f.vault.create).not.toHaveBeenCalled();
  });
  it.each(["disk","revision","editor","identity"])("prevents stale Undo on %s divergence",async cause=>{
    const f=fixture(),plan=await f.ready();
    const undo=await plan.apply(raw);
    if(cause==="disk") f.disk.set(plan.path,"human");
    if(cause==="revision") f.bump();
    if(cause==="editor") f.leaves.push({view:{file:{path:plan.path}}});
    if(cause==="identity") f.files.set(plan.path,new mocks.TFile(plan.path));
    await expect(undo()).rejects.toThrow("stale");
    expect(f.trashFile).not.toHaveBeenCalled();
  });
  it("withholds Undo on an intervening grade and flags uncertain trash acknowledgement",async()=>{
    const changed=fixture(), review=await changed.ready();
    const refresh=changed.refreshNote.getMockImplementation()!;
    changed.refreshNote.mockImplementationOnce(async path=>{const value=await refresh(path);changed.bump();return value;});
    await expect(review.apply(raw)).rejects.toThrow("partial");
    expect(changed.trashFile).not.toHaveBeenCalled();
    const failed=fixture(),created=await failed.ready();
    const undo=await created.apply(raw);
    failed.trashFile.mockRejectedValueOnce(Error());
    await expect(undo()).rejects.toThrow("partial");
    await expect(undo()).rejects.toThrow("stale");
    expect(failed.trashFile).toHaveBeenCalledOnce();
  });
  it.each(["read","ingestion","ack"])("reports partial %s failure and does not retry or remove the note",async cause=>{
    const f=fixture(),plan=await f.ready();
    if(cause==="read") f.vault.read.mockRejectedValueOnce(Error());
    if(cause==="ingestion") f.refreshNote.mockResolvedValueOnce("failed");
    if(cause==="ack") f.vault.create.mockImplementationOnce(async(path,body)=>{
      f.files.set(path,new mocks.TFile(path)); f.disk.set(path,body); throw Error();
    });
    await expect(plan.apply(raw)).rejects.toThrow("partial");
    if (cause==="ack") {
      expect(f.refreshNote).toHaveBeenCalledOnce();
      const collision=await f.preview();
      expect(collision.count).toBe(0);
      expect("apply" in collision).toBe(false);
    } else await expect(f.ready()).rejects.toThrow("target");
    expect(f.vault.create).toHaveBeenCalledOnce();
    expect(f.trashFile).not.toHaveBeenCalled();
    expect(f.disk.get(plan.path)).toBe(plan.content);
  });
});
