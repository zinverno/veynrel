import routeCases from "../scripts/native/fixtures/organization/expected/route-cases.json";
import { describe, expect, it, vi } from "vitest";
import { readFileSync, statSync } from "node:fs";
import type { App } from "obsidian";
vi.mock("obsidian", () => ({
  TFolder: class {
    children: unknown[] = [];
  },
  TFile: class {},
  getAllTags: () => [],
}));
import { TFolder, TFile } from "obsidian";
import {
  parseOrganizationDocument,
  requireOrganizationDefinitions,
} from "./organizationProfile";
import {
  resolveRoute,
  routingPath,
  validateRouting,
  type RouteFacts,
  type RouteInput,
} from "./routing";
import { proposedRouting, routeFacts } from "./routingVault";
import {
  instructionPath,
  setOrganizationScope,
  setInstructionScope,
} from "../utils/knowledgeScope";

const root = new URL(
  "../scripts/native/fixtures/organization/",
  import.meta.url,
);
const fixture = (name: string) =>
  parseOrganizationDocument(
    readFileSync(new URL("expected/" + name, root), "utf8"),
  );
const current = () => fixture("organization-v2.md");
const facts: RouteFacts = {
  kind(path) {
    try {
      return statSync(new URL("vault/" + path, root)).isDirectory()
        ? "folder"
        : "file";
    } catch {
      return "missing";
    }
  },
};
type Example = RouteInput & {
  case: string;
  registry?: string;
  expect: {
    status: string;
    reason?: string;
    rules?: string[];
    selectedDestination?: null;
    folder?: string;
  };
};
const examples: Example[] = routeCases;
const input = { typeId: "idea", projectId: "Atlas", title: "A" };
describe("R09.1 authority and route resolution", () => {
  it.each(examples)("$case", (sample) => {
    const r = resolveRoute(
      sample.registry ? fixture(sample.registry) : current(),
      17,
      17,
      sample,
      facts,
    );
    const { rules, selectedDestination, ...expected } = sample.expect;
    expect(r).toMatchObject({ ...expected, revision: 17 });
    if (rules) expect(r.ruleIds).toEqual(rules);
    if (selectedDestination === null) expect(r.path).toBeUndefined();
  });
  it.each([
    "../a",
    "a/b/../c",
    "C:/Test",
    "C:Test",
    "/absolute",
    "\\\\server\\x",
    "a//b",
    "a/.obsidian",
    " .git",
    "a/NUL.md",
    "node_modules/package",
    "a\0b",
    "a/b.",
    "a/ foo",
  ])("refuses unsafe path %s", (path) => expect(routingPath(path)).toBe(false));
  it("prioritizes explicit choice, rejects missing choices and property conflicts", () => {
    const d = current();
    expect(
      resolveRoute(d, 1, 1, { ...input, chosenRuleId: "ideas" }, facts),
    ).toMatchObject({
      status: "resolved",
      folder: "03_Проекты/Идеи",
      reason: "explicit",
    });
    expect(
      resolveRoute(d, 1, 1, { ...input, chosenRuleId: "missing" }, facts),
    ).toMatchObject({ status: "blocked" });
    expect(
      resolveRoute(
        d,
        1,
        1,
        { ...input, existingProperties: { status: "approved" } },
        facts,
      ).reason,
    ).toBe("property-conflict");
  });
  it("coalesces equal effects, with every contributing ID in stable order", () => {
    const d = current(),
      copy = structuredClone(d.routing!.rules[1]);
    copy.id = "another";
    d.routing!.rules.unshift(copy);
    const r = resolveRoute(d, 2, 2, input, facts);
    expect(r).toMatchObject({
      status: "resolved",
      ruleIds: ["another", "atlas-ideas"],
    });
    d.routing!.rules.reverse();
    expect(resolveRoute(d, 2, 2, input, facts)).toEqual(r);
  });
  it("blocks missing destination/template, stale authority and non-allowed taxonomy references", () => {
    const d = current();
    expect(resolveRoute(d, 2, 1, input, facts).status).toBe("stale");
    expect(resolveRoute(null, 1, 1, input, facts).status).toBe("blocked");
    const rule = d.routing!.rules[1];
    rule.destination.templatePath = "missing.md";
    expect(resolveRoute(d, 1, 1, input, facts).reason).toBe(
      "template-unavailable",
    );
    delete rule.destination.templatePath;
    for (const tag of ["роль/старый", "роль/служебный", "unknown"]) {
      rule.tags = [tag];
      expect(resolveRoute(d, 1, 1, input, facts).reason).toBe(
        "tag-not-allowed",
      );
    }
    rule.destination.folder = "missing";
    expect(resolveRoute(d, 1, 1, input, facts).reason).toBe(
      "folder-unavailable",
    );
  });
  it("rejects duplicate keys, unsupported sources, extra fields, duplicate IDs and executable properties", () => {
    for (const n of [
      "organization-duplicate-keys.md",
      "organization-unsupported.md",
    ])
      expect(() => fixture(n)).toThrow();
    const d = current();
    expect(() =>
      requireOrganizationDefinitions({ ...d, extra: true }),
    ).toThrow();
    const r = d.routing!;
    r.rules[1].id = r.rules[0].id;
    expect(() => validateRouting(r)).toThrow();
    r.rules[1].id = "unique";
    Object.assign(r.rules[1].properties, {
      x: { kind: "script", value: "1+2" },
    });
    expect(() => validateRouting(r)).toThrow();
  });
  it("keeps observations separate from confirmed source definitions and derives only selected examples", () => {
    const d = current(),
      snapshot = structuredClone(d);
    const p = proposedRouting([
      {
        type: "Запись",
        folder: "Работа",
        count: 2,
        tags: ["проект"],
        examples: ["Работа/A.md"],
      },
    ]);
    expect(p.rules[0]).toMatchObject({
      match: { typeId: "запись" },
      destination: { folder: "Работа" },
      tags: ["проект"],
    });
    expect(d).toEqual(snapshot);
    expect(
      resolveRoute(d, 1, 1, { title: "A", typeId: "запись" }, facts).status,
    ).toBe("blocked");
  });
  it("matches exact filesystem segments, ambiguity and scoped service identities per vault", () => {
    const folder = (name: string) =>
        Object.assign(new TFolder(), {
          name,
          children: [] as (TFile | TFolder)[],
        }),
      file = (name: string) => Object.assign(new TFile(), { name });
    const top = folder("/"),
      normal = folder("vault2"),
      svc = folder("Docs");
    top.children.push(normal, svc);
    svc.children.push(
      file("Rules.md"),
      file("Prompt.md"),
      file("Note.md"),
      file("Case.md"),
      file("case.md"),
    );
    const vault = { configDir: "vault", getRoot: () => top };
    const release = setOrganizationScope(vault, (p) => p === "Docs/Rules.md"),
      prompts = setInstructionScope(vault, (p) => p === "Docs/Prompt.md");
    const f = routeFacts({ vault } as unknown as App);
    for (const path of [
      "vault/data",
      "backups/A.md",
      "Docs/Rules.md",
      "Docs/Prompt.md",
    ])
      expect(f.kind(path)).toBe("excluded");
    expect(f.kind("vault2")).toBe("folder");
    expect(f.kind("Docs/Note.md")).toBe("file");
    expect(f.kind("Docs/CASE.md")).toBe("ambiguous");
    expect(instructionPath({}, "Docs/Rules.md")).toBe(false);
    release();
    prompts();
    expect(f.kind("Docs/Rules.md")).toBe("file");
  });
});
