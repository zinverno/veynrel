import { privateRequest, PrivateTransportUnavailable } from "./privateRequest";
import { isRouterAiGenerationId, type CallOptions } from "./apiOptions";
export type { CallOptions } from "./apiOptions";
import { postToRouterAi, RouterAiTransportError } from "./routerAiTransport";
import { routerAiClassificationFields, usesRouterAiClassificationProfile } from "./classification/routerAiProfile";
import { t as tr } from "./i18n";
import { requestUrl } from "obsidian";
import type { RequestUrlParam, RequestUrlResponse } from "obsidian";
import type { AIHubSettings } from "./settings";
import type { LanguageModelSettingsSnapshot } from "./deep/product/languageModelSettingsPort";
import { PROVIDER_PROFILES } from "./constants";
import {
  API_TIMEOUT_MS,
  STREAM_TIMEOUT_MS,
  REPETITION_WINDOW,
  REPETITION_THRESHOLD,
} from "./constants";

import { validateLanguageModelSettings as validateSettings } from "./deep/product/validateLanguageModelSettings";
export { validateSettings };

// ─────────────────────────────────────────────
//  Построение заголовков запроса по провайдеру
// ─────────────────────────────────────────────
function buildHeaders(settings: LanguageModelSettingsSnapshot): Record<string, string> {
  const provider = settings.provider ?? "openrouter";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (provider === "ollama" && !settings.apiKey.trim()) {
    headers["Authorization"] = "Bearer ollama";
  } else if (settings.apiKey.trim()) {
    headers["Authorization"] = `Bearer ${settings.apiKey}`;
  }

  // OpenRouter требует дополнительные заголовки
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = "https://obsidian.md";
    headers["X-Title"] = "Obsidian AI Hub";
  }

  return headers;
}

// ─────────────────────────────────────────────
//  Построение тела запроса по провайдеру
// ─────────────────────────────────────────────
export function buildChatBody(
  settings: LanguageModelSettingsSnapshot,
  system: string,
  user: string,
  opts: CallOptions,
  stream = false,
): Record<string, unknown> {
  const profile = PROVIDER_PROFILES[settings.provider ?? "openrouter"];

  const body: Record<string, unknown> = {
    model: settings.model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    temperature: opts.temperature ?? settings.temperature,
    max_tokens: opts.maxTokens ?? 2000,
  };

  if (!stream && opts.routerAiClassification === "v1" && usesRouterAiClassificationProfile(settings)) {
    return { ...body, ...routerAiClassificationFields };
  }

  if (stream) body["stream"] = true;

  // repetition_penalty — только для OpenRouter
  if (profile.supportsRepetitionPenalty) {
    body["repetition_penalty"] = opts.repetitionPenalty ?? 1.15;
  }

  // frequency_penalty поддерживают все кроме базового Ollama
  if (settings.provider !== "ollama") {
    body["frequency_penalty"] = opts.frequencyPenalty ?? 0.1;
  }

  if ((settings.provider ?? "openrouter") === "openrouter" && opts.reasoning) {
    body["reasoning"] = { ...opts.reasoning };
  }

  return body;
}

// ─────────────────────────────────────────────
//  Детектор петель повторений
//  Ищет одинаковые блоки размером >= minChunk в конце буфера
// ─────────────────────────────────────────────
export function detectRepetitionLoop(
  buffer: string,
  window = REPETITION_WINDOW,
  threshold = REPETITION_THRESHOLD,
): boolean {
  if (buffer.length < window * 2) return false;

  const tail = buffer.slice(-window * threshold);

  // Проверяем повторение блоков разной длины (от 20 до window/2 символов)
  for (let chunkLen = 20; chunkLen <= Math.floor(window / 2); chunkLen += 10) {
    const probe = tail.slice(-chunkLen);
    if (probe.trim().length < 10) continue; // игнорируем пробелы/переносы

    let count = 0;
    let pos = tail.length - chunkLen;
    while (pos >= chunkLen) {
      if (tail.slice(pos - chunkLen, pos) === probe) {
        count++;
        pos -= chunkLen;
        if (count >= threshold - 1) return true;
      } else {
        break;
      }
    }
  }
  return false;
}

