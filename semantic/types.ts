import type { GlobalSemanticAnalysis, GlobalSemanticOptions, SemanticFocusAnalysis } from "./globalSemanticMap";
import type { ChunkSourceRange } from "../chunking/types";
import type { RagContext } from "../rag/types";
import type { PreparedRerankCandidate } from "../rerank/types";
import type { PreparedPair } from "../decisions/types";
import type {
  IndexDocumentInput,
  IndexingExecutionOptions,
  IndexingRunResult,
} from "../indexing/types";
import type { CompanionSnapshot } from "../companionSync/types";
import type { SemanticIndexFailureReason, SemanticIndexProgress, SemanticRejectedBatchDiagnostic } from "../utils/semanticIndexDiagnostics";

export interface SemanticSearchOptions {
  isCurrent?: () => boolean;
  limit?: number;
  minScore?: number;
  matchesPerDocument?: number;
  excludePaths?: readonly string[];
}

export interface SemanticChunkMatch {
  id: string;
  path: string;
  headingPath: string[];
  ordinal: number;
  contentHash: string;
  preview?: string;
  source: ChunkSourceRange;
  score: number;
}

export interface SemanticDocumentResult {
  path: string;
  score: number;
  matches: SemanticChunkMatch[];
}

export interface SemanticSimilarNotesOptions {
  allowed?: (path:string)=>boolean;
  limit?: number;
  matchesPerDocument?: number;
}

/** Document-centroid similarity with chunk-level evidence for navigation. */
export interface SemanticDocumentSimilarity {
  path: string;
  score: number;
  matches: SemanticChunkMatch[];
}

export interface SemanticDuplicateOptions {
  limit?: number;
  matchesPerDocument?: number;
}

export interface SemanticDuplicatePair {
  leftPath: string;
  rightPath: string;
  score: number;
  leftMatches: SemanticChunkMatch[];
  rightMatches: SemanticChunkMatch[];
}

export interface SemanticRuntimeStats {
  initialized: boolean;
  indexing: boolean;
  vectorCount: number;
  vectorGeneration: number;
  dimensions: number;
  embeddingSpaceId: string;
}

export interface SemanticPathChanges {
  upsertPaths: readonly string[];
  deletePaths: readonly string[];
}

export interface SemanticRuntime {
  classificationSourceState?(document: import("../chunking/types").MarkdownChunkInput): "ready"|"missing"|"stale";
  analyzeSemanticFocus: (sourcePath: string) => Promise<SemanticFocusAnalysis | undefined>;
  analyzeGlobalSemanticMap: (options?: GlobalSemanticOptions) => Promise<GlobalSemanticAnalysis>;
  listIndexedPaths: () => Promise<readonly string[]>;
  initialize: () => Promise<void>;
  indexVault: (options?: IndexingExecutionOptions) => Promise<IndexingRunResult>;
  indexDocument: (document: IndexDocumentInput, options?: IndexingExecutionOptions) => Promise<IndexingRunResult>;
  syncPaths: (
    changes: SemanticPathChanges,
    options?: IndexingExecutionOptions,
  ) => Promise<IndexingRunResult>;
  search: (
    query: string,
    options?: SemanticSearchOptions,
  ) => Promise<SemanticDocumentResult[]>;
  buildRagContext: (question: string,options?: import("../rag/types").RagRetrieval) => Promise<RagContext>;
  /** Synchronous, memory-only eviction for runtimes that cache Ask Vault passages. */
  invalidateRagCache?(): void;
  verifiedSource?: (path: string) => Promise<import("../indexing/types").IndexDocumentInput | undefined>;
  prepareRerankCandidates?: (results: readonly SemanticDocumentResult[], isCurrent: () => boolean) => Promise<PreparedRerankCandidate[]>;
  prepareOverlapPair?: (pair: SemanticDuplicatePair, isCurrent: () => boolean, allowed: (path: string) => boolean) => Promise<PreparedPair>;
  /**
   * Rejects with SemanticSourceNotIndexedError when a non-empty compatible
   * index does not contain the requested source; UI boundaries render that
   * typed domain rejection as a controlled localized state.
   */
  findSimilarNotes: (
    sourcePath: string,
    options?: SemanticSimilarNotesOptions,
  ) => Promise<SemanticDocumentSimilarity[]>;
  findPotentialDuplicates: (
    options?: SemanticDuplicateOptions,
  ) => Promise<SemanticDuplicatePair[]>;
  /** Materializes note text, chunk text, metadata, and existing vectors without embedding. */
  captureCompanionSnapshot?: (
    paths?: readonly string[],
  ) => Promise<CompanionSnapshot>;
  clear: () => Promise<void>;
  getStats: () => SemanticRuntimeStats;
}

export type SemanticStatusKind =
  | "disabled"
  | "not-initialized"
  | "initializing"
  | "ready"
  | "indexing"
  | "incompatible"
  | "error";

export interface SemanticStatus {
  failure?: SemanticIndexFailureReason;
  rejectedBatch?: SemanticRejectedBatchDiagnostic;
  progress?: SemanticIndexProgress;
  kind: SemanticStatusKind;
  vectorCount: number;
  vectorGeneration: number;
  dimensions: number;
  providerLabel: string;
  model: string;
}

/** Cached technical identity. Counters are in-session and contain no configuration secrets. */
export interface SemanticIndexState extends SemanticStatus {
  provider: string;
  configurationRevision: number;
  runtimeRevision: number;
}
