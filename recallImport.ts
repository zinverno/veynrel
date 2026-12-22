import type { App, MarkdownView } from "obsidian";
import { ObsidianProposalVault } from "./proposals/obsidianVault";
import { throwIfAborted } from "./recall/cancellation";
import { parseMarkdownFlashcards } from "./recall/parser/markdownFlashcards";
import { ImportError, inspectTable, type Mapping } from "./recall/portability/table";
import type { RecallProductPort } from "./recall/product/types";
import { isRecallSourcePath, MAX_RECALL_NOTES } from "./recall/source/obsidianRecallSource";
import { instructionPath } from "./utils/knowledgeScope";

async function sha256(input:string) {
  const hash = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(input));
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
}

const writing = new WeakSet<object>();
function inventory(app:App, port:RecallProductPort) {
  const snapshot = port.getSnapshot();
  const current = port.importInventory?.();
  if (!current || !snapshot.inventoryEstablished || snapshot.inventoryResult?.complete === false) throw new ImportError("stale");
  const files = app.vault.getMarkdownFiles();
  if (files.length >= MAX_RECALL_NOTES) throw new ImportError("capacity");
  return { ...current,files:JSON.stringify(files.map(file=>[file.path,file.stat.mtime,file.stat.size]).sort()) };
}

/** A file picker supplies text only. Paths, vault references, operations and undo handles are not imported. */
export async function inspectRecallImport(app:App,port:RecallProductPort,raw:string,mapping:Mapping,signal:AbortSignal,isOpen=()=>true) {
  throwIfAborted(signal);
  const initial = inventory(app,port);
  const plan = await inspectTable(raw,mapping,initial.cards,signal,initial.units);
  const {content,count,rows} = plan;
  const sourceHash=await sha256(raw);
  const targetHash=await sha256(content);
  const path="Recall import "+targetHash.slice(0,20)+".md";
  const planHash=await sha256(JSON.stringify([initial.revision,sourceHash,mapping,targetHash]));
  const parsed = await parseMarkdownFlashcards(path,content,signal);
  const ids = parsed.cards.map(c=>c.id);
  if (!parsed.complete || parsed.diagnostics.length || count!==ids.length || new Set(ids).size!==count) throw new ImportError("record");
  const vault = new ObsidianProposalVault(app);
  const available = () => isRecallSourcePath(path,app.vault.configDir) && !instructionPath(app.vault,path) &&
    app.workspace.getLeavesOfType("markdown").every(leaf => (leaf.view as MarkdownView).file?.path !== path);
  const unchanged = () => {
    throwIfAborted(signal);
    if (!isOpen()) throw new ImportError("stale");
    const current=inventory(app,port);
    if (initial.revision!==current.revision || initial.files!==current.files) throw new ImportError("stale");
    if (!available() || app.vault.getAbstractFileByPath(path)) throw new ImportError("target");
  };
  if (!count || rows.some(r=>r.problem)) return { ...plan,sourceHash,planHash };
  if (initial.cards.some(c=>c.path===path || c.sourceKey===path || ids.includes(c.id)) ||
      await app.vault.adapter.exists(path)) throw new ImportError("target");
  unchanged();
  let used=false;
  async function apply(read:()=>Promise<string>) {
    if (used || writing.has(app.vault)) throw new ImportError("stale");
    used=true;
    writing.add(app.vault);
    try {
      if (await read()!==raw || await app.vault.adapter.exists(path)) throw new ImportError("stale");
      unchanged();
      try {
        try { await vault.create(path,content,unchanged); }
        catch {
          // A lost acknowledgement is not proof of ownership. Reconcile only an
          // exact read-back, without giving permission to trash or re-create.
          if (available() && await vault.read(path)===content) await port.refreshNote(path);
          throw new ImportError("partial");
        }
        const file = app.vault.getFileByPath(path);
        if (!file || await vault.read(path)!==content || await port.refreshNote(path)!=="updated" ||
            !await port.containsCards?.(path,ids) || app.vault.getFileByPath(path)!==file || await vault.read(path)!==content) throw Error();
        const after=port.importInventory?.();
        if (!after || after.revision!==initial.revision+1 || after.cards.filter(c=>c.path===path && c.state==="active").length!==count) throw Error();
        let consumed=false;
        return async function undo() {
          if (consumed || writing.has(app.vault)) throw new ImportError("stale");
          consumed=true;
          writing.add(app.vault);
          try {
            await vault.remove(path,current=>{
              throwIfAborted(signal);
              if (!available() || current!==content || app.vault.getFileByPath(path)!==file ||
                  port.importInventory?.()?.revision!==after.revision) throw new ImportError("stale");
            });
            if (await vault.read(path)!==null || await port.refreshNote(path)!=="updated" ||
                port.importInventory?.()?.cards.some(c=>c.path===path && c.state==="active")!==false) throw new ImportError("partial");
          } catch (e) {
            if (e instanceof ImportError) throw e;
            if (await vault.read(path).catch(()=>undefined)===null) await port.refreshNote(path).catch(()=>undefined);
            throw new ImportError("partial");
          } finally { writing.delete(app.vault); }
        };
      } catch {
        // A write may have reached disk even if the host rejected its promise. Never retry
        // or delete on uncertain acknowledgement. Re-scan the exact note on recovery.
        throw new ImportError("partial");
      }
    } finally { writing.delete(app.vault); }
  }
  return { ...plan,path,sourceHash,planHash,apply };
}
