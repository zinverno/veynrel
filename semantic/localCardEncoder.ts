import { createEmbeddingProvider, validateEmbeddingSettings } from "../embeddings/factory";
import type { EmbeddingSettings } from "../embeddings/types";

export function localCardEncoder(get: () => EmbeddingSettings, busy: () => boolean) {
  const settings = { ...get() };
  const { embeddingBaseUrl: url, embeddingModel: model } = settings;
  // Only an explicit loopback service without credentials, redirects or a custom path.
  if (!settings.enabled || settings.embeddingProvider !== "openai-compatible" || settings.openAICompatibleApiKey ||
      !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/v1$/u.test(url) ||
      !/^[a-zA-Z0-9._/-]{1,128}$/u.test(model) || validateEmbeddingSettings(settings)) return;
  return {
    endpoint: url + "/embeddings", model,
    encode: async (texts: string[], signal: AbortSignal) => {
      const now = get();
      if (signal.aborted || busy() || !now.enabled || now.embeddingProvider !== settings.embeddingProvider ||
          now.embeddingBaseUrl !== url || now.embeddingModel !== model || now.openAICompatibleApiKey ||
          !texts.length || texts.length > 32 || texts.some(t => !t || t.length > 4096)) throw Error();
      const vectors = await createEmbeddingProvider(settings).embed(texts);
      if (signal.aborted) throw Error();
      return vectors;
    },
  };
}
