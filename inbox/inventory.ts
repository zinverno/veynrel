import { TFile, TFolder, type App, type TAbstractFile } from "obsidian";
import { routingPath } from "../consolidation/routing";
import {
  organizationTemplateFolder,
  serviceMarker,
} from "../consolidation/routingVault";
import { taxonomyFileEligible } from "../consolidation/taxonomyScan";
import { instructionPath } from "../utils/knowledgeScope";
import { quota } from "./store";

export interface Incoming {
  path: string;
  name: string;
  date: number;
  metadata: boolean;
  unsupported: boolean;
  source?: string;
  sourceId?: string;
  captured?: string;
  transcript?: string;
  url?: string;
}
export function under(path: string, folder: string) {
  return !!folder && (path === folder || path.startsWith(folder + "/"));
}
export function onlyAttachment(text: string) {
  const body = text
    .replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/u, "")
    .trim();
  return (
    !body ||
    /^(?:(?:!\[\[[^\]\n]+\]\]|!?\[[^\]\n]*\]\([^\n)]+\.(?:ogg|mp3|wav|m4a|pdf|png|jpe?g)(?:\?[^)]*)?\)|\[\[[^\]\n]+\.(?:ogg|mp3|wav|m4a|pdf|png|jpe?g)(?:\|[^\]]*)?\]\])\s*)+$/iu.test(
      body,
    )
  );
}
export class InboxInventory {
  rows = new Map<string, Incoming>();
  folder = "";
  templates = "";
  partial = false;
  private scanningRows?: Map<string, Incoming>;
  constructor(readonly app: App) {}
  allowed(path: string) {
    return (
      routingPath(path) &&
      under(path, this.folder) &&
      !under(path, this.templates) &&
      !under(path, this.app.vault.configDir) &&
      !instructionPath(this.app.vault, path) &&
      !path
        .split("/")
        .some((s) =>
          /^(?:backups?|резервные копии|templates|шаблоны)$/iu.test(s),
        )
    );
  }
  row(file: TFile): Incoming | undefined {
    if (!this.allowed(file.path)) return;
    const md = file.extension.toLowerCase() === "md";
    if (
      md &&
      !taxonomyFileEligible(
        this.app,
        file,
        this.templates ? [this.templates] : [],
      )
    )
      return;
    const cache = md ? this.app.metadataCache.getFileCache(file) : null,
      fm = cache?.frontmatter;
    if (serviceMarker(fm?.["veynrel-service"]) || fm?.veynrel_prompt === 1)
      return;
    const str = (key: string) =>
      typeof fm?.[key] === "string" ? String(fm[key]).slice(0, 512) : undefined;
    const embedded =
      !!cache?.sections?.length &&
      cache.sections.every(
        (s) =>
          s.type === "yaml" ||
          (s.type === "paragraph" &&
            cache.embeds?.some(
              (e) =>
                e.position.start.offset === s.position.start.offset &&
                e.position.end.offset === s.position.end.offset,
            )),
      );
    return {
      path: file.path,
      name: file.basename,
      date: file.stat.mtime,
      metadata: !!cache || !md,
      unsupported: !md || embedded,
      source: str("source"),
      sourceId: str("source_id"),
      captured: str("captured_at"),
      transcript: str("transcript_of"),
      url: str("source_url"),
    };
  }
  async scan(folder: TFolder, alive: () => boolean) {
    this.folder = folder.path;
    this.templates = await organizationTemplateFolder(this.app);
    const next = new Map<string, Incoming>(),
      stack: { files: TAbstractFile[]; at: number }[] = [
        { files: folder.children, at: 0 },
      ];
    this.scanningRows = next;
    let visited = 0;
    let sliceStarted = performance.now();
    while (stack.length && alive()) {
      const frame = stack[stack.length - 1];
      if (frame.at >= frame.files.length) {
        stack.pop();
        continue;
      }
      const f = frame.files[frame.at++];
      if (f instanceof TFolder) {
        if (this.allowed(f.path)) stack.push({ files: f.children, at: 0 });
      } else if (f instanceof TFile) {
        const row = this.row(f);
        if (row) next.set(f.path, row);
      }
      if (next.size >= quota.files || visited >= 50000) break;
      // Yield based on time spent preparing rows, including on slower hosts.
      if (++visited % 32 === 0 && performance.now() - sliceStarted >= 6) {
        await new Promise<void>((r) => window.setTimeout(r, 0));
        sliceStarted = performance.now();
      }
    }
    this.scanningRows = undefined;
    if (!alive()) throw Error("stale");
    this.rows = next;
    this.partial = stack.some((f) => f.at < f.files.length);
  }
  update(f: TFile, old?: string) {
    const row = this.row(f);
    for (const rows of this.scanningRows
      ? [this.rows, this.scanningRows]
      : [this.rows]) {
      if (old) rows.delete(old);
      if (row && this.app.vault.getFileByPath(f.path) === f) {
        if (rows.has(f.path) || rows.size < quota.files) rows.set(f.path, row);
        else this.partial = true;
      } else rows.delete(f.path);
    }
  }
}
