import {notifyInstructionScope,setOrganizationScope,setInstructionScope} from "../utils/knowledgeScope";
import { DEFAULT_DECISIONS_SETTINGS } from "../decisions/types";
import { DEFAULT_RERANK_SETTINGS } from "../rerank/types";
import { ROUTERAI_BASE_URL as routerBaseUrl } from "../constants";
import { DEFAULT_HEALTH_PREFERENCES } from "../health/preferences";
import { beforeEach, describe, expect, it, vi } from "vitest";

const obsidianMocks = vi.hoisted(() => {
  class TFile {
    path = "";
    extension = "md";
  }
  return { TFile };
});

vi.mock("obsidian", () => ({
  App: class {},
  Plugin: class {},
  TFile: obsidianMocks.TFile,
  Notice: class {
    hide(): void {}
  },
  Modal: class {
    constructor(_app: unknown) {}
    open() {}
    close() {}
  },
  ButtonComponent: class {},
  MarkdownView: class {},
  normalizePath: (value: string) => value,
  getLanguage: () => "ru",
  requestUrl: vi.fn(),
}));

import type { Command } from "obsidian";
import type { AIHubSettings } from "../settings";
import { buildEmbeddingSpaceId } from "../indexing";
import {
  RagSettingsError,
} from "../rag/errors";
import type {
  RagContext,
} from "../rag/types";
import { ObsidianSemanticController } from "../semantic/obsidianSemanticController";
import type { SemanticRuntime } from "../semantic/types";
import type { CompanionSyncPort } from "../companionSync";

const INDEX_RESULT = {
  mode: "reconcile" as const,
  documentsSeen: 1,
  documentsChanged: 1,
  documentsUnchanged: 0,
  documentsDeleted: 0,
  chunksSeen: 1,
  chunksEmbedded: 1,
  chunksDeleted: 0,
  generationBefore: 1,
  generationAfter: 2,
};

function settings(): AIHubSettings {
  return {
    health: { ...DEFAULT_HEALTH_PREFERENCES },
    provider: "openrouter",
    apiKey: "llm-key-old",
    model: "llm-model-old",
    baseUrl: "https://llm.example/v1",
    temperature: 0.2,
    topK: 12,
    defaultInsertion: "end",
    newNoteFolder: "",
    filenameTemplate: "AI",
    mocFolder: "MOCs/",
    atomsLocation: "same",
    atomsFolder: "Atoms/",
    showContextMenu: true,
    notifyOnCopy: true,
    language: "ru",
    deepAudit: {
      batchSize: 5,
      maxConcurrent: 3,
      delayMs: 1000,
    },
    semantic: {
      enabled: true,
      embeddingProvider: "openai-compatible",
      embeddingModel: "embed-model",
      embeddingBaseUrl: "https://embed.example/v1",
      openRouterApiKey: "",
      openAICompatibleApiKey: "embed-key",
    },
    decisions: { ...DEFAULT_DECISIONS_SETTINGS },
    rerank: { ...DEFAULT_RERANK_SETTINGS },
    semanticAutoSyncSuspended: false,
    companion: {
      enabled: false,
      endpoint: "http://127.0.0.1:27124",
      token: "",
      timeoutMs: 5000,
      vaultId: "11111111-1111-4111-8111-111111111111",
    },
  };
}

function ragContext(text = "old frozen source"): RagContext {
  return Object.freeze({
    usedCodePoints: Array.from(text).length,
    sources: Object.freeze([
      Object.freeze({
        id: "S1",
        path: "A.md",
        headingPath: Object.freeze(["A"]),
        chunkId: "a",
        contentHash: "hash-a",
        source: Object.freeze({
          startOffset: 0,
          endOffset: text.length,
          startLine: 0,
          endLine: 0,
        }),
        score: 1,
        text,
      }),
    ]),
  });
}

function manualGate() {
  let enter = () => {};
  let release = () => {};
  const entered = new Promise<void>((resolve) => {
    enter = resolve;
  });
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { enter, entered, release, wait };
}

