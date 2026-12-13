import type { App } from "obsidian";
import { parseLinktext, MarkdownView } from "obsidian";
import type {
  ClassificationProposal,
  MaterialSession,
} from "../classification/session";
import type { InboxCoordinator } from "../inbox/coordinator";
import type { OrganizationRegistry } from "../consolidation/organizationRegistry";
import { atomIdentity, atomKey } from "../consolidation/atomizationPlan";
import { guardSavedEditors } from "../consolidation/obsidianSafeApply";
import { checksum } from "../consolidation/operationJournal";
import {
  routeFacts,
  organizationTemplateFolder,
  serviceMarker,
} from "../consolidation/routingVault";
import { routingPath } from "../consolidation/routing";
import { readSavedNote } from "../consolidation/savedNote";
import { byteLength, formatOrganization, insist } from "./format";

import { saved, validPath } from "./saved";
import { fragment, planDependencies, type Dependency } from "./dependencies";
export { saved, validPath };

export interface Input {
  label: string;
  read(): Promise<{ proposal: ClassificationProposal; text?: string }>;
}
export function inboxInput(inbox: InboxCoordinator, path: string): Input {
  const revision = inbox.store.records.get(path)?.revision;
  return {
    label: path,
    read: async () => {
      insist(revision !== undefined, "stale");
      const handoff = await inbox.prepareHandoff(path, revision, true);
      return { proposal: handoff.proposal };
    },
  };
}
export function sessionInput(session: MaterialSession): Input {
  return {
    label: session.saved?.path ?? session.proposal?.fields.title ?? "",
    read: async () => ({
      proposal: await session.organizationProposal(),
      text: session.text,
    }),
  };
}
export interface Plan {
  version: 1;
  scope: string;
  action: "move" | "format" | "create";
  source: {
    path: string;
    content: string;
    ctime: number;
    mtime: number;
    identity: number;
  };
  destination: string;
  after: string;
  authority: string;
  authorityHash: string;
  template: string;
  templateHash: string;
  material: ClassificationProposal["source"];
  authorityRevision: number;
  steps: ("create" | "rename" | "format" | "links")[];
  dependencies?: Dependency[];
  beforeHash: string;
  afterHash: string;
  type: string;
  project: string | null;
  rules: string[];
  proposalHash: string;
  inputs: string[];
  inputHashes: Record<string, string>;
  links: string[];
  linkSetting: string;
}
export interface OrganizationRecord {
  version: 1;
  operation: "organize_material";
  id: string;
  createdAt: number;
  nonce: string;
  plan: Plan;
  hashes: { before: string; after: string };
  remaining: string[];
}
export const footprint = (p: Plan) => [
  ...new Set(
    [
      p.source.path,
      p.destination,
      ...(p.dependencies ?? []).map((d) => d.path),
    ].filter(Boolean),
  ),
];
export const reads = (p: Plan) =>
  [p.authority, p.template, ...p.inputs, ...p.links].filter(Boolean);