// ─────────────────────────────────────────────
//  Типы ответа API
// ─────────────────────────────────────────────
interface OpenRouterChoice {
  message?: { content?: string | null };
  delta?: { content?: string | null };
  finish_reason?: string | null;
  refused?: boolean;
  toolCalls?: boolean;
  error?: boolean;
}

interface OpenRouterResponse {
  id?: string;
  choices?: OpenRouterChoice[];
  error?: { code?: number };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiRequestError("invalidEnvelope", tr("API вернул некорректный JSON."));
  }
}

function parseOpenRouterResponse(text: string): OpenRouterResponse {
  const payload = parseJson(text);
  if (!isObject(payload)) {
    throw new ApiRequestError("invalidEnvelope", tr("API вернул ответ неверного формата."));
  }

  let error: OpenRouterResponse["error"];
  if (payload.error !== undefined) {
    if (!isObject(payload.error)) {
      throw new ApiRequestError("invalidEnvelope", tr("API вернул ответ неверного формата."));
    }
    error = {
      code:
        typeof payload.error.code === "number" && Number.isFinite(payload.error.code)
          ? payload.error.code
          : undefined,
    };
  }

  let choices: OpenRouterChoice[] | undefined;
  if (payload.choices !== undefined) {
    if (!Array.isArray(payload.choices)) {
      throw new ApiRequestError("invalidEnvelope", tr("API вернул ответ неверного формата."));
    }
    choices = payload.choices.map((rawChoice) => {
      if (!isObject(rawChoice)) {
        throw new ApiRequestError("invalidEnvelope", tr("API вернул ответ неверного формата."));
      }
      const choice: OpenRouterChoice = {};
      if (rawChoice.finish_reason !== undefined) {
        if (typeof rawChoice.finish_reason !== "string" && rawChoice.finish_reason !== null) {
          throw new ApiRequestError("invalidEnvelope", tr("API вернул ответ неверного формата."));
        }
        choice.finish_reason = rawChoice.finish_reason;
      }
      if (rawChoice.error !== undefined) {
        if (!isObject(rawChoice.error)) throw new ApiRequestError("invalidEnvelope", tr("API вернул ответ неверного формата."));
        choice.error = true;
      }
      for (const key of ["message", "delta"] as const) {
        const message = rawChoice[key];
        if (message === undefined) continue;
        if (!isObject(message)) {
          throw new ApiRequestError("invalidEnvelope", tr("API вернул ответ неверного формата."));
        }
        if (message.content !== undefined && message.content !== null && typeof message.content !== "string") {
          throw new ApiRequestError("invalidEnvelope", tr("API вернул ответ неверного формата."));
        }
        choice[key] = { content: message.content };
        if (message.refusal !== undefined && message.refusal !== null && typeof message.refusal !== "string") {
          throw new ApiRequestError("invalidEnvelope", tr("API вернул ответ неверного формата."));
        }
        if (typeof message.refusal === "string" && message.refusal.trim()) choice.refused = true;
        if (message.tool_calls !== undefined && message.tool_calls !== null && !Array.isArray(message.tool_calls)) {
          throw new ApiRequestError("invalidEnvelope", tr("API вернул ответ неверного формата."));
        }
        if ((Array.isArray(message.tool_calls) && message.tool_calls.length > 0) || message.function_call != null) choice.toolCalls = true;
      }
      return choice;
    });
  }
  return { choices, error, id: isRouterAiGenerationId(payload.id) ? payload.id : undefined };
}

/** Completion status is authoritative even when content looks like valid JSON. */
function checkCompletion(choice: OpenRouterChoice, requireFinishReason = false, markdownPreview = false): void {
  if (choice.error || choice.finish_reason === "error") throw new ApiRequestError("provider", tr("API вернул ошибку."));
  if (choice.refused || choice.finish_reason === "content_filter") throw new ApiRequestError("refused", tr("@relationship.error.refused"));
  if (choice.toolCalls) throw new ApiRequestError("unexpectedCompletion", tr("@relationship.error.unexpectedCompletion"));
  if (choice.finish_reason === "length") {
    if (markdownPreview) return;
    throw new ApiRequestError("outputLimit", tr("@relationship.error.outputLimit"));
  }
  if ((choice.finish_reason != null && choice.finish_reason !== "stop") || (requireFinishReason && choice.finish_reason !== "stop")) {
    throw new ApiRequestError("unexpectedCompletion", tr("@relationship.error.unexpectedCompletion"));
  }
}

