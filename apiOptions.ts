export interface CallOptions {
  maxTokens?: number;
  temperature?: number;
  repetitionPenalty?: number;
  frequencyPenalty?: number;
  signal?: AbortSignal;
  /** Buffered requests only; stopping the wait cannot cancel requestUrl. */
  timeoutMs?: number;
  /** OpenRouter only. Call-specific; never inferred for other API clients. */
  reasoning?: Readonly<{ enabled: false } | { effort: "low" }>;
  /** Structured analysis must receive an explicit normal completion. */
  requireFinishReason?: boolean;
  /** Optional UTF-8 envelope budget before parsing buffered JSON. */
  maxResponseBytes?: number;
}
