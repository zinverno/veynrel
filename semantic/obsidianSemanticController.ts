import { indexProtectionHeader } from "../chunking/markdownChunker";
import { sameLanguageModelConnection } from "../deep/product/languageModelSettingsPort";
import { RagScopeError } from "../rag/errors";
import type { RagRetrieval } from "../rag/types";
import { ResearchDispatcher, researchProfile } from "../rag/research";
import { localRefinement } from "./localRefinement";
import { localCardEncoder } from "./localCardEncoder";
import { protectedMarkdownContent } from "../utils/protectedMarkdown";
import { observeInstructionScope } from "../utils/knowledgeScope";
import { embeddingApiKey } from "../embeddings/factory";
import { buildEmbeddingEndpoint, parseEmbeddingBaseUrl } from "../embeddings/shared";
import { registryFor, instructionPath } from "../instructions/registry";
import { createReviewFacts } from "../consolidation/obsidianReviewFacts";
import type { SafeApplyService } from "../consolidation/safeApply";
import type { GlobalSemanticAnalysis, GlobalSemanticOptions, SemanticFocusAnalysis } from "./globalSemanticMap";
import { DecisionsError, OpenRouterDecisionsProvider, testDecisionsConnection } from "../decisions/openRouterDecisions";
import { mergeDecisionsSettings } from "../decisions/types";
import type { DecisionsProvider, DecisionsSettings } from "../decisions/types";
import { OverlapSession } from "../decisions/overlapSession";
import { OverlapModal } from "../decisions/overlapModal";
import { PairReview } from "../consolidation/pairReview";
import { PairInspectorModal } from "../consolidation/pairInspectorModal";
import type { RelationshipSession } from "../consolidation/relationshipSession";
import { createRerankProvider, rerankConfigured, testRerankConnection } from "../rerank/openRouterRerank";
import { refineCandidates } from "../rerank/refinedSearch";
import { mergeRerankSettings, rerankCandidateLimit, RERANK_LIMITS } from "../rerank/types";
import type { RefinedSearchUpdate, RerankProvider, RerankSettings } from "../rerank/types";
import { EmbeddingError } from "../embeddings/errors";
import { INDEXING_EMBEDDING_TIMEOUT_MS } from "../indexing/indexingService";
import { IndexingObsoleteError } from "../indexing/errors";
import type { IndexingExecutionOptions } from "../indexing/types";
import { semanticIndexFailureMessage } from "../utils/semanticIndexDiagnostics";
import { classifyIndexingFailure } from "./indexingFailure";
import { App, Notice, Plugin, TFile } from "obsidian";
import type { TAbstractFile } from "obsidian";
import { streamOpenRouter, validateSettings } from "../api";
import { MAX_TOKENS_STREAM } from "../constants";
import type { AIHubSettings } from "../settings";
import {
  RagGenerationError,
  RagInsufficientContextError,
  RagService,
  RagSettingsError,
  RagValidationError,
} from "../rag";
import { AskVaultModal } from "../rag/ragModal";
import type {
  RagAskCallbacks,
  RagAskResult,
  RagContext,
} from "../rag/types";
import { t as tr } from "../i18n";
import {
  EMBEDDING_PROVIDER_PROFILES,
} from "../embeddings/types";
import type { EmbeddingSettings } from "../embeddings/types";
import {
  buildEmbeddingSpaceId,
  IndexingCompatibilityError,
  IndexingProviderError,
  IndexingSourceError,
  isMarkdownPath,
  isMarkdownTFile,
} from "../indexing";
import type {
  IndexDocumentInput,
  IndexingRunResult,
} from "../indexing";
import {
  SemanticCompatibilityError,
  SemanticNotReadyError,
  SemanticProviderError,
  SemanticSourceNotIndexedError,
  SemanticStorageError,
  SemanticValidationError,
} from "./errors";
import { AsyncReadWriteBarrier } from "./asyncReadWriteBarrier";
import {
  SemanticAutoSync,
} from "./semanticAutoSync";
import type { SemanticAutoSyncBatch } from "./semanticAutoSync";
import { createObsidianSemanticRuntime } from "./obsidianSemanticRuntime";
import { confirmSemanticOperation } from "./semanticConfirmModal";
import type { SemanticConfirmation } from "./semanticConfirmModal";
import { probeSemanticIndex } from "./semanticIndexProbe";
import type {
  SemanticIndexDescriptor,
  SemanticIndexProbeResult,
} from "./semanticIndexProbe";
import { SemanticSearchModal } from "./semanticSearchModal";
import {
  SemanticDuplicatesModal,
  SemanticSimilarNotesModal,
} from "./semanticDiscoveryModal";
import {
  resetSemanticStorage,
  semanticIndexBasePath,
} from "./semanticStorageMaintenance";
import { SemanticStoreRegistry } from "./semanticStoreRegistry";
import type {
  SemanticDocumentResult,
  SemanticDocumentSimilarity,
  SemanticDuplicatePair,
  SemanticRuntime,
  SemanticRuntimeStats,
  SemanticStatus,
  SemanticIndexState,
} from "./types";
import { normalizeVectorStoreBasePath } from "../vectorStore";
import { CompanionClientError, CompanionSyncService } from "../companionSync";
import type {
  CompanionConnectionStatus,
  CompanionSettings,
  CompanionIncrementalChange,
  CompanionSnapshot,
  CompanionSyncPort,
} from "../companionSync";

interface SemanticPluginHost {
  app: App;
  manifest: { id: string };
  settings: AIHubSettings;
  addCommand(command: Parameters<Plugin["addCommand"]>[0]): unknown;
  registerEvent(eventRef: Parameters<Plugin["registerEvent"]>[0]): void;
  saveSettings(): Promise<void>;
}

export interface SemanticControllerDependencies {
  safeApply?: SafeApplyService;
  relationshipSession?: (paths: readonly [string, string]) => RelationshipSession;
  decisionsProvider?: (settings: DecisionsSettings) => DecisionsProvider;
  rerankProvider?: (settings: RerankSettings) => RerankProvider;
  runtimeFactory?: (input: {
    app: App;
    settings: EmbeddingSettings;
    basePath: string;
    storeRegistry: SemanticStoreRegistry;
    existingDescriptor?: SemanticIndexDescriptor;
  }) => SemanticRuntime;
  confirm?: (
    app: App,
    confirmation: SemanticConfirmation,
  ) => Promise<boolean>;
  notice?: (message: string, duration?: number) => { hide(): void };
  openSearchModal?: (
    app: App,
    controller: ObsidianSemanticController,
    query?: string,
  ) => void;
  openAskVaultModal?: (
    app: App,
    controller: ObsidianSemanticController,
  ) => void;
  openSimilarNotesModal?: (
    app: App,
    controller: ObsidianSemanticController,
    sourcePath: string,
  ) => void;
  openDuplicatesModal?: (
    app: App,
    controller: ObsidianSemanticController,
  ) => void;
  resetStorage?: typeof resetSemanticStorage;
  probeIndex?: typeof probeSemanticIndex;
  barrier?: AsyncReadWriteBarrier;
  storeRegistry?: SemanticStoreRegistry;
  streamLanguageModel?: typeof streamOpenRouter;
  autoSyncDebounceMs?: number;
  companionService?: CompanionSyncPort;
}

interface RuntimeSlot {
  signature: string;
  runtime: SemanticRuntime;
  snapshot: EmbeddingSettings;
  epoch: number;
}

type SemanticRuntimeIntent =
  | "inspect"
  | "search"
  | "index"
  | "auto"
  | "clear"
  | "rebuild";

type AutomaticSyncPolicy =
  | "active"
  | "disabled"
  | "suspended"
  | "suspended-disabled"
  | "clearing"
  | "disposed";

function safeSettingsSnapshot(settings: EmbeddingSettings): EmbeddingSettings {
  return {
    enabled: settings.enabled,
    embeddingProvider: settings.embeddingProvider,
    embeddingModel: settings.embeddingModel,
    embeddingBaseUrl: settings.embeddingBaseUrl,
    routerAiApiKey: settings.routerAiApiKey,
    openRouterApiKey: settings.openRouterApiKey,
    openAICompatibleApiKey: settings.openAICompatibleApiKey,
  };
}

function languageModelSettingsSnapshot(settings: AIHubSettings): AIHubSettings {
  return {
    ...settings,
    deepAudit: { ...settings.deepAudit },
    semantic: { ...settings.semantic },
  };
}

function askCredentials(s: AIHubSettings): string[] {
  return [
    s.apiKey, s.companion?.token, s.rerank?.apiKey, s.rerank?.routerAiApiKey, s.decisions?.apiKey,
    s.semantic.openRouterApiKey, s.semantic.openAICompatibleApiKey, s.semantic.routerAiApiKey,
    ...Object.values(s.inactiveProviderProfiles ?? {}).map(profile => profile?.apiKey),
  ].map(value => value?.trim() ?? "").filter(Boolean);
}

function settingsSignature(settings: EmbeddingSettings): string {
  return JSON.stringify([
    settings.enabled,
    settings.embeddingProvider,
    settings.embeddingModel,
    settings.embeddingBaseUrl,
    embeddingApiKey(settings),
  ]);
}

interface SharedSemanticMutationState {
  queues: Map<string, Promise<void>>;
}

const SHARED_SEMANTIC_MUTATION_STATE: unique symbol = Symbol.for(
  "vault-audit-ai.semantic-mutation-state.v1",
) as never;

type WindowWithSemanticMutationState = Window & {
  [SHARED_SEMANTIC_MUTATION_STATE]?: SharedSemanticMutationState;
};

function sharedSemanticMutationState(): SharedSemanticMutationState {
  const root = window as WindowWithSemanticMutationState;
  const existing = root[SHARED_SEMANTIC_MUTATION_STATE];
  if (existing) return existing;
  const created: SharedSemanticMutationState = { queues: new Map() };
  root[SHARED_SEMANTIC_MUTATION_STATE] = created;
  return created;
}

