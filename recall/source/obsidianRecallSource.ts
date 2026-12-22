import type { TFile, Vault } from "obsidian";
import { compareStrings, isTimestamp, isVaultPath } from "../../health/domain/validation";
import { MAX_NOTE_LENGTH, MAX_RECALL_CARDS } from "../domain/card";
import type { RecallCardCandidate, RecallExtraction } from "../domain/card";
import { isRecallPath } from "../domain/identity";
import { parseMarkdownFlashcards } from "../parser/markdownFlashcards";
import { recallCheckpoint, throwIfAborted, withRecallAbort } from "../cancellation";
import { RecallDiagnostics } from "../diagnostics";
import { RecallSourceUnavailableError } from "./types";
import type { RecallInventory, RecallSource } from "./types";

export const RECALL_READ_CONCURRENCY = 8;
export const MAX_RECALL_NOTES = 10000;
type RecallVault = Pick<Vault, "configDir" | "getMarkdownFiles" | "getFileByPath" | "read">;
interface Entry { file: TFile; path: string; mtime: number; size: number }

/** Shared admission boundary for explicit generation and Recall reads. */
export function isRecallSourcePath(path: unknown, configDir: string): path is string {
  return isRecallPath(path) && isVaultPath(configDir) && outsideRecallStorage(path, configDir);
}

function outsideRecallStorage(path: string, configDir: string): boolean {
  const lower = path.toLowerCase(), config = configDir.toLowerCase();
  return lower !== config && !lower.startsWith(`${config}/`) &&
    !lower.split("/").slice(0, -1).some((part) => part === ".ai-backup" || part.startsWith(".ai-backup-"));
}

/** Read-only public Obsidian APIs. No metadata cache, plugin registry, index or provider. */
export class ObsidianRecallSource implements RecallSource {
  // Keep only a small, bounded set of immutable parses. Never reuse a read or a freshness check.
  private readonly recent: { path: string; text: string; parsed: RecallExtraction }[] = [];

  constructor(private readonly vault: RecallVault, private readonly bufferMatches: (path: string, content: string) => boolean = () => true, private readonly parseYaml?: (yaml: string) => unknown, private readonly excluded: (path:string)=>boolean = ()=>false) {
    if (!isVaultPath(vault.configDir)) throw new Error("Invalid Recall configuration directory.");
  }

  private includes(path: string): boolean {
    return !this.excluded(path) && outsideRecallStorage(path, this.vault.configDir);
  }

  private inventory(signal: AbortSignal) {
    throwIfAborted(signal);
    let files: TFile[];
    try { files = this.vault.getMarkdownFiles(); }
    catch { throwIfAborted(signal); throw new RecallSourceUnavailableError(); }
    const diagnostics = new RecallDiagnostics();
    const entries: Entry[] = [];
    const paths = new Set<string>();
    let complete = true;
    for (const file of files) {
      throwIfAborted(signal);
      if (typeof file.path === "string" && !this.includes(file.path)) continue;
      if (!isRecallPath(file.path) || !isTimestamp(file.stat?.mtime) || !Number.isSafeInteger(file.stat.size) || file.stat.size < 0 || paths.has(file.path)) {
        complete = false; diagnostics.add("invalid-note", isRecallPath(file.path) ? file.path : undefined); continue;
      }
      paths.add(file.path);
      entries.push({ file, path: file.path, mtime: file.stat.mtime, size: file.stat.size });
    }
    entries.sort((a, b) => compareStrings(a.path, b.path));
    if (entries.length > MAX_RECALL_NOTES) { complete = false; diagnostics.add("inventory-limit"); }
    // Exact tuples avoid revision hash collisions. Include size as a cheap extra change signal.
    const revision = JSON.stringify([1, complete, entries.map(({ path, mtime, size }) => [path, mtime, size])]);
    return { entries, complete, diagnostics, revision };
  }

  async captureRevision(signal: AbortSignal): Promise<string> { return this.inventory(signal).revision; }

