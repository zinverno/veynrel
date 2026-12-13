import type { App } from "obsidian";
import { readSavedNote } from "../consolidation/savedNote";
import { routingPath } from "../consolidation/routing";
import { insist } from "./format";

export function validPath(p: unknown): p is string {
  return (
    typeof p === "string" &&
    routingPath(p) &&
    p.endsWith(".md") &&
    p === p.normalize("NFKC")
  );
}
export async function saved(app: App, path: string, limit = 256 * 1024) {
  const file = app.vault.getFileByPath(path);
  insist(file && file.stat.size <= limit, "source");
  const n = await readSavedNote(app, path);
  insist(n.state === "ready" && n.file === file && n.bytes <= limit, "source");
  const raw = await app.vault.readBinary(n.file);
  insist(
    new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw) ===
      n.content &&
      n.file.stat.mtime === n.modified &&
      n.file.path === path,
    "encoding",
  );
  return n;
}
