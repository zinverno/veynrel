import { withAbort } from "../analyzers/local/cancellation";
import {
  check,
  extract,
  ExtractionError,
  limits,
  pausePortrait,
  type Contribution,
  type Issue,
  type Policy,
  type Rank
} from "./extract";

export interface PortraitFile {
  path: string;
  identity: object;
  revision: string;
  bytes: number;
  tags: string[];
  vocabulary: boolean;
  issue?: Issue;
}
export interface PortraitOptions extends Policy {
  folder: string;
  tag: string;
  exclude: string;
  profile: string;
}
export interface PortraitSource {
  inventory(options: PortraitOptions): Iterable<PortraitFile>;
  read(file: PortraitFile): Promise<string>;
  current(file: PortraitFile): boolean;
}
export interface RecordEntry extends Contribution {
  file: PortraitFile;
  digest: string;
}
export interface PortraitSnapshot {
  options: PortraitOptions;
  files: Map<string, RecordEntry>;
  issues: Map<string, Issue>;
  eligible: number;
  failed: number;
  unknown: number;
  excluded: number;
  total: number;
  distinct: number;
  ranks: Map<string, Rank>;
  tags: Map<string, string[]>;
  folders: Map<string, { words: number; notes: number }>;
}
export async function digestText(text: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function applyContribution(snapshot: PortraitSnapshot, entry: Contribution, direction: 1 | -1) {
  for (const [key, offsets] of entry.terms) {
    const before = snapshot.ranks.get(key);
    const docs = (before?.docs ?? 0) + direction;
    if (docs === 0) {
      snapshot.ranks.delete(key);
      if (!key.includes(" ")) snapshot.distinct--;
    } else {
      snapshot.ranks.set(key, { key, docs, count: (before?.count ?? 0) + (direction * offsets.length) / 3 });
      if (!before && !key.includes(" ")) snapshot.distinct++;
    }
  }
}

/** A scan publishes one complete generation. Only the owning view retains its last per-file contributions. */
export async function scanPortrait(
  source: PortraitSource,
  options: PortraitOptions,
  previous: PortraitSnapshot | undefined,
  signal: AbortSignal,
  progress: (done: number) => void
): Promise<PortraitSnapshot> {
  const result: PortraitSnapshot = {
    options: { ...options },
    files: new Map(),
    issues: new Map(),
    eligible: 0,
    failed: 0,
    unknown: 0,
    excluded: 0,
    total: 0,
    distinct: 0,
    ranks: new Map(),
    tags: new Map(),
    folders: new Map()
  };
  const reuse = previous?.options.script === options.script && previous.options.quotes === options.quotes;
  let done = 0,
    slice = performance.now();
  progress(0);
  await pausePortrait();
  let delta = reuse ? previous : undefined;
  if (delta) {
    result.ranks = new Map(delta.ranks);
    result.distinct = delta.distinct;
  }
  for (const file of source.inventory(options)) {
    check(signal);
    if (performance.now() - slice > 10) {
      progress(done);
      await pausePortrait();
      check(signal);
      slice = performance.now();
    }
    done++;
    if (options.folder && !file.path.startsWith(options.folder + "/")) continue;
    let issue = file.issue;
    if (!issue && options.tag && !file.tags.includes(options.tag)) issue = "tag";
    if (issue) {
      result.issues.set(file.path, issue);
      if (issue === "metadata") result.unknown++;
      else result.excluded++;
      continue;
    }
    result.eligible++;
    try {
      let entry = reuse ? previous.files.get(file.path) : undefined;
      if (file.bytes > limits.bytes) throw new ExtractionError("limit");
      if (
        !entry ||
        entry.file.identity !== file.identity ||
        entry.file.revision !== file.revision ||
        entry.file.vocabulary !== file.vocabulary
      ) {
        const text = await withAbort(source.read(file), signal);
        check(signal);
        const part = await extract(text, options, file.vocabulary, signal);
        entry = { file, ...part, digest: await digestText(text) };
      } else entry = { ...entry, file };
      check(signal);
      if (!source.current(file)) throw new Error("changed");
      if (result.total + entry.words > limits.corpusWords) throw new ExtractionError("limit");
      const old = delta?.files.get(file.path);
      if (old?.terms !== entry.terms) {
        if (delta && result.ranks.size + entry.terms.size > limits.distinctTerms) {
          // Near the limit, admit in canonical source order just like a cold scan.
          delta = undefined;
          result.ranks.clear();
          result.distinct = 0;
          for (const accepted of result.files.values()) {
            applyContribution(result, accepted, 1);
            if (performance.now() - slice > 10) {
              await pausePortrait();
              check(signal);
              slice = performance.now();
            }
          }
        }
        if (result.ranks.size + entry.terms.size > limits.distinctTerms) {
          let size = result.ranks.size;
          for (const key of entry.terms.keys())
            if (!result.ranks.has(key) && ++size > limits.distinctTerms) throw new ExtractionError("limit");
        }
        if (delta && old) applyContribution(result, old, -1);
        applyContribution(result, entry, 1);
      }
      result.files.set(file.path, entry);
      result.total += entry.words;
      const folder = file.path.slice(0, Math.max(0, file.path.lastIndexOf("/")));
      const volume = result.folders.get(folder) ?? { words: 0, notes: 0 };
      volume.words += entry.words;
      volume.notes++;
      result.folders.set(folder, volume);
      for (const tag of new Set(file.tags)) {
        const paths = result.tags.get(tag);
        if (paths) paths.push(file.path);
        else result.tags.set(tag, [file.path]);
      }
    } catch (error) {
      check(signal);
      result.failed++;
      result.issues.set(file.path, error instanceof ExtractionError ? error.reason : "read");
    }
  }
  if (delta)
    for (const [path, old] of delta.files) {
      if (!result.files.has(path)) applyContribution(result, old, -1);
      if (performance.now() - slice > 10) {
        await pausePortrait();
        check(signal);
        slice = performance.now();
      }
    }
  check(signal);
  return result;
}

export interface Occurrence {
  entry: RecordEntry;
  start: number;
  end: number;
  line: number;
}
export function occurrences(snapshot: PortraitSnapshot, key: string, skip: number, size: number): Occurrence[] {
  const rows: Occurrence[] = [];
  for (const entry of snapshot.files.values()) {
    const positions = entry.terms.get(key);
    if (!positions) continue;
    if (skip >= positions.length / 3) {
      skip -= positions.length / 3;
      continue;
    }
    for (let i = skip * 3; i < positions.length; i += 3) {
      rows.push({ entry, start: positions[i], end: positions[i + 1], line: positions[i + 2] });
      if (rows.length === size) return rows;
    }
    skip = 0;
  }
  return rows;
}
export async function confirmedText(source: PortraitSource, entry: RecordEntry): Promise<string | undefined> {
  if (!source.current(entry.file)) return;
  try {
    const text = await source.read(entry.file);
    if ((await digestText(text)) === entry.digest && source.current(entry.file)) return text;
  } catch {
    /* The source may have disappeared since enumeration. */
  }
}