function enqueueSharedSemanticMutation<T>(
  basePath: string,
  operation: () => Promise<T>,
): Promise<T> {
  const state = sharedSemanticMutationState();
  const key = normalizeVectorStoreBasePath(basePath);
  const previous = state.queues.get(key);
  const pending = previous ? previous.then(operation) : operation();
  const tail = pending.then(
    () => undefined,
    () => undefined,
  );
  state.queues.set(key, tail);
  void tail.then(() => {
    if (state.queues.get(key) === tail) state.queues.delete(key);
  });
  return pending;
}

export class ObsidianSemanticController {
  private decisionsRevision = 0;
  private readonly overlapSessions = new Set<OverlapSession>();
  private readonly pairReviews = new Set<PairReview>();
  private readonly pairInspectors = new Set<PairInspectorModal>();
  private readonly safeApply?: SafeApplyService;
  private readonly relationshipSession?: SemanticControllerDependencies["relationshipSession"];
  private readonly decisionsTests = new Set<AbortController>();
  private readonly decisionsProvider: (settings: DecisionsSettings) => DecisionsProvider;
  private rerankRevision = 0;
  private sourceRevision = 0;
  private readonly askInvalidations = new Set<() => void>();
  private readonly stopObservingScope: () => void;

  onAskInvalidated(clear: () => void): () => void {
    this.askInvalidations.add(clear);
    return () => this.askInvalidations.delete(clear);
  }
  private readonly rerankRequests = new Set<AbortController>();
  private readonly manualRerankRequests = new Set<AbortController>();
  private rerankSessionId = 0;
  private readonly rerankProvider: (settings: RerankSettings) => RerankProvider;
  private readonly runtimeFactory: NonNullable<
    SemanticControllerDependencies["runtimeFactory"]
  >;
  private readonly confirm: NonNullable<
    SemanticControllerDependencies["confirm"]
  >;
  private readonly notice: NonNullable<
    SemanticControllerDependencies["notice"]
  >;
  private readonly openSearchModal: NonNullable<
    SemanticControllerDependencies["openSearchModal"]
  >;
  private readonly openAskVaultModal: NonNullable<
    SemanticControllerDependencies["openAskVaultModal"]
  >;
  private readonly openSimilarNotesModal: NonNullable<
    SemanticControllerDependencies["openSimilarNotesModal"]
  >;
  private readonly openDuplicatesModal: NonNullable<
    SemanticControllerDependencies["openDuplicatesModal"]
  >;
  private readonly resetStorage: NonNullable<
    SemanticControllerDependencies["resetStorage"]
  >;
  private readonly probeIndex: NonNullable<
    SemanticControllerDependencies["probeIndex"]
  >;
  private readonly barrier: AsyncReadWriteBarrier;
  private readonly storeRegistry: SemanticStoreRegistry;
  private readonly streamLanguageModel: typeof streamOpenRouter;
  private readonly research = new ResearchDispatcher();
  private readonly ragService: RagService;
  private readonly autoSync: SemanticAutoSync;
  private readonly companionService: CompanionSyncPort;
  private companionConfigurationRevision = 0;
  private readonly pendingCompanionRenames = new Map<string, string>();
  private runtimeSlot: RuntimeSlot | null = null;
  private operationBusy = false;
  private settingsEpoch = 0;
  private runtimeRevision = 0;
  private indexingQueue: Promise<void> = Promise.resolve();
  private autoSyncRegistered = false;
  private autoSyncFailureNoticed = false;
  private autoSyncPolicy: AutomaticSyncPolicy;
  private disposePromise: Promise<void> | null = null;
  private cachedStatus!: SemanticStatus;
  private readonly statusListeners = new Set<() => void>();
  private statusNotificationPending = false;

  private get status(): SemanticStatus { return this.cachedStatus; }
  private set status(next: SemanticStatus) {
    const previous = this.cachedStatus;
    this.cachedStatus = next;
    if (previous && (previous.vectorGeneration !== next.vectorGeneration || previous.vectorCount !== next.vectorCount)) {
      for (const request of this.manualRerankRequests) request.abort();
      // Initial preview preparation may itself load the index. There is no shown snapshot to invalidate yet.
      for (const session of this.overlapSessions) if (session.view.preview) session.invalidate();
    }
    if (JSON.stringify(previous) === JSON.stringify(next) || this.statusNotificationPending || !this.statusListeners.size) return;
    // Coalesce synchronous status transitions. Cached reads during rendering must not recurse into rendering.
    this.statusNotificationPending = true;
    queueMicrotask(() => {
      this.statusNotificationPending = false;
      for (const listener of [...this.statusListeners]) {
        try { listener(); } catch { /* Views cannot fail an index commit or settings update. */ }
      }
    });
  }

  subscribeStatus(listener: () => void): () => void {
    this.statusListeners.add(listener);
    return () => { this.statusListeners.delete(listener); };
  }

  constructor(
    private readonly plugin: SemanticPluginHost,
    dependencies: SemanticControllerDependencies = {},
  ) {
    this.safeApply = dependencies.safeApply;
    this.relationshipSession = dependencies.relationshipSession;
    this.barrier = dependencies.barrier ?? new AsyncReadWriteBarrier();
    this.rerankProvider = dependencies.rerankProvider ?? createRerankProvider;
    this.decisionsProvider = dependencies.decisionsProvider ?? (settings => new OpenRouterDecisionsProvider(settings));
    this.storeRegistry =
      dependencies.storeRegistry ?? new SemanticStoreRegistry();
    this.runtimeFactory =
      dependencies.runtimeFactory ?? createObsidianSemanticRuntime;
    this.confirm = dependencies.confirm ?? confirmSemanticOperation;
    this.notice =
      dependencies.notice ??
      ((message, duration) => new Notice(message, duration));
    this.openSearchModal =
      dependencies.openSearchModal ??
      ((app, controller, query) => {
        new SemanticSearchModal(app, controller, query).open();
      });
    this.openAskVaultModal =
      dependencies.openAskVaultModal ??
      ((app, controller) => {
        new AskVaultModal(app, controller).open();
      });
    this.openSimilarNotesModal =
      dependencies.openSimilarNotesModal ??
      ((app, controller, sourcePath) => {
        new SemanticSimilarNotesModal(app, controller, sourcePath).open();
      });
    this.openDuplicatesModal =
      dependencies.openDuplicatesModal ??
      ((app, controller) => {
        new SemanticDuplicatesModal(app, controller).open();
      });
    this.streamLanguageModel =
      dependencies.streamLanguageModel ?? streamOpenRouter;
    this.ragService = new RagService((question, options) =>
      this.materializeRagContext(question, options), () => registryFor(this.plugin.app),
    );
    this.resetStorage = dependencies.resetStorage ?? resetSemanticStorage;
    this.probeIndex = dependencies.probeIndex ?? probeSemanticIndex;
    this.companionService = dependencies.companionService ?? new CompanionSyncService();
    const automaticSyncSuspended =
      this.plugin.settings.semanticAutoSyncSuspended === true;
    this.autoSyncPolicy = this.plugin.settings.semantic.enabled
      ? automaticSyncSuspended
        ? "suspended"
        : "active"
      : automaticSyncSuspended
        ? "suspended-disabled"
        : "disabled";
    this.autoSync = new SemanticAutoSync({
      debounceMs: dependencies.autoSyncDebounceMs,
      flush: (batch) => this.flushAutomaticSync(batch),
      onError: (error) => this.handleAutomaticSyncError(error),
      setTimer: (callback, delayMs) => window.setTimeout(callback, delayMs),
      clearTimer: (timer) => window.clearTimeout(timer),
    });
    // The state machine remains dormant until Vault listeners are registered.
    this.autoSync.reconfigure({ paused: true, preservePending: false });
    this.stopObservingScope = observeInstructionScope(this.plugin.app.vault,
      () => this.invalidateRerankSources());
    this.status = this.defaultStatus(
      this.plugin.settings.semantic.enabled
        ? "not-initialized"
        : "disabled",
    );
  }

  registerCommands(): void {
    this.plugin.addCommand({
      id: "ai-semantic-search",
      name: tr("Семантический поиск"),
      callback: () => this.openSearch(),
    });
    this.plugin.addCommand({
      id: "ai-rag-ask-vault",
      name: tr("Спросить Vault"),
      callback: () => this.openAskVault(),
    });
    this.plugin.addCommand({
      id: "ai-semantic-find-similar-notes",
      name: tr("Найти похожие заметки"),
      callback: () => this.openSimilarNotes(),
    });
    this.plugin.addCommand({
      id: "ai-semantic-find-potential-duplicates",
      name: tr("Найти потенциальные semantic-дубликаты"),
      callback: () => this.openPotentialDuplicates(),
    });
    this.plugin.addCommand({
      id: "ai-semantic-index-vault",
      name: tr("Обновить семантический индекс Vault"),
      callback: () => void this.indexVault(),
    });
    this.plugin.addCommand({
      id: "ai-semantic-index-current-note",
      name: tr("Обновить текущую заметку в семантическом индексе"),
      callback: () => void this.indexCurrentNote(),
    });
    this.plugin.addCommand({
      id: "ai-semantic-clear-index",
      name: tr("Очистить семантический индекс"),
      callback: () => void this.clearIndex(),
    });
    this.plugin.addCommand({
      id: "ai-semantic-rebuild-index",
      name: tr("Перестроить семантический индекс"),
      callback: () => void this.rebuildIndex(),
    });
  }

