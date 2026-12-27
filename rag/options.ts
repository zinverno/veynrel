export type RagMode = "fast" | "smart" | "research";
export type RagRoute = "lookup" | "overview" | "links" | "compare";
export interface RagRetrieval {
  mode: RagMode;
  signal?: AbortSignal;
  current: () => boolean;
  allowed: (path: string) => boolean;
  links?: () => Readonly<Record<string, Record<string, number>>>;
  sourceRevision?: number;
  deeper?: boolean;
  progress?: (done: number, total: number) => void;
}
export interface RagTrace {
  route: RagRoute | "research";
  documents: number;
  entityHops: number;
  graphHops: number;
  weak: boolean;
  expanded?: boolean;
  supportGap?: boolean;
  gap?: EvidenceGap;
  conflict?: readonly { id: string; value: string }[];
  expansion?: "bridge" | "gap";
  limited: boolean;
}
export interface RagEvidence {
  known: string[];
  unknown: string[];
  missing: string[];
  unsupported: string[];
  checked: number;
}

export type EvidenceGap = "opening" | "closing" | "date" | "time" | "measurement" |
  "role" | "sequence" | "cause" | "records";
