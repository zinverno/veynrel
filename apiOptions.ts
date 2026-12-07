export function isRouterAiGenerationId(value: unknown): value is string {
  return typeof value === "string" && /^rai-[a-zA-Z0-9_-]{1,120}$/u.test(value);
}

export interface BufferedAttemptObserver {
  onDispatch(this: void): void;
  onGenerationId(id: string): void;
}

export interface CallOptions {
  observer?: BufferedAttemptObserver;
  maxTokens?: number;
  temperature?: number;
  repetitionPenalty?: number;
  frequencyPenalty?: number;
  signal?: AbortSignal;
  /** Buffered requests only; stopping the wait cannot cancel requestUrl. */
  timeoutMs?: number;
  /** OpenRouter only. Call-specific; never inferred for other API clients. */
  reasoning?: Readonly<{ enabled: false } | { effort: "low" }>;
  /** Applies the verified RouterAI response format only to the material classifier. */
  routerAiClassification?: "v1";
  /** Structured analysis must receive an explicit normal completion. */
  requireFinishReason?: boolean;
  /** Optional UTF-8 envelope budget before parsing buffered JSON. */
  maxResponseBytes?: number;
}