  /** Exactly one selected file; no enumeration and no claim of vault-wide coverage. */
  async captureNote(path: string, signal: AbortSignal) {
    throwIfAborted(signal);
    if (!isRecallSourcePath(path, this.vault.configDir) || !this.includes(path)) throw new RecallSourceUnavailableError();
    const file = this.vault.getFileByPath(path);
    if (!file) return { cards: [], complete: true, diagnostics: [], isCurrent: () => !this.vault.getFileByPath(path) };
    if (file.path !== path || !isTimestamp(file.stat.mtime) || !Number.isSafeInteger(file.stat.size) || file.stat.size < 0) {
      throw new RecallSourceUnavailableError();
    }
    const entry = { file, path, mtime: file.stat.mtime, size: file.stat.size };
    let capturedContent: string | undefined;
    const isCurrent = () => (capturedContent === undefined || this.bufferMatches(path, capturedContent)) && this.vault.getFileByPath(path) === file && file.path === path &&
      file.stat.mtime === entry.mtime && file.stat.size === entry.size;
    const note = await this.readNote(entry, signal, content => { capturedContent = content; });
    if (!note.read || !isCurrent()) throw new RecallSourceUnavailableError();
    return { content: capturedContent, cards: note.cards, complete: note.complete, diagnostics: note.diagnostics, isCurrent };
  }

  async capture(signal: AbortSignal): Promise<RecallInventory> {
    const inventory = this.inventory(signal);
    const { diagnostics } = inventory;
    const entries = inventory.entries.slice(0, MAX_RECALL_NOTES);
    const cards: RecallCardCandidate[] = [];
    let complete = inventory.complete;
    let notesRead = 0;
    // Fixed batches keep both read concurrency and retained note bodies bounded; merge in path order.
    for (let offset = 0; offset < entries.length; offset += RECALL_READ_CONCURRENCY) {
      throwIfAborted(signal);
      const batch = await Promise.all(entries.slice(offset, offset + RECALL_READ_CONCURRENCY).map((entry) => this.readNote(entry, signal)));
      for (const note of batch) {
        notesRead += Number(note.read);
        complete = complete && note.complete;
        diagnostics.merge(note);
        for (const card of note.cards) {
          if (cards.length === MAX_RECALL_CARDS) { complete = false; diagnostics.add("card-limit"); break; }
          cards.push(card);
        }
      }
      if (cards.length === MAX_RECALL_CARDS && offset + batch.length < entries.length) {
        complete = false; diagnostics.add("card-limit"); break;
      }
      await recallCheckpoint(signal, offset + batch.length);
    }
    throwIfAborted(signal);
    return Object.freeze({ cards: Object.freeze(cards), complete, ...diagnostics.result(), revision: inventory.revision,
      coverage: Object.freeze({ notesSeen: inventory.entries.length, notesRead, noteListComplete: inventory.complete }) });
  }

  private async readNote(entry: Entry, signal: AbortSignal, captured?: (content: string) => void): Promise<RecallExtraction & { read: boolean }> {
    const unavailable = (code: "note-changed" | "oversized-note" | "content-unavailable") =>
      ({ cards: [], complete: false, diagnostics: [{ code, path: entry.path }], diagnosticsTruncated: 0, read: false });
    const changed = () => entry.file.path !== entry.path || entry.file.stat.mtime !== entry.mtime || entry.file.stat.size !== entry.size;
    throwIfAborted(signal);
    if (changed()) return unavailable("note-changed");
    if (entry.size > MAX_NOTE_LENGTH) return unavailable("oversized-note");
    let content: string;
    try { content = await withRecallAbort(this.vault.read(entry.file), signal); }
    catch { throwIfAborted(signal); return unavailable("content-unavailable"); }
    throwIfAborted(signal);
    if (changed()) return unavailable("note-changed");
    if (!this.bufferMatches(entry.path, content)) return unavailable("note-changed");
    captured?.(content);
    const hit = this.recent.find(item => item.path === entry.path && item.text === content);
    const extracted = hit?.parsed ?? await parseMarkdownFlashcards(entry.path, content, signal, this.parseYaml);
    if (changed()) return unavailable("note-changed");
    if (!hit && extracted.complete && !extracted.diagnostics.length && extracted.cards.length &&
        extracted.cards.length <= 1024 && content.length <= 64 * 1024) {
      const old = this.recent.findIndex(item => item.path === entry.path);
      if (old >= 0) this.recent.splice(old, 1);
      if (this.recent.length >= 16) this.recent.shift();
      this.recent.push({ path: entry.path, text: content, parsed: extracted });
    }
    return { ...extracted, read: true };
  }
}