  registerAutomaticSync(): void {
    if (this.autoSyncRegistered || this.autoSyncPolicy === "disposed") return;
    this.autoSyncRegistered = true;
    this.plugin.registerEvent(
      this.plugin.app.vault.on("create", (file) => {
        this.invalidateOverlapSources(file.path);
        this.invalidateRerankSources();
        if (isMarkdownTFile(file) && !instructionPath(this.plugin.app.vault,file.path)) this.autoSync.upsert(file.path);
      }),
    );
    this.plugin.registerEvent(
      this.plugin.app.vault.on("modify", (file) => {
        this.invalidateOverlapSources(file.path);
        this.invalidateRerankSources();
        if (isMarkdownTFile(file) && !instructionPath(this.plugin.app.vault,file.path)) this.autoSync.upsert(file.path);
      }),
    );
    this.plugin.registerEvent(
      this.plugin.app.vault.on("delete", (file) => {
        this.invalidateOverlapSources(file.path);
        this.invalidateRerankSources();
        if (isMarkdownTFile(file)) this.autoSync.delete(file.path);
      }),
    );
    this.plugin.registerEvent(
      this.plugin.app.vault.on("rename", (file, oldPath) => {
        this.invalidateOverlapSources(file.path, oldPath);
        this.invalidateRerankSources();
        this.handleAutomaticRename(file, oldPath);
      }),
    );
    this.autoSync.reconfigure({
      paused: this.autoSyncPolicy !== "active",
      preservePending: true,
      deferUntilActivity: true,
    });
    // Remember offline changes without reading notes or contacting providers at startup.
    // The next real Markdown event (or explicit index action) owns that work.
    this.plugin.app.workspace.onLayoutReady(() => {
      if (this.autoSyncPolicy === "active") this.autoSync.reconcile();
    });
  }

  dispose(): Promise<void> {
    for (const review of this.pairReviews) review.close();
    for (const inspector of this.pairInspectors) inspector.close();
    this.notifyDecisionsSettingsChanged();
    this.notifyRerankSettingsChanged();
    if (this.disposePromise) return this.disposePromise;
    if (this.autoSyncPolicy !== "disposed") {
      this.autoSyncPolicy = "disposed";
      this.stopObservingScope();
      this.autoSync.dispose();
      this.status = this.defaultStatus("not-initialized");
      this.statusListeners.clear();
      this.invalidateAskSources();
      this.runtimeSlot = null;
    }
    this.disposePromise = Promise.all([
      this.indexingQueue.then(() => undefined, () => undefined),
      this.companionService.dispose(),
    ]).then(() => undefined);
    return this.disposePromise;
  }

  getSemanticStatus(): SemanticStatus {
    this.reconcileCachedStatus();
    return { ...this.status, progress: this.status.progress ? { ...this.status.progress } : undefined,
      rejectedBatch: this.status.rejectedBatch ? { ...this.status.rejectedBatch } : undefined };
  }

  /** Read cached status/settings only. Does not initialize, probe, test or build an index. */
  getCachedIndexState(): SemanticIndexState {
    return { ...this.getSemanticStatus(), provider: this.plugin.settings.semantic.embeddingProvider,
      configurationRevision: this.settingsEpoch, runtimeRevision: this.runtimeRevision };
  }

  getCompanionStatus(): CompanionConnectionStatus {
    return this.companionService.getStatus(this.plugin.settings.companion.enabled);
  }

  subscribeCompanionStatus(listener: () => void): () => void {
    return this.companionService.subscribeStatus(listener);
  }

  notifyCompanionSettingsChanged(): void {
    this.companionConfigurationRevision++;
    this.companionService.invalidateConfiguration();
  }

  rawTestCompanion(settings: CompanionSettings, signal?: AbortSignal, publishStatus = true): Promise<void> {
    return this.companionService.testConnection({ ...settings }, signal, publishStatus);
  }

  async rawSyncCompanion(signal?: AbortSignal): Promise<"synced" | "semantic-required" | "disabled" | "obsolete"> {
    const settings = { ...this.plugin.settings.companion };
    if (!settings.enabled) return "disabled";
    const revision = this.companionConfigurationRevision;
    const semanticRevision = this.settingsEpoch;
    const snapshot = await this.captureCompanionSnapshot();
    // A trust-boundary edit during capture must never upload that snapshot to a new server.
    if (revision !== this.companionConfigurationRevision || semanticRevision !== this.settingsEpoch) return "obsolete";
    if (!snapshot) return "semantic-required";
    if (signal?.aborted) throw new CompanionClientError("ABORTED");
    await this.companionService.reconcile(settings, snapshot, signal);
    return revision === this.companionConfigurationRevision ? "synced" : "obsolete";
  }

  async testCompanionConnection(signal?: AbortSignal): Promise<void> {
    try {
      await this.rawTestCompanion(this.plugin.settings.companion, signal);
      this.notice(tr("Companion connection successful."));
    } catch (error) {
      this.notice(this.companionErrorMessage(error), 8000);
    }
  }

  async syncCompanionNow(signal?: AbortSignal): Promise<void> {
    if (!this.plugin.settings.companion.enabled) {
      this.notice(tr("Enable Companion before synchronizing Vault data."));
      return;
    }
    try {
      const result = await this.rawSyncCompanion(signal);
      if (result === "semantic-required") {
        this.notice(tr("A usable semantic index is required before Companion sync."));
        return;
      }
      if (result !== "synced") return;
      this.notice(tr("Companion mirror synchronized."));
    } catch (error) {
      this.notice(this.companionErrorMessage(error), 8000);
    }
  }

  notifySettingsChanged(options: { reconcile?: boolean } = {}): void {
    this.notifyDecisionsSettingsChanged();
    this.notifyRerankSettingsChanged();
    this.settingsEpoch++;
    this.invalidateAskSources();
    this.runtimeSlot = null;
    if (this.autoSyncPolicy !== "disposed") {
      const syncSuspended =
        this.autoSyncPolicy === "suspended" ||
        this.autoSyncPolicy === "suspended-disabled";
      if (!this.plugin.settings.semantic.enabled) {
        this.autoSyncPolicy = syncSuspended
          ? "suspended-disabled"
          : "disabled";
        this.autoSync.reconfigure({ paused: true, preservePending: true });
      } else if (syncSuspended) {
        this.autoSyncPolicy = "suspended";
        this.autoSync.reconfigure({ paused: true, preservePending: true });
      } else {
        this.autoSyncPolicy = "active";
        this.autoSync.reconfigure({
          paused: !this.autoSyncRegistered,
          preservePending: true,
          // Simple Setup only connects; existing Advanced callers retain reconciliation.
          reconcile: this.autoSyncRegistered && options.reconcile !== false,
          deferUntilActivity: options.reconcile === false,
        });
      }
    }
    this.status = this.defaultStatus(
      this.plugin.settings.semantic.enabled
        ? "not-initialized"
        : "disabled",
    );
  }

  async refreshSemanticStatus(): Promise<SemanticStatus> {
    if (!this.plugin.settings.semantic.enabled) return this.getSemanticStatus();
    try {
      return await this.barrier.withShared(async () => {
        // Settings may change while this operation waits behind an exclusive
        // clear/rebuild lease. Re-check only after the shared lease is held.
        if (!this.plugin.settings.semantic.enabled) {
          this.status = this.defaultStatus("disabled");
          return this.getSemanticStatus();
        }
        const snapshot = safeSettingsSnapshot(this.plugin.settings.semantic);
        const epoch = this.settingsEpoch;
        this.status = this.defaultStatus("initializing", snapshot);
        try {
          const runtime = await this.runtimeForSnapshot(
            snapshot,
            epoch,
            "inspect",
          );
          if (!runtime) {
            this.status = this.defaultStatus("not-initialized", snapshot);
            return this.getSemanticStatus();
          }
          await runtime.initialize();
          if (!this.snapshotIsCurrent(snapshot, epoch)) {
            return this.getSemanticStatus();
          }
          this.updateReadyStatus(runtime);
        } catch (error) {
          this.captureErrorStatus(error);
          this.showError(error);
        }
        return this.getSemanticStatus();
      });
    } catch (error) {
      // Defensive outer boundary: no click handler or command should observe
      // an unhandled rejection from barrier acquisition or status refresh.
      this.captureErrorStatus(error);
      this.showError(error);
      return this.getSemanticStatus();
    }
  }

  openSearch(query?: string): void {
    if (!this.ensureEnabled()) return;
    if (query === undefined) this.openSearchModal(this.plugin.app, this);
    else this.openSearchModal(this.plugin.app, this, query);
  }

  openAskVault(): void {
    if (!this.ensureEnabled()) return;
    this.openAskVaultModal(this.plugin.app, this);
  }

