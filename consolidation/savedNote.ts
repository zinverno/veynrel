import { protectedMarkdownContent } from "../utils/protectedMarkdown";
import { instructionPath, promptPath } from "../utils/knowledgeScope";
import { TFile } from "obsidian";
import type { App } from "obsidian";
import { isCanonicalMarkdownPath } from "../chunking/reconstructChunks";

export interface SavedNote {
  path: string;
  file: TFile;
  content: string;
  bytes: number;
  modified: number;
}

/** Selected saved Markdown only; file identity and stat must survive the read. */
export async function readSavedNote(app: App, path: string, purpose: "knowledge" | "registry" = "knowledge"): Promise<
  ({ state: "ready" } & SavedNote) | { path: string; state: "missing" | "changed" | "error" }
> {
  if (!isCanonicalMarkdownPath(path) || (purpose === "registry" ? promptPath : instructionPath)(app.vault,path)) return { path, state: "missing" };
  try {
    const file = app.vault.getFileByPath(path);
    if (!(file instanceof TFile) || file.path !== path) return { path, state: "missing" };
    const { mtime, size } = file.stat;
    const content = await app.vault.read(file);
    if (app.vault.getFileByPath(path) !== file || file.path !== path || file.stat.mtime !== mtime || file.stat.size !== size) {
      return { path, state: "changed" };
    }
    if (purpose === "knowledge" && protectedMarkdownContent(content)) return { path, state: "missing" };
    return { state: "ready", path, file, content, bytes: size, modified: mtime };
  } catch { return { path, state: "error" }; }
}

/** Identity, stat and complete saved source must all agree; a hash alone is insufficient. */
export function sameSavedNote(a: SavedNote, b: SavedNote): boolean {
  return a.path === b.path && a.file === b.file && a.content === b.content && a.modified === b.modified && a.bytes === b.bytes;
}