function namedError(name: "AbortError" | "TimeoutError", message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

/** Sensitive requests support cancellation. Public discovery through requestUrl may settle after the caller times out. */
async function requestBuffered(
  request: RequestUrlParam,
  timeoutMs: number,
  signal?: AbortSignal,
  onDispatch?: () => void,
  officialRouterAi = false,
): Promise<Pick<RequestUrlResponse, "status" | "text" | "headers">> {
  const controller = new AbortController();
  let timeoutId: number | undefined;
  let onAbort: (() => void) | undefined;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeoutId = window.setTimeout(() => {
      reject(namedError("TimeoutError", tr("Время ожидания API истекло.")));
      controller.abort();
    }, timeoutMs);
  });
  const abortPromise = new Promise<never>((_resolve, reject) => {
    onAbort = () => {
      reject(namedError("AbortError", tr("API-запрос отменён.")));
      controller.abort();
    };
    if (signal?.aborted) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });
  });
  const requestPromise = Promise.resolve().then(async () => {
    if (signal?.aborted) throw namedError("AbortError", tr("API-запрос отменён."));
    if (officialRouterAi) {
      if (typeof request.body !== "string") throw new RouterAiTransportError("unsupported");
      const response = await postToRouterAi(request.url, request.body, request.headers ?? {}, controller.signal, onDispatch);
      const id = response.headers.get("x-generation-id");
      const headers: Record<string, string> = {};
      if (id) headers["x-generation-id"] = id;
      return { status: response.status, text: await response.text(), headers };
    }
    if (request.method === "POST" || Object.keys(request.headers ?? {}).some(key => key.toLowerCase() === "authorization")) {
      return privateRequest(request, controller.signal, onDispatch);
    }
    onDispatch?.();
    return requestUrl({ ...request, throw: false });
  });

  try {
    return await Promise.race([
      requestPromise,
      timeoutPromise,
      abortPromise,
    ]);
  } catch (error) {
    if (
      error instanceof Error &&
      (error.name === "AbortError" || error.name === "TimeoutError")
    ) {
      throw error;
    }
    throw new ApiRequestError("network", error instanceof RouterAiTransportError || error instanceof PrivateTransportUnavailable ? error.message : tr("Не удалось подключиться к API."));
  } finally {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    if (onAbort) signal?.removeEventListener("abort", onAbort);
  }
}

function httpError(status: number): Error {
  const reason = ({ 401: "Проверьте API-ключ.", 403: "Доступ запрещён.", 402: "Недостаточно средств.",
    404: "Модель или endpoint недоступны.", 429: "Превышен лимит запросов." } as Record<number, string>)[status];
  const message = tr("API вернул HTTP {code}.", { code: status });
  return new ApiRequestError("http", reason ? message + " " + tr(reason) : message, status);
}

function parseOllamaModelNames(text: string): string[] {
  const payload = parseJson(text);
  if (!isObject(payload) || !Array.isArray(payload.models)) {
    throw new Error(tr("Ollama вернул ответ неверного формата."));
  }
  const names: string[] = [];
  for (const model of payload.models) {
    if (isObject(model) && typeof model.name === "string") {
      names.push(model.name);
    }
  }
  return names;
}

// ─────────────────────────────────────────────
//  Параметры запроса (можно расширять)
// ─────────────────────────────────────────────


/** Only safe categories and numeric status cross the transport boundary. */
export class ApiRequestError extends Error {
  constructor(readonly reason: "network" | "http" | "provider" | "emptyResponse" | "invalidEnvelope" | "outputLimit" | "refused" | "unexpectedCompletion", message: string, readonly status?: number) {
    super(message);
    this.name = "ApiRequestError";
  }
}

// ─────────────────────────────────────────────
//  Обычный (не-стриминговый) вызов
// ─────────────────────────────────────────────
export interface IncompleteMarkdown { readonly status: "incomplete"; readonly content: string }

/** Only Studio Markdown may inspect a validated fragment; it is never a completed result. */
export function callStudioMarkdown(settings: LanguageModelSettingsSnapshot, system: string, user: string, options: CallOptions): Promise<string | IncompleteMarkdown> {
  return callBuffered(settings, system, user, { ...options, requireFinishReason: true }, true);
}