const stem = (p: string) => atomKey(p.split("/").pop()!.replace(/\.md$/iu, ""));
export function assertIndependent(plans: readonly Plan[]) {
  insist(plans.length > 0 && plans.length <= 20, "limit");
  for (const [i, p] of plans.entries()) {
    const paths = new Set(footprint(p).map(atomKey));
    for (const other of plans.slice(i + 1)) {
      const theirs = footprint(other).map(atomKey);
      insist(stem(p.destination) !== stem(other.destination), "overlap");
      insist(
        ![...theirs, ...reads(other).map(atomKey)].some((k) => paths.has(k)) &&
          !reads(p).some((k) => theirs.includes(atomKey(k))),
        "overlap",
      );
    }
  }
}
export async function settings(app: App) {
  const path = app.vault.configDir + "/app.json";
  if (!(await app.vault.adapter.exists(path))) return "default";
  const stat = await app.vault.adapter.stat(path);
  insist(stat && stat.size < 256 * 1024, "settings");
  const config = JSON.parse(await app.vault.adapter.read(path)) as Record<
    string,
    unknown
  >;
  return JSON.stringify([
    config.alwaysUpdateLinks ?? null,
    config.newLinkFormat ?? null,
    config.useMarkdownLinks ?? null,
  ]);
}
/** Only unchanged links with a provable physical target can travel with the source. */
export function linkProof(
  app: App,
  source: string,
  destination: string,
  text: string,
  dirty: ReadonlySet<string>,
): string[] {
  const cache = app.metadataCache,
    targets = new Set([source, destination].filter(Boolean).map(stem)),
    out = new Set<string>();
  const matches = (value: string) =>
    targets.has(stem(parseLinktext(decodeURIComponent(value)).path));
  insist(
    cache.resolvedLinks && cache.unresolvedLinks && !dirty.size,
    "coverage",
  );
  app.workspace.iterateAllLeaves((leaf) => {
    if (
      !(leaf.view instanceof MarkdownView) ||
      !leaf.view.file ||
      leaf.view.file.path === source
    )
      return;
    const buffer = atomKey(leaf.view.getViewData());
    for (const target of targets) insist(!buffer.includes(target), "editor");
  });
  const files = app.vault.getFiles();
  insist(files.length <= 50_000, "coverage");
  const names = new Map<string, number>();
  for (const f of files) {
    const name = stem(f.path);
    names.set(name, (names.get(name) ?? 0) + 1);
    insist(!["canvas", "base"].includes(f.extension.toLowerCase()), "coverage");
    if (f.extension.toLowerCase() !== "md") continue;
    const c = cache.getFileCache(f);
    insist(c, "coverage");
    if (f.path !== source && f.path !== destination)
      insist(!targets.has(stem(f.path)), "collision");
    for (const l of [
      ...(c.links ?? []),
      ...(c.embeds ?? []),
      ...(c.frontmatterLinks ?? []),
    ]) {
      const raw = parseLinktext(l.link).path;
      if (f.path !== source && f.path !== destination)
        insist(!matches(raw), "links");
    }
    const aliases: unknown = c.frontmatter?.aliases ?? c.frontmatter?.alias;
    if (f.path === source || f.path === destination)
      insist(
        aliases === undefined || (Array.isArray(aliases) && !aliases.length),
        "links",
      );
    for (const a of Array.isArray(aliases) ? aliases : aliases ? [aliases] : [])
      insist(typeof a === "string" && !matches(a), "links");
  }
  for (const index of [cache.resolvedLinks, cache.unresolvedLinks]) {
    for (const [from, ls] of Object.entries(index))
      if (from !== source && from !== destination)
        for (const path of Object.keys(ls)) insist(!matches(path), "links");
  }
  const rest = text.replace(
    /!?\[\[([^[\]\n]+)\]\]/gu,
    (_s: string, link: string) => {
      const target = parseLinktext(link.split("|")[0]).path;
      insist(routingPath(target) && !matches(target), "links");
      const a = cache.getFirstLinkpathDest(target, source || destination),
        b = cache.getFirstLinkpathDest(target, destination);
      insist(a && a === b && app.vault.getFileByPath(a.path) === a, "links");
      if (target.includes("/")) {
        insist(a.path === target || a.path === target + ".md", "links");
      } else {
        insist(
          a.extension === "md" &&
            (a.name === target || a.name === target + ".md") &&
            names.get(stem(target)) === 1,
          "links",
        );
      }
      fragment(app, a, link.split("|")[0]);
      out.add(a.path);
      return "";
    },
  );
  insist(
    !/\[\[|\]\s*\(|\]\s*\[|^\s*\[[^\]]+\]:|<\s*(?:img|a|iframe|audio|video)\b/imu.test(
      rest,
    ),
    "links",
  );
  return [...out].sort();
}
export async function buildPlan(
  app: App,
  registry: OrganizationRegistry,
  scope: string,
  input: Input,
  format: boolean,
  dirty: ReadonlySet<string>,
): Promise<Plan> {
  const epoch = registry.generation;
  const { proposal: p, text } = await input.read(),
    r = p.route;
  insist(
    r.status === "resolved" &&
      validPath(r.path) &&
      registry.path === p.registry.path,
    "route",
  );
  const source = p.source.kind === "saved-note" ? (p.source.path ?? "") : "",
    f = source ? await saved(app, source) : null;
  const content = f?.content ?? text;
  insist(
    content !== undefined &&
      byteLength(content) <= 256 * 1024 &&
      (await checksum(content)) === p.source.digest,
    "stale",
  );
  if (f) guardSavedEditors(app, [f]);
  const facts = routeFacts(app),
    dst = r.path,
    templates = await organizationTemplateFolder(app);
  for (const path of [source, dst].filter(Boolean))
    insist(
      validPath(path) &&
        !registry.isManaged(path) &&
        path !== registry.path &&
        !(templates && path.startsWith(templates + "/")) &&
        !registry.definitions?.routing?.rules.some(
          (v) => v.destination.templatePath === path,
        ),
      "protected",
    );
  if (f)
    insist(
      !serviceMarker(
        app.metadataCache.getFileCache(f.file)?.frontmatter?.[
          "veynrel-service"
        ],
      ),
      "protected",
    );
  insist(facts.kind(dst.slice(0, dst.lastIndexOf("/"))) === "folder", "route");
  if (source !== dst)
    insist(
      facts.kind(dst) === "missing" && !(await app.vault.adapter.exists(dst)),
      "collision",
    );
  const templateNote = r.templatePath ? await saved(app, r.templatePath) : null;
  if (templateNote) guardSavedEditors(app, [templateNote]);
  const template = templateNote?.content ?? "";
  const after = format
    ? formatOrganization(content, r, template, p.fields.title)
    : content;
  insist(source !== dst || after !== content, "unchanged");
  insist(byteLength(after) <= 512 * 1024, "limit");
  let links: string[], dependencies: Dependency[] | undefined;
  try {
    links = linkProof(app, source, dst, after, dirty);
  } catch (e) {
    if (
      !f ||
      format ||
      source === dst ||
      !(e instanceof Error) ||
      !["links", "collision"].includes(e.message)
    )
      throw e;
    ({ links, dependencies } = await planDependencies(
      app,
      source,
      dst,
      after,
      dirty,
    ));
    for (const d of dependencies) {
      insist(
        !registry.isManaged(d.path) &&
          d.path !== registry.path &&
          !(templates && d.path.startsWith(templates + "/")) &&
          !registry.definitions?.routing?.rules.some(
            (v) => v.destination.templatePath === d.path,
          ) &&
          !p.related.some((x) => x.path === d.path) &&
          !["excluded", "ambiguous", "folder"].includes(facts.kind(d.path)),
        "protected",
      );
    }
  }
  const auth = await readSavedNote(app, p.registry.path, "registry");
  insist(auth.state === "ready", "route");
  const inputs = [
    ...new Set(
      [p.source.path, ...p.related.map((x) => x.path)].filter(
        (x): x is string => !!x && x !== source,
      ),
    ),
  ];
  const inputHashes: Record<string, string> = {};
  for (const path of inputs) {
    const n = await saved(app, path);
    inputHashes[path] = await checksum(n.content);
  }
  const authorityHash = await checksum(auth.content),
    templateHash = await checksum(template),
    proposalHash = await checksum(JSON.stringify(p)),
    linkSetting = await settings(app);
  insist(registry.generation === epoch, "stale");
  const steps: Plan["steps"] = !source
    ? ["create"]
    : [
        ...(source !== dst ? ["rename" as const] : []),
        ...(after !== content ? ["format" as const] : []),
      ];
  if (dependencies) steps.push(...dependencies.map(() => "links" as const));
  return {
    ...(dependencies ? { dependencies } : {}),
    version: 1,
    scope,
    material: structuredClone(p.source),
    authorityRevision: p.registry.revision,
    steps,
    beforeHash: await checksum(f ? content : ""),
    afterHash: await checksum(after),
    action: !source ? "create" : format ? "format" : "move",
    source: {
      path: source,
      content: f ? content : "",
      ctime: f?.file.stat.ctime ?? 0,
      mtime: f?.modified ?? 0,
      identity: f ? atomIdentity(f.file) : 0,
    },
    destination: dst,
    after,
    authority: p.registry.path,
    authorityHash,
    template: r.templatePath ?? "",
    templateHash,
    type: p.fields.typeId,
    project: p.fields.projectId,
    rules: r.ruleIds,
    proposalHash,
    inputs,
    inputHashes,
    links,
    linkSetting,
  };
}
