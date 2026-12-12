import { journalDigest } from "./journal";
import type { DataAdapter } from "obsidian";
import { isIdentifier, isVaultPath } from "../../health/domain/validation";
import type { JournalPort, RecallStoragePort } from "./types";
import { MAX_RECALL_STORAGE_LENGTH } from "./types";

type RecallAdapter = Pick<DataAdapter, "exists" | "read" | "write" | "mkdir" | "stat"> & Partial<Pick<DataAdapter,"process">>;
const publishers=new WeakMap<RecallAdapter,Promise<void>>();

/** Pass vault.configDir and plugin.manifest.id. No third-party plugin root is consulted. */
export function recallStorageRoot(configDir: string, pluginId: string): string {
  if (!isVaultPath(configDir) || !isIdentifier(pluginId) || !isVaultPath(pluginId)) throw new Error("Invalid Recall storage root.");
  return `${configDir}/plugins/${pluginId}/recall`;
}

/** All writes remain in the plugin-owned Recall directory. */
export class ObsidianRecallStorage implements RecallStoragePort {
  private readonly root: string;
  private readonly path: string;
  readonly journal?:JournalPort;

  constructor(private readonly adapter: RecallAdapter, configDir: string, pluginId: string) {
    this.root = recallStorageRoot(configDir, pluginId);
    this.path = `${this.root}/cards.json`;
    if (adapter.process) this.journal={
      block: key=>this.block(key),
      saveBlock:(key,raw)=>this.locked(async()=>{
        const existing=await this.block(key);
        if (existing===raw) return;
        if (existing!==null) {
          // Quarantine an interrupted stage. Only its exact content-addressed bytes can repair it.
          if (await journalDigest(raw)!==key || await journalDigest(existing)===key) throw Error("Conflicting journal block");
          await this.preserve(existing,"fragment");
        }
        await this.persistBlock(key,raw);
      }),
      publish:(old,raw,confirmed,guard)=>this.exchange(old,raw,confirmed,guard),
      restore:(old,raw)=>this.exchange(old,raw,raw,undefined,true),
    };
  }

  private leaf(key:string) {
    if (!/^(?:[0-9a-f]{64}|confirmed|prior)$/u.test(key)) throw Error("Invalid Recall block");
    return this.root+"/log-"+key+".json";
  }

  private async block(key:string) {
    const path=this.leaf(key);
    if (!await this.adapter.exists(path)) return null;
    const stat=await this.adapter.stat(path);
    if (!stat || stat.type!=="file" || stat.size>MAX_RECALL_STORAGE_LENGTH*6) throw Error("Invalid Recall block size");
    return this.adapter.read(path);
  }

  private async persistBlock(key:string,raw:string) {
    const path=this.leaf(key);
    await this.adapter.write(path,raw);
    if (await this.adapter.read(path)!==raw) throw Error("Unconfirmed journal write");
  }

  private locked(operation:()=>Promise<void>) {
    const action=(publishers.get(this.adapter)??Promise.resolve()).then(operation);
    publishers.set(this.adapter,action.catch(()=>undefined));
    return action;
  }

  private async compare(old:string|null|undefined, contents:string) {
    if (this.adapter.process && typeof old==="string") {
      const saved=await this.adapter.process(this.path,current=>{
        if (current!==old) throw Error("Stale Recall root");
        return contents;
      });
      if (saved!==contents) throw Error("Unconfirmed journal write");
    } else {
      if (old!==undefined && await this.read()!==old) throw Error("Stale Recall root");
      await this.adapter.write(this.path,contents);
    }
    if (old!==undefined && await this.read()!==contents) throw Error("Recall write mismatch");
  }

  private exchange(old:string|null,raw:string,confirmed:string|null,guard?:()=>Promise<void>,recover=false) {
    // All owners using the same vault adapter share the publication lock. process checks bytes
    // again inside Obsidian's serialized path operation. This is not a distributed sync lock.
    return this.locked(async()=>{
      if (await this.read()!==old) throw Error("Stale Recall owner");
      const copy=await this.block("confirmed");
      if (copy!==confirmed) throw Error("Journal mirror changed");
      if (recover) {
        if (copy!==raw) throw Error("Stale confirmation");
        if (old!==null) await this.backupOriginal(old,5);
      } else if (old!==null && copy!==old) {
        await this.persistBlock("confirmed",old);
      }
      if (!recover && old!==null) await this.persistBlock("prior",old);
      await guard?.();
      await this.compare(old,raw);
      if (!recover) await this.persistBlock("confirmed",raw);
      if (await this.read()!==raw) throw Error("Journal changed during publication");
    });
  }

  async read(): Promise<string | null> {
    if (!(await this.adapter.exists(this.path))) return null;
    const stat = await this.adapter.stat(this.path);
    if (!stat || stat.type !== "file" || stat.size > MAX_RECALL_STORAGE_LENGTH * 3) throw new Error("Recall metadata is unavailable.");
    return this.adapter.read(this.path);
  }

  async backupOriginal(contents: string, target = 4): Promise<void> {
    if (await this.read() !== contents) throw new Error("Recall changed before migration.");
    await this.preserve(contents,"pre-v"+target);
  }

  private async preserve(contents:string, label:string) {
    const backup = `${this.root}/cards.${label}-${Date.now()}-${crypto.randomUUID()}.json`;
    if (await this.adapter.exists(backup)) throw new Error("Recall backup collision.");
    await this.adapter.write(backup, contents);
    if (await this.adapter.read(backup) !== contents) throw new Error("Recall backup verification failed.");
  }

  async write(contents: string, previous?: string | null, guard?: () => Promise<void>, rollingBackup = true): Promise<void> {
    return this.locked(()=>this.writeSnapshot(contents,previous,guard,rollingBackup));
  }

  private async writeSnapshot(contents:string, previous:string|null|undefined,guard:(()=>Promise<void>)|undefined,rollingBackup:boolean) {
    let path = "";
    for (const segment of this.root.split("/")) {
      path = path ? `${path}/${segment}` : segment;
      if (!(await this.adapter.exists(path))) {
        try { await this.adapter.mkdir(path); }
        catch (error) { if (!(await this.adapter.exists(path))) throw error; }
      }
      if ((await this.adapter.stat(path))?.type !== "folder") throw new Error("Recall storage parent is not a directory.");
    }
    if (previous !== undefined) {
      if (previous !== await this.read()) throw Error("Recall changed outside this owner");
      if (previous !== null && rollingBackup) {
        const rollback = this.root + "/cards.previous.json";
        await this.adapter.write(rollback, previous);
        if (await this.adapter.read(rollback) !== previous || previous !== await this.read()) throw Error("Recall backup mismatch");
      }
      await guard?.();
    }
    await this.compare(previous,contents);
  }
}
