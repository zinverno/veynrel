import { getAllTags, TFile, TFolder, type App } from "obsidian";
import { instructionPath, promptPath } from "../utils/knowledgeScope";
import { OrganizationCollector } from "./organizationAudit";
import type { TaxonomyInventory } from "./taxonomyScan";
import { taxonomyFileEligible } from "./taxonomyScan";
import {
  emptyRouting,
  routingPath,
  type RouteFacts,
  type Routing,
} from "./routing";
import { taxonomyToken } from "./taxonomyProfile";

const under = (path: string, dir: string) =>
  !!dir && (path === dir || path.startsWith(dir + "/"));
export const serviceMarker = (marker: unknown) =>
  typeof marker === "string" &&
  [
    "organization-registry",
    "instructions",
    "prompt",
    "report",
    "organization-report",
  ].includes(marker);
export function routeFacts(app: App): RouteFacts {
  return {
    kind(path) {
      if (
        !routingPath(path) ||
        under(path.toLowerCase(), app.vault.configDir.toLowerCase()) ||
        path
          .split("/")
          .some((part) => /^(?:backups?|резервные копии)$/iu.test(part)) ||
        instructionPath(app.vault, path)
      )
        return "excluded";
      let parent = app.vault.getRoot();
      const parts = path.split("/");
      for (const [i, name] of parts.entries()) {
        const key = name.normalize("NFKC").toLowerCase();
        const matches = parent.children.filter(
          (c) => c.name.normalize("NFKC").toLowerCase() === key,
        );
        if (!matches.length) return "missing";
        if (matches.length !== 1 || matches[0].name !== name)
          return "ambiguous";
        const file = matches[0];
        if (file instanceof TFolder) {
          if (i === parts.length - 1) return "folder";
          parent = file;
        } else
          return i === parts.length - 1 && file instanceof TFile
            ? "file"
            : "excluded";
      }
      return "missing";
    },
  };
}
export interface Observation {
  type: string;
  folder: string;
  examples: string[];
  count: number;
  tags: string[];
}
export async function organizationTemplateFolder(app: App): Promise<string> {
  let templates = "";
  const config = app.vault.configDir + "/templates.json",
    stat = await app.vault.adapter.stat(config);
  if (stat) {
    if (stat.type !== "file" || stat.size > 32768)
      throw Error("template-config");
    const v: unknown = JSON.parse(await app.vault.adapter.read(config));
    if (
      !v ||
      typeof v !== "object" ||
      ("folder" in v && v.folder !== "" && !routingPath(v.folder))
    )
      throw Error("template-config");
    if ("folder" in v) templates = String(v.folder);
  }
  return templates;
}
export async function discoverOrganization(
  app: App,
  signal: AbortSignal,
  progress: (done: number, total: number) => void,
) {
  const candidates: { path: string; reason: "marker" | "name" }[] = [],
    groups = new Map<string, Observation>();
  const templates = await organizationTemplateFolder(app);
  signal.throwIfAborted();
  const files = app.vault.getMarkdownFiles(),
    total = files.length,
    limit = Math.min(total, 20000);
  const collector = new OrganizationCollector(
    { kind: "all" },
    templates ? [templates] : [],
  );
  const inv: TaxonomyInventory = {
    state: "complete",
    total,
    eligible: 0,
    excluded: 0,
    processed: 0,
    unavailable: 0,
    empty: 0,
    tags: [],
  };
  const templatePaths: string[] = [];
  let unknown = 0,
    truncated = false;
  for (let i = 0; i < limit; i++) {
    signal.throwIfAborted();
    const f = files[i],
      path = f.path;
    if (i % 64 === 0) {
      progress(i, total);
      await new Promise<void>((r) => window.setTimeout(r, 0));
      signal.throwIfAborted();
    }
    const cache = app.metadataCache.getFileCache(f),
      marker: unknown = cache?.frontmatter?.["veynrel-service"];
    if (!cache) unknown++;
    if (under(path, templates) && routingPath(path)) {
      if (templatePaths.length < 512) templatePaths.push(path);
      else truncated = true;
    }
    if (
      !promptPath(app.vault, path) &&
      routingPath(path) &&
      !under(path, app.vault.configDir) &&
      (marker === "organization-registry" ||
        /rules|taxonomy|организац|правил/iu.test(f.basename))
    ) {
      if (candidates.length < 512)
        candidates.push({
          path,
          reason: marker === "organization-registry" ? "marker" : "name",
        });
      else truncated = true;
    }
    if (
      serviceMarker(marker) ||
      instructionPath(app.vault, path) ||
      !taxonomyFileEligible(app, f, templates ? [templates] : [])
    ) {
      inv.excluded++;
      continue;
    }
    inv.eligible++;
    inv.processed++;
    if (!cache) inv.unavailable++;
    const tags = new Set(
      (cache ? (getAllTags(cache) ?? []) : [])
        .map((t) => t.replace(/^#/, ""))
        .filter(taxonomyToken),
    );
    collector.observe(f, cache, tags);
    const type: unknown = cache?.frontmatter?.type,
      folder = f.parent?.path;
    if (
      typeof type !== "string" ||
      !type.trim() ||
      type.length > 120 ||
      !folder ||
      !routingPath(folder)
    )
      continue;
    const key = JSON.stringify([type, folder]);
    let group = groups.get(key);
    if (!group) {
      if (groups.size >= 512) {
        truncated = true;
        continue;
      }
      group = {
        type,
        folder,
        count: 0,
        examples: [],
        tags: [...tags].slice(0, 32),
      };
      groups.set(key, group);
    }
    group.count++;
    if (group.examples.length < 3) group.examples.push(path);
    group.tags = group.tags.filter((t) => tags.has(t));
  }
  progress(limit, total);
  if (limit < total || truncated) inv.state = "limited";
  return {
    candidates,
    groups: [...groups.values()],
    snapshot: collector.finish(inv),
    total,
    checked: limit,
    excluded: inv.excluded,
    unknown,
    truncated: truncated || limit < total,
    templates,
    templatePaths,
  };
}
export function validateDestinations(
  app: App,
  defs: import("./organizationProfile").OrganizationDefinitions,
): void {
  const d = defs.routing;
  if (!d) return;
  const facts = routeFacts(app);
  if (d.inbox && facts.kind(d.inbox) !== "folder") throw Error("destination");
  for (const r of d.rules) {
    if (
      facts.kind(r.destination.folder) !== "folder" ||
      (r.destination.templatePath &&
        facts.kind(r.destination.templatePath) !== "file")
    )
      throw Error("destination");
    for (const tag of r.tags) {
      const state = defs.tags.find((t) => t.tag === tag)?.state;
      if (
        state
          ? state !== "allowed"
          : !defs.profile.categories.some((c) => c.tags.includes(tag))
      )
        throw Error("destination");
    }
  }
}
export function proposedRouting(observations: Observation[]): Routing {
  const routing = emptyRouting(),
    types = new Map<string, string>();
  for (const obs of observations) {
    let typeId = types.get(obs.type);
    if (!typeId) {
      const base =
        obs.type
          .toLowerCase()
          .replace(/[^\p{L}\p{N}]+/gu, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 60) || "type";
      typeId = base;
      let suffix = 1;
      while (routing.types.some((t) => t.id === typeId))
        typeId = base + "-" + ++suffix;
      types.set(obs.type, typeId);
      routing.types.push({ id: typeId, label: obs.type });
    }
    routing.rules.push({
      id: "route-" + (routing.rules.length + 1),
      enabled: true,
      match: { typeId },
      destination: { folder: obs.folder },
      properties: { type: { kind: "literal", value: obs.type } },
      tags: [...obs.tags],
    });
  }
  return routing;
}
