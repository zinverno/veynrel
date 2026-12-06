import { setInstructionScope } from "../utils/knowledgeScope";
import { EmbeddingError } from "../embeddings/errors";
import { IndexingProviderError } from "../indexing/errors";
import type { IndexingExecutionOptions } from "../indexing/types";
import { semanticIndexFailureMessage } from "../utils/semanticIndexDiagnostics";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => ({
  App: class {},
  Plugin: class {},
  TFile: class {},
  Notice: class {
    hide(): void {}
  },
  Modal: class {
    app: unknown;
    titleEl = {};
    contentEl = {};
    constructor(app: unknown) {
      this.app = app;
    }
    open() {}
    close() {}
  },
  ButtonComponent: class {},
  MarkdownView: class {},
  normalizePath: (value: string) => value,
  getLanguage: () => "ru",
  requestUrl: vi.fn(),
}));

import type { EmbeddingSettings } from "../embeddings/types";
import type { CompanionSyncPort } from "../companionSync";
import { buildEmbeddingSpaceId } from "../indexing";
import { TFile } from "obsidian";
import type { Command } from "obsidian";
import { SemanticCompatibilityError } from "./errors";
import { SemanticSourceNotIndexedError } from "./errors";
import { AsyncReadWriteBarrier } from "./asyncReadWriteBarrier";
import {
  ObsidianSemanticController,
} from "./obsidianSemanticController";
import type {
  SemanticControllerDependencies,
} from "./obsidianSemanticController";
import type { SemanticRuntime } from "./types";

type RuntimeFactory = NonNullable<
  SemanticControllerDependencies["runtimeFactory"]
>;
type RuntimeFactoryInput = Parameters<RuntimeFactory>[0];

const RESULT = {
  mode: "reconcile" as const,
  documentsSeen: 1,
  documentsChanged: 1,
  documentsUnchanged: 0,
  documentsDeleted: 0,
  chunksSeen: 1,
  chunksEmbedded: 1,
  chunksDeleted: 0,
  generationBefore: 0,
  generationAfter: 1,
};

