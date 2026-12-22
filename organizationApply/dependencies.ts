import { MarkdownView, parseLinktext, resolveSubpath } from "obsidian";
import type { App, ReferenceCache, TFile } from "obsidian";
import { atomIdentity, atomKey } from "../consolidation/atomizationPlan";
import { guardSavedEditors } from "../consolidation/obsidianSafeApply";
import { checksum } from "../consolidation/operationJournal";
import { serviceMarker } from "../consolidation/routingVault";
import { byteLength, insist } from "./format";
import type { Plan } from "./plan";
import { saved, validPath } from "./saved";

type Edit = { offset: number; original: string; link: string };
export interface Dependency {
  path: string;
  identity: number;
  created: number;
  modified: number;
  before: string;
  after: string;
  beforeHash: string;
  afterHash: string;
  edits: Edit[];
}
const stem = (path: string) =>
  atomKey(path.split("/").pop()!.replace(/\.md$/iu, ""));

function absolute(from: string, raw: string) {
  if (!raw.startsWith("./") && !raw.startsWith("../")) return raw;
  const parents = from.split("/").slice(0, -1);
  for (const part of raw.split("/")) {
    if (part === "..") insist(parents.pop(), "links");
    else if (part !== ".") parents.push(part);
  }
  return parents.join("/");
}
function pointsAt(from: string, raw: string, target: string) {
  const full = absolute(from, raw);
  const expected = raw.includes("/") ? target : target.split("/").pop()!;
  return full === expected || full + ".md" === expected;
}
export function replaceReference(edit: Edit, from: string, src: string, dst: string) {
  const { original, link } = edit;
  const raw = parseLinktext(link).path;
  insist(pointsAt(from, raw, src) && !/[#%[\]^|]/u.test(dst), "links");
  const wiki =
    /^(!?\[\[)([^|#\]\n]+)((?:#[^|\]\n]*)?(?:\|[^\]\n]*)?\]\])$/u.exec(
      original,
    );
  if (wiki) {
    insist(
      wiki[2] === raw && wiki[2] + wiki[3].slice(0, -2).split("|")[0] === link,
      "links",
    );
    return wiki[1] + (raw.endsWith(".md") ? dst : dst.slice(0, -3)) + wiki[3];
  }
  const md = /^(!?\[[^[\]\n]*\]\()([^#()\s]+)((?:#[^()\s]*)?\))$/u.exec(
    original,
  );
  insist(
    md &&
      decodeURIComponent(md[2]) === raw &&
      decodeURIComponent(md[2] + md[3].slice(0, -1)) === link,
    "links",
  );
  return (
    md[1] +
    dst
      .split("/")
      .map((s) =>
        encodeURIComponent(s).replace(/[(]/gu, "%28").replace(/[)]/gu, "%29"),
      )
      .join("/") +
    md[3]
  );
}
function rewrite(
  path: string,
  before: string,
  edits: Edit[],
  src: string,
  dst: string,
) {
  let text = "",
    pos = 0;
  for (const e of edits) {
    insist(
      Number.isSafeInteger(e.offset) &&
        e.offset >= pos &&
        before.startsWith(e.original, e.offset),
      "links",
    );
    text += before.slice(pos, e.offset) + replaceReference(e, path, src, dst);
    pos = e.offset + e.original.length;
  }
  return text + before.slice(pos);
}
export async function validateDependencies(p: Plan) {
  const deps = p.dependencies;
  if (deps === undefined) return;
  insist(
    Array.isArray(deps) &&
      deps.length > 0 &&
      deps.length <= 32 &&
      p.action === "move" &&
      p.source.path !== p.destination &&
      p.after === p.source.content,
    "storage",
  );
  const used = new Set(
    [p.source.path, p.destination, p.template, p.authority, ...p.inputs].map(
      atomKey,
    ),
  );
  for (const d of deps) {
    insist(
      validPath(d.path) &&
        Number.isSafeInteger(d.identity) &&
        Number.isFinite(d.created) &&
        Number.isFinite(d.modified) &&
        typeof d.before === "string" &&
        typeof d.after === "string" &&
        !used.has(atomKey(d.path)) &&
        Array.isArray(d.edits) &&
        d.edits.length > 0 &&
        d.before !== d.after &&
        byteLength(d.before) <= 256 * 1024 &&
        byteLength(d.after) <= 256 * 1024 &&
        d.after ===
          rewrite(d.path, d.before, d.edits, p.source.path, p.destination) &&
        (await checksum(d.before)) === d.beforeHash &&
        (await checksum(d.after)) === d.afterHash,
      "storage",
    );
    used.add(atomKey(d.path));
  }
}
export function fragment(app: App, file: TFile, link: string) {
  const part = parseLinktext(link).subpath;
  if (part) {
    const cache = app.metadataCache.getFileCache(file);
    insist(cache && resolveSubpath(cache, part), "links");
  }
}

// A moved note stays byte-identical. Incoming edits are limited to indexed, exact spans.
// During recovery some paths may still contain their original (now unresolved) span.
function scan(
  app: App,
  current: string,
  other: string,
  dirty: ReadonlySet<string>,
  pending: ReadonlySet<string>,
) {
  const cache = app.metadataCache,
    files = app.vault.getFiles();
  const names = new Set([stem(current), stem(other)]);
  const matches = (s: string) =>
    names.has(stem(parseLinktext(decodeURIComponent(s)).path));
  const active = app.vault.getFileByPath(current);
  insist(
    active &&
      files.length <= 50000 &&
      !dirty.size &&
      cache.resolvedLinks &&
      cache.unresolvedLinks,
    "coverage",
  );
  app.workspace.iterateAllLeaves((leaf) => {
    if (leaf.view instanceof MarkdownView && leaf.view.file?.path !== current) {
      const buffer = atomKey(leaf.view.getViewData());
      for (const name of names) insist(!buffer.includes(name), "editor");
    }
  });
  const counts = new Map<string, number>(),
    inbound = new Map<string, Edit[]>(),
    out = new Set<string>();
  for (const f of files) {
    const key = stem(f.path);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    insist(!["canvas", "base"].includes(f.extension.toLowerCase()), "coverage");
  }
  const outgoing: ReferenceCache[] = [];
  for (const f of files) {
    if (f.extension.toLowerCase() !== "md") continue;
    const c = cache.getFileCache(f);
    insist(c, "coverage");
    const aliases: unknown = c.frontmatter?.aliases ?? c.frontmatter?.alias;
    if (f === active)
      insist(
        aliases === undefined || (Array.isArray(aliases) && !aliases.length),
        "links",
      );
    for (const a of Array.isArray(aliases) ? aliases : aliases ? [aliases] : [])
      insist(typeof a === "string" && !matches(a), "links");
    for (const l of c.frontmatterLinks ?? [])
      insist(f !== active && !matches(l.link), "links");
    const edits: Edit[] = [];
    const waiting = pending.has(f.path);
    for (const l of [...(c.links ?? []), ...(c.embeds ?? [])]) {
      const raw = parseLinktext(l.link).path;
      if (f !== active && !matches(raw)) continue;
      const actual = cache.getFirstLinkpathDest(raw, f.path);
      if (f === active) {
        outgoing.push(l);
        if (!raw) {
          fragment(app, active, l.link);
          continue;
        }
        insist(
          !matches(raw) &&
            actual &&
            actual === cache.getFirstLinkpathDest(raw, other) &&
            app.vault.getFileByPath(actual.path) === actual &&
            pointsAt(current, raw, actual.path) &&
            pointsAt(other, raw, actual.path) &&
            (raw.includes("/") || counts.get(stem(raw)) === 1),
          "links",
        );
        fragment(app, actual, l.link);
        out.add(actual.path);
        continue;
      }
      const short = !raw.includes("/");
      const stableShort = short && stem(current) === stem(other);
      const resolving = !waiting || stableShort;
      insist(
        pointsAt(f.path, raw, waiting ? other : current) &&
          (!short || (counts.get(stem(raw)) ?? 0) === (resolving ? 1 : 0)) &&
          (resolving ? actual === active : !actual),
        "links",
      );
      fragment(app, active, l.link);
      const offset = l.position.start.offset;
      insist(l.position.end.offset === offset + l.original.length, "links");
      edits.push({ offset, original: l.original, link: l.link });
    }
    if (edits.length) {
      insist(
        validPath(f.path) && !serviceMarker(c.frontmatter?.["veynrel-service"]),
        "protected",
      );
      edits.sort((a, b) => a.offset - b.offset);
      inbound.set(f.path, edits);
      if (!waiting)
        insist(
          cache.resolvedLinks[f.path]?.[current] === edits.length,
          "links",
        );
    }
    if (f !== active && names.has(stem(f.path)))
      insist(
        edits.length &&
          edits.every((e) => parseLinktext(e.link).path.includes("/")),
        "collision",
      );
  }
  for (const [resolved, index] of [
    [true, cache.resolvedLinks],
    [false, cache.unresolvedLinks],
  ] as const) {
    for (const [from, ls] of Object.entries(index)) {
      if (from === current) continue;
      for (const [path, n] of Object.entries(ls))
        if (matches(path)) {
          const edits = inbound.get(from);
          insist(
            edits &&
              (resolved
                ? path === current &&
                  (pending.has(from)
                    ? edits.filter(
                        (e) => !parseLinktext(e.link).path.includes("/"),
                      ).length
                    : edits.length) === n
                : pending.has(from) &&
                  edits.filter(
                    (e) => stem(parseLinktext(e.link).path) === stem(path),
                  ).length >= n),
            "links",
          );
        }
    }
  }
  return { inbound, links: [...out].sort(), outgoing };
}
export async function planDependencies(
  app: App,
  source: string,
  destination: string,
  text: string,
  dirty: ReadonlySet<string>,
) {
  const { inbound, links, outgoing } = scan(
    app,
    source,
    destination,
    dirty,
    new Set(),
  );
  insist(inbound.size > 0 && inbound.size <= 32, "links");
  let rest = text;
  for (const l of outgoing.sort(
    (a, b) => b.position.start.offset - a.position.start.offset,
  )) {
    const i = l.position.start.offset;
    insist(text.startsWith(l.original, i), "links");
    rest = rest.slice(0, i) + rest.slice(i + l.original.length);
  }
  insist(
    !/\[\[|\]\s*\(|\]\s*\[|^\s*\[[^\]]+\]:|<\s*(?:img|a|iframe|audio|video)\b/imu.test(
      rest,
    ),
    "links",
  );
  const dependencies: Dependency[] = [];
  for (const path of [...inbound.keys()].sort()) {
    const note = await saved(app, path),
      before = note.content,
      edits = inbound.get(path)!;
    guardSavedEditors(app, [note]);
    const after = rewrite(path, before, edits, source, destination);
    insist(before !== after && byteLength(after) <= 256 * 1024, "links");
    dependencies.push({
      path,
      identity: atomIdentity(note.file),
      created: note.file.stat.ctime,
      modified: note.modified,
      before,
      after,
      edits,
      beforeHash: await checksum(before),
      afterHash: await checksum(after),
    });
  }
  insist(byteLength(JSON.stringify(dependencies)) <= 1600 * 1024, "limit");
  return { links, dependencies };
}

export interface Revision {
  path: string;
  identity: number;
  modified: number;
  changed: boolean;
}
export async function revisions(
  app: App,
  p: Plan,
  moved: boolean,
  dirty: ReadonlySet<string>,
) {
  const rows: Revision[] = [];
  for (const d of p.dependencies!) {
    const n = await saved(app, d.path);
    guardSavedEditors(app, [n]);
    insist(
      n.content === d.before || (moved && n.content === d.after),
      "undo-conflict",
    );
    const identity = atomIdentity(n.file);
    insist(n.file.stat.ctime === d.created, "stale");
    if (!moved)
      insist(
        identity === d.identity &&
          n.modified === d.modified &&
          n.file.stat.ctime === d.created,
        "stale",
      );
    rows.push({
      path: d.path,
      identity,
      modified: n.modified,
      changed: n.content === d.after,
    });
  }
  verifyGraph(app, p, moved, rows, dirty);
  return rows;
}
function verifyGraph(
  app: App,
  p: Plan,
  moved: boolean,
  rows: Revision[],
  dirty: ReadonlySet<string>,
) {
  const unresolved = new Set(
    rows.filter((r) => moved && !r.changed).map((r) => r.path),
  );
  const graph = scan(
    app,
    moved ? p.destination : p.source.path,
    moved ? p.source.path : p.destination,
    dirty,
    unresolved,
  );
  insist(
    graph.inbound.size === rows.length &&
      JSON.stringify(graph.links) === JSON.stringify(p.links),
    "links",
  );
  for (const [i, row] of rows.entries()) {
    const d = p.dependencies![i],
      refs = graph.inbound.get(d.path);
    insist(refs && refs.length === d.edits.length, "links");
    for (const [j, e] of d.edits.entries()) {
      const expected = row.changed
        ? replaceReference(e, d.path, p.source.path, p.destination)
        : e.original;
      insist(refs[j].original === expected, "links");
    }
  }
}

export async function moveLinked(
  app: App,
  p: Plan,
  undo: boolean,
  dirty: ReadonlySet<string>,
  gate: (completed?: boolean) => void,
  checkPaths: () => Promise<void>,
  expected?: Revision[],
) {
  const src = undo ? p.destination : p.source.path,
    dst = undo ? p.source.path : p.destination;
  const rows = await revisions(app, p, undo, dirty);
  if (undo)
    insist(JSON.stringify(rows) === JSON.stringify(expected), "undo-conflict");
  const source = await saved(app, src),
    vault = app.vault;
  const targets = p.links.map((path) => vault.getFileByPath(path));
  let moved = undo;
  function guard() {
    gate();
    insist(
      vault.getFileByPath(moved ? p.destination : p.source.path) ===
        source.file &&
        source.file.stat.mtime === source.modified &&
        source.file.stat.size === source.bytes &&
        targets.every((t, i) => t && vault.getFileByPath(p.links[i]) === t),
      "stale",
    );
    guardSavedEditors(app, [source]);
    for (const r of rows) {
      const f = vault.getFileByPath(r.path);
      insist(
        f && atomIdentity(f) === r.identity && f.stat.mtime === r.modified,
        "stale",
      );
    }
  }
  // The host updates its metadata asynchronously. Poll only the read-only postcondition.
  async function settled(final: boolean) {
    for (let i = 0; ; i++) {
      guard();
      try {
        verifyGraph(app, p, moved, rows, dirty);
        if (final)
          insist(
            rows.every((r) => r.changed === moved),
            "recovery",
          );
        return;
      } catch (e) {
        if (i >= 50) throw e;
        await new Promise((resolve) => window.setTimeout(resolve, 40));
      }
    }
  }
  async function rename() {
    await checkPaths();
    insist(
      !(await vault.adapter.exists(dst)) &&
        !vault.getAbstractFileByPath(dst) &&
        source.content === p.after &&
        (await saved(app, src)).content === p.after,
      "stale",
    );
    guard();
    verifyGraph(app, p, moved, rows, dirty);
    await vault.rename(source.file, dst);
    gate(true);
    moved = !undo;
    await settled(undo);
  }
  if (!undo) await rename();
  for (const [i, r] of rows.entries()) {
    if (r.changed !== undo) continue;
    const d = p.dependencies![i],
      n = await saved(app, r.path);
    const before = undo ? d.after : d.before,
      after = undo ? d.before : d.after;
    insist(n.content === before, "stale");
    await checkPaths();
    guard();
    verifyGraph(app, p, moved, rows, dirty);
    await vault.process(n.file, (bytes) => {
      guard();
      guardSavedEditors(app, [n]);
      insist(bytes === before, "stale");
      return after;
    });
    gate(true);
    const check = await saved(app, r.path);
    insist(
      check.file === n.file &&
        check.content === after &&
        check.file.stat.ctime === d.created,
      "recovery",
    );
    r.modified = check.modified;
    r.changed = !undo;
    await settled(false);
  }
  if (undo) await rename();
  await settled(true);
  for (const d of p.dependencies!)
    insist(
      (await saved(app, d.path)).content === (undo ? d.before : d.after),
      "recovery",
    );
  guard();
  verifyGraph(app, p, moved, rows, dirty);
  return rows.map((r, i) => ({
    created: p.dependencies![i].created,
    modified: r.modified,
  }));
}
