import { dateLocale, t } from "../../i18n";
import type { Finding, FindingState, HealthDimension } from "../domain/finding";
import { compareStrings } from "../domain/validation";
import { findingPresentation } from "./findingPresentation";
import { findingEvidencePresentation } from "./findingEvidencePresentation";
import { findingPair } from "../services/recommendationService";

export const FINDING_STATES: readonly FindingState[] = ["open", "snoozed", "dismissed", "resolved"];
export const FINDING_DIMENSIONS = ["all", "structure", "connections", "recall", "knowledge"] as const;
export interface FindingsFilter { state: FindingState; dimension: HealthDimension | "all"; query?: string; category?: "all" | "links" | "duplicates" | "organization" | "other"; offset?: number }
export type FindingsRoute = { page: "findings"; selectedFindingId?: string } & FindingsFilter;
export type SemanticNeighborhoodRoute = { page: "semantic-neighborhood"; returnTo?: "discover" | "semantic-map" | "connection-opportunities" };
export type VeynrelHealthRoute = { page: "semantic-scenario"; entry: import("../workbench/semanticEntry").SemanticEntry } | { page: "home" } | { page: "semantic" } | { page: "process" } | { page: "history" } | { page: "health" } | { page: "topology" } | SemanticNeighborhoodRoute | { page: "semantic-map" } | { page: "connection-opportunities" } | FindingsRoute | { page: "discover" } | { page: "recall" } | { page: "connect" } | { page: "material-inbox" } | { page: "classify" } | { page: "vault-rules" } | { page: "instructions" } | { page: "portrait" } | { page: "tools" } | { page: "settings" };

export function findingsRoute(options: Partial<Omit<FindingsRoute, "page">> = {}): FindingsRoute {
  return { page: "findings", state: "open", dimension: "all", ...options };
}

export const SNOOZE_DAYS = [1, 7, 30] as const;
export type SnoozeDays = typeof SNOOZE_DAYS[number];
/** Fixed elapsed days, computed at the click. Expiry is observed only by reconciliation, never by a UI timer. */
export function snoozeDeadline(days: SnoozeDays, clock: () => number = Date.now): number {
  return clock() + days * 24 * 60 * 60 * 1000;
}

export interface FindingsInboxInput {
  findings: readonly Finding[];
  route: FindingsRoute;
  mutatingFindingId?: string;
  busy?: boolean;
}

export const findingCategory = (f: Finding): NonNullable<FindingsFilter["category"]> => f.type.includes("duplicate") ? "duplicates"
    : f.type.includes("link") || f.type === "orphan-note" || f.type === "isolated-graph-component" ? "links"
    : f.dimension === "structure" ? "organization" : "other";

/** Derived copies only. Counts are scoped to the dimension, before applying the state filter. */
export function findingsInboxViewModel({ findings, route, mutatingFindingId, busy = false }: FindingsInboxInput) {
  const inDimension = findings.filter((finding) => route.dimension === "all" || finding.dimension === route.dimension);
  const counts: Record<FindingState, number> = { open: 0, snoozed: 0, dismissed: 0, resolved: 0 };
  for (const finding of inDimension) counts[finding.state]++;
  const impact = { attention: 0, review: 1, info: 2 };

  const query = (route.query ?? "").trim().toLocaleLowerCase();
  const visible = inDimension.filter((finding) => finding.state === route.state &&
    (!route.category || route.category === "all" || findingCategory(finding) === route.category) &&
    (!query || [findingPresentation(finding).title, ...finding.notePaths, ...findingEvidencePresentation(finding).facts].join(" ").toLocaleLowerCase().includes(query)))
    .sort((a, b) => impact[a.impact] - impact[b.impact] || b.lastSeenAt - a.lastSeenAt || compareStrings(a.id, b.id));
  const offset = Math.min(Math.max(0, route.offset ?? 0), Math.max(0, Math.floor((visible.length - 1) / 60) * 60));
  const rows = visible.slice(offset, offset + 60).map((finding) => {
    const { affectedCount } = findingEvidencePresentation(finding);
    return { id: finding.id, type: finding.type, paths: finding.notePaths.slice(0, 3), sourceKey: JSON.stringify(finding.notePaths), facts: findingEvidencePresentation(finding).facts, pair: findingPair(finding), repairSource: finding.type === "broken-link" ? finding.notePaths[0] : undefined, ...findingPresentation(finding), dimension: t(`@health.${finding.dimension}`), impact: t(`@dashboard.${finding.impact}`),
      noteSummary: affectedCount === 1 && finding.notePaths.length === 1 ? finding.notePaths[0] : t("@findings.notes", { n: affectedCount }),
      selected: finding.id === route.selectedFindingId };
  });
  const selected = visible.find((finding) => finding.id === route.selectedFindingId);
  const evidence = selected ? findingEvidencePresentation(selected) : undefined;
  return {
    groupCounts: Object.fromEntries([...new Set(visible.map(f => f.type))].map(type => [type, visible.filter(f => f.type === type).length])),
    rows, counts, total: visible.length, offset, query: route.query ?? "", category: route.category ?? "all",
    stateFilters: FINDING_STATES.map((value) => ({ value, label: t(`@findings.state.${value}`), count: counts[value], selected: route.state === value })),
    dimensionFilters: FINDING_DIMENSIONS.map((value) => ({ value, label: t(value === "all" ? "@findings.all" : `@health.${value}`), selected: route.dimension === value })),
    selected: selected && evidence ? {
      id: selected.id, ...findingPresentation(selected), dimension: t(`@health.${selected.dimension}`), state: t(`@findings.state.${selected.state}`),
      source: selected.source === "local" ? t("@findings.local-check")
        : selected.source === "semantic" ? t("@health.semantic") : selected.source === "deep-ai" ? t("@health.deep") : undefined,
      notes: [...selected.notePaths], affectedSummary: t("@findings.affected-count", { n: evidence.affectedCount }),
      representativeSummary: evidence.representativeSummary, facts: evidence.facts,
      pair: findingPair(selected),
      repairSource: selected.type === "broken-link" ? selected.notePaths[0] : undefined,
      origin: t(selected.source === "local" ? "@actions.local" : "@actions.hypothesis"),
      recorded: t("@actions.recorded", { date: new Intl.DateTimeFormat(dateLocale(), { dateStyle: "medium", timeStyle: "short" }).format(selected.lastSeenAt) }),
      snoozedUntil: selected.state === "snoozed" && selected.snoozedUntil !== undefined
        ? t("@findings.snoozed-until", { date: new Intl.DateTimeFormat(dateLocale(), { dateStyle: "medium", timeStyle: "short" }).format(selected.snoozedUntil) }) : undefined,
      canDismiss: selected.state === "open", canSnooze: selected.state === "open",
      canReopen: selected.state === "dismissed" || selected.state === "snoozed",
      resolved: selected.state === "resolved", disabled: busy || mutatingFindingId !== undefined,
    } : undefined,
    selectionLeftFilter: route.selectedFindingId !== undefined && !selected,
    selectionResolved: route.state === "open" && route.selectedFindingId !== undefined &&
      findings.some((finding) => finding.id === route.selectedFindingId && finding.state === "resolved"),
    empty: { title: t(`@findings.empty.${route.state}`), description: t("@findings.empty-description") },
  };
}

export type FindingsInboxViewModel = ReturnType<typeof findingsInboxViewModel>;