function deferred<T>(): {
  promise: Promise<T>;
  resolve(value: T): void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function semantic(
  overrides: Partial<EmbeddingSettings> = {},
): EmbeddingSettings {
  return {
    enabled: true,
    embeddingProvider: "openai-compatible",
    embeddingModel: "model-a",
    embeddingBaseUrl: "https://example.test/v1",
    openRouterApiKey: "",
    openAICompatibleApiKey: "sk-private",
    ...overrides,
  };
}

function fakeRuntime(overrides: Partial<SemanticRuntime> = {}): SemanticRuntime {
  let initialized = false;
  let count = 0;
  let generation = 0;
  const runtime: SemanticRuntime = {
    initialize: vi.fn(async () => {
      initialized = true;
    }),
    indexVault: vi.fn(async () => {
      initialized = true;
      count = 1;
      generation++;
      return { ...RESULT, generationAfter: generation };
    }),
    indexDocument: vi.fn(async () => {
      initialized = true;
      count = 1;
      generation++;
      return {
        ...RESULT,
        mode: "partial" as const,
        generationAfter: generation,
      };
    }),
    syncPaths: vi.fn(async () => {
      initialized = true;
      count = 1;
      generation++;
      return {
        ...RESULT,
        mode: "sync" as const,
        generationAfter: generation,
      };
    }),
    analyzeSemanticFocus: vi.fn(async () => undefined),
    analyzeGlobalSemanticMap: vi.fn(async () => ({ state: "core-unavailable" as const, indexedNoteCount: 0, mappedNoteCount: 0 })),
    listIndexedPaths: vi.fn(async () => ["Alpha.md"]),
    findSimilarNotes: vi.fn(async () => []),
    findPotentialDuplicates: vi.fn(async () => []),
    search: vi.fn(async () => []),
    buildRagContext: vi.fn(async () => ({
      sources: [],
      usedCodePoints: 0,
    })),
    clear: vi.fn(async () => {
      initialized = true;
      count = 0;
      generation++;
    }),
    getStats: vi.fn(() => ({
      initialized,
      indexing: false,
      vectorCount: count,
      vectorGeneration: generation,
      dimensions: initialized ? 3 : 0,
      embeddingSpaceId: initialized ? "space" : "",
    })),
    ...overrides,
  };
  return runtime;
}

function createHarness(
  settings = semantic(),
  dependencyOverrides: SemanticControllerDependencies = {},
) {
  const commands: Command[] = [];
  const notices: string[] = [];
  const activeFile = Object.assign(Object.create(TFile.prototype), {
    path: "Alpha.md",
    extension: "md",
  }) as TFile;
  const files = [activeFile];
  const app = {
    vault: {
      configDir: ".config",
      adapter: {
        exists: vi.fn(async () => false),
        remove: vi.fn(async () => undefined),
      },
      getMarkdownFiles: vi.fn(() => files),
      cachedRead: vi.fn(async () => "alpha body"),
    },
    metadataCache: {
      getFileCache: vi.fn(() => null),
    },
    workspace: {
      getActiveFile: vi.fn(() => files[0]),
    },
  };
  const plugin = {
    app,
    manifest: { id: "ai-knowledge-hub" },
    settings: {
      semantic: settings,
      semanticAutoSyncSuspended: false,
      companion: {
        enabled: false,
        endpoint: "http://127.0.0.1:27124",
        token: "",
        timeoutMs: 5000,
        vaultId: "11111111-1111-4111-8111-111111111111",
      },
    },
    addCommand: vi.fn((command: Command) => {
      commands.push(command);
      return command;
    }),
    saveSettings: vi.fn(async () => undefined),
  };
  const runtimes: SemanticRuntime[] = [];
  const runtimeFactory = vi.fn((_input: RuntimeFactoryInput) => {
    const runtime = fakeRuntime();
    runtimes.push(runtime);
    return runtime;
  });
  const confirm = vi.fn(async () => true);
  const openSearchModal = vi.fn();
  const openSimilarNotesModal = vi.fn();
  const openDuplicatesModal = vi.fn();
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
  const controller = new ObsidianSemanticController(plugin as never, {
    runtimeFactory,
    confirm,
    openSearchModal,
    openSimilarNotesModal,
    openDuplicatesModal,
    resetStorage,
    probeIndex,
    notice: (message) => {
      notices.push(message);
      return { hide() {} };
    },
    ...dependencyOverrides,
  });
  return {
    controller,
    plugin,
    app,
    commands,
    notices,
    runtimes,
    runtimeFactory,
    confirm,
    openSearchModal,
    openSimilarNotesModal,
    openDuplicatesModal,
    resetStorage,
    probeIndex,
  };
}

describe("ObsidianSemanticController commands and lazy behavior", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("window", {
      setTimeout: (callback: () => void, delayMs: number) =>
        setTimeout(callback, delayMs) as unknown as number,
      clearTimeout: (timer: number) => clearTimeout(timer),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("invalidates pending Companion work when connection settings change", () => {
    const companion: CompanionSyncPort = {
      getStatus: vi.fn(() => ({ kind: "idle" as const })),
      subscribeStatus: vi.fn(() => () => undefined),
      invalidateConfiguration: vi.fn(),
      testConnection: vi.fn(async () => undefined),
      reconcile: vi.fn(async () => undefined),
      enqueueIncremental: vi.fn(),
      dispose: vi.fn(async () => undefined),
    };
    const harness = createHarness(semantic(), { companionService: companion });

    harness.controller.notifyCompanionSettingsChanged();

    expect(companion.invalidateConfiguration).toHaveBeenCalledOnce();
  });

  it("Connect raw sync needs Semantic and never builds an index or reads Markdown when disabled", async () => {
    const h = createHarness(semantic({ enabled: false }));
    h.plugin.settings.companion.enabled = true;
    expect(await h.controller.rawSyncCompanion()).toBe("semantic-required");
    expect(h.runtimeFactory).not.toHaveBeenCalled(); expect(h.app.vault.cachedRead).not.toHaveBeenCalled();
    expect(h.notices).toEqual([]);
  });

  it("Connect raw sync rejects a trust-boundary edit while mirror capture is pending", async () => {
    const gate = deferred<void>(); const entered = deferred<void>();
    const companion: CompanionSyncPort = {
      getStatus: () => ({ kind: "idle" }), subscribeStatus: () => () => undefined,
      invalidateConfiguration: vi.fn(), testConnection: vi.fn(async () => {}),
      reconcile: vi.fn(async () => {}), enqueueIncremental: vi.fn(), dispose: vi.fn(async () => {}),
    };
    const runtime = fakeRuntime({ captureCompanionSnapshot: vi.fn(async () => {
      entered.resolve(); await gate.promise;
      return { generation: 1, notes: [], descriptor: { providerId: "openai-compatible", model: "model-a",
        baseUrl: "https://example.test/v1", dimensions: 3, normalized: true as const, embeddingSpaceId: "space" } };
    }) });
    const h = createHarness(semantic(), { companionService: companion, runtimeFactory: () => runtime });
    await h.controller.indexVault(); h.plugin.settings.companion.enabled = true;
    const pending = h.controller.rawSyncCompanion(); await entered.promise;
    h.plugin.settings.companion.endpoint = "https://another-server.example";
    h.controller.notifyCompanionSettingsChanged(); gate.resolve();
    expect(await pending).toBe("obsolete"); expect(companion.reconcile).not.toHaveBeenCalled();
    expect(runtime.indexVault).toHaveBeenCalledTimes(1);
  });

  it("registers all semantic commands without runtime or Vault reads", () => {
    const harness = createHarness();
    harness.controller.registerCommands();
    expect(harness.commands.map((command) => command.id)).toEqual([
      "ai-semantic-search",
      "ai-rag-ask-vault",
      "ai-semantic-find-similar-notes",
      "ai-semantic-find-potential-duplicates",
      "ai-semantic-index-vault",
      "ai-semantic-index-current-note",
      "ai-semantic-clear-index",
      "ai-semantic-rebuild-index",
    ]);
    expect(harness.runtimeFactory).not.toHaveBeenCalled();
    expect(harness.app.vault.getMarkdownFiles).not.toHaveBeenCalled();
    expect(harness.app.vault.cachedRead).not.toHaveBeenCalled();
  });

  it("keeps disabled commands visible but performs no semantic work", () => {
    const harness = createHarness(semantic({ enabled: false }));
    harness.controller.registerCommands();
    for (const command of harness.commands) command.callback?.();
    expect(harness.runtimeFactory).not.toHaveBeenCalled();
    expect(harness.openSearchModal).not.toHaveBeenCalled();
    expect(harness.openSimilarNotesModal).not.toHaveBeenCalled();
    expect(harness.openDuplicatesModal).not.toHaveBeenCalled();
    expect(harness.app.vault.getMarkdownFiles).not.toHaveBeenCalled();
    expect(harness.notices).toContain(
      "Включите semantic-функции в настройках",
    );
  });

  it("opens search without constructing the runtime", () => {
    const harness = createHarness();
    harness.controller.openSearch();
    expect(harness.openSearchModal).toHaveBeenCalledOnce();
    expect(harness.runtimeFactory).not.toHaveBeenCalled();
  });

  it("opens discovery UI lazily and snapshots the active Markdown path", () => {
    const harness = createHarness();
    harness.controller.openSimilarNotes();
    harness.controller.openPotentialDuplicates();
    expect(harness.openSimilarNotesModal).toHaveBeenCalledWith(
      harness.app,
      harness.controller,
      "Alpha.md",
    );
    expect(harness.openDuplicatesModal).toHaveBeenCalledWith(
      harness.app,
      harness.controller,
    );
    expect(harness.runtimeFactory).not.toHaveBeenCalled();
  });

  it("opens Pair Inspector without Decisions configuration, providers or a semantic runtime", async () => {
    const { PairInspectorModal } = await import("../consolidation/pairInspectorModal");
    const open = vi.spyOn(PairInspectorModal.prototype, "open");
    const harness = createHarness();
    Object.assign(harness.plugin.settings, { decisions: { enabled: false, apiKey: "" } });
    const before = JSON.stringify(harness.plugin.settings);
    harness.controller.inspectPair({ leftPath: "one/Same.md", rightPath: "two/Same.md", score: 1, leftMatches: [], rightMatches: [] });
    expect(open).toHaveBeenCalledOnce();
    expect(harness.runtimeFactory).not.toHaveBeenCalled();
    expect(harness.app.vault.getMarkdownFiles).not.toHaveBeenCalled();
    expect(JSON.stringify(harness.plugin.settings)).toBe(before);
    open.mockRestore();
  });

  it("requires an active Markdown file before opening Similar Notes", () => {
    const harness = createHarness();
    harness.app.workspace.getActiveFile.mockReturnValue(null as never);
    harness.controller.openSimilarNotes();
    expect(harness.openSimilarNotesModal).not.toHaveBeenCalled();
    expect(harness.notices).toContain(
      "Откройте Markdown-заметку для поиска похожих заметок.",
    );
  });

  it("reports an indexed-source miss without exposing its path", () => {
    const harness = createHarness();
    const message = harness.controller.errorMessage(
      new SemanticSourceNotIndexedError(),
    );
    expect(message).toBe(
      "Текущая заметка отсутствует в семантическом индексе.",
    );
    expect(message).not.toContain("Alpha.md");
  });

  it("delegates discovery reads through one compatible runtime", async () => {
    const runtime = fakeRuntime({
      getStats: vi.fn(() => ({
        initialized: true,
        indexing: false,
        vectorCount: 2,
        vectorGeneration: 4,
        dimensions: 3,
        embeddingSpaceId: "space",
      })),
    });
    const harness = createHarness(semantic(), {
      runtimeFactory: vi.fn(() => runtime),
    });

    expect(await harness.controller.listIndexedPaths()).toEqual(["Alpha.md"]);
    await harness.controller.findSimilarNotes("Alpha.md");
    await harness.controller.findPotentialDuplicates();

    expect(runtime.findSimilarNotes).toHaveBeenCalledWith("Alpha.md", {
      limit: 10,
      matchesPerDocument: 3,
    });
    expect(runtime.findPotentialDuplicates).toHaveBeenCalledWith({
      limit: 100,
      matchesPerDocument: 3,
    });
  });

  it("does nothing when full-index confirmation is declined", async () => {
    const harness = createHarness();
    harness.confirm.mockResolvedValue(false);
    await harness.controller.indexVault();
    expect(harness.confirm).toHaveBeenCalledOnce();
    expect(harness.runtimeFactory).not.toHaveBeenCalled();
    expect(harness.app.vault.cachedRead).not.toHaveBeenCalled();
  });

  it("runs a confirmed full index with an immutable settings snapshot", async () => {
    const harness = createHarness();
    harness.app.vault.configDir = ".custom-config";
    await harness.controller.indexVault();
    expect(harness.runtimeFactory).toHaveBeenCalledOnce();
    const input = harness.runtimeFactory.mock.calls[0][0];
    expect(input.settings).toEqual(harness.plugin.settings.semantic);
    expect(input.settings).not.toBe(harness.plugin.settings.semantic);
    expect(input.basePath).toBe(
      ".custom-config/plugins/ai-knowledge-hub/semantic-index",
    );
    expect(input.basePath).not.toContain(".obsidian/");
    expect(harness.runtimes[0].indexVault).toHaveBeenCalledOnce();
  });

  it("excludes a managed note from the current-note command before reading its body", async () => {
    const h = createHarness();
    const removeScope = setInstructionScope(h.app.vault, path => path === "Alpha.md");
    try {
      await h.controller.indexCurrentNote();
      expect(h.app.vault.cachedRead).not.toHaveBeenCalled();
      expect(h.runtimeFactory).not.toHaveBeenCalled();
    } finally { removeScope(); }
  });

  it("rechecks the selected source after an asynchronous read", async () => {
    const h = createHarness();
    const blocked = new Set<string>();
    const removeScope = setInstructionScope(h.app.vault, path => blocked.has(path));
    try {
      h.app.vault.cachedRead.mockImplementationOnce(async () => { blocked.add("Alpha.md"); return "fixture"; });
      await h.controller.indexCurrentNote();
      expect(h.runtimeFactory).not.toHaveBeenCalled();
    } finally { removeScope(); }
  });

  it("shows the configured Ollama host and cancellation reads no source", async () => {
    const h = createHarness(semantic({ embeddingProvider: "ollama", embeddingBaseUrl: "https://embeddings.example.test" }));
    h.confirm.mockResolvedValue(false);
    await h.controller.indexCurrentNote();
    const confirmation = vi.mocked(h.confirm).mock.calls as unknown[][];
    expect(JSON.stringify(confirmation[0][1])).toContain("https://embeddings.example.test");
    expect(h.app.vault.cachedRead).not.toHaveBeenCalled();
    expect(h.runtimeFactory).not.toHaveBeenCalled();
  });

  it("reads and indexes only the active Markdown note", async () => {
    const harness = createHarness();
    await harness.controller.indexCurrentNote();
    expect(harness.app.vault.cachedRead).toHaveBeenCalledOnce();
    expect(harness.app.vault.getMarkdownFiles).not.toHaveBeenCalled();
    const [document, options] = vi.mocked(harness.runtimes[0].indexDocument).mock.calls[0];
    expect(document).toEqual({
      path: "Alpha.md",
      content: "alpha body",
      cache: null,
    });
    expect(typeof options?.isCurrent).toBe("function");
    expect(typeof options?.shouldCommit).toBe("function");
    expect(harness.runtimes[0].indexVault).not.toHaveBeenCalled();
  });

  it("requires confirmations for clear and rebuild", async () => {
    const clearHarness = createHarness();
    await clearHarness.controller.clearIndex();
    expect(clearHarness.confirm).toHaveBeenCalledOnce();
    expect(clearHarness.runtimes[0].clear).toHaveBeenCalledOnce();

    const rebuildHarness = createHarness();
    await rebuildHarness.controller.rebuildIndex();
    expect(rebuildHarness.confirm).toHaveBeenCalledOnce();
    expect(rebuildHarness.resetStorage).toHaveBeenCalledOnce();
    expect(rebuildHarness.runtimes[0].indexVault).toHaveBeenCalledOnce();
  });

  it("blocks overlapping mutating operations", async () => {
    const harness = createHarness();
    let resolveConfirmation: (value: boolean) => void = () => {};
    harness.confirm.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirmation = resolve;
        }),
    );
    const first = harness.controller.indexVault();
    await Promise.resolve();
    const second = harness.controller.clearIndex();
    await second;
    expect(harness.confirm).toHaveBeenCalledOnce();
    expect(harness.notices).toContain(
      "Другая операция с семантическим индексом уже выполняется.",
    );
    resolveConfirmation(false);
    await first;
  });

  it("releases busy state after failure", async () => {
    const harness = createHarness();
    const runtime = fakeRuntime({
      indexVault: vi
        .fn()
        .mockRejectedValueOnce(new Error("failure"))
        .mockResolvedValueOnce(RESULT),
    });
    harness.runtimeFactory.mockReturnValue(runtime);
    await harness.controller.indexVault();
    await harness.controller.indexVault();
    expect(runtime.indexVault).toHaveBeenCalledTimes(2);
    expect(harness.confirm).toHaveBeenCalledTimes(2);
  });

  it("replaces the runtime when provider settings change", async () => {
    const harness = createHarness();
    await harness.controller.refreshSemanticStatus();
    harness.plugin.settings.semantic.embeddingModel = "model-b";
    await harness.controller.refreshSemanticStatus();
    expect(harness.runtimeFactory).toHaveBeenCalledTimes(2);
    expect(
      harness.runtimeFactory.mock.calls.map(
        (call) => call[0].settings.embeddingModel,
      ),
    ).toEqual(["model-a", "model-b"]);
  });

  it("does not reactivate a delayed runtime from an old settings epoch", async () => {
    const oldProbe = deferred<{
      state: "present";
      source: "main";
      descriptor: {
        dimensions: number;
        embeddingSpaceId: string;
        generation: number;
        count: number;
      };
    }>();
    const probeIndex = vi
      .fn()
      .mockImplementationOnce(() => oldProbe.promise)
      .mockImplementation(async () => ({
        state: "present" as const,
        source: "main" as const,
        descriptor: {
          dimensions: 3,
          embeddingSpaceId: buildEmbeddingSpaceId({
            providerId: "openai-compatible",
            model: "model-b",
            baseUrl: "https://example.test/v1",
            dimensions: 3,
          }),
          generation: 1,
          count: 1,
        },
      }));
    const created: Array<{
      model: string;
      runtime: SemanticRuntime;
    }> = [];
    const runtimeFactory = vi.fn((input: { settings: EmbeddingSettings }) => {
      const runtime = fakeRuntime();
      created.push({ model: input.settings.embeddingModel, runtime });
      return runtime;
    });
    const harness = createHarness(semantic(), {
      probeIndex,
      runtimeFactory,
    });

    const staleRefresh = harness.controller.refreshSemanticStatus();
    await vi.waitFor(() => expect(probeIndex).toHaveBeenCalledOnce());
    harness.plugin.settings.semantic.embeddingModel = "model-b";
    harness.controller.notifySettingsChanged();
    oldProbe.resolve({
      state: "present",
      source: "main",
      descriptor: {
        dimensions: 3,
        embeddingSpaceId: buildEmbeddingSpaceId({
          providerId: "openai-compatible",
          model: "model-a",
          baseUrl: "https://example.test/v1",
          dimensions: 3,
        }),
        generation: 1,
        count: 1,
      },
    });
    await staleRefresh;

    const afterStale = (
      harness.controller as unknown as {
        runtimeSlot: { runtime: SemanticRuntime } | null;
      }
    ).runtimeSlot;
    expect(afterStale).toBeNull();

    await harness.controller.refreshSemanticStatus();
    const current = (
      harness.controller as unknown as {
        runtimeSlot: { runtime: SemanticRuntime } | null;
      }
    ).runtimeSlot;
    expect(created.map((entry) => entry.model)).toEqual([
      "model-a",
      "model-b",
    ]);
    expect(current?.runtime).toBe(created[1].runtime);
    expect(current?.runtime).not.toBe(created[0].runtime);
  });

  it("uses the selected key in the in-memory runtime signature", async () => {
    const harness = createHarness();
    await harness.controller.refreshSemanticStatus();
    harness.plugin.settings.semantic.openAICompatibleApiKey = "sk-new";
    await harness.controller.refreshSemanticStatus();
    expect(harness.runtimeFactory).toHaveBeenCalledTimes(2);
    expect(harness.notices.join(" ")).not.toContain("sk-new");
  });

  it("shows the safe compatibility message without resetting storage", async () => {
    const harness = createHarness();
    const runtime = fakeRuntime({
      initialize: vi.fn(async () => {
        throw new SemanticCompatibilityError(
          new Error("https://user:secret@example.test"),
        );
      }),
    });
    harness.runtimeFactory.mockReturnValue(runtime);
    await harness.controller.refreshSemanticStatus();
    expect(harness.controller.getSemanticStatus().kind).toBe(
      "incompatible",
    );
    expect(harness.resetStorage).not.toHaveBeenCalled();
    expect(harness.notices.join(" ")).toContain(
      "Семантический индекс создан другой embedding-моделью",
    );
    expect(harness.notices.join(" ")).not.toContain("secret");
  });

  it("refreshes a missing index without constructing a runtime", async () => {
    const probeIndex = vi.fn(async () => ({ state: "absent" as const }));
    const harness = createHarness(semantic(), { probeIndex });
    await expect(harness.controller.refreshSemanticStatus()).resolves.toMatchObject({
      kind: "not-initialized",
      vectorCount: 0,
      dimensions: 0,
    });
    expect(probeIndex).toHaveBeenCalledOnce();
    expect(harness.runtimeFactory).not.toHaveBeenCalled();
    expect(harness.app.vault.cachedRead).not.toHaveBeenCalled();
  });

  it("re-checks enabled after waiting for a shared lease", async () => {
    const barrier = new AsyncReadWriteBarrier();
    const exclusive = await barrier.acquireExclusive();
    const harness = createHarness(semantic(), { barrier });
    const pending = harness.controller.refreshSemanticStatus();
    await Promise.resolve();

    harness.plugin.settings.semantic.enabled = false;
    harness.controller.notifySettingsChanged();
    exclusive.release();

    await expect(pending).resolves.toMatchObject({ kind: "disabled" });
    expect(harness.probeIndex).not.toHaveBeenCalled();
    expect(harness.runtimeFactory).not.toHaveBeenCalled();
  });
});