  async askVault(
    question: string,
    callbacks: RagAskCallbacks,
    signal: AbortSignal,
  ): Promise<RagAskResult> {
    const settings = languageModelSettingsSnapshot(this.plugin.settings);
    const mode = callbacks.mode ?? "smart";
    if (!["fast", "smart", "research"].includes(mode)) throw new RagScopeError("settings");
    if (mode === "research") {
      if (!researchProfile(settings)) throw new RagScopeError("settings");
    } else if (validateSettings(settings)) throw new RagSettingsError();

    const epoch = this.settingsEpoch;
    const sourceRevision = this.sourceRevision;
    const signature = settingsSignature(settings.semantic);
    const credentials = askCredentials(settings);
    const current = () => !this.isDisposed() && this.settingsEpoch === epoch &&
      this.plugin.settings.semantic.enabled &&
      sourceRevision === this.sourceRevision &&
      signature === settingsSignature(this.plugin.settings.semantic) &&
      (mode !== "research" || (JSON.stringify(credentials) === JSON.stringify(askCredentials(this.plugin.settings)) &&
        sameLanguageModelConnection(settings, this.plugin.settings) &&
        settings.temperature === this.plugin.settings.temperature && settings.topK === this.plugin.settings.topK));
    const containsCredential = (text: string) => credentials.some(value => text.includes(value));
    if (typeof question === "string" && containsCredential(question)) throw new RagScopeError("changed");
    let context: RagContext | undefined;
    return this.ragService.ask(question, {
      ...callbacks, mode, signal,
      retrieval: {
        mode, signal, current, sourceRevision, allowed: this.indexPathAllowed,
        links: () => this.plugin.app.metadataCache?.resolvedLinks ?? {},
        progress: callbacks.onProgress, deeper: callbacks.deeper,
      },
      onContext: value => {
        if (!current() || value.sources.some(s => !this.indexPathAllowed(s.path) ||
          containsCredential(s.path) || containsCredential(s.text))) throw new RagScopeError("changed");
        context = value;
        callbacks.onContext?.(value);
      },
      generate: async request => {
        if (mode !== "research") credentials.push(...askCredentials(this.plugin.settings));
        if (!context || !current() || !context.sources.every(s => this.indexPathAllowed(s.path) &&
          !containsCredential(s.path) && !containsCredential(s.text)) ||
          containsCredential(request.system) || containsCredential(request.user)) throw new RagScopeError("changed");
        if (mode === "research") {
          return this.research.run(settings, context, request, prompt => this.confirm(this.plugin.app, prompt));
        }
        request.beforeDispatch?.();
        await this.streamLanguageModel(settings, request.system, request.user, request.onToken,
          { maxTokens: MAX_TOKENS_STREAM, signal: request.signal });
      },
    });
  }

  openSimilarNotes(): void {
    if (!this.ensureEnabled()) return;
    const file = this.plugin.app.workspace.getActiveFile();
    if (!(file instanceof TFile) || file.extension.toLowerCase() !== "md") {
      this.notice(tr("Откройте Markdown-заметку для поиска похожих заметок."));
      return;
    }
    this.openSimilarNotesModal(this.plugin.app, this, file.path);
  }

  openPotentialDuplicates(): void {
    if (!this.ensureEnabled()) return;
    this.openDuplicatesModal(this.plugin.app, this);
  }

  createReviewFacts(changed: () => void) { return createReviewFacts(this.plugin.app, changed); }

  mountPairReview(container: HTMLElement, paths: readonly [string, string], completed?: (decision: import("../consolidation/reviewDecisions").ReviewDecision) => void): () => void {
    if (this.isDisposed()) return () => {};
    const review = new PairReview(this.plugin.app, container, paths,
      this.relationshipSession ? () => this.relationshipSession!(paths) : undefined,
      () => { this.pairReviews.delete(review); }, this.safeApply, completed);
    this.pairReviews.add(review); review.open();
    return () => review.close();
  }

  inspectPair(pair: SemanticDuplicatePair): void {
    if (this.isDisposed()) return;
    const paths: readonly [string, string] = [pair.leftPath, pair.rightPath];
    const inspector = new PairInspectorModal(this.plugin.app, paths,
      this.relationshipSession ? () => this.relationshipSession!(paths) : undefined, () => { this.pairInspectors.delete(inspector); }, this.safeApply);
    this.pairInspectors.add(inspector); inspector.open();
  }

  async prepareSearch(): Promise<SemanticRuntimeStats> {
    return this.barrier.withShared(async () => {
      if (!this.plugin.settings.semantic.enabled) {
        throw new SemanticNotReadyError(
          tr("Включите semantic-функции в настройках"),
        );
      }
      const snapshot = safeSettingsSnapshot(this.plugin.settings.semantic);
      const epoch = this.settingsEpoch;
      this.status = this.defaultStatus("initializing", snapshot);
      try {
        const runtime = await this.runtimeForSnapshot(
          snapshot,
          epoch,
          "search",
        );
        if (!runtime) {
          this.status = this.defaultStatus("not-initialized", snapshot);
          return this.emptyRuntimeStats();
        }
        await runtime.initialize();
        this.updateReadyStatus(runtime);
        return runtime.getStats();
      } catch (error) {
        this.captureErrorStatus(error);
        throw error;
      }
    });
  }

  search(query: string): Promise<SemanticDocumentResult[]> {
    return this.searchCandidates(query, 10);
  }

  notifyRerankSettingsChanged(): void {
    this.rerankRevision++;
    for (const request of this.rerankRequests) request.abort();
  }

  notifyDecisionsSettingsChanged(): void {
    this.decisionsRevision++;
    for (const request of this.decisionsTests) request.abort();
    for (const session of this.overlapSessions) session.invalidate();
  }

  private invalidateOverlapSources(...paths: string[]): void {
    for (const session of this.overlapSessions) {
      if (session.paths.some(selected => paths.some(path => selected === path || selected.startsWith(`${path}/`)))) session.invalidate();
    }
  }

  private indexedNoteFilter(indexed: ReadonlySet<string>): (path: string) => boolean {
    let markdown: Set<string> | undefined;
    return path => {
      if (!indexed.has(path) || instructionPath(this.plugin.app.vault, path)) return false;
      // Share one enumeration across synchronous candidate checks. Re-read after each async boundary.
      if (!markdown) {
        markdown = new Set(this.plugin.app.vault.getMarkdownFiles().map(file => file.path));
        queueMicrotask(() => { markdown = undefined; });
      }
      return markdown.has(path);
    };
  }

  createOverlapSession(pair: SemanticDuplicatePair): OverlapSession {
    const selected = structuredClone(pair);
    const session: OverlapSession = new OverlapSession([selected.leftPath, selected.rightPath], {
      settings: () => mergeDecisionsSettings(this.plugin.settings.decisions),
      stamp: () => `${this.decisionsRevision}:${settingsSignature(this.plugin.settings.semantic)}`,
      available: () => !this.isDisposed() && this.plugin.settings.semantic.enabled,
      provider: settings => this.decisionsProvider(settings),
      prepare: current => this.barrier.withShared(async () => {
        if (!current()) throw new DecisionsError("stale");
        const runtime = await this.runtimeForDiscovery();
        const indexed = new Set(await runtime.listIndexedPaths());
        const allowed = this.indexedNoteFilter(indexed);
        if (!current() || !runtime.prepareOverlapPair) throw new DecisionsError("stale");
        return runtime.prepareOverlapPair(selected, current, allowed);
      }),
      release: () => this.overlapSessions.delete(session),
    });
    this.overlapSessions.add(session);
    return session;
  }

  assessOverlap(pair: SemanticDuplicatePair): void {
    // Selecting another pair ends the previous in-memory comparison session.
    for (const session of this.overlapSessions) session.invalidate();
    new OverlapModal(this.plugin.app, this.createOverlapSession(pair)).open();
  }

