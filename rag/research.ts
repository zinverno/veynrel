import { ROUTERAI_BASE_URL } from "../constants";
import type { LanguageModelSettingsSnapshot } from "../deep/product/languageModelSettingsPort";
import { t } from "../i18n";
import { postToRouterAi, routerAiMetadata } from "../routerAiTransport";
import type { SemanticConfirmation } from "../semantic/semanticConfirmModal";
import { RagScopeError } from "./errors";
import type { RagContext, RagGenerationRequest } from "./types";

const timerHost = typeof window === "undefined" ? { setTimeout, clearTimeout } : window;

export const RESEARCH_MODEL = "subquadratic/subq-savant-1.5";
const endpoint = "/models/subquadratic/subq-savant-1.5/endpoints";
const output = 16384;
const encoder = new TextEncoder();
const abort = () => new DOMException("Cancelled", "AbortError");

function record(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw new RagScopeError("price");
  return v as Record<string, unknown>;
}
function cost(value: unknown, zero = false) {
  if (typeof value !== "string" && typeof value !== "number")
    throw new RagScopeError("price");
  if (!/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/iu.test(String(value))) throw new RagScopeError("price");
  const x = Number(value);
  if (!Number.isFinite(x) || x < 0 || (!zero && x === 0)) throw new RagScopeError("price");
  return x;
}

export function estimateResearch(raw: unknown, bytes: number) {
  const root = record(raw);
  const data = record(root.data);
  if (root.error || !Number.isSafeInteger(bytes) || bytes <= 0) throw new RagScopeError("price");
  if (data.id !== RESEARCH_MODEL || !Array.isArray(data.endpoints))
    throw new RagScopeError("price");
  const candidates = data.endpoints
    .map(record)
    .filter(
      (e) =>
        e.tag === "subquadratic" &&
        e.provider_name === "Subquadratic" &&
        e.status === 0,
    );
  if (candidates.length !== 1) throw new RagScopeError("price");
  const e = candidates[0];
  const price = record(e.pricing),
    units = record(e.pricing_units);
  if (
    [root, data, e, price].some(x => "currency" in x && x.currency !== "RUB") ||
    ("input_cache_read" in price && units.input_cache_read !== "token") ||
    units.prompt !== "token" ||
    units.completion !== "token" ||
    !Array.isArray(e.variable_pricings) ||
    e.variable_pricings.length ||
    !Array.isArray(e.supported_parameters) ||
    !["reasoning_effort", "max_tokens"].every((p) =>
      (e.supported_parameters as unknown[]).includes(p),
    ) ||
    Object.entries(price).some(
      ([k, v]) =>
        !["prompt", "completion", "image_token", "input_cache_read", "currency"].includes(
          k,
        ) && cost(v, true) !== 0,
    )
  )
    throw new RagScopeError("price");
  const window = Number(e.context_length),
    limit = Number(e.max_completion_tokens);
  if (
    !Number.isSafeInteger(window) ||
    !Number.isSafeInteger(limit) ||
    limit < output ||
    window <= output ||
    window > 4194304
  )
    throw new RagScopeError("price");
  const maxPrompt =
    e.max_prompt_tokens == null
      ? window - output
      : Math.min(Number(e.max_prompt_tokens), window - output);
  const approx = Math.ceil(bytes / 2) + 256;
  if (!Number.isSafeInteger(maxPrompt) || maxPrompt <= 0)
    throw new RagScopeError("price");
  // Reserve one token per UTF-8 byte plus framing. The UI estimate is not an admission bound.
  if (bytes + 256 > maxPrompt) throw new RagScopeError("size");
  const input = cost(price.prompt),
    completion = cost(price.completion);
  const cache = "input_cache_read" in price ? cost(price.input_cache_read, true) : null;
  const total = (n: number) =>
    Math.ceil(100 * (n * Math.max(input, cache ?? 0) + output * completion)) / 100;
  if (!Number.isFinite(total(maxPrompt))) throw new RagScopeError("price");
  return {
    approx,
    cache,
    window,
    limit,
    promptLimit: e.max_prompt_tokens ?? null,
    input,
    completion,
    maxPrompt,
    estimate: total(approx),
    windowEstimate: total(maxPrompt),
  };
}