describe("safe explicit indexing status", () => {
  beforeEach(() => vi.stubGlobal("window", { setTimeout, clearTimeout }));
  afterEach(() => vi.unstubAllGlobals());
  it.each(["routerai", "openrouter", "openai-compatible", "ollama"] as const)("never automatically repeats a sent embedding batch for %s", async (embeddingProvider) => {
    const h = createHarness(semantic({ embeddingProvider }));
    const runtime = fakeRuntime();
    h.runtimeFactory.mockReturnValue(runtime);
    await h.controller.indexVault();
    expect(runtime.indexVault).toHaveBeenCalledOnce();
    expect(vi.mocked(runtime.indexVault).mock.calls[0][0]?.retryTransient).toBe(false);
  });

  it.each(["indexVault", "rebuildIndex"] as const)("%s forwards policy, copies progress, then clears it on failure/check/success", async (method) => {
    const h = createHarness(); const gate = deferred<void>();
    const runtime = fakeRuntime({ indexVault: vi.fn(async (options?: IndexingExecutionOptions) => {
      expect(options?.embeddingTimeoutMs).toBe(90_000); expect(options?.retryTransient).toBe(false);
      expect(options?.shouldCommit?.()).toBe(true);
      await runtime.initialize();
      options?.onProgress?.({ phase: "embedding", documentsTotal: 159, chunksTotal: 347, chunksCompleted: 96, batchCurrent: 3, batchTotal: 11 });
      await gate.promise;
      throw new IndexingProviderError("Safe request failure", new EmbeddingError("server", 503));
    }) });
    h.runtimeFactory.mockReturnValue(runtime);
    const listener = vi.fn(); h.controller.subscribeStatus(listener);
    const pending = h.controller[method]();
    await vi.waitFor(() => expect(h.controller.getSemanticStatus().progress?.chunksCompleted).toBe(96));
    h.controller.getSemanticStatus().progress!.chunksCompleted = 200;
    h.controller.getCachedIndexState().progress!.chunksCompleted = 300;
    expect(h.controller.getSemanticStatus().progress?.chunksCompleted).toBe(96);
    expect(listener).toHaveBeenCalled(); gate.resolve(); await pending;
    expect(h.controller.getSemanticStatus()).toMatchObject({ kind: "error", failure: "provider-server", progress: undefined });
    expect(h.notices).toContain(semanticIndexFailureMessage("provider-server"));
    await h.controller.refreshSemanticStatus(); expect(h.controller.getSemanticStatus().failure).toBeUndefined();
    vi.mocked(runtime.indexVault).mockResolvedValue(RESULT);
    await h.controller[method](); expect(h.controller.getSemanticStatus().progress).toBeUndefined();
    expect(h.controller.getSemanticStatus().failure).toBeUndefined();
  });
  it.each(["settings", "dispose"])("drops old progress and errors after %s", async (change) => {
    const h = createHarness(); const gate = deferred<void>(); let options: IndexingExecutionOptions | undefined;
    const runtime = fakeRuntime({ indexVault: vi.fn(async (input?: IndexingExecutionOptions) => {
      options = input; await runtime.initialize(); input?.onProgress?.({ phase: "reading" }); await gate.promise;
      input?.onProgress?.({ phase: "embedding", chunksTotal: 5, chunksCompleted: 4 });
      throw new IndexingProviderError("Safe failure", new EmbeddingError("auth", 401));
    }) });
    h.runtimeFactory.mockReturnValue(runtime); const pending = h.controller.indexVault();
    await vi.waitFor(() => expect(options).toBeDefined());
    let disposed: Promise<void> | undefined;
    if (change === "settings") { h.plugin.settings.semantic.embeddingModel = "changed"; h.controller.notifySettingsChanged(); }
    else disposed = h.controller.dispose();
    expect(h.controller.getSemanticStatus().progress).toBeUndefined(); expect(options?.isCurrent?.()).toBe(false);
    gate.resolve(); await pending; await disposed;
    expect(h.controller.getSemanticStatus().progress).toBeUndefined(); expect(h.controller.getSemanticStatus().failure).toBeUndefined();
    expect(h.notices).not.toContain(semanticIndexFailureMessage("provider-auth"));
  });
});