function fakeRuntime(initialContext = ragContext()) {
  let count = 1;
  let generation = 1;
  let currentContext = initialContext;
  const runtime: SemanticRuntime = {
    initialize: vi.fn(async () => undefined),
    indexVault: vi.fn(async () => {
      count = 1;
      generation++;
      return { ...INDEX_RESULT, generationAfter: generation };
    }),
    indexDocument: vi.fn(async () => INDEX_RESULT),
    syncPaths: vi.fn(async () => {
      generation++;
      return {
        ...INDEX_RESULT,
        mode: "sync" as const,
        generationAfter: generation,
      };
    }),
    search: vi.fn(async () => []),
    buildRagContext: vi.fn(async () => currentContext),
    analyzeSemanticFocus: vi.fn(async () => undefined),
    analyzeGlobalSemanticMap: vi.fn(async () => ({ state: "core-unavailable" as const, indexedNoteCount: 0, mappedNoteCount: 0 })),
    listIndexedPaths: vi.fn(async () => ["Alpha.md"]),
    findSimilarNotes: vi.fn(async () => []),
    findPotentialDuplicates: vi.fn(async () => []),
    captureCompanionSnapshot: vi.fn(async () => ({
      generation,
      descriptor: {
        providerId: "openai-compatible",
        model: "embed-model",
        baseUrl: "https://embed.example/v1",
        dimensions: 3,
        embeddingSpaceId: "space",
        normalized: true as const,
      },
      notes: [],
    })),
    clear: vi.fn(async () => {
      count = 0;
      generation++;
    }),
    getStats: vi.fn(() => ({
      initialized: true,
      indexing: false,
      vectorCount: count,
      vectorGeneration: generation,
      dimensions: 3,
      embeddingSpaceId: "space",
    })),
  };
  return {
    runtime,
    setContext(value: RagContext) {
      currentContext = value;
    },
  };
}

function createHarness(companionService?: CompanionSyncPort) {
  const pluginSettings = settings();
  const commands: Command[] = [];
  const notices: string[] = [];
  const vaultListeners = new Map<
    string,
    Array<(...args: unknown[]) => void>
  >();
  const plugin = {
    app: {
      vault: {
        configDir: ".obsidian",
        adapter: {},
        getMarkdownFiles: vi.fn(() => []),
        on: vi.fn((name: string, callback: (...args: unknown[]) => void) => {
          const listeners = vaultListeners.get(name) ?? [];
          listeners.push(callback);
          vaultListeners.set(name, listeners);
          return { name, callback };
        }),
      },
      workspace: {
        getActiveFile: vi.fn(() => null),
        onLayoutReady: vi.fn(),
      },
      metadataCache: {
        getFileCache: vi.fn(() => null),
      },
    },
    manifest: { id: "ai-knowledge-hub" },
    settings: pluginSettings,
    addCommand: vi.fn((command: Command) => {
      commands.push(command);
      return command;
    }),
    registerEvent: vi.fn(),
    saveSettings: vi.fn(async () => undefined),
  };
  const first = fakeRuntime();
  const runtimes = [first, fakeRuntime()];
  const runtimeFactory = vi.fn(() => {
    const next = runtimes.shift();
    if (!next) throw new Error("No runtime available");
    return next.runtime;
  });
  const openAskVaultModal = vi.fn();
  const confirm = vi.fn(async () => true);
  const resetStorage = vi.fn(async () => undefined);
  const probeIndex = vi.fn(async () => ({
    state: "present" as const,
    source: "main" as const,
    descriptor: {
      dimensions: 3,
      embeddingSpaceId: buildEmbeddingSpaceId({
        providerId: plugin.settings.semantic.embeddingProvider,
        model: plugin.settings.semantic.embeddingModel,
        baseUrl: plugin.settings.semantic.embeddingBaseUrl,
        dimensions: 3,
      }),
      generation: 1,
      count: 1,
    },
  }));
  const streamLanguageModel = vi.fn(async (
    _settings: AIHubSettings,
    _system: string,
    _user: string,
    onToken: (token: string) => void,
  ) => {
    onToken("answer [S1]");
  });
  const controller = new ObsidianSemanticController(plugin as never, {
    runtimeFactory,
    openAskVaultModal,
    streamLanguageModel,
    confirm,
    resetStorage,
    probeIndex,
    autoSyncDebounceMs: 0,
    companionService,
    notice: (message) => {
      notices.push(message);
      return { hide() {} };
    },
  });
  return {
    commands,
    confirm,
    controller,
    first,
    notices,
    openAskVaultModal,
    plugin,
    probeIndex,
    resetStorage,
    runtimeFactory,
    streamLanguageModel,
    vaultListeners,
  };
}

