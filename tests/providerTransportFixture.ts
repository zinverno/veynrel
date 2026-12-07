import { vi } from "vitest";
import type { RequestUrlParam } from "obsidian";

// Feature suites install an Obsidian transport fixture and count requests made during each workflow.
// Route protected calls through that fixture. The wire suite opts into the real transport explicitly.
vi.mock("../privateRequest", async original => {
  const obsidian = await import("obsidian");
  return {
    ...await original<typeof import("../privateRequest")>(),
    privateRequest: (request: RequestUrlParam, signal?: AbortSignal, onDispatch?: () => void) => {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      onDispatch?.();
      return obsidian.requestUrl({ ...request, throw: false });
    },
  };
});