it.each([['indexVault', 'save'], ['indexVault', 'capture'], ['rebuildIndex', 'save'], ['rebuildIndex', 'capture']] as const)(
  "does not publish %s success after settings change during %s", async (method, stage) => {
    vi.stubGlobal("window", { setTimeout, clearTimeout });
    try {
      const entered = deferred<void>(), gate = deferred<void>();
      const companion: CompanionSyncPort = {
        getStatus: () => ({ kind: "idle" as const }), subscribeStatus: () => () => undefined,
        invalidateConfiguration: vi.fn(), testConnection: vi.fn(async () => {}), reconcile: vi.fn(async () => {}),
        enqueueIncremental: vi.fn(), dispose: vi.fn(async () => {}),
      };
      const capture = vi.fn(async () => {
        if (stage === 'capture') { entered.resolve(); await gate.promise; }
        return { generation: 1, notes: [], descriptor: { providerId: "openai-compatible", model: "model-a",
          baseUrl: "https://example.test/v1", dimensions: 3, normalized: true as const, embeddingSpaceId: "space" } };
      });
      const runtime = fakeRuntime({ captureCompanionSnapshot: capture });
      const h = createHarness(semantic(), { companionService: companion, runtimeFactory: () => runtime });
      h.plugin.settings.companion.enabled = true;
      if (stage === 'save') {
        h.plugin.settings.semanticAutoSyncSuspended = true;
        h.plugin.saveSettings.mockImplementation(async () => { entered.resolve(); await gate.promise; });
      }
      const pending = h.controller[method](); await entered.promise;
      h.plugin.settings.semantic.embeddingModel = "changed"; h.controller.notifySettingsChanged();
      gate.resolve(); await pending;
      expect(h.notices.join(' ')).not.toContain('generation');
      expect(companion.reconcile).not.toHaveBeenCalled();
      expect(h.controller.getSemanticStatus().failure).toBeUndefined();
      expect(h.controller.getSemanticStatus().progress).toBeUndefined();
      if (stage === 'save') expect(capture).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  },
);

describe("transient rejected batch diagnostics", () => {
  beforeEach(() => vi.stubGlobal("window", { setTimeout, clearTimeout }));
  afterEach(() => vi.unstubAllGlobals());
  const shape = { batchCurrent: 17, batchTotal: 17, inputCount: 3, largestInputChars: 1800, totalInputChars: 4700, oversizedInputCount: 0 };
  it.each(["check", "build", "settings", "dispose"])("copies failure counts and clears them on %s", async (next) => {
    const h = createHarness();
    const runtime = fakeRuntime({ indexVault: vi.fn(async () => {
      await runtime.initialize(); throw new IndexingProviderError("Safe request failure", new EmbeddingError("request", 400), shape);
    }) });
    h.runtimeFactory.mockReturnValue(runtime); await h.controller.indexVault();
    expect(h.controller.getSemanticStatus()).toMatchObject({ kind: "error", failure: "provider-request", rejectedBatch: shape, progress: undefined });
    h.controller.getSemanticStatus().rejectedBatch!.inputCount = 999;
    h.controller.getCachedIndexState().rejectedBatch!.inputCount = 999;
    expect(h.controller.getSemanticStatus().rejectedBatch).toEqual(shape);
    if (next === "check") await h.controller.refreshSemanticStatus();
    if (next === "build") {
      vi.mocked(runtime.indexVault).mockImplementation(async () => {
        expect(h.controller.getSemanticStatus().rejectedBatch).toBeUndefined(); return RESULT;
      });
      await h.controller.indexVault();
    }
    if (next === "settings") { h.plugin.settings.semantic.embeddingModel = "changed"; h.controller.notifySettingsChanged(); }
    if (next === "dispose") await h.controller.dispose();
    expect(h.controller.getSemanticStatus().rejectedBatch).toBeUndefined();
  });
});
