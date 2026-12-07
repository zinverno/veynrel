import { privateRequest, PrivateTransportUnavailable } from "../privateRequest";
import { postToRouterAi } from "../routerAiTransport";
import { ROUTERAI_BASE_URL } from "../constants";
import { parseUniqueJson } from "../utils/parseUniqueJson";
import type { RequestUrlParam } from "obsidian";
import { rerankCandidateLimit, rerankModel, RERANK_LIMITS, ROUTERAI_RERANK_MODEL } from "./types";
import type { RerankProvider, RerankScore, RerankSettings } from "./types";

export type RerankErrorCode = "configuration" | "auth" | "credits" | "rate-limit" |
  "server" | "request" | "network" | "timeout" | "cancelled" | "invalid-response";

/** Only fixed codes cross the boundary. Never retain provider bodies or causes. */
export class RerankError extends Error {
  constructor(readonly code: RerankErrorCode) {
    super(`Rerank: ${code}`);
    this.name = "RerankError";
  }
}

export type RerankTransport = (request: RequestUrlParam, signal?: AbortSignal) => Promise<{ status: number; text: string }>;

function rerankKey(settings: RerankSettings): string {
  return (settings.provider === "routerai" ? settings.routerAiApiKey ?? "" : settings.apiKey).trim();
}

export function rerankConfigured(settings: RerankSettings): boolean {
  const model = rerankModel(settings);
  return (settings.provider === "openrouter" || settings.provider === "routerai") &&
    /^[A-Za-z0-9._-]+\/[A-Za-z0-9._:/-]+$/.test(model) &&
    model.length <= RERANK_LIMITS.modelLength && /^[\x21-\x7e]+$/.test(rerankKey(settings));
}

export function rerankBody(model: string, query: string, documents: readonly string[],
  provider: RerankSettings["provider"] = "openrouter"): string {
  return JSON.stringify({ model: model.trim(), query, documents, top_n: documents.length,
    provider: provider === "routerai" ? { only: ["cohere"], order: ["cohere"], allow_fallbacks: false }
      : { allow_fallbacks: false } });
}

export function payloadFits(model: string, query: string, documents: readonly string[],
  provider?: RerankSettings["provider"]): boolean {
  return new TextEncoder().encode(rerankBody(model, query, documents, provider)).byteLength <= RERANK_LIMITS.payloadBytes;
}

export function validateRerankResponse(payload: unknown, count: number): RerankScore[] {
  const invalid = () => new RerankError("invalid-response");
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw invalid();
  const { results, model } = payload as { results?: unknown; model?: unknown };
  if (typeof model !== "string" || !model.trim() || !Array.isArray(results) || results.length !== count) throw invalid();
  const seen = new Set<number>();
  return results.map((item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw invalid();
    const { index, relevance_score: score } = item as { index?: unknown; relevance_score?: unknown };
    if (typeof index !== "number" || !Number.isSafeInteger(index) || index < 0 || index >= count || seen.has(index) ||
      typeof score !== "number" || !Number.isFinite(score)) throw invalid();
    seen.add(index);
    return { index, relevanceScore: score };
  });
}

class ApiRerankProvider implements RerankProvider {
  private readonly settings: RerankSettings;
  constructor(settings: RerankSettings, private readonly provider: RerankSettings["provider"],
    private readonly transport: RerankTransport) {
    this.settings = { ...settings };
  }