export function callOpenRouter(settings: LanguageModelSettingsSnapshot, system: string, user: string, signalOrOptions?: AbortSignal | CallOptions): Promise<string> {
  return callBuffered(settings, system, user, signalOrOptions);
}

function callBuffered(settings: LanguageModelSettingsSnapshot, system: string, user: string, signalOrOptions?: AbortSignal | CallOptions, markdownPreview?: false): Promise<string>;
function callBuffered(settings: LanguageModelSettingsSnapshot, system: string, user: string, signalOrOptions: AbortSignal | CallOptions | undefined, markdownPreview: true): Promise<string | IncompleteMarkdown>;
async function callBuffered(
  settings: LanguageModelSettingsSnapshot,
  system: string,
  user: string,
  signalOrOptions?: AbortSignal | CallOptions,
  markdownPreview = false,
): Promise<string | IncompleteMarkdown> {
  const err = validateSettings(settings);
  if (err) throw new Error(err);

  // Поддерживаем старый сигнатуру (signal) и новый (options)
  const opts: CallOptions =
    signalOrOptions instanceof AbortSignal
      ? { signal: signalOrOptions }
      : (signalOrOptions ?? {});

  const body = buildChatBody(settings, system, user, opts, false);
  const headers = buildHeaders(settings);

  const res = await requestBuffered(
    {
      url: `${settings.baseUrl}/chat/completions`,
      method: "POST",
      contentType: "application/json",
      headers,
      body: JSON.stringify(body),
    },
    Number.isFinite(opts.timeoutMs) && opts.timeoutMs! > 0 ? opts.timeoutMs! : API_TIMEOUT_MS,
    opts.signal,
    opts.observer?.onDispatch,
    settings.provider === "routerai",
  );

  const reportId = (id: unknown) => {
    if (settings.provider === "routerai" && isRouterAiGenerationId(id) &&
      (!settings.apiKey || !id.includes(settings.apiKey))) opts.observer?.onGenerationId(id);
  };
  const headerId = res.headers?.["x-generation-id"];
  reportId(headerId);
  if (res.status < 200 || res.status >= 300) throw httpError(res.status);

  if(opts.maxResponseBytes!==undefined && (res.text.length>opts.maxResponseBytes || new TextEncoder().encode(res.text).length>opts.maxResponseBytes))
    throw new ApiRequestError("outputLimit",tr("@relationship.error.outputLimit"));
  const json = parseOpenRouterResponse(res.text);
  if (!isRouterAiGenerationId(headerId)) reportId(json.id);

  if (json.error) {
    throw new ApiRequestError("provider",
      json.error.code === undefined
        ? tr("API вернул ошибку.")
        : tr("API вернул ошибку с кодом {code}.", {
            code: json.error.code,
          }),
    );
  }

  const choice = json.choices?.[0];
  if (!choice?.message) throw new ApiRequestError("invalidEnvelope", tr("API вернул ответ неверного формата."));
  checkCompletion(choice, opts.requireFinishReason || settings.provider === "routerai", markdownPreview);
  const content = choice.message.content;
  if (content === undefined) throw new ApiRequestError("invalidEnvelope", tr("API вернул ответ неверного формата."));
  if (content === null || !content.trim()) {
    throw new ApiRequestError("emptyResponse", tr("API вернул ответ неверного формата."));
  }
  return choice.finish_reason === "length" ? { status: "incomplete", content } : content;
}

type StreamTermination = "active" | "external-abort" | "timeout";

function streamTerminationError(reason: StreamTermination): Error {
  return reason === "timeout"
    ? namedError("TimeoutError", tr("Время ожидания API истекло."))
    : namedError("AbortError", tr("API-запрос отменён."));
}

async function readStreamChunk(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  signal: AbortSignal,
  termination: () => StreamTermination,
): Promise<ReadableStreamReadResult<Uint8Array>> {
  if (signal.aborted) throw streamTerminationError(termination());

  let onAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(streamTerminationError(termination()));
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    return await Promise.race([reader.read(), aborted]);
  } finally {
    if (onAbort) signal.removeEventListener("abort", onAbort);
  }
}