async function flushTask(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  await Promise.resolve();
}

beforeEach(() => {
  vi.stubGlobal("window", {
    setTimeout,
    clearTimeout,
  });
});

describe("Ask your Vault controller integration", () => {
  for (const mode of ["smart", "fast"] as const) {
    it("REVOKE · first " + mode + " ask shares a cold runtime with status refresh", async () => {
      const h = createHarness();
      const onInvalidated = vi.fn();
      const stop = h.controller.onAskInvalidated(onInvalidated);
      try {
        await Promise.all([
          h.controller.refreshSemanticStatus(),
          h.controller.askVault("Where is A-102?", { mode }, new AbortController().signal),
        ]);
        expect(onInvalidated).not.toHaveBeenCalled();
        expect(h.runtimeFactory).toHaveBeenCalledOnce();
        expect(h.streamLanguageModel).toHaveBeenCalledOnce();
      } finally {
        stop();
        await h.controller.dispose();
      }
    });
  }

  it("REVOKE · invalidates the revision guard even in a runtime without a graph", async () => {
    const h = createHarness();
    h.controller.registerAutomaticSync();
    await h.controller.askVault("question", {}, new AbortController().signal);
    const request = vi.mocked(h.first.runtime.buildRagContext).mock.calls[0][1];
    expect(request?.current()).toBe(true);
    const file = new obsidianMocks.TFile();
    file.path = "Alpha.md";
    h.vaultListeners.get("modify")?.[0]?.(file);
    expect(request?.current()).toBe(false);
    await h.controller.dispose();
  });

  it("REVOKE · policy replacement and notification work without another ask or a file event", async () => {
    const h = createHarness();
    const evict = vi.fn();
    const invalidated = vi.fn();
    Object.assign(h.first.runtime, { invalidateRagCache: evict });
    await h.controller.askVault("question", {}, new AbortController().signal);
    const stop = h.controller.onAskInvalidated(invalidated);
    const vault = h.plugin.app.vault;
    const release = setInstructionScope(vault, path => path === "Alpha.md");
    expect(evict).toHaveBeenCalledOnce();
    expect(invalidated).toHaveBeenCalledOnce();
    notifyInstructionScope(vault);
    expect(evict).toHaveBeenCalledTimes(2);
    release();
    const off = setOrganizationScope(vault, () => true);
    expect(evict).toHaveBeenCalledTimes(4);
    stop();
    await h.controller.dispose();
    expect(evict).toHaveBeenCalledTimes(5);
    off();
    expect(invalidated).toHaveBeenCalledTimes(4);
    expect(h.first.runtime.clear).not.toHaveBeenCalled();
  });
  it("REVOKE · drops a warm graph synchronously on vault events without clearing the index", async () => {
    const h = createHarness();
    const evict = vi.fn();
    Object.assign(h.first.runtime, { invalidateRagCache: evict });
    h.controller.registerAutomaticSync();
    const file = new obsidianMocks.TFile();
    file.path = "Changed.md";
    h.vaultListeners.get("modify")?.[0]?.(file);
    expect(h.runtimeFactory).not.toHaveBeenCalled();
    await h.controller.askVault("question", {}, new AbortController().signal);
    for (const event of ["modify", "create", "delete", "rename"]) {
      evict.mockClear();
      h.vaultListeners.get(event)?.[0]?.(file, "Before.md");
      expect(evict).toHaveBeenCalledOnce();
    }
    evict.mockClear();
    h.controller.notifySettingsChanged();
    expect(evict).toHaveBeenCalledOnce();
    expect(h.first.runtime.clear).not.toHaveBeenCalled();
    await h.controller.dispose();
  });

  it("registers a stable command and opens the modal without eager runtime work", () => {
    const harness = createHarness();
    harness.controller.registerCommands();
    const command = harness.commands.find(
      (candidate) => candidate.id === "ai-rag-ask-vault",
    );

    expect(command).toBeDefined();
    command?.callback?.();

    expect(harness.openAskVaultModal).toHaveBeenCalledWith(
      harness.plugin.app,
      harness.controller,
    );
    expect(harness.runtimeFactory).not.toHaveBeenCalled();
  });

  it("hides rules and instructions present in an older index from Search and Ask while keeping their sibling",async()=>{
    const h=createHarness(), paths=["Docs/Rules.md","Docs/Prompt.md","Docs/Note.md"];
    const rules=setOrganizationScope(h.plugin.app.vault,path=>path===paths[0]);
    const prompts=setInstructionScope(h.plugin.app.vault,path=>path===paths[1]);
    try {
      const context=ragContext();
      h.first.setContext({...context,sources:paths.map((path,i)=>({...context.sources[0],id:"S"+(i+1),path,text:"excerpt-"+i}))});
      vi.mocked(h.first.runtime.search).mockResolvedValue(paths.map(path=>({path,score:1,matches:[]})));
      expect((await h.controller.search("example")).map(r=>r.path)).toEqual([paths[2]]);
      const result=await h.controller.askVault("example",{},new AbortController().signal);
      expect(result.context.sources.map(r=>r.path)).toEqual([paths[2]]);
      const prompt=h.streamLanguageModel.mock.calls[0][2];
      expect(prompt).toContain("excerpt-2");expect(prompt).not.toContain("excerpt-0");expect(prompt).not.toContain("excerpt-1");
      expect(h.first.runtime.indexVault).not.toHaveBeenCalled();expect(h.first.runtime.indexDocument).not.toHaveBeenCalled();
    } finally {rules();prompts();}
  });

  it("does not silently enable semantic features", () => {
    const harness = createHarness();
    harness.plugin.settings.semantic.enabled = false;
    harness.controller.openAskVault();

    expect(harness.openAskVaultModal).not.toHaveBeenCalled();
    expect(harness.notices).toContain("Включите semantic-функции в настройках");
  });

  it("captures one LLM configuration before context materialization", async () => {
    const harness = createHarness();
    const gate = manualGate();
    vi.mocked(harness.first.runtime.buildRagContext).mockImplementation(
      async () => {
        gate.enter();
        await gate.wait;
        return ragContext();
      },
    );
    const pending = harness.controller.askVault(
      "question",
      {},
      new AbortController().signal,
    );
    await gate.entered;

    harness.plugin.settings.apiKey = "llm-key-new";
    harness.plugin.settings.model = "llm-model-new";
    harness.plugin.settings.baseUrl = "https://new.example/v1";
    gate.release();
    await pending;

    const captured = harness.streamLanguageModel.mock.calls[0][0];
    expect(captured).toMatchObject({
      apiKey: "llm-key-old",
      model: "llm-model-old",
      baseUrl: "https://llm.example/v1",
    });
    expect(harness.first.runtime.buildRagContext).toHaveBeenCalledOnce();
  });

  it("fails invalid LLM settings before semantic retrieval", async () => {
    const harness = createHarness();
    harness.plugin.settings.apiKey = "";

    await expect(harness.controller.askVault(
      "question",
      {},
      new AbortController().signal,
    )).rejects.toBeInstanceOf(RagSettingsError);

    expect(harness.runtimeFactory).not.toHaveBeenCalled();
    expect(harness.streamLanguageModel).not.toHaveBeenCalled();
  });

  it("allows automatic semantic sync to commit during generation", async () => {
    const harness = createHarness();
    harness.controller.registerAutomaticSync();
    const streamGate = manualGate();
    harness.streamLanguageModel.mockImplementation(async (
      _settings,
      _system,
      _user,
      onToken,
    ) => {
      streamGate.enter();
      await streamGate.wait;
      onToken("old answer [S1]");
    });
    const pending = harness.controller.askVault(
      "question",
      {},
      new AbortController().signal,
    );
    await streamGate.entered;

    const file = new obsidianMocks.TFile();
    file.path = "A.md";
    harness.vaultListeners.get("modify")?.[0]?.(file);
    await flushTask();

    expect(harness.first.runtime.syncPaths).toHaveBeenCalledOnce();
    streamGate.release();
    const answer = await pending;
    expect(answer.context.sources[0].text).toBe("old frozen source");
  });

  it("allows Clear to finish after context freezes while generation continues", async () => {
    const harness = createHarness();
    const streamGate = manualGate();
    harness.streamLanguageModel.mockImplementation(async (
      _settings,
      _system,
      _user,
      onToken,
    ) => {
      streamGate.enter();
      await streamGate.wait;
      onToken("answer [S1]");
    });
    const pending = harness.controller.askVault(
      "question",
      {},
      new AbortController().signal,
    );
    await streamGate.entered;

    await harness.controller.clearIndex();

    expect(harness.first.runtime.clear).toHaveBeenCalledOnce();
    expect(harness.streamLanguageModel).not.toHaveResolved();
    streamGate.release();
    await pending;
  });

  it("allows Rebuild to finish after context freezes while the old answer continues", async () => {
    const harness = createHarness();
    const streamGate = manualGate();
    harness.streamLanguageModel.mockImplementation(async (
      _settings,
      _system,
      _user,
      onToken,
    ) => {
      streamGate.enter();
      await streamGate.wait;
      onToken("answer from old context [S1]");
    });
    const pending = harness.controller.askVault(
      "question",
      {},
      new AbortController().signal,
    );
    await streamGate.entered;

    await harness.controller.rebuildIndex();

    expect(harness.resetStorage).toHaveBeenCalledOnce();
    expect(harness.runtimeFactory).toHaveBeenCalledTimes(2);
    streamGate.release();
    const result = await pending;
    expect(result.answer).toContain("old context");
    expect(result.context.sources[0].text).toBe("old frozen source");
  });

  it("keeps a frozen prompt when future semantic state changes", async () => {
    const harness = createHarness();
    let sentUser = "";
    const streamGate = manualGate();
    harness.streamLanguageModel.mockImplementation(async (
      _settings,
      _system,
      user,
      onToken,
    ) => {
      sentUser = user;
      streamGate.enter();
      await streamGate.wait;
      onToken("answer [S1]");
    });
    const pending = harness.controller.askVault(
      "question",
      {},
      new AbortController().signal,
    );
    await streamGate.entered;

    harness.first.setContext(ragContext("future replacement source"));
    await harness.first.runtime.syncPaths({
      upsertPaths: ["A.md"],
      deletePaths: [],
    });
    streamGate.release();
    await pending;

    expect(sentUser).toContain("old frozen source");
    expect(sentUser).not.toContain("future replacement source");
  });

  it("keeps Ask your Vault usable while Companion is slow", async () => {
    const gate = manualGate();
    const companion: CompanionSyncPort = {
      getStatus: vi.fn(() => ({ kind: "syncing" as const })),
      subscribeStatus: vi.fn(() => () => undefined),
      invalidateConfiguration: vi.fn(),
      testConnection: vi.fn(async () => undefined),
      reconcile: vi.fn(async () => { await gate.wait; }),
      enqueueIncremental: vi.fn(),
      dispose: vi.fn(async () => undefined),
    };
    const harness = createHarness(companion);
    harness.plugin.settings.companion.enabled = true;
    harness.plugin.settings.companion.token = "companion-secret";
    await harness.controller.indexVault();
    expect(companion.reconcile).toHaveBeenCalledOnce();

    const result = await harness.controller.askVault(
      "question",
      {},
      new AbortController().signal,
    );

    expect(result.answer).toBe("answer [S1]");
    expect(result.context.sources[0].text).toBe("old frozen source");
    gate.release();
  });
});

