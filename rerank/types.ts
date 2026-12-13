import type { SemanticChunkMatch, SemanticDocumentResult } from "../semantic/types";

export interface RerankSettings {
  enabled: boolean;
  triggerMode: "manual" | "automatic";
  provider: "openrouter" | "routerai";
  model: string;
  apiKey: string;
  routerAiApiKey?: string;
}

export const ROUTERAI_RERANK_MODEL = "cohere/rerank-5-fast";

export const DEFAULT_RERANK_SETTINGS: RerankSettings = {
  enabled: false, triggerMode: "manual", provider: "openrouter", model: "voyageai/rerank-3-lite", apiKey: "",
};

export function mergeRerankSettings(stored?: Partial<RerankSettings> | null): RerankSettings {
  return {
    enabled: stored?.enabled === true,
    triggerMode: stored?.triggerMode === "manual" || stored?.triggerMode === "automatic"
      ? stored.triggerMode : stored?.enabled === true ? "automatic" : "manual",
    provider: stored?.provider === "routerai" ? "routerai" : "openrouter",
    // Enabled legacy installations without a model previously used Cohere.
    model: typeof stored?.model === "string" ? stored.model
      : stored?.enabled === true ? "cohere/rerank-v3.5" : DEFAULT_RERANK_SETTINGS.model,
    apiKey: typeof stored?.apiKey === "string" ? stored.apiKey : "",
    ...(typeof stored?.routerAiApiKey === "string" ? { routerAiApiKey: stored.routerAiApiKey } : {}),
  };
}

export const RERANK_LIMITS = {
  candidates: 30, results: 10, queryCodePoints: 2000, fragmentCodePoints: 4000,
  payloadBytes: 128 * 1024, timeoutMs: 15_000, modelLength: 200,
} as const;

export function rerankCandidateLimit(settings: RerankSettings): number {
  return settings.provider === "routerai" ? RERANK_LIMITS.results : RERANK_LIMITS.candidates;
}

export function rerankModel(settings: RerankSettings): string {
  return settings.provider === "routerai" ? ROUTERAI_RERANK_MODEL : settings.model.trim();
}

export interface RerankScore { index: number; relevanceScore: number }
export interface RerankProvider {
  rank(query: string, documents: readonly string[], signal: AbortSignal): Promise<RerankScore[]>;
}

export interface RefinedDocumentResult extends SemanticDocumentResult {
  rerankScore?: number;
  rerankMatch?: SemanticChunkMatch;
}

export interface RefinedSearchUpdate {
  results: RefinedDocumentResult[];
  stage: "semantic" | "refining" | "reranked" | "skipped" | "fallback";
  reason?: "disabled" | "configuration" | "insufficient" | "obsolete";
  /** Coverage of the candidate pool, before the local display limit. */
  evaluated?: number;
  candidates?: number;
  /** An in-memory capability; neither credentials nor the candidate pool enter the UI. */
  session?: ManualRerankSession;
}

export interface ManualRerankSession {
  id: number;
  configured: boolean;
  provider?: RerankSettings["provider"];
  local?: { endpoint: string; preview(): Promise<string> };
  refine(): Promise<RefinedSearchUpdate>;
}

export interface PreparedRerankCandidate {
  document: SemanticDocumentResult;
  chunkId: string;
  match: SemanticChunkMatch;
  text: string;
  originalOrder: number;
}