  async testDecisionsConnection(settings: DecisionsSettings, signal: AbortSignal): Promise<void> {
    const request = new AbortController();
    const cancel = () => request.abort();
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted || this.isDisposed()) request.abort();
    this.decisionsTests.add(request);
    try { await testDecisionsConnection(settings, request.signal, this.decisionsProvider(settings)); }
    finally { signal.removeEventListener("abort", cancel); this.decisionsTests.delete(request); }
  }

  isSearchAvailable(): boolean { return !this.isDisposed(); }

  async testRerankConnection(settings: RerankSettings, signal: AbortSignal): Promise<void> {
    const request = new AbortController();
    const cancel = () => request.abort();
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted || this.isDisposed()) request.abort();
    this.rerankRequests.add(request);
    try { await testRerankConnection(settings, request.signal, this.rerankProvider(settings)); }
    finally {
      signal.removeEventListener("abort", cancel);
      this.rerankRequests.delete(request);
    }
  }

  private invalidateAskSources(): void {
    this.sourceRevision++;
    // Never initialize a cold runtime or clear the persistent vector store here.
    this.runtimeSlot?.runtime.invalidateRagCache?.();
    for (const clear of this.askInvalidations) clear();
  }

  private invalidateRerankSources(): void {
    // Conservative v1: any vault event invalidates pending refinement, without reading text.
    this.invalidateAskSources();
    for (const request of this.rerankRequests) request.abort();
  }

  async searchDiscover(query: string, publish: (update: RefinedSearchUpdate) => void,
    signal: AbortSignal): Promise<RefinedSearchUpdate> {
    const settings = mergeRerankSettings(this.plugin.settings.rerank);
    // A compatible local model can offer a preview. No reads or second pass on search.
    const local = !settings.enabled && this.plugin.settings.semantic.embeddingModel === "bge-m3"
      ? this.localCardEncoder() : undefined;
    if (!settings.enabled && !local) return { results: await this.searchCandidates(query, 10, undefined, signal), stage: "skipped", reason: "disabled" };
    const revision = this.rerankRevision;
    const sources = this.sourceRevision;
    const semantic = settingsSignature(this.plugin.settings.semantic);
    const request = new AbortController();
    const cancel = () => request.abort();
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) request.abort();
    this.rerankRequests.add(request);
    let runtime: SemanticRuntime | undefined;
    let generation = 0;
    let indexed = new Set<string>();
    let original: SemanticDocumentResult[] = [];
    let retained = false;
    const cleanup = () => {
      signal.removeEventListener("abort", cancel);
      this.rerankRequests.delete(request);
      this.manualRerankRequests.delete(request);
    };
    const current = () => !this.isDisposed() && !request.signal.aborted && revision === this.rerankRevision &&
      sources === this.sourceRevision && semantic === settingsSignature(this.plugin.settings.semantic) &&
      Object.entries(settings).every(([key, value]) => this.plugin.settings.rerank[key as keyof RerankSettings] === value) &&
      (!runtime || (runtime === this.runtimeSlot?.runtime && generation === runtime.getStats().vectorGeneration));
    try {
      original = await this.searchCandidates(query.trim(), local ? 10 : rerankCandidateLimit(settings), snapshot => {
        runtime = snapshot;
        generation = runtime.getStats().vectorGeneration;
      }, request.signal);
      indexed = new Set(original.map(item => item.path));
      const allowed = this.indexedNoteFilter(indexed);
      const baseline = (): RefinedSearchUpdate => ({
        results: original.filter(item => allowed(item.path)).slice(0, RERANK_LIMITS.results), stage: "semantic",
      });
      const deliver = (update: RefinedSearchUpdate) => { if (!signal.aborted && !this.isDisposed()) publish(update); };
      const compact = local && runtime?.verifiedSource ? localRefinement(local, query.trim(), original,
        async path => runtime?.verifiedSource?.(path), () => current() && original.every(d => allowed(d.path)), request.signal) : undefined;
      if (local && !compact) return { ...baseline(), stage: "skipped", reason: "disabled" };
      const refine = () => compact ? compact.refine() : refineCandidates({ query: query.trim(), settings, signal: request.signal, original,
        provider: this.rerankProvider(settings), isCurrent: current,
        allowed,
        prepare: results => runtime?.prepareRerankCandidates?.(results, current) ?? Promise.resolve([]),
        publish: deliver,
      });
      if (!local && settings.triggerMode === "automatic" && settings.provider === "openrouter") return await refine();
      const obsolete = (): RefinedSearchUpdate => ({ ...baseline(), stage: "skipped", reason: "obsolete" });
      if (!current()) return obsolete();
      retained = true;
      this.manualRerankRequests.add(request);
      let pending: Promise<RefinedSearchUpdate> | undefined;
      let completed: RefinedSearchUpdate | undefined;
      request.signal.addEventListener("abort", () => {
        const update = obsolete();
        original = [];
        completed = undefined;
        indexed.clear();
        runtime = undefined;
        cleanup();
        deliver(update);
      }, { once: true });
      return { ...baseline(), session: {
        id: ++this.rerankSessionId, configured: !!compact || rerankConfigured(settings),
        ...(compact ? { local: compact.local } : {}),
        ...(!local && settings.provider === "routerai" ? { provider: settings.provider } : {}),
        refine: () => {
          if (!current()) { const update = obsolete(); request.abort(); return Promise.resolve(update); }
          if (completed) return Promise.resolve(completed);
          if (pending) return pending;
          pending = refine().then(update => {
            if (update.stage === "reranked") completed = update;
            return update;
          }).finally(() => { pending = undefined; });
          return pending;
        },
      } };
    } finally {
      if (!retained) cleanup();
    }
  }

  private async searchCandidates(query: string, limit: number, capture?: (runtime: SemanticRuntime) => void, signal?: AbortSignal): Promise<SemanticDocumentResult[]> {
    const epoch = this.settingsEpoch;
    const current = () => !signal?.aborted && !this.isDisposed() && epoch === this.settingsEpoch;
    return this.barrier.withShared(async () => {
      if (!current()) throw new IndexingObsoleteError();
      if (!this.plugin.settings.semantic.enabled) {
        throw new SemanticNotReadyError(
          tr("Включите semantic-функции в настройках"),
        );
      }
      const runtime = await this.runtimeForSnapshot(
        safeSettingsSnapshot(this.plugin.settings.semantic),
        this.settingsEpoch,
        "search",
      );
      if (!runtime) {
        throw new SemanticNotReadyError(
          tr("Семантический индекс пуст. Сначала обновите индекс Vault."),
        );
      }
      if (!runtime.getStats().initialized) await runtime.initialize();
      if (runtime.getStats().vectorCount <= 0) {
        throw new SemanticNotReadyError(
          tr("Семантический индекс пуст. Сначала обновите индекс Vault."),
        );
      }
      capture?.(runtime);
      return (await runtime.search(query, { limit, matchesPerDocument: 3, isCurrent: current })).filter(hit=>!instructionPath(this.plugin.app.vault,hit.path));
    });
  }

  async analyzeSemanticFocus(sourcePath: string): Promise<SemanticFocusAnalysis | undefined> {
    return this.barrier.withShared(async () => {
      const runtime = await this.runtimeForDiscovery();
      return runtime.analyzeSemanticFocus(sourcePath);
    });
  }

  async analyzeGlobalSemanticMap(options?: GlobalSemanticOptions): Promise<GlobalSemanticAnalysis> {
    return this.barrier.withShared(async () => {
      const runtime = await this.runtimeForDiscovery();
      return runtime.analyzeGlobalSemanticMap(options);
    });
  }

  async listIndexedPaths(): Promise<readonly string[]> {
    return this.barrier.withShared(async () => {
      const runtime = await this.runtimeForDiscovery();
      return runtime.listIndexedPaths();
    });
  }

  /** Classification may only borrow an already loaded, compatible snapshot. */
  classificationContext() {
    const slot=this.runtimeSlot, settings=this.plugin.settings.semantic;
    if(!slot || !settings.enabled || this.operationBusy || this.getSemanticStatus().kind!=="ready")return;
    const runtime=slot.runtime, stats=runtime.getStats(), revision=this.sourceRevision;
    const current=()=>!this.isDisposed() && !this.operationBusy && this.runtimeSlot===slot &&
      this.snapshotIsCurrent(slot.snapshot,slot.epoch) && revision===this.sourceRevision &&
      runtime.getStats().vectorGeneration===stats.vectorGeneration;
    if(!current() || !stats.initialized || stats.indexing || !stats.vectorCount)return;
    const verify=(alive:()=>boolean)=>{if(!current() || !alive())throw Error("stale");};
    return {
      current, provider:settings.embeddingProvider, model:settings.embeddingModel,
      endpoint:buildEmbeddingEndpoint(settings.embeddingBaseUrl, settings.embeddingProvider==="ollama"?"api/embed":"embeddings"),
      indexed:(path:string,content:string)=>runtime.classificationSourceState?.({path,content,cache:this.plugin.app.metadataCache.getFileCache(this.plugin.app.vault.getFileByPath(path)!)} )??"stale",
      related:(path:string|undefined, query:string, allowed:(p:string)=>boolean, alive:()=>boolean)=>this.barrier.withShared(async()=>{
        verify(alive);
        let results:SemanticDocumentResult[];
        if(path) results=await runtime.findSimilarNotes(path,{limit:8,matchesPerDocument:2,allowed});
        else {
          const excluded=(await runtime.listIndexedPaths()).filter(p=>!allowed(p));verify(alive);
          results=await runtime.search(query,{limit:8,matchesPerDocument:2,excludePaths:excluded,isCurrent:()=>current() && alive()});
        }
        verify(alive);
        const prepared=await runtime.prepareRerankCandidates?.(results.filter(r=>allowed(r.path)),()=>current() && alive());
        verify(alive);return prepared??[];
      })
    };
  }

  /** Explicit comparison of indexed sources. Never initialize, embed, search text or rerank. */
  localCardEncoder() {
    const busy = () => this.isDisposed() || this.operationBusy;
    return busy() ? undefined : localCardEncoder(() => this.plugin.settings.semantic, busy);
  }

  async recallSources(path:string, allowed:ReadonlySet<string>, signal:AbortSignal) {
    const snapshot = this.classificationContext(), slot = this.runtimeSlot;
    if (!snapshot || !slot || !allowed.has(path)) throw Error("Unavailable");
    return this.barrier.withShared(async () => {
      if (!snapshot.current() || signal.aborted) throw Error("Stale");
      const candidates = await slot.runtime.findSimilarNotes(path, { limit:8, matchesPerDocument:1, allowed:p=>allowed.has(p) });
      if (!snapshot.current() || signal.aborted) throw Error("Stale");
      return candidates.filter(c=>c.path!==path && allowed.has(c.path) && Number.isFinite(c.score))
        .map(({path,score})=>({path,score}));
    });
  }

  async findSimilarNotes(
    sourcePath: string,
  ): Promise<SemanticDocumentSimilarity[]> {
    return this.barrier.withShared(async () => {
      const runtime = await this.runtimeForDiscovery();
      return runtime.findSimilarNotes(sourcePath, {
        limit: 10,
        matchesPerDocument: 3,
      });
    });
  }

  async findPotentialDuplicates(): Promise<SemanticDuplicatePair[]> {
    return this.barrier.withShared(async () => {
      const runtime = await this.runtimeForDiscovery();
      return runtime.findPotentialDuplicates({
        limit: 100,
        matchesPerDocument: 3,
      });
    });
  }

  private embeddingDestination(settings: EmbeddingSettings): string {
    return tr("@semantic.embeddingDestination", {
      provider: EMBEDDING_PROVIDER_PROFILES[settings.embeddingProvider].label,
      origin: parseEmbeddingBaseUrl(settings.embeddingBaseUrl).origin,
    });
  }

  async indexVault(): Promise<void> {
    if (!this.ensureEnabled() || !this.acquireOperation()) return;
    let companionSnapshot: CompanionSnapshot | null = null;
    const snapshot = safeSettingsSnapshot(this.plugin.settings.semantic);
    const epoch = this.settingsEpoch;
    const current = () => !this.isDisposed() && this.snapshotIsCurrent(snapshot, epoch);
    try {
      const fileCount = this.plugin.app.vault.getMarkdownFiles().length;
      const confirmed = await this.confirm(this.plugin.app, {
        title: tr("Обновить семантический индекс Vault"),
        paragraphs: [
          tr("Markdown-файлов: {n}", { n: fileCount }),
          this.embeddingDestination(snapshot),
          tr("Операция может занять некоторое время."),
          tr("Индекс хранится локально внутри каталога плагина."),
        ],
        confirmText: tr("Обновить индекс"),
      });
      if (!confirmed || !current()) return;

      await this.enqueueIndexMutation(() =>
        this.barrier.withShared(async () => {
          if (!current()) return;
          const runtime = await this.runtimeForSnapshot(
            snapshot,
            epoch,
            "index",
          );
          if (!runtime) throw new SemanticNotReadyError();
          const progress = this.notice(
            tr("Обновляю семантический индекс..."),
            0,
          );
          try {
            const result = await runtime.indexVault(this.fullBuildOptions(current));
            if (!current()) return;
            this.updateReadyStatus(runtime);
            await this.activateAutomaticSync();
            if (!current()) return;
            this.autoSyncFailureNoticed = false;
            companionSnapshot = await this.captureFromRuntime(runtime);
            if (!current()) { companionSnapshot = null; return; }
            this.notice(this.formatVaultResult(result), 10000);
          } finally {
            progress.hide();
          }
        }),
      );
      if (companionSnapshot && current()) this.queueCompanionReconciliation(companionSnapshot);
    } catch (error) {
      if (current() && !(error instanceof IndexingObsoleteError)) {
        this.captureErrorStatus(error, true);
        this.notice(semanticIndexFailureMessage(classifyIndexingFailure(error)), 8000);
      }
    } finally {
      this.releaseOperation();
    }
  }

  async indexCurrentNote(): Promise<void> {
    if (!this.ensureEnabled() || !this.acquireOperation()) return;
    let companionSnapshot: CompanionSnapshot | null = null;
    try {
      const snapshot = safeSettingsSnapshot(this.plugin.settings.semantic);
      const epoch = this.settingsEpoch;
      const file = this.plugin.app.workspace.getActiveFile();
      if (!(file instanceof TFile) || file.extension.toLowerCase() !== "md") {
        this.notice(tr("Откройте Markdown-заметку для индексации."));
        return;
      }
      const path = file.path;
      const modified = file.stat?.mtime;
      const current = () => !this.isDisposed() && this.snapshotIsCurrent(snapshot, epoch) &&
        this.plugin.app.workspace.getActiveFile() === file && file.path === path && file.stat?.mtime === modified &&
        !instructionPath(this.plugin.app.vault, path);
      if (!current()) {
        this.notice(tr("@semantic.currentExcluded"));
        return;
      }
      if (!await this.confirm(this.plugin.app, {
        title: tr("@semantic.currentConsent"),
        paragraphs: [path, snapshot.embeddingModel, this.embeddingDestination(snapshot), tr("@semantic.currentDisclosure")],
        confirmText: tr("@semantic.currentConsent"),
      })) return;
      await this.enqueueIndexMutation(() =>
        this.barrier.withShared(async () => {
          if (!current()) return;
          let document: IndexDocumentInput;
          try {
            document = {
              path: file.path,
              content: await this.plugin.app.vault.cachedRead(file),
              cache: this.plugin.app.metadataCache.getFileCache(file),
            };
          } catch {
            this.notice(tr("Не удалось прочитать текущую заметку."));
            return;
          }
          if (!current()) return;
          if (protectedMarkdownContent(indexProtectionHeader(document.content))) {
            this.notice(tr("@semantic.currentExcluded"));
            return;
          }
          const preflight = await this.probeRuntimeDescriptor(this.basePath());
          if (preflight.state === "absent") {
            this.status = this.defaultStatus("not-initialized", snapshot);
            this.notice(
              tr("Семантический индекс пуст. Сначала обновите индекс Vault."),
            );
            return;
          }
          if (!current()) return;
          const runtime = await this.runtimeForSnapshot(
            snapshot,
            epoch,
            "index",
          );
          if (!runtime) throw new SemanticNotReadyError();
          if (!current()) return;
          const result = await runtime.indexDocument(document, { isCurrent: current, shouldCommit: current });
          if (!current()) return;
          this.updateReadyStatus(runtime);
          await this.activateAutomaticSync();
          this.autoSyncFailureNoticed = false;
          companionSnapshot = await this.captureFromRuntime(runtime, [file.path]);
          if (
            result.documentsUnchanged === 1 &&
            result.chunksEmbedded === 0 &&
            result.chunksDeleted === 0
          ) {
            this.notice(
              tr("Заметка уже актуальна в семантическом индексе."),
            );
          } else {
            this.notice(
              tr(
                "Заметка обновлена: chunks {seen}, embedded {embedded}, deleted {deleted}, generation {generation}.",
                {
                  seen: result.chunksSeen,
                  embedded: result.chunksEmbedded,
                  deleted: result.chunksDeleted,
                  generation: result.generationAfter,
                },
              ),
              8000,
            );
          }
        }),
      );
      if (companionSnapshot) {
        this.companionService.enqueueIncremental(
          { ...this.plugin.settings.companion },
          { snapshot: companionSnapshot, deletePaths: [] },
        );
      }
    } catch (error) {
      this.captureErrorStatus(error);
      this.showError(error);
    } finally {
      this.releaseOperation();
    }
  }

  async clearIndex(): Promise<void> {
    if (!this.ensureEnabled() || !this.acquireOperation()) return;
    let companionSnapshot: CompanionSnapshot | null = null;
    try {
      const snapshot = safeSettingsSnapshot(this.plugin.settings.semantic);
      const epoch = this.settingsEpoch;
      const confirmed = await this.confirm(this.plugin.app, {
        title: tr("Очистить семантический индекс"),
        paragraphs: [
          tr("Будет очищен только текущий совместимый semantic index."),
          tr("Markdown-файлы Vault не изменяются."),
        ],
        warning: tr("Для повторного поиска потребуется заново обновить индекс."),
        confirmText: tr("Очистить индекс"),
        danger: true,
      });
      if (!confirmed) return;

      await this.enqueueIndexMutation(async () => {
        await this.persistAutomaticSyncSuspended(true);
        if (this.autoSyncPolicy === "disposed") return;

        this.autoSyncPolicy = "clearing";
        this.autoSync.clearAndPause();
        try {
          await this.barrier.withExclusive(async () => {
            const runtime = await this.runtimeForSnapshot(
              snapshot,
              epoch,
              "clear",
            );
            if (!runtime) {
              this.status = this.defaultStatus("not-initialized", snapshot);
              this.notice(
                tr("Семантический индекс пуст. Сначала обновите индекс Vault."),
              );
              return;
            }
            this.invalidateAskSources();
            await runtime.clear();
            companionSnapshot = await this.captureFromRuntime(runtime);
            this.updateReadyStatus(runtime);
            this.notice(tr("Семантический индекс очищен."));
          });
        } finally {
          if (!this.isDisposed()) {
            this.autoSyncPolicy = this.plugin.settings.semantic.enabled
              ? "suspended"
              : "suspended-disabled";
          }
        }
      });
      if (companionSnapshot) this.queueCompanionReconciliation(companionSnapshot);
    } catch (error) {
      this.captureErrorStatus(error);
      this.showError(error);
    } finally {
      this.releaseOperation();
    }
  }

  async rebuildIndex(): Promise<void> {
    if (!this.ensureEnabled() || !this.acquireOperation()) return;
    let companionSnapshot: CompanionSnapshot | null = null;
    const snapshot = safeSettingsSnapshot(this.plugin.settings.semantic);
    const epoch = this.settingsEpoch;
    const current = () => !this.isDisposed() && this.snapshotIsCurrent(snapshot, epoch);
    try {
      const fileCount = this.plugin.app.vault.getMarkdownFiles().length;
      const confirmed = await this.confirm(this.plugin.app, {
        title: tr("Перестроить семантический индекс"),
        paragraphs: [
          tr("Существующий semantic index будет явно удалён."),
          tr("После очистки будут заново обработаны Markdown-файлы: {n}.", {
            n: fileCount,
          }),
          this.embeddingDestination(snapshot),
        ],
        warning: tr("Это необратимо для текущего локального semantic index."),
        confirmText: tr("Перестроить индекс"),
        danger: true,
      });
      if (!confirmed || !current()) return;

      await this.enqueueIndexMutation(() =>
        this.barrier.withExclusive(async () => {
          if (!current()) return;
          const basePath = this.basePath();
          this.invalidateAskSources();
          this.runtimeSlot = null;
          try {
            await this.resetStorage(this.plugin.app.vault.adapter, basePath);
          } finally {
            this.storeRegistry.delete(basePath);
          }
          const runtime = await this.runtimeForSnapshot(
            snapshot,
            epoch,
            "rebuild",
          );
          if (!runtime) throw new SemanticNotReadyError();
          const progress = this.notice(
            tr("Перестраиваю семантический индекс..."),
            0,
          );
          try {
            const result = await runtime.indexVault(this.fullBuildOptions(current));
            if (!current()) return;
            this.updateReadyStatus(runtime);
            await this.activateAutomaticSync();
            if (!current()) return;
            this.autoSyncFailureNoticed = false;
            companionSnapshot = await this.captureFromRuntime(runtime);
            if (!current()) { companionSnapshot = null; return; }
            this.notice(this.formatVaultResult(result), 10000);
          } finally {
            progress.hide();
          }
        }),
      );
      if (companionSnapshot && current()) this.queueCompanionReconciliation(companionSnapshot);
    } catch (error) {
      if (current() && !(error instanceof IndexingObsoleteError)) {
        this.captureErrorStatus(error, true);
        this.notice(semanticIndexFailureMessage(classifyIndexingFailure(error)), 8000);
      }
    } finally {
      this.releaseOperation();
    }
  }

  errorMessage(error: unknown): string {
    if (error instanceof RagScopeError) return tr("@ask." + error.reason);
    if (error instanceof RagInsufficientContextError) {
      return tr("Не удалось найти достаточно индексированного контекста Vault для этого вопроса.");
    }
    if (error instanceof RagSettingsError) {
      return tr("Проверьте настройки языковой модели для Ask your Vault.");
    }
    if (error instanceof RagValidationError) {
      return tr("Введите непустой вопрос длиной не более 2000 символов.");
    }
    if (error instanceof Error && error.name === "TimeoutError") {
      return tr("Время генерации ответа истекло. Повторите запрос.");
    }
    if (error instanceof RagGenerationError) {
      return tr("Языковая модель не смогла сгенерировать ответ. Проверьте настройки и соединение.");
    }
    if (
      error instanceof SemanticCompatibilityError ||
      error instanceof IndexingCompatibilityError
    ) {
      return tr(
        "Семантический индекс создан другой embedding-моделью. Верните прежние настройки или перестройте индекс.",
      );
    }
    if (error instanceof SemanticSourceNotIndexedError) {
      return tr("Текущая заметка отсутствует в семантическом индексе.");
    }
    if (error instanceof SemanticNotReadyError) return error.message;
    if (error instanceof SemanticValidationError) {
      return tr("Проверьте параметры семантического поиска.");
    }
    if (error instanceof IndexingProviderError || error instanceof EmbeddingError) {
      return semanticIndexFailureMessage(classifyIndexingFailure(error));
    }
    if (error instanceof SemanticProviderError) {
      return tr(
        "Embedding-провайдер не выполнил запрос. Проверьте его настройки.",
      );
    }
    if (error instanceof IndexingSourceError) {
      return tr("Не удалось прочитать одну из Markdown-заметок.");
    }
    if (error instanceof SemanticStorageError) {
      return tr("Не удалось безопасно изменить файлы semantic index.");
    }
    return tr(
      "Не удалось выполнить semantic-операцию. Проверьте настройки и повторите.",
    );
  }

  private handleAutomaticRename(
    file: TAbstractFile,
    oldPath: string,
  ): void {
    const oldWasMarkdown = isMarkdownPath(oldPath) && !instructionPath(this.plugin.app.vault,oldPath);
    const newIsMarkdown = isMarkdownTFile(file) && !instructionPath(this.plugin.app.vault,file.path);
    if (oldWasMarkdown && newIsMarkdown) {
      const origin = this.pendingCompanionRenames.get(oldPath) ?? oldPath;
      this.pendingCompanionRenames.delete(oldPath);
      this.pendingCompanionRenames.set(file.path, origin);
      this.autoSync.rename(oldPath, file.path);
    } else if (oldWasMarkdown) {
      this.pendingCompanionRenames.delete(oldPath);
      this.autoSync.delete(oldPath);
    } else if (newIsMarkdown) {
      this.autoSync.upsert(file.path);
    }
  }

  private materializeRagContext(question: string, options?: RagRetrieval): Promise<RagContext> {
    return this.barrier.withShared(async () => {
      const runtime = await this.runtimeForDiscovery();
      const initial = await runtime.buildRagContext(question, options);
      const sources = Object.freeze(initial.sources.filter(source => this.indexPathAllowed(source.path) &&
        !source.path.split("/").some(part => part.startsWith("."))));
      const context = Object.freeze({ ...initial, sources, assertCurrent: options?.mode === "fast" ? () => {
        initial.assertCurrent?.();
        if (!options.current() || sources.some(s => !options.allowed(s.path))) throw new RagScopeError("changed");
      } : initial.assertCurrent });
      if (initial.trace && initial.sources.length !== context.sources.length) throw new RagScopeError("changed");
      this.updateReadyStatus(runtime);
      return context;
    });
  }

  private async runtimeForDiscovery(): Promise<SemanticRuntime> {
    if (!this.plugin.settings.semantic.enabled) {
      throw new SemanticNotReadyError(
        tr("Включите semantic-функции в настройках"),
      );
    }
    const runtime = await this.runtimeForSnapshot(
      safeSettingsSnapshot(this.plugin.settings.semantic),
      this.settingsEpoch,
      "search",
    );
    if (!runtime) {
      throw new SemanticNotReadyError(
        tr("Семантический индекс пуст. Сначала обновите индекс Vault."),
      );
    }
    if (!runtime.getStats().initialized) await runtime.initialize();
    if (runtime.getStats().vectorCount <= 0) {
      throw new SemanticNotReadyError(
        tr("Семантический индекс пуст. Сначала обновите индекс Vault."),
      );
    }
    this.updateReadyStatus(runtime);
    return runtime;
  }

  private async flushAutomaticSync(
    batch: SemanticAutoSyncBatch,
  ): Promise<void> {
    const companionChange: { value: CompanionIncrementalChange | null } = {
      value: null,
    };
    await this.enqueueIndexMutation(() =>
      this.barrier.withShared(async () => {
        if (
          this.autoSyncPolicy !== "active" ||
          !this.plugin.settings.semantic.enabled ||
          !this.autoSync.isCurrentEpoch(batch.epoch)
        ) {
          return;
        }
        const snapshot = safeSettingsSnapshot(this.plugin.settings.semantic);
        const settingsEpoch = this.settingsEpoch;
        const runtime = await this.runtimeForSnapshot(
          snapshot,
          settingsEpoch,
          "auto",
        );
        if (!runtime) {
          this.status = this.defaultStatus("not-initialized", snapshot);
          return;
        }
        const shouldCommit = () =>
          this.autoSyncPolicy === "active" &&
          this.plugin.settings.semantic.enabled &&
          this.autoSync.isCurrentEpoch(batch.epoch) &&
          this.snapshotIsCurrent(snapshot, settingsEpoch);
        this.status = this.defaultStatus("indexing", snapshot);
        if (batch.reconcileAll) {
          await runtime.indexVault({ shouldCommit, isCurrent: shouldCommit, allowPath: this.indexPathAllowed });
        } else {
          await runtime.syncPaths(
            {
              upsertPaths: batch.upsertPaths,
              deletePaths: batch.deletePaths,
            },
            { shouldCommit, isCurrent: shouldCommit, allowPath: this.indexPathAllowed },
          );
        }
        if (!shouldCommit()) return;
        this.updateReadyStatus(runtime);
        this.autoSyncFailureNoticed = false;
        const mirror = await this.captureFromRuntime(
          runtime,
          batch.reconcileAll ? undefined : batch.upsertPaths,
        );
        if (!mirror) return;
        if (batch.reconcileAll) {
          this.pendingCompanionRenames.clear();
          companionChange.value = { snapshot: mirror, deletePaths: [] };
          return;
        }
        const renames: Array<{ oldPath: string; newPath: string }> = [];
        for (const newPath of batch.upsertPaths) {
          const oldPath = this.pendingCompanionRenames.get(newPath);
          if (!oldPath || !batch.deletePaths.includes(oldPath)) continue;
          renames.push({ oldPath, newPath });
          this.pendingCompanionRenames.delete(newPath);
        }
        companionChange.value = {
          snapshot: mirror,
          deletePaths: [...batch.deletePaths],
          renames,
        };
      }),
    );
    const change = companionChange.value;
    if (!change) return;
    if (batch.reconcileAll) {
      this.queueCompanionReconciliation(change.snapshot);
    } else {
      this.companionService.enqueueIncremental(
        { ...this.plugin.settings.companion },
        change,
      );
    }
  }

  private handleAutomaticSyncError(error: unknown): void {
    if (
      this.autoSyncPolicy !== "active" ||
      !this.plugin.settings.semantic.enabled
    ) {
      return;
    }
    this.captureErrorStatus(error);
    if (error instanceof IndexingProviderError || this.plugin.settings.semantic.embeddingProvider === "routerai") {
      this.autoSyncPolicy = "suspended";
      this.autoSync.reconfigure({ paused: true, preservePending: true });
      void this.persistAutomaticSyncSuspended(true).catch(error => this.showError(error));
      this.notice(tr("Автосинхронизация приостановлена после ошибки провайдера. Чтобы продолжить, подтвердите обновление индекса."), 8000);
    }
    if (this.autoSyncFailureNoticed) return;
    this.autoSyncFailureNoticed = true;
    this.showError(error);
  }

  private async activateAutomaticSync(): Promise<void> {
    if (
      this.autoSyncPolicy === "disposed" ||
      (this.autoSyncPolicy === "active" &&
        this.plugin.settings.semanticAutoSyncSuspended !== true)
    ) {
      return;
    }
    await this.persistAutomaticSyncSuspended(false);
    if (this.isDisposed()) return;
    if (!this.plugin.settings.semantic.enabled) {
      this.autoSyncPolicy = "disabled";
      this.autoSync.reconfigure({ paused: true, preservePending: true });
      return;
    }
    this.autoSyncPolicy = "active";
    this.autoSync.reconfigure({
      paused: !this.autoSyncRegistered,
      preservePending: true,
    });
  }

  private async persistAutomaticSyncSuspended(
    suspended: boolean,
  ): Promise<void> {
    const previous =
      this.plugin.settings.semanticAutoSyncSuspended === true;
    if (previous === suspended) return;
    this.plugin.settings.semanticAutoSyncSuspended = suspended;
    try {
      await this.plugin.saveSettings();
    } catch {
      this.plugin.settings.semanticAutoSyncSuspended = previous;
      throw new SemanticStorageError(
        "Semantic automatic-sync state could not be persisted safely.",
      );
    }
  }

  private async captureCompanionSnapshot(): Promise<CompanionSnapshot | null> {
    if (
      !this.plugin.settings.companion.enabled ||
      !this.plugin.settings.semantic.enabled
    ) {
      return null;
    }
    return this.barrier.withShared(async () => {
      const snapshot = safeSettingsSnapshot(this.plugin.settings.semantic);
      const runtime = await this.runtimeForSnapshot(
        snapshot,
        this.settingsEpoch,
        "search",
      );
      if (!runtime) return null;
      if (!runtime.getStats().initialized) await runtime.initialize();
      if (runtime.getStats().vectorCount <= 0) return null;
      return runtime.captureCompanionSnapshot?.() ?? null;
    });
  }

  private captureFromRuntime(
    runtime: SemanticRuntime,
    paths?: readonly string[],
  ): Promise<CompanionSnapshot | null> {
    if (!this.plugin.settings.companion.enabled) return Promise.resolve(null);
    return runtime.captureCompanionSnapshot?.(paths) ?? Promise.resolve(null);
  }

  private queueCompanionReconciliation(snapshot: CompanionSnapshot): void {
    const settings = { ...this.plugin.settings.companion };
    if (!settings.enabled) return;
    void this.companionService.reconcile(settings, snapshot).catch(() => {
      // Companion is optional; status is retained by the service for the UI.
    });
  }

  private companionErrorMessage(error: unknown): string {
    if (error instanceof CompanionClientError) {
      if (error.code === "AUTH_REQUIRED") return tr("Companion rejected the Bearer token.");
      if (error.code === "PROTOCOL_VERSION_MISMATCH") return tr("Companion protocol version is incompatible.");
      if (error.code === "CONFIGURATION_ERROR") return tr("Check the Companion endpoint, HTTPS requirement, token, and timeout.");
      if (error.code === "TIMEOUT") return tr("Companion request timed out.");
    }
    return tr("Companion is unavailable. Local Vault features remain active.");
  }

  private enqueueIndexMutation(operation: () => Promise<void>): Promise<void> {
    const pending = this.indexingQueue.then(() => {
      if (this.isDisposed()) return;
      return enqueueSharedSemanticMutation(this.basePath(), async () => {
        if (this.isDisposed()) return;
        await operation();
      });
    });
    this.indexingQueue = pending.then(
      () => undefined,
      () => undefined,
    );
    return pending;
  }

  private isDisposed(): boolean {
    return this.autoSyncPolicy === "disposed";
  }

  private ensureEnabled(): boolean {
    if (this.plugin.settings.semantic.enabled) return true;
    this.status = this.defaultStatus("disabled");
    this.notice(tr("Включите semantic-функции в настройках"));
    return false;
  }

  private async runtimeForSnapshot(
    snapshot: EmbeddingSettings,
    epoch: number,
    intent: SemanticRuntimeIntent,
  ): Promise<SemanticRuntime | null> {
    const signature = settingsSignature(snapshot);
    const matchingRuntime = () => this.runtimeSlot?.signature === signature &&
      this.runtimeSlot.epoch === epoch ? this.runtimeSlot.runtime : undefined;
    const ready = matchingRuntime();
    if (ready) return ready;

    const basePath = this.basePath();
    let existingDescriptor: SemanticIndexDescriptor | undefined;
    if (intent !== "rebuild") {
      const probe = await this.probeRuntimeDescriptor(basePath);
      // Another cold reader can finish the same probe while this one waits.
      // Reuse its slot so status refresh cannot revoke a concurrent first ask.
      const concurrent = matchingRuntime();
      if (concurrent) return concurrent;
      if (probe.state === "present") {
        existingDescriptor = probe.descriptor;
        const expectedEmbeddingSpaceId = buildEmbeddingSpaceId({
          providerId: snapshot.embeddingProvider,
          model: snapshot.embeddingModel,
          baseUrl: snapshot.embeddingBaseUrl,
          dimensions: existingDescriptor.dimensions,
        });
        if (
          expectedEmbeddingSpaceId !== existingDescriptor.embeddingSpaceId
        ) {
          throw new SemanticCompatibilityError();
        }
      } else if (probe.state === "corrupt") {
        throw new SemanticStorageError(
          "Semantic index metadata is corrupt or unsupported.",
        );
      } else if (probe.state === "incomplete") {
        throw new SemanticStorageError(
          "Semantic index metadata is incomplete.",
        );
      } else if (intent !== "index") {
        return null;
      }
    }

    const runtime = this.runtimeFactory({
      app: this.plugin.app,
      settings: { ...snapshot },
      basePath,
      storeRegistry: this.storeRegistry,
      existingDescriptor,
    });
    if (
      epoch === this.settingsEpoch &&
      signature === settingsSignature(this.plugin.settings.semantic)
    ) {
      if (this.runtimeSlot && this.runtimeSlot.runtime !== runtime) this.invalidateAskSources();
      this.runtimeSlot = {
        signature,
        runtime,
        snapshot: { ...snapshot },
        epoch,
      };
      this.runtimeRevision++;
      if (this.status.kind !== "initializing") this.status = this.defaultStatus("not-initialized", snapshot);
    }
    return runtime;
  }

  private async probeRuntimeDescriptor(
    basePath: string,
  ): Promise<SemanticIndexProbeResult> {
    const registered = this.storeRegistry.peek(basePath);
    if (registered) {
      const stats = registered.store.getStats();
      return {
        state: "present",
        source: "main",
        descriptor: {
          dimensions: registered.dimensions,
          embeddingSpaceId: registered.embeddingSpaceId,
          generation: stats.generation,
          count: stats.count,
        },
      };
    }
    return this.probeIndex(this.plugin.app.vault.adapter, basePath);
  }

  private snapshotIsCurrent(
    snapshot: EmbeddingSettings,
    epoch: number,
  ): boolean {
    return (
      epoch === this.settingsEpoch &&
      settingsSignature(snapshot) ===
        settingsSignature(this.plugin.settings.semantic)
    );
  }

  private emptyRuntimeStats(): SemanticRuntimeStats {
    return {
      initialized: false,
      indexing: false,
      vectorCount: 0,
      vectorGeneration: 0,
      dimensions: 0,
      embeddingSpaceId: "",
    };
  }

  private basePath(): string {
    return semanticIndexBasePath(
      this.plugin.app.vault.configDir,
      this.plugin.manifest.id,
    );
  }

  private acquireOperation(): boolean {
    if (this.operationBusy) {
      this.notice(
        tr("Другая операция с семантическим индексом уже выполняется."),
      );
      return false;
    }
    this.operationBusy = true;
    this.status = this.defaultStatus("indexing");
    return true;
  }

  private releaseOperation(): void {
    this.operationBusy = false;
    if (this.status.progress) this.status = { ...this.status, progress: undefined };
    if (this.status.kind === "error" || this.status.kind === "incompatible") {
      return;
    }
    this.reconcileCachedStatus();
  }

  private updateReadyStatus(runtime: SemanticRuntime): void {
    const stats = runtime.getStats();
    const snapshot =
      this.runtimeSlot?.runtime === runtime
        ? this.runtimeSlot.snapshot
        : this.plugin.settings.semantic;
    this.status = {
      kind: stats.indexing || this.operationBusy ? "indexing" : "ready",
      vectorCount: stats.vectorCount,
      vectorGeneration: stats.vectorGeneration,
      dimensions: stats.dimensions,
      providerLabel:
        EMBEDDING_PROVIDER_PROFILES[snapshot.embeddingProvider].label,
      model: snapshot.embeddingModel,
    };
  }

  private reconcileCachedStatus(): void {
    if (!this.plugin.settings.semantic.enabled) {
      this.status = this.defaultStatus("disabled");
      return;
    }
    if (
      !this.operationBusy &&
      (this.status.kind === "error" || this.status.kind === "incompatible" || this.status.kind === "initializing")
    ) {
      return;
    }
    const currentSignature = settingsSignature(this.plugin.settings.semantic);
    if (
      !this.runtimeSlot ||
      this.runtimeSlot.signature !== currentSignature ||
      this.runtimeSlot.epoch !== this.settingsEpoch
    ) {
      this.status = this.defaultStatus(this.operationBusy ? "indexing" : "not-initialized");
      return;
    }
    const stats = this.runtimeSlot.runtime.getStats();
    // A cached read must not turn an in-flight reinspection into Ready.
    // Its initiating operation publishes Ready when initialization completes.
    if (stats.initialized && this.status.kind !== "initializing" && !this.status.progress) this.updateReadyStatus(this.runtimeSlot.runtime);
    if (this.operationBusy) this.status.kind = "indexing";
  }

  private captureErrorStatus(error: unknown, fullBuild = false): void {
    this.status = this.defaultStatus(
      error instanceof SemanticCompatibilityError ||
        error instanceof IndexingCompatibilityError
        ? "incompatible"
        : "error",
    );
    this.status = { ...this.status, failure: classifyIndexingFailure(error),
      rejectedBatch: fullBuild && error instanceof IndexingProviderError && error.rejectedBatch ? { ...error.rejectedBatch } : undefined };
  }

  private showError(error: unknown): void {
    this.notice(this.errorMessage(error), 8000);
  }

  private defaultStatus(
    kind: SemanticStatus["kind"],
    settings = this.plugin.settings.semantic,
  ): SemanticStatus {
    return {
      kind,
      vectorCount: 0,
      vectorGeneration: 0,
      dimensions: 0,
      providerLabel:
        EMBEDDING_PROVIDER_PROFILES[settings.embeddingProvider]?.label ?? "",
      model: settings.embeddingModel,
    };
  }

  private readonly indexPathAllowed = (path: string) => !instructionPath(this.plugin.app.vault, path);

  private fullBuildOptions(current: () => boolean): IndexingExecutionOptions {
    return {
      shouldCommit: current,
      isCurrent: current,
      allowPath: this.indexPathAllowed,
      embeddingTimeoutMs: INDEXING_EMBEDDING_TIMEOUT_MS,
      retryTransient: false,
      onProgress: (progress) => {
        if (current()) this.status = { ...this.status, kind: "indexing", failure: undefined, rejectedBatch: undefined, progress: { ...progress } };
      },
    };
  }

  private formatVaultResult(result: IndexingRunResult): string {
    return tr(
      "Semantic index обновлён: документов {seen}, изменено {changed}, удалено {documentsDeleted}; chunks embedded {embedded}, deleted {chunksDeleted}; generation {before} → {after}.",
      {
        seen: result.documentsSeen,
        changed: result.documentsChanged,
        documentsDeleted: result.documentsDeleted,
        embedded: result.chunksEmbedded,
        chunksDeleted: result.chunksDeleted,
        before: result.generationBefore,
        after: result.generationAfter,
      },
    );
  }
}

export { safeSettingsSnapshot, settingsSignature };
