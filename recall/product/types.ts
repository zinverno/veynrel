import type { RecallScope, VocabularyMetadata } from "../domain/topics";
import type { RecallRating } from "../scheduler/types";

export interface RecallSessionSnapshot {
  readonly reviewed: number;
  readonly planned?: number;
  readonly topic?: string;
  readonly complete: boolean;
  readonly card?: { readonly id: string; readonly path: string; readonly question: string;
    readonly exercise?: { type: import("../domain/exercise").Exercise["type"]; options?: string[]; response?: string; matched?: boolean; example?: string };
    readonly vocabulary?: VocabularyMetadata; readonly answer?: string };
  readonly revealed: boolean;
  readonly previews?: readonly { readonly rating: RecallRating; readonly intervalMs: number }[];
}

export interface RecallProductSnapshot {
  readonly scope?: RecallScope;
  readonly facets?: { tags: readonly string[]; languages: readonly string[]; paths: readonly string[] };
  readonly policy?: import("../scheduler/policy").StudyPolicy;
  readonly undoId?: string;
  readonly confirmedRecovery?:boolean;
  readonly totalActive?: number;
  readonly loadState: "uninitialized" | "loading" | "ready" | "invalid" | "unsupported" | "unavailable";
  readonly firstRun: boolean;
  readonly inventoryEstablished: boolean;
  readonly ingesting: boolean;
  readonly refreshing: boolean;
  readonly reviewSaving: boolean;
  readonly recovering: boolean;
  readonly canRecover: boolean;
  readonly confirmingRecovery: boolean;
  readonly summary?: { readonly active: number; readonly due: number; readonly new: number;
    readonly learning: number; readonly review: number; readonly relearning: number };
  readonly nextDueAt?: number;
  readonly globalSummary?: RecallProductSnapshot["summary"];
  readonly globalNextDueAt?: number;
  readonly sourceIssue?: { readonly path: string; readonly line?: number };
  readonly session?: RecallSessionSnapshot;
  readonly inventoryResult?: { readonly complete: boolean; readonly committed: boolean; readonly active: number };
  readonly error?: "capacity" | "load" | "inventory" | "review" | "session" | "recovery" | "source";
}

/** The workspace consumes product state/actions, never storage, parsing or scheduler internals. */
export interface RecallProductPort {
  importInventory?(): {revision:number; cards:readonly import("../domain/card").RecallCard[]; units:number} | undefined;
  history?(): { memory: import("../store/memory").Memory; revision: number; journal?: ReturnType<import("../services/recallService").RecallService["journalInfo"]> };
  fullHistory?():ReturnType<import("../services/recallService").RecallService["fullHistory"]>;
  enableJournal?(revision:number):Promise<void>;
  previewDates?(policy:import("../scheduler/policy").StudyPolicy, revision:number, rollback:boolean):ReturnType<import("../services/recallService").RecallService["previewDates"]>;
  confirmDates?(id:string):Promise<void>;
  answerActivity?(id:string,active:boolean):void;
  configureStudy?(memory: import("../store/memory").Memory, revision: number): Promise<void>;
  undoRating?(eventId: string): Promise<void>;
  library?(): import("../domain/card").RecallCard[];
  inspect?(path: string, idea: string, signal: AbortSignal): Promise<import("../quality").Finding[]>;
  initialize(): Promise<void>;
  getSnapshot(): RecallProductSnapshot;
  containsCards?(path: string, ids: readonly string[]): Promise<boolean>;
  refreshCards(): Promise<void>;
  refreshNote(path: string): Promise<"updated" | "blocked" | "failed">;
  setScope?(scope: RecallScope): void;
  studyPlan?(): ReturnType<import("../services/recallService").RecallService["studyPlan"]> | undefined;
  startSession(limit?: number): void | Promise<void>;
  revealAnswer(response?: string): void;
  verifyStudy?(id: string, signal: AbortSignal): Promise<void>;
  rate(rating: RecallRating): Promise<void>;
  endSession(): void;
  openSourceNote(): Promise<void>;
  retryLoad(): Promise<void>;
  requestRecovery(): void;
  cancelRecovery(): void;
  recoverStorage(): Promise<void>;
  subscribe(listener: () => void): () => void;
}

export interface RecallRecoveryPort {
  canRecover(): Promise<boolean>;
  recover(): Promise<void>;
}