// ─────────────────────────────────────────────
//  Стриминговый вызов с защитой от петель
// ─────────────────────────────────────────────
export async function streamOpenRouter(
  settings: AIHubSettings,
  system: string,
  user: string,
  onToken: (text: string) => void,
  signalOrOptions?: AbortSignal | CallOptions,
): Promise<void> {
  const err = validateSettings(settings);
  if (err) throw new Error(err);

  const opts: CallOptions =
    signalOrOptions instanceof AbortSignal
      ? { signal: signalOrOptions }
      : (signalOrOptions ?? {});

  const body = buildChatBody(settings, system, user, opts, true);
  const headers = { ...buildHeaders(settings), Accept: "text/event-stream" };
  const controller = new AbortController();
  let termination: StreamTermination = "active";
  const timeoutId = window.setTimeout(() => {
    if (controller.signal.aborted) return;
    termination = "timeout";
    controller.abort();
  }, STREAM_TIMEOUT_MS);
  const onExternalAbort = () => {
    if (controller.signal.aborted) return;
    termination = "external-abort";
    controller.abort();
  };
  if (opts.signal?.aborted) onExternalAbort();
  else opts.signal?.addEventListener("abort", onExternalAbort, { once: true });

  let response: Response | undefined;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let reachedEof = false;
  try {
    const url = `${settings.baseUrl}/chat/completions`;
    response = settings.provider === "routerai"
      ? await postToRouterAi(url, JSON.stringify(body), headers, controller.signal)
      : await fetch(url, {
        method: "POST",
        redirect: "error",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    if (!response.ok) throw httpError(response.status);
    if (!response.body) throw new Error(tr("Нет тела ответа"));

    reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let completed = false;
    let generated = ""; // накопленный текст для проверки петель

    stream: while (true) {
      const { done, value } = await readStreamChunk(
        reader,
        controller.signal,
        () => termination,
      );
      if (done) {
        reachedEof = true;
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data: ")) continue;

        const jsonStr = trimmed.slice(6);
        if (jsonStr === "[DONE]") break stream;

        let json: OpenRouterResponse;
        try {
          json = parseOpenRouterResponse(jsonStr);
        } catch (error) {
          if (settings.provider === "routerai") throw error;
          // Неполный чанк — пропускаем
          continue;
        }

        if (json.error) throw new ApiRequestError("provider", tr("API вернул ошибку."));
        const choice = json.choices?.[0];
        if (choice) checkCompletion(choice);
        const finishReason = choice?.finish_reason;
        if (finishReason === "stop") completed = true;
        const content = choice?.delta?.content;
        if (!content) {
          if (finishReason && finishReason !== "null") break stream;
          continue;
        }

        // ── Детектор петли ──────────────────────────────
        generated += content;
        if (detectRepetitionLoop(generated)) {
          if (settings.provider === "routerai") throw new ApiRequestError("unexpectedCompletion", tr("@relationship.error.unexpectedCompletion"));
          // Прерываем стрим — модель зациклилась
          console.warn(tr("[AI Hub] Обнаружена петля повторений, стрим прерван"));
          return;
        }
        // ────────────────────────────────────────────────

        onToken(content);
        if (finishReason && finishReason !== "null") break stream;
      }
    }
    if (settings.provider === "routerai" && !completed)
      throw new ApiRequestError("unexpectedCompletion", tr("@relationship.error.unexpectedCompletion"));
    if (!generated.trim()) throw new Error(tr("API вернул ответ неверного формата."));
  } catch (error) {
    if (termination !== "active") {
      throw streamTerminationError(termination);
    }
    throw error instanceof Error
      ? error
      : new Error(tr("Не удалось прочитать поток API."));
  } finally {
    window.clearTimeout(timeoutId);
    opts.signal?.removeEventListener("abort", onExternalAbort);

    if (!controller.signal.aborted) controller.abort();
    if (reader) {
      if (!reachedEof) {
        try {
          await reader.cancel();
        } catch {
          // Transport abort may reject cancel after it already closed the body.
        }
      }
      reader.releaseLock();
    } else if (response?.body) {
      try {
        await response.body.cancel();
      } catch {
        // Ignore cleanup errors and preserve the original request failure.
      }
    }
  }
}

// ─────────────────────────────────────────────
//  Проверка соединения с провайдером
// ─────────────────────────────────────────────
export async function testConnection(settings: AIHubSettings): Promise<string> {
  const provider = settings.provider ?? "openrouter";

  // Для Ollama — проверяем /api/tags
  if (provider === "ollama") {
    const base = settings.baseUrl.replace(/\/v1\/?$/, "");
    const res = await requestBuffered(
      { url: `${base}/api/tags`, method: "GET" },
      5000,
    );
    if (res.status < 200 || res.status >= 300) throw httpError(res.status);
    const models = parseOllamaModelNames(res.text);
    const count = models.length;
    const names = models.slice(0, 3).join(", ");
    return tr("✓ Ollama доступен · {n} моделей{names}", { n: count, names: names ? ": " + names : "" });
  }

  if (provider === "routerai") {
    await callOpenRouter(settings, "Reply OK.", "Hi", { maxTokens: 16, timeoutMs: 10000, requireFinishReason: true });
    return tr("✓ {p} отвечает · Модель: {m}", { p: "RouterAI", m: settings.model });
  }

  // Для остальных — минимальный запрос к chat/completions
  const err = validateSettings(settings);
  if (err) throw new Error(err);

  const headers = buildHeaders(settings);
  const res = await requestBuffered(
    {
      url: `${settings.baseUrl}/chat/completions`,
      method: "POST",
      contentType: "application/json",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: settings.model,
        messages: [{ role: "user", content: "Hi" }],
        max_tokens: 1,
      }),
    },
    10_000,
  );

  if (res.status < 200 || res.status >= 300) throw httpError(res.status);

  const profile = PROVIDER_PROFILES[provider];
  return tr("✓ {p} отвечает · Модель: {m}", { p: profile.label, m: settings.model });
}