type Confirm = (copy: SemanticConfirmation) => Promise<boolean>;
export function researchProfile(s: LanguageModelSettingsSnapshot) {
  return (
    s.provider === "routerai" &&
    s.baseUrl === ROUTERAI_BASE_URL &&
    !!s.apiKey.trim() &&
    !/\s/u.test(s.apiKey)
  );
}

/** Per-controller lock. The public catalogue never receives a vault path, question or key. */
export class ResearchDispatcher {
  private busy = false;
  async run(
    settings: LanguageModelSettingsSnapshot,
    context: RagContext,
    request: RagGenerationRequest,
    confirm: Confirm,
  ) {
    if (this.busy) throw new RagScopeError("busy");
    if (!researchProfile(settings)) throw new RagScopeError("settings");
    if (
      context.trace?.route !== "research" ||
      !context.sources.length ||
      !context.assertCurrent ||
      !request.beforeDispatch
    )
      throw new RagScopeError("changed");
    this.busy = true;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    const check = () => {
      if (request.signal?.aborted || controller.signal.aborted) throw abort();
      request.beforeDispatch?.();
      context.assertCurrent?.();
    };
    request.signal?.addEventListener("abort", cancel, { once: true });
    let sent = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      check();
      const body = JSON.stringify({
        model: RESEARCH_MODEL,
        provider: { only: ["subquadratic"], allow_fallbacks: false },
        max_tokens: output,
        reasoning_effort: "low",
        stream: false,
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: request.user },
        ],
      });
      const bytes = encoder.encode(body).byteLength;
      const quote = async () => {
        timer = timerHost.setTimeout(cancel, 15000);
        const response = await routerAiMetadata(
          endpoint,
          "",
          controller.signal,
        );
        if (!response.ok) throw new RagScopeError("price");
        const result = estimateResearch(await response.json(), bytes);
        timerHost.clearTimeout(timer);
        return result;
      };
      const offer = await quote();
      check();
      const consent = await confirm({
        title: t("@ask.approve"),
        paragraphs: [
          t("@ask.transfer", {
            model: RESEARCH_MODEL,
            n: context.sources.length,
            bytes,
          }),
          t("@ask.estimate", {
            price: offer.estimate.toFixed(2),
            n: offer.approx,
            out: output,
            max: offer.windowEstimate.toFixed(2),
          }),
          t("@ask.warning"),
        ],
        danger: true,
        confirmText: t("@ask.once"),
      });
      if (!consent) throw abort();
      check();
      if (JSON.stringify(offer) !== JSON.stringify(await quote()))
        throw new RagScopeError("price");
      check();
      await context.revalidate?.();
      await request.revalidateInstruction?.();
      check();
      timer = timerHost.setTimeout(cancel, 240000);
      const response = await postToRouterAi(
        ROUTERAI_BASE_URL + "/chat/completions",
        body,
        {
          "Content-Type": "application/json",
          Authorization: "Bearer " + settings.apiKey,
        },
        controller.signal,
        () => {
          check();
          sent = true;
        },
      );
      if (!response.ok) throw new RagScopeError("uncertain");
      const data = record(await response.json());
      const choice = record(
        Array.isArray(data.choices) && data.choices.length === 1
          ? data.choices[0]
          : null,
      );
      const message = record(choice.message);
      if (
        controller.signal.aborted || data.error != null || choice.error != null ||
        typeof data.id !== "string" ||
        !data.id.trim() ||
        data.provider !== "Subquadratic" ||
        data.model !== RESEARCH_MODEL ||
        choice.finish_reason !== "stop" ||
        message.role !== "assistant" ||
        typeof message.content !== "string" ||
        !message.content.trim()
      )
        throw new RagScopeError("uncertain");
      request.onToken(message.content);
    } catch (error) {
      if (sent) throw new RagScopeError("uncertain");
      if (
        request.signal?.aborted ||
        (error instanceof Error &&
          error.name === "AbortError" &&
          !controller.signal.aborted)
      )
        throw abort();
      if (error instanceof RagScopeError) throw error;
      throw new RagScopeError("price");
    } finally {
      if (timer) timerHost.clearTimeout(timer);
      request.signal?.removeEventListener("abort", cancel);
      this.busy = false;
    }
  }
}
