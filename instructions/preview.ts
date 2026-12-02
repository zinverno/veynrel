import { currentLanguage, t } from "../i18n";
import { buildRagPrompt } from "../rag/ragPrompt";
import { recallRoles } from "../recall/authoring";
import {
  evidenceRequest,
  prepareEvidenceCatalog,
} from "../consolidation/relationshipEvidence";
import type { SavedNote } from "../consolidation/savedNote";
import { tagRequest } from "../consolidation/tagAnalyzer";
import {
  defaultSystem,
  editRoles,
  semanticText,
  systemWith,
  type Roles,
  type Workflow,
} from "./catalog";

export function sampleRequest(
  id: Workflow,
  material: string,
  instruction?: string,
  legacyRecall = false,
): Roles {
  const task =
      currentLanguage() === "en" ? "Explain the example." : "Объясни пример.",
    path = "Example.md";
  if (
    id === "style" ||
    id === "dataview" ||
    id.startsWith("editor-") ||
    id.startsWith("quick-") ||
    id.startsWith("batch-")
  )
    return editRoles(
      id,
      material,
      id.startsWith("quick-") ||
        (id.startsWith("batch-") && id !== "batch-custom")
        ? semanticText(id)
        : task,
      instruction,
    );
  const system = systemWith(id, defaultSystem(id), instruction);
  if (id === "recall")
    return recallRoles(
      legacyRecall && instruction !== undefined ? instruction : system,
      material,
      { count: 5, goal: "remember", instructions: "" },
    );
  if (id === "ask")
    return {
      ...buildRagPrompt(task, {
        sources: [
          {
            id: "S1",
            path,
            headingPath: [],
            source: {
              startLine: 0,
              endLine: 0,
              startOffset: 0,
              endOffset: material.length,
            },
            text: material,
            contentHash: "example",
            score: 1,
            chunkId: "S1",
          },
        ],
        usedCodePoints: material.length,
      }),
      system,
    };
  let user = material;
  if (id === "pair") {
    const note = (p: string, s: string) =>
      ({
        path: p,
        content: s,
        bytes: new TextEncoder().encode(s).length,
        modified: 0,
      }) as SavedNote;
    user = evidenceRequest(
      prepareEvidenceCatalog([
        note(path, material),
        note("Second.md", "Synthetic comparison note."),
      ]),
    );
  } else if (id === "taxonomy")
    user = tagRequest(material, { schemaVersion: 1, categories: [] }, []);
  else if (id === "moc")
    user = t("@moc_desc_user", { name: material, files: path });
  else if (id === "deep-map")
    user = t("@map_user", { payload: material, n: 1 });
  else if (id === "deep-cluster" || id === "deep-merge")
    user = t(id === "deep-merge" ? "@merge_user" : "@cluster_user", {
      data: JSON.stringify([{ summary: material }]),
    });
  else if (id === "deep-final")
    user = t("@final_user", {
      clusters: JSON.stringify([{ name: material }], null, 2),
      total: 1,
      orphans: 0,
      draft: 1,
      dev: 0,
      pol: 0,
    });
  else if (id === "deep-single")
    user = t("@single_user", {
      path,
      content: material,
      tags: "#example",
      out: 0,
      inn: 0,
    });
  return { system, user };
}
