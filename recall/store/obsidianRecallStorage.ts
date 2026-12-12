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
      saveBlock: async (key,raw)=>{
        const existing=await this.block(key);
        if (existing!==null && existing!==raw) throw Error("Damaged immutable page");
        if (existing===null) await this.persistBlock(key,raw);
      },
      publish:(old,raw,guard)=>this.exchange(old,raw,guard),
      restore:async (old,raw)=>{
        if (old===null) {
          if (await this.block("confirmed")!==raw || await this.read()!==null) throw Error("Root reappeared");
          await this.write(raw,null,undefined,false);
        } else await this.exchange(old,raw,undefined,true);
      },
    };
  }

  private leaf(key:string) {
    if (!/^(?:[0-9a-f]{64}|confirmed)$/u.test(key)) throw Error("Invalid Recall block");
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

  private exchange(old:string,raw:string,guard?:()=>Promise<void>,recover=false) {
    // All owners using the same vault adapter share the publication lock. process checks bytes
    // again inside Obsidian's serialized path operation. This is not a distributed sync lock.
    const action=(publishers.get(this.adapter)??Promise.resolve()).then(async ()=>{
      if (await this.read()!==old) throw Error("Stale Recall owner");
      const copy=await this.block("confirmed");
      if (recover) {
        if (copy!==raw) throw Error("Stale confirmation");
        await this.backupOriginal(old,5);
      } else if (copy!==old) {
        await this.persistBlock("confirmed",old);
      }
      await guard?.();
      const saved=await this.adapter.process!(this.path,current=>{
        if (current!==old) throw Error("Stale Recall root");
        return raw;
      });
      if (saved!==raw || await this.read()!==raw) throw Error("Unconfirmed Recall root");
      if (!recover) await this.persistBlock("confirmed",raw);
      if (await this.read()!==raw) throw Error("Journal changed during publication");
    });
    publishers.set(this.adapter,action.catch(()=>undefined));
    return action;
  }

  async read(): Promise<string | null> {
    if (!(await this.adapter.exists(this.path))) return null;
    const stat = await this.adapter.stat(this.path);
    if (!stat || stat.type !== "file" || stat.size > MAX_RECALL_STORAGE_LENGTH * 3) throw new Error("Recall metadata is unavailable.");
    return this.adapter.read(this.path);
  }

  async backupOriginal(contents: string, target = 4): Promise<void> {
    if (await this.read() !== contents) throw new Error("Recall changed before migration.");
    const backup = `${this.root}/cards.pre-v${target}-${Date.now()}-${crypto.randomUUID()}.json`;
    if (await this.adapter.exists(backup)) throw new Error("Recall backup collision.");
    await this.adapter.write(backup, contents);
    if (await this.adapter.read(backup) !== contents) throw new Error("Recall backup verification failed.");
  }

  async write(contents: string, previous?: string | null, guard?: () => Promise<void>, rollingBackup = true): Promise<void> {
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
    await this.adapter.write(this.path, contents);
    if (previous !== undefined && await this.read() !== contents) throw Error("Recall write mismatch");
  }
}