  async rank(query: string, documents: readonly string[], signal: AbortSignal): Promise<RerankScore[]> {
    if (this.settings.provider !== this.provider || !rerankConfigured(this.settings)) throw new RerankError("configuration");
    const model = rerankModel(this.settings);
    if (!query.trim() || query.includes("\0") || Array.from(query).length > RERANK_LIMITS.queryCodePoints ||
      documents.length < 2 || documents.length > rerankCandidateLimit(this.settings) ||
      documents.some(text => !text.trim() || Array.from(text).length > RERANK_LIMITS.fragmentCodePoints) ||
      !payloadFits(model, query, documents, this.provider)) throw new RerankError("request");
    if (signal.aborted) throw new RerankError("cancelled");
    const controller = new AbortController();
    let timer: number | undefined;
    let cancel = () => {};
    const stopped = new Promise<never>((_resolve, reject) => {
      cancel = () => reject(new RerankError("cancelled"));
      signal.addEventListener("abort", cancel, { once: true });
      timer = window.setTimeout(() => reject(new RerankError("timeout")), RERANK_LIMITS.timeoutMs);
    });
    try {
      // The provider may already have processed a request when the caller stops waiting.
      // The race retains handlers for late replies; no retries or metadata are added.
      const pending = Promise.resolve().then(() => {
        if (signal.aborted) throw new RerankError("cancelled");
        const url = this.provider === "routerai" ? ROUTERAI_BASE_URL + "/rerank" : "https://openrouter.ai/api/v1/rerank";
        return this.transport({ url, method: "POST",
          contentType: "application/json", headers: { Authorization: `Bearer ${rerankKey(this.settings)}` },
          body: rerankBody(model, query, documents, this.provider), throw: false }, controller.signal);
      });
      const response = await Promise.race([pending, stopped]);
      if (!response || !Number.isInteger(response.status) || response.status <= 0) throw new RerankError("network");
      const status = response.status;
      if (status < 200 || status >= 300) throw new RerankError(
        status === 401 || status === 403 ? "auth" : status === 402 ? "credits" :
          status === 429 ? "rate-limit" : status >= 500 ? "server" : "request");
      let payload: unknown;
      try { payload = this.provider === "routerai" ? parseUniqueJson(response.text) : JSON.parse(response.text); }
      catch { throw new RerankError("invalid-response"); }
      const scores = validateRerankResponse(payload, documents.length);
      if (this.provider === "routerai") {
        const served = (payload as { model: string }).model;
        if ((served !== ROUTERAI_RERANK_MODEL && served !== "rerank-v5.0-fast") ||
            scores.some(score => score.relevanceScore < 0 || score.relevanceScore > 1)) {
          throw new RerankError("invalid-response");
        }
      }
      return scores;
    } catch (error) {
      if (error instanceof PrivateTransportUnavailable) throw error;
      throw error instanceof RerankError ? error : new RerankError("network");
    } finally {
      controller.abort();
      window.clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
    }
  }
}

export class OpenRouterRerankProvider extends ApiRerankProvider {
  constructor(settings: RerankSettings, transport: RerankTransport = privateRequest) {
    super(settings, "openrouter", transport);
  }
}

const routerAiRerankPost: RerankTransport = async (request, signal) => {
  if (typeof request.body !== "string") throw new RerankError("request");
  const response = await postToRouterAi(request.url, request.body,
    { ...request.headers, "Content-Type": "application/json" }, signal);
  if (!response.ok || !response.body) {
    void response.body?.cancel().catch(() => undefined);
    return { status: response.status, text: "" };
  }
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let bytes = 0, text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return { status: response.status, text: text + decoder.decode() };
      bytes += value.byteLength;
      if (bytes > 32 * 1024) {
        void reader.cancel().catch(() => undefined);
        throw new RerankError("invalid-response");
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
};

export function createRerankProvider(settings: RerankSettings): RerankProvider {
  return settings.provider === "routerai" ? new ApiRerankProvider(settings, "routerai", routerAiRerankPost)
    : new OpenRouterRerankProvider(settings);
}

/** An explicit paid API probe, independent of vault sources and enabled state. */
export async function testRerankConnection(settings: RerankSettings, signal: AbortSignal,
  provider: RerankProvider = createRerankProvider(settings)): Promise<void> {
  await provider.rank("Which fruit is yellow?",
    ["A banana is yellow.", "A bicycle has two wheels."], signal);
}
