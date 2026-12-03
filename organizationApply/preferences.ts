import type { App } from "obsidian";
import type { OrganizationRegistry } from "../consolidation/organizationRegistry";
import type { RouteRule } from "../consolidation/routing";
import { checksum } from "../consolidation/operationJournal";
import { insist } from "./format";
export interface Preference {
  type: string;
  project: string | null;
  rule: string;
  signature: string;
  enabled: boolean;
  created: number;
  updated: number;
}
export class ApplyPreferences {
  private path: string;
  private busy = false;
  constructor(
    private app: App,
    id: string,
    private registry: () => OrganizationRegistry,
    private scope: Promise<string>,
  ) {
    this.path =
      app.vault.configDir + "/plugins/" + id + "/organization-preferences.json";
  }
  async list(): Promise<Preference[]> {
    const a = this.app.vault.adapter,
      s = await a.stat(this.path);
    if (!s) return [];
    insist(s.type === "file" && s.size <= 128 * 1024, "storage");
    const doc = JSON.parse(await a.read(this.path)) as {
      version: number;
      rows: Preference[];
      hash: string;
    };
    insist(
      doc.version === 1 &&
        Array.isArray(doc.rows) &&
        doc.rows.length <= 256 &&
        (await checksum(JSON.stringify(doc.rows))) === doc.hash,
      "storage",
    );
    for (const p of doc.rows)
      insist(
        p &&
          typeof p.type === "string" &&
          (p.project === null || typeof p.project === "string") &&
          typeof p.rule === "string" &&
          typeof p.enabled === "boolean" &&
          typeof p.signature === "string" &&
          Number.isSafeInteger(p.created) &&
          Number.isSafeInteger(p.updated),
        "storage",
      );
    return doc.rows;
  }
  eligible(type: string, project: string | null): RouteRule[] {
    const rules =
      this.registry().definitions?.routing?.rules.filter(
        (r) => r.enabled && r.match.typeId === type,
      ) ?? [];
    const exact = rules.filter(
      (r) => r.match.projectId && r.match.projectId === project,
    );
    return exact.length ? exact : rules.filter((r) => !r.match.projectId);
  }
  async active(p: Preference) {
    const rule = this.eligible(p.type, p.project).find((r) => r.id === p.rule);
    return (
      !!rule &&
      p.enabled &&
      (await checksum(
        JSON.stringify([
          await this.scope,
          this.registry().sourceRevision?.split("/")[0],
          this.registry().path,
          rule,
        ]),
      )) === p.signature
    );
  }
  async change(
    type: string,
    project: string | null,
    rule: string | null,
    enabled = true,
  ) {
    insist(!this.busy, "busy");
    this.busy = true;
    try {
      const current = await this.list(),
        old = current.find((p) => p.type === type && p.project === project);
      const rows = current.filter((p) => p !== old);
      if (rule) {
        const r = this.eligible(type, project).find((item) => item.id === rule);
        insist(
          r && (await this.registry().verifyRevision(this.registry().revision)),
          "rule",
        );
        rows.push({
          type,
          project,
          rule,
          signature: await checksum(
            JSON.stringify([
              await this.scope,
              this.registry().sourceRevision?.split("/")[0],
              this.registry().path,
              r,
            ]),
          ),
          enabled,
          created: old?.created ?? Date.now(),
          updated: Date.now(),
        });
      }
      insist(rows.length <= 256, "capacity");
      const data = JSON.stringify({
        version: 1,
        rows,
        hash: await checksum(JSON.stringify(rows)),
      });
      insist(
        JSON.stringify(await this.list()) === JSON.stringify(current),
        "stale",
      );
      await this.app.vault.adapter.write(this.path, data);
      insist(
        (await this.app.vault.adapter.read(this.path)) === data,
        "storage",
      );
    } finally {
      this.busy = false;
    }
  }
}
