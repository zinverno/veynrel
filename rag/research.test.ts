import { afterEach, describe, expect, it, vi } from "vitest";
import { ROUTERAI_BASE_URL } from "../constants";
import {
  RESEARCH_MODEL,
  ResearchDispatcher,
  estimateResearch,
} from "./research";
import type { RagContext, RagGenerationRequest } from "./types";
import type { SemanticConfirmation } from "../semantic/semanticConfirmModal";
import { RagScopeError } from "./errors";
vi.mock("obsidian", () => ({ getLanguage: () => "en" }));

function catalog(rate = "0.000005351554") {
  return {
    data: {
      id: RESEARCH_MODEL,
      endpoints: [
        {
          tag: "subquadratic",
          provider_name: "Subquadratic",
          context_length: 4194304,
          max_completion_tokens: 32768,
          max_prompt_tokens: null,
          supported_parameters: ["max_tokens", "reasoning_effort"],
          status: 0,
          pricing: {
            prompt: rate,
            completion: "0.00002675777",
            input_cache_read: "5.351554E-7",
          },
          pricing_units: {
            prompt: "token",
            completion: "token",
            input_cache_read: "token",
          },
          variable_pricings: [] as number[],
        },
      ],
    },
  };
}
const successful = {
  model: RESEARCH_MODEL,
  provider: "Subquadratic",
  id: "fake-generation",
  choices: [
    {
      finish_reason: "stop",
      message: { role: "assistant", content: "Title [S1]" },
    },
  ],
};
function trial() {
  const traffic: Request[] = [];
  const event: string[] = [];
  const post = vi.fn(async () => Response.json(successful));
  const prices = [catalog(), catalog()];
  const approved = vi.fn(async (_c: SemanticConfirmation) => {
    event.push("approve");
    return true;
  });
  const fetchMock = vi.fn(async (req: Request) => {
    traffic.push(req);
    event.push(req.method);
    if (req.method === "GET") return Response.json(prices.shift());
    return post();
  });
  vi.stubGlobal("fetch", fetchMock);
  const settings = {
    provider: "routerai" as const,
    model: "unrelated",
    baseUrl: ROUTERAI_BASE_URL,
    apiKey: "offline-token",
    temperature: 0,
    topK: 1,
  };
  const current = vi.fn(() => {});
  const controller = new AbortController();
  const request: RagGenerationRequest = {
    system: "Instruction",
    user: "Confidential extract",
    onToken: vi.fn(),
    signal: controller.signal,
    beforeDispatch: current,
  };
  const context: RagContext = {
    sources: [
      {
        id: "S1",
        path: "Vault.md",
        text: "Confidential extract",
        contentHash: "x",
        headingPath: [],
        chunkId: "c",
        score: 1,
        source: { startLine: 0, endLine: 1, startOffset: 0, endOffset: 17 },
      },
    ],
    trace: {
      route: "research",
      documents: 1,
      graphHops: 0,
      entityHops: 0,
      weak: false,
      limited: false,
    },
    usedCodePoints: 17,
    assertCurrent: current,
  };
  const engine = new ResearchDispatcher();
  const run = () => engine.run(settings, context, request, approved);
  return {
    traffic,
    post,
    approved,
    prices,
    settings,
    request,
    controller,
    event,
    run,
    current,
  };
}
afterEach(() => vi.unstubAllGlobals());
describe("Research egress (offline, transport exercised with fetch replaced)", () => {
  it("binds two public quotes, consent and one non-replayable POST", async () => {
    const h = trial();
    await h.run();
    expect(h.event).toEqual(["GET", "approve", "GET", "POST"]);
    for (const r of h.traffic.slice(0, 2)) {
      expect(r.headers.has("authorization")).toBe(false);
      expect(r.url).toBe(
        ROUTERAI_BASE_URL + "/models/" + RESEARCH_MODEL + "/endpoints",
      );
      expect(r.body).toBe(null);
    }
    expect(JSON.stringify(h.approved.mock.calls)).not.toMatch(
      /offline-token|Confidential extract/,
    );
    const r = h.traffic[2];
    expect(r.redirect).toEqual("error");
    expect(r.headers.get("authorization")).toBe("Bearer offline-token");
    expect(await r.json()).toMatchObject({
      model: RESEARCH_MODEL,
      provider: { only: ["subquadratic"], allow_fallbacks: false },
      stream: false,
    });
    expect(h.request.onToken).toHaveBeenCalledWith("Title [S1]");
  });
  it("does not send after cancel or closure", async () => {
    const h = trial();
    h.approved.mockResolvedValueOnce(false);
    await expect(h.run()).rejects.toMatchObject({ name: "AbortError" });
    expect(h.post).not.toHaveBeenCalled();
    h.controller.abort();
    await expect(h.run()).rejects.toMatchObject({ name: "AbortError" });
    expect(h.traffic).toHaveLength(1);
  });
  it("requires a fresh affirmative decision for a second request", async () => {
    const h = trial();
    await h.run();
    h.prices.push(catalog());
    h.approved.mockResolvedValueOnce(false);
    await expect(h.run()).rejects.toMatchObject({ name: "AbortError" });
    expect(h.approved).toHaveBeenCalledTimes(2);
    expect(h.post).toHaveBeenCalledOnce();
  });
  it("refuses a second active request", async () => {
    const h = trial();
    const active = h.run();
    await expect(h.run()).rejects.toThrow("busy");
    await active;
    expect(h.post).toHaveBeenCalledOnce();
  });
  it("blocks an unapproved provider before any traffic", async () => {
    const h = trial();
    h.settings.baseUrl = "https://invalid.example";
    await expect(h.run()).rejects.toThrow("settings");
    expect(h.traffic).toHaveLength(0);
  });
  it("invalidates confirmation if the source changes", async () => {
    const h = trial();
    h.approved.mockImplementation(async () => {
      h.current.mockImplementation(() => {
        throw new RagScopeError("changed");
      });
      return true;
    });
    await expect(h.run()).rejects.toThrow("changed");
    expect(h.post).not.toHaveBeenCalled();
  });
  it("fails closed on a malformed quote, an oversize body or price drift", async () => {
    const h = trial();
    h.prices[1] = catalog("0.00001");
    await expect(h.run()).rejects.toThrow("price");
    expect(h.post).not.toHaveBeenCalled();
    expect(() => estimateResearch(catalog("unavailable"), 200)).toThrow(
      "price",
    );
    expect(() => estimateResearch(catalog(), 10_000_000)).toThrow("size");
    const c = catalog();
    c.data.endpoints[0].variable_pricings.push(2);
    expect(() => estimateResearch(c, 1500)).toThrow("price");
  });
  it.each(["disconnect", "empty", "wrong provider", "partial", "malformed"])(
    "never retries after %s",
    async (problem) => {
      const h = trial();
      h.post.mockImplementation(async () => {
        if (problem === "disconnect") throw new Error("offline-token");
        if (problem === "malformed") return new Response("{");
        const v = structuredClone(successful);
        if (problem === "empty") v.choices[0].message.content = "";
        if (problem === "partial") v.choices[0].finish_reason = "length";
        if (problem === "wrong provider") v.provider = "Other";
        return Response.json(v);
      });
      await expect(h.run()).rejects.toMatchObject({ message: "uncertain" });
      expect(h.post).toHaveBeenCalledOnce();
      expect(h.request.onToken).not.toHaveBeenCalled();
    },
  );
});

describe("AV08 · verify the complete quote and dispatch boundary", () => {
  it.each(["cache", "capacity", "currency", "units"])("rejects changes to %s", async key => {
    const h = trial();
    const e = h.prices[1].data.endpoints[0];
    if (key === "cache") e.pricing.input_cache_read = "1";
    if (key === "capacity") e.max_completion_tokens++;
    if (key === "currency") Object.assign(e, { currency: "USD" });
    if (key === "units") e.pricing_units.input_cache_read = "request";
    await expect(h.run()).rejects.toThrow("price");
    expect(h.post).not.toHaveBeenCalled();
  });

  it("uses a conservative input bound even when the estimate fits", () => {
    expect(() => estimateResearch(catalog(), 4_190_000)).toThrow("size");
    expect(() => estimateResearch(catalog("0x01"), 24)).toThrow("price");
  });

  it("AV09 · treats a mixed error/success as uncertain without retry", async () => {
    const h = trial();
    h.post.mockResolvedValue(Response.json({ ...successful, error: { code: 503 } }));
    await expect(h.run()).rejects.toThrow("uncertain");
    expect(h.post).toHaveBeenCalledOnce();
    expect(h.request.onToken).not.toHaveBeenCalled();
  });
});
