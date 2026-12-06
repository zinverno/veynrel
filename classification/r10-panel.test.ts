import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { catalogOf, material, userRole } from "./contract";
import { requireOrganizationDefinitions } from "../consolidation/organizationProfile";
import { resolveRoute } from "../consolidation/routing";
import samples from "../tests/fixtures/r10/materials.json";
import gold from "../tests/fixtures/r10/gold.json";
import registry from "../tests/fixtures/r10/registry.json";

it("keeps the preregistered panel blinded and resolves all 16 clear reference routes", () => {
  const file = (name: string) => readFileSync(new URL("../tests/fixtures/r10/" + name, import.meta.url));
  for (const line of file("SHA256SUMS").toString().trim().split("\n")) {
    const [sha, name] = line.split("  ");
    expect(createHash("sha256").update(file(name)).digest("hex")).toBe(sha);
  }
  expect(samples.map(s => s.id)).toEqual(gold.map(g => g.id));
  expect(new Set(samples.map(s => s.id)).size).toBe(24);
  expect(new Set(samples.map(s => s.material)).size).toBe(24);
  expect(["clear", "mixed", "insufficient"].map(group => gold.filter(g => g.group === group).length)).toEqual([16, 4, 4]);
  const definitions = requireOrganizationDefinitions(registry);
  const catalog = catalogOf(definitions.routing);
  for (const sample of samples) {
    material(sample.material);
    expect(JSON.parse(userRole(sample.material, catalog, []))).toEqual({ material: sample.material, catalog, context: [] });
  }
  for (const ref of gold.filter(g => g.group === "clear")) {
    const route = resolveRoute(definitions, 1, 1, {
      typeId: ref.typeId!, projectId: ref.projectId ?? undefined, title: ref.id,
    }, { kind: p => p.endsWith(".md") ? "missing" : "folder" });
    expect(route).toMatchObject({ status: "resolved", folder: ref.folder });
  }
});