describe("Ask Vault mode isolation", () => {
  it.each(["smart", "fast"] as const)("preserves the %s request and immutable source set", async (mode) => {
    const h = createHarness();
    const res = await h.controller.askVault("project", { mode, onContext: ctx => {
      expect(Object.isFrozen(ctx.sources)).toBe(true);
      expect(Object.isFrozen(ctx)).toBe(true);
    } }, new AbortController().signal);
    expect(h.first.runtime.buildRagContext).toHaveBeenCalledWith("project", expect.objectContaining({ mode }));
    expect(res.context.sources).toHaveLength(1);
    expect(h.streamLanguageModel).toHaveBeenCalledOnce();
    expect(h.confirm).not.toHaveBeenCalled();
  });

  it("rejects research instead of routing to an existing standard profile", async () => {
    const h = createHarness();
    await expect(h.controller.askVault("private", { mode: "research" }, new AbortController().signal)).rejects.toThrow("settings");
    expect(h.first.runtime.buildRagContext).not.toHaveBeenCalled();
    expect(h.streamLanguageModel).not.toHaveBeenCalled();
  });
});

describe("AV08 · configured credentials never enter the prompt", () => {
  for (const origin of ["question", "note"]) {
    it.each(["smart", "fast", "research"] as const)(`blocks the RouterAI rerank key in a ${origin} in %s`, async mode => {
      const h = createHarness();
      const s = h.plugin.settings;
      const marker = "fixture-router-rerank";
      s.provider = "routerai";
      s.baseUrl = routerBaseUrl;
      s.rerank.routerAiApiKey = marker;
      const context = ragContext(origin === "note" ? "example " + marker : "example");
      h.first.setContext(mode === "research" ? {
        ...context, assertCurrent: vi.fn(),
        trace: { route: mode, documents: 1, graphHops: 0, entityHops: 0, weak: false, limited: false },
      } : context);
      const network = vi.fn().mockRejectedValue(new Error("Unexpected request"));
      vi.stubGlobal("fetch", network);
      try {
        const question = origin === "question" ? "find " + marker : "find example";
        await expect(h.controller.askVault(question, { mode }, new AbortController().signal))
          .rejects.toMatchObject({ reason: "changed" });
        expect(h.first.runtime.buildRagContext).toHaveBeenCalledTimes(origin === "question" ? 0 : 1);
        expect(h.streamLanguageModel).not.toHaveBeenCalled();
        expect(h.confirm).not.toHaveBeenCalled();
        expect(network).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllGlobals();
      }
    });
  }

  it.each(["smart", "fast"] as const)("checks inactive profiles and secondary services in %s", async mode => {
    const h = createHarness(), s = h.plugin.settings;
    const tokens = ["fixture-alpha", "fixture-bravo", "fixture-charlie", "fixture-delta", "fixture-echo"];
    s.companion.token = tokens[0];
    s.rerank = { ...s.rerank, apiKey: tokens[1] };
    s.decisions = { ...s.decisions, apiKey: tokens[2] };
    s.semantic.routerAiApiKey = tokens[3];
    s.inactiveProviderProfiles = { openrouter: { model: "test", baseUrl: "https://invalid.example", apiKey: tokens[4] } };
    for (const token of tokens) {
      const c = ragContext();
      h.first.setContext({ ...c, sources: [{ ...c.sources[0], text: "example " + token }] });
      await expect(h.controller.askVault("example", { mode }, new AbortController().signal)).rejects.toMatchObject({reason:"changed"});
      await expect(h.controller.askVault(token, { mode }, new AbortController().signal)).rejects.toMatchObject({reason:"changed"});
    }
    expect(h.streamLanguageModel).not.toHaveBeenCalled();
  });
});
