import { CLASSIFY_ID, userRole } from "../classification/contract";
import { stageMessages } from "./stageMessages";
import { currentLanguage } from "../i18n";
import { buildRagPrompt } from "../rag/ragPrompt";
import { recallRoles } from "../recall/authoring";
import {
  evidenceRequest,
  prepareEvidenceCatalog,
} from "../consolidation/relationshipEvidence";
import type { SavedNote } from "../consolidation/savedNote";
import { prepareTagAnalysis } from "../consolidation/tagAnalyzer";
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
  if (id === "dataview") return editRoles(id, "", material, instruction);
  if (
    id === "style" ||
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
  if (id === CLASSIFY_ID) return {system,user:userRole(material,{types:[{id:"idea",label:"Idea"}],projects:[]},[])};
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
  } else if (id === "taxonomy") {
    user = prepareTagAnalysis(
      {
        content: material,
        profile: {
          version: 1,
          categories: [
            {
              id: "topic",
              name: "Topic",
              purpose: "topic",
              multiplicity: "multiple",
              interpretation: "global",
              prefixes: ["topic"],
              tags: [],
            },
          ],
        },
        tags: ["topic/example"],
      },
      currentLanguage(),
    ).user;
  } else if (id === "audit") {
    user = stageMessages.audit(
      1,
      0,
      1,
      "NAME | PATH | TAGS | LINKS\n" + material + " | " + path + " |  | 0\n",
    );
  } else if (id === "moc") user = stageMessages.moc(material, [path]);
  else if (id === "deep-map") user = stageMessages.map(material, 1);
  else if (id === "deep-cluster")
    user = stageMessages.cluster([
      { p: path, t: ["Example"], k: material, tags: [] },
    ]);
  else if (id === "deep-merge")
    user = stageMessages.merge([
      { name: "Example", description: material, filePaths: [path] },
    ]);
  else if (id === "deep-final")
    user = stageMessages.final(
      [
        {
          name: material,
          description: "Example",
          fileCount: 1,
          suggestedMOC: "Example",
        },
      ],
      1,
      0,
      { draft: 1, developed: 0, polished: 0 },
    );
  else if (id === "deep-single")
    user = stageMessages.single(path, "#example", 0, 0, material);
  return { system, user };
}
