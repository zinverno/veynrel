import { hasOnlyKeys, isRecord } from "../health/domain/validation";
import { taxonomyToken } from "./taxonomyProfile";
import type { OrganizationDefinitions } from "./organizationProfile";

export type Literal = string | boolean | number;
export interface RouteRule {
  id: string;
  enabled: boolean;
  match: { typeId: string; projectId?: string };
  destination: { folder: string; templatePath?: string };
  properties: Record<string, { kind: "literal"; value: Literal }>;
  tags: string[];
}
export interface Routing {
  version: 1;
  inbox: string | null;
  types: { id: string; label: string }[];
  rules: RouteRule[];
}
export const emptyRouting = (): Routing => ({
  version: 1,
  inbox: null,
  types: [],
  rules: [],
});
const bounded = (v: unknown, n: number): v is string =>
  typeof v === "string" &&
  !!v &&
  v === v.trim() &&
  v.length <= n &&
  !/[\p{Cc}]/u.test(v);
const id = (v: unknown): v is string =>
  bounded(v, 80) && /^[\p{L}\p{N}][\p{L}\p{N}_.-]*$/u.test(v);
export function routingPath(v: unknown): v is string {
  return (
    bounded(v, 512) &&
    !/[\\:*?"<>|]/u.test(v) &&
    v
      .split("/")
      .every(
        (p) =>
          !!p &&
          p === p.trim() &&
          !p.startsWith(".") &&
          !p.endsWith(".") &&
          p.toLowerCase() !== "node_modules" &&
          !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(p),
      )
  );
}
function requireField(test: unknown): asserts test {
  if (!test) throw Error("invalid");
}
function fields(
  v: unknown,
  required: string[],
  optional: string[] = [],
): asserts v is Record<string, unknown> {
  requireField(
    isRecord(v) &&
      hasOnlyKeys(v, [...required, ...optional]) &&
      required.every((k) => Object.prototype.hasOwnProperty.call(v, k)),
  );
}
export function validateRouting(v: unknown): asserts v is Routing {
  fields(v, ["version", "inbox", "types", "rules"]);
  requireField(
    v.version === 1 &&
      (v.inbox === null || routingPath(v.inbox)) &&
      Array.isArray(v.types) &&
      v.types.length <= 128 &&
      Array.isArray(v.rules) &&
      v.rules.length <= 512,
  );
  const types = new Set<string>(),
    rules = new Set<string>();
  for (const t of v.types) {
    fields(t, ["id", "label"]);
    requireField(id(t.id) && !types.has(t.id) && bounded(t.label, 120));
    types.add(t.id);
  }
  for (const r of v.rules) {
    fields(r, ["id", "enabled", "match", "destination", "properties", "tags"]);
    requireField(
      id(r.id) && !rules.has(r.id) && typeof r.enabled === "boolean",
    );
    rules.add(r.id);
    fields(r.match, ["typeId"], ["projectId"]);
    requireField(
      id(r.match.typeId) &&
        types.has(r.match.typeId) &&
        (r.match.projectId === undefined || bounded(r.match.projectId, 120)),
    );
    fields(r.destination, ["folder"], ["templatePath"]);
    requireField(
      routingPath(r.destination.folder) &&
        (r.destination.templatePath === undefined ||
          (routingPath(r.destination.templatePath) &&
            r.destination.templatePath.endsWith(".md"))),
    );
    requireField(
      isRecord(r.properties) &&
        Object.keys(r.properties).length <= 32 &&
        Array.isArray(r.tags) &&
        r.tags.length <= 64 &&
        r.tags.every(taxonomyToken) &&
        new Set(r.tags).size === r.tags.length,
    );
    for (const [k, p] of Object.entries(r.properties)) {
      requireField(
        id(k) &&
          ![
            "__proto__",
            "constructor",
            "prototype",
            "tags",
            "aliases",
            "veynrel-service",
          ].includes(k.toLowerCase()),
      );
      fields(p, ["kind", "value"]);
      requireField(
        p.kind === "literal" &&
          (bounded(p.value, 512) ||
            typeof p.value === "boolean" ||
            (typeof p.value === "number" && Number.isFinite(p.value))),
      );
    }
  }
}

export interface RouteInput {
  typeId: string;
  projectId?: string;
  title: string;
  /** Explicit choice for this calculation, never persisted. */
  chosenRuleId?: string;
  existingProperties?: Readonly<Record<string, Literal>>;
}
export interface RouteFacts {
  kind(path: string): "folder" | "file" | "missing" | "ambiguous" | "excluded";
}
export interface RouteResult {
  status: "resolved" | "unmatched" | "conflict" | "blocked" | "stale";
  revision: number;
  ruleIds: string[];
  reason: string;
  folder?: string;
  path?: string;
  templatePath?: string;
  properties?: Record<string, Literal>;
  tags?: string[];
  suggestedInbox?: string;
}
/** Only call with a verified active registry snapshot and current vault facts. No file IO. */
export function resolveRoute(
  definitions: OrganizationDefinitions | null,
  revision: number,
  expected: number,
  input: RouteInput,
  facts: RouteFacts,
): RouteResult {
  const result = (
    status: RouteResult["status"],
    reason: string,
    ruleIds: string[] = [],
  ): RouteResult => ({ status, reason, revision, ruleIds });
  if (revision !== expected) return result("stale", "revision");
  if (!definitions) return result("blocked", "authority");
  if (
    !routingPath(input.title) ||
    input.title.includes("/") ||
    input.title.length > 180 ||
    ["#", "^", "[", "]"].some((char) => input.title.includes(char))
  )
    return result("blocked", "unsafe-title");
  const routing = definitions.routing;
  if (!routing) return result("unmatched", "legacy");
  if (!routing.types.some((t) => t.id === input.typeId))
    return result("blocked", "unknown-type");
  const enabled = routing.rules.filter((r) => r.enabled);
  const matches = enabled.filter(
    (r) =>
      r.match.typeId === input.typeId &&
      (!r.match.projectId || r.match.projectId === input.projectId),
  );
  const exact = matches.filter((r) => !!r.match.projectId);
  const chosen = input.chosenRuleId
    ? enabled.filter((r) => r.id === input.chosenRuleId)
    : exact.length
      ? exact
      : matches;
  if (!chosen.length) {
    if (input.chosenRuleId) return result("blocked", "unknown-choice");
    if (routing.inbox && facts.kind(routing.inbox) !== "folder")
      return result("blocked", "inbox-unavailable");
    return {
      ...result("unmatched", "no-match"),
      ...(routing.inbox ? { suggestedInbox: routing.inbox } : {}),
    };
  }
  const ids = chosen.map((r) => r.id).sort(),
    first = chosen[0];
  const signature = (r: RouteRule) =>
    JSON.stringify([
      r.destination.folder,
      r.destination.templatePath ?? null,
      Object.keys(r.properties)
        .sort()
        .map((k) => [k, r.properties[k].value]),
      [...r.tags].sort(),
    ]);
  if (chosen.some((r) => signature(r) !== signature(first)))
    return result("conflict", "different-effects", ids);
  const { folder, templatePath } = first.destination;
  if (facts.kind(folder) !== "folder")
    return result("blocked", "folder-unavailable", ids);
  if (templatePath && facts.kind(templatePath) !== "file")
    return result("blocked", "template-unavailable", ids);
  if (
    first.tags.some((tag) => {
      const state = definitions.tags.find((t) => t.tag === tag)?.state;
      return state
        ? state !== "allowed"
        : !definitions.profile.categories.some((c) => c.tags.includes(tag));
    })
  )
    return result("blocked", "tag-not-allowed", ids);
  const path =
    folder +
    "/" +
    input.title +
    (input.title.toLowerCase().endsWith(".md") ? "" : ".md");
  if (!routingPath(path) || facts.kind(path) !== "missing")
    return result("blocked", "collision", ids);
  const properties = Object.fromEntries(
    Object.entries(first.properties).map(([k, p]) => [k, p.value]),
  );
  if (
    Object.keys(properties).some(
      (k) =>
        input.existingProperties &&
        Object.prototype.hasOwnProperty.call(input.existingProperties, k) &&
        input.existingProperties[k] !== properties[k],
    )
  )
    return result("blocked", "property-conflict", ids);
  return {
    ...result(
      "resolved",
      input.chosenRuleId ? "explicit" : exact.length ? "type-project" : "type",
      ids,
    ),
    folder,
    path,
    properties,
    tags: [...first.tags],
    ...(templatePath ? { templatePath } : {}),
  };
}