// ─────────────────────────────────────────────
//  Загрузка списка моделей Ollama
// ─────────────────────────────────────────────
export async function fetchRouterAiModels(output: "text" | "embeddings"): Promise<string[]> {
  const res = await requestBuffered({ url: PROVIDER_PROFILES.routerai.defaultBaseUrl + "/models", method: "GET" }, API_TIMEOUT_MS);
  if (res.status < 200 || res.status >= 300) throw httpError(res.status);
  const payload = parseJson(res.text);
  if (!isObject(payload) || !Array.isArray(payload.data))
    throw new Error(tr("API вернул ответ неверного формата."));
  const ids = new Set<string>();
  for (const item of payload.data) {
    if (!isObject(item) || typeof item.id !== "string" || !item.id.trim() || !isObject(item.architecture)) continue;
    const { input_modalities: input, output_modalities: outputs } = item.architecture;
    if (Array.isArray(input) && input.includes("text") && Array.isArray(outputs) && outputs.includes(output)) ids.add(item.id);
  }
  return [...ids].sort();
}

export async function fetchOllamaModels(baseUrl: string): Promise<string[]> {
  const base = baseUrl.replace(/\/v1\/?$/, "");
  try {
    const res = await requestBuffered(
      { url: `${base}/api/tags`, method: "GET" },
      5000,
    );
    if (res.status < 200 || res.status >= 300) return [];
    return parseOllamaModelNames(res.text);
  } catch {
    return [];
  }
}

// ─────────────────────────────────────────────
//  Бесплатные модели OpenRouter (публичный эндпоинт, ключ не нужен)
// ─────────────────────────────────────────────
export interface FreeModelInfo {
  id: string;
  name: string;
  context: number;
}

export async function fetchOpenRouterFreeModels(): Promise<FreeModelInfo[]> {
  const res = await requestBuffered(
    {
      url: "https://openrouter.ai/api/v1/models",
      method: "GET",
    },
    API_TIMEOUT_MS,
  );
  if (res.status < 200 || res.status >= 300) throw httpError(res.status);
  const payload = parseJson(res.text);
  if (!isObject(payload) || !Array.isArray(payload.data)) {
    throw new Error(tr("OpenRouter вернул ответ неверного формата."));
  }
  const models: FreeModelInfo[] = [];
  for (const model of payload.data) {
    if (!isObject(model) || typeof model.id !== "string") continue;
    models.push({
      id: model.id,
      name: typeof model.name === "string" ? model.name : model.id,
      context:
        typeof model.context_length === "number"
          ? model.context_length
          : 0,
    });
  }
  return models
    .filter((m) => m.id.endsWith(":free"))
    .sort((a, b) => b.context - a.context)
    .slice(0, 12)
    .map((m) => ({
      id: m.id,
      name: (m.name ?? m.id).replace(/\s*\(free\)\s*$/i, ""),
      context: m.context,
    }));
}
