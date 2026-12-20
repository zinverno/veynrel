import { expect, it, vi } from "vitest";
import { DEFAULT_EMBEDDING_SETTINGS, type EmbeddingSettings } from "../embeddings/types";
import { localCardEncoder } from "./localCardEncoder";
vi.mock("obsidian", () => ({ getLanguage: () => "en" }));

it("limits transient encoding to explicit uncredentialed loopback, rechecking configuration per batch", async () => {
  const local = { enabled: true, embeddingProvider: "openai-compatible" as const, embeddingModel: "mini",
    embeddingBaseUrl: "http://127.0.0.1:18348/v1", openAICompatibleApiKey: "" };
  let settings: EmbeddingSettings = { ...DEFAULT_EMBEDDING_SETTINGS, ...local };
  const get = () => localCardEncoder(() => settings, () => false);
  const encoder = get()!;
  expect(encoder.endpoint).toBe(local.embeddingBaseUrl + "/embeddings");
  for (const change of [{ enabled:false }, { embeddingProvider:"routerai" as const }, { openAICompatibleApiKey:"secret" },
    {embeddingBaseUrl:local.embeddingBaseUrl + "?redirect=yes"}, {embeddingBaseUrl:"http://127.0.0.1.attacker:80/v1"}]) {
    settings = { ...DEFAULT_EMBEDDING_SETTINGS, ...local, ...change };
    expect(get()).toBeUndefined();
    await expect(encoder.encode(["private"], new AbortController().signal)).rejects.toThrow();
  }
  await expect(encoder.encode([], new AbortController().signal)).rejects.toThrow();
});

it("blocks after disposal and cancellation even if the destination did not change", async () => {
  const local: EmbeddingSettings = { ...DEFAULT_EMBEDDING_SETTINGS, enabled:true, embeddingProvider:"openai-compatible",
    embeddingModel:"mini", embeddingBaseUrl:"http://127.0.0.1:18348/v1", openAICompatibleApiKey:"" };
  let busy = false;
  const encoder = localCardEncoder(() => local, () => busy)!;
  const token = new AbortController();
  busy = true;
  await expect(encoder.encode(["private"], token.signal)).rejects.toThrow();
  busy = false;
  token.abort();
  await expect(encoder.encode(["private"], token.signal)).rejects.toThrow();
});
