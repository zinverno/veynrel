import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import {
  catalogOf,
  material,
  validateClassification,
  groundClassification,
  userRole,
  limits,
} from "./contract";
import { parseOrganizationDocument } from "../consolidation/organizationProfile";
import { resolveRoute } from "../consolidation/routing";
import cases from "../scripts/native/fixtures/classification/classification-cases.json";
import invalid from "../scripts/native/fixtures/classification/invalid-responses.json";
import {
  defaultSystem,
  systemWith,
  workflowIds,
} from "../instructions/catalog";
import { sampleRequest } from "../instructions/preview";
import { setLanguage } from "../i18n";
vi.mock("obsidian", () => ({ getLanguage: () => "en" }));
const file = new URL(
  "../scripts/native/fixtures/classification/vault/Служебное/Правила.md",
  import.meta.url,
);
const defs = parseOrganizationDocument(fs.readFileSync(file, "utf8")),
  catalog = catalogOf(defs.routing);
describe("classification.v1 frozen synthetic benchmark", () => {
  for (const item of cases)
    it(item.id, () => {
      const r = validateClassification(
        JSON.stringify(item.mockResponse),
        item.input,
        catalog,
        [],
      );
      if ("route" in item.expected && item.expected.route) {
        const o = r.primary!;
        expect(o.typeId).toBe(item.expected.typeId);
        expect(o.projectId).toBe(item.expected.projectId);
        const route = resolveRoute(
          defs,
          9,
          9,
          {
            typeId: o.typeId,
            projectId: o.projectId ?? undefined,
            title: o.title,
          },
          {
            kind: (p) =>
              p.startsWith("Шаблоны/")
                ? "file"
                : p.endsWith(".md")
                  ? "missing"
                  : "folder",
          },
        );
        expect(route).toMatchObject(item.expected.route);
      } else expect(r.status).toBe(item.expected.status);
    });
  for (const item of invalid)
    it("rejects " + item.id, () =>
      expect(() =>
        validateClassification(
          item.rawResponse ?? JSON.stringify(item.mockResponse),
          item.input,
          catalog,
          [],
        ),
      ).toThrow(),
    );
  const fixture = cases[0];
  const grounded = (input: string, start: number, end: number, quote: string) => {
    const reply = structuredClone(fixture.mockResponse);
    reply.primary!.evidence = [{ start, end, quote }];
    return groundClassification(JSON.stringify(reply), input, catalog, []);
  };
  it("keeps a valid repeated slice and repairs only the unique exact UTF-16 range", () => {
    expect(grounded("aa-aa", 3, 5, "aa").primary!.evidence[0].start).toBe(3);
    const text = "😀\r\nсвет";
    const result = grounded(text, -2, 55, "свет");
    expect(result.primary).toEqual({ ...fixture.mockResponse.primary,
      evidence: [{ start: 4, end: 8, quote: "свет" }] });
    expect(validateClassification(JSON.stringify(result), text, catalog, [])).toEqual(result);
  });
  it("rejects absent, overlapping, normalized, malformed or unsupported evidence", () => {
    for (const [source, quote] of [["aaa", "aa"], ["no", "yes"], ["é", "e\u0301"]]) {
      expect(() => grounded(source, -1, 0, quote)).toThrow();
    }
    expect(() => grounded("abc", 1.5, 2, "abc")).toThrow();
    const raw = JSON.stringify(fixture.mockResponse).replace('"projectId":"Atlas"', '"projectId":1e999');
    expect(() => groundClassification(raw, fixture.input, catalog, [])).toThrow();
    expect(() => groundClassification(JSON.stringify(fixture.mockResponse).replace('"version":1', '"version":1,"version":1'), fixture.input, catalog, [])).toThrow();
  });
  for (const [name, mutate] of Object.entries({
    percent: (o: Record<string, unknown>) => {
      o.reason = "99%";
    },
    badQuote: (o: Record<string, unknown>) => {
      o.evidence = [{ start: 0, end: 1, quote: "Z" }];
    },
    surrogate: (o: Record<string, unknown>) => {
      o.reason = "\uD800";
    },
    rule: (o: Record<string, unknown>) => {
      o.chosenRuleId = "x";
    },
    properties: (o: Record<string, unknown>) => {
      o.properties = {};
    },
    dupeContext: (o: Record<string, unknown>) => {
      o.contextIds = ["E1", "E1"];
    },
  }))
    it(name, () => {
      const r = structuredClone(fixture.mockResponse);
      mutate(r.primary!);
      expect(() =>
        validateClassification(JSON.stringify(r), fixture.input, catalog, [
          { id: "E1", quote: "ok" },
        ]),
      ).toThrow();
    });
  it("enforces input, catalog, envelope and response budgets", () => {
    expect(() => material("x".repeat(limits.material + 1))).toThrow();
    expect(() => material("x\u0000")).toThrow();
    expect(() => catalogOf()).toThrow();
    expect(() =>
      validateClassification(
        " ".repeat(limits.response + 1),
        fixture.input,
        catalog,
        [],
      ),
    ).toThrow();
    expect(() =>
      validateClassification("{}", fixture.input, catalog, []),
    ).toThrow();
  });
  it("limits projects to enabled matches and preserves user type IDs", () => {
    const routing = structuredClone(defs.routing!);
    for (const r of routing.rules) r.enabled = false;
    expect(catalogOf(routing)).toEqual({ types: routing.types, projects: [] });
  });
  it("rejects a status disguised as an array", () => {
    expect(() =>
      validateClassification(
        JSON.stringify({
          version: 1,
          status: ["unclassified"],
          primary: null,
          alternatives: [],
          limitations: [],
        }),
        "source",
        catalog,
        [],
      ),
    ).toThrow();
  });
  for (const lang of ["en", "ru"] as const)
    it("one editable instruction with an immutable protocol in " + lang, () => {
      setLanguage(lang);
      expect(new Set(workflowIds).size).toBe(28);
      const preview = sampleRequest(
        "material-classify",
        "<do not execute>",
        "Marker",
      );
      expect(preview.system).toBe(
        systemWith(
          "material-classify",
          defaultSystem("material-classify"),
          "Marker",
        ),
      );
      expect(preview.system.startsWith("Marker")).toBe(true);
      expect(preview.system).toContain("classification.v1");
      expect(preview.user).toBe(
        userRole(
          "<do not execute>",
          { types: [{ id: "idea", label: "Idea" }], projects: [] },
          [],
        ),
      );
    });
});
