// Retained Stage 11 probes for this repository; no sibling checkout required.
// All mutations and their evidence stay in a disposable directory outside the repository.
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import process from "node:process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const scratch = await mkdtemp(join(tmpdir(), "vault-proposal-mutations-"));
const application = "proposals/application.test.ts";
const hashCheck = 'if (stableHash(current) !== proposal.baseContentHash || current !== proposal.baseContent) throw new ProposalConflict();';
const org = process.argv.includes("--organization");
const orgTest="organizationApply/organization.test.ts";
const organizationCases=[
  {id:"AP21",name:"write without a verified journal",file:"organizationApply/service.ts",from:"await this.journal.prepare(r);\n        await this.intact(r);",to:"/* no prepare */",test:orgTest,pattern:"storage failure at backup"},
  {id:"AP28",name:"accept oversized batch",file:"organizationApply/plan.ts",from:"plans.length <= 20",to:"plans.length <= 21",test:orgTest,pattern:"batch limits and overlapping"},
  {id:"AP16",name:"ignore unresolved incoming references",file:"organizationApply/plan.ts",from:"[cache.resolvedLinks, cache.unresolvedLinks]",to:"[cache.resolvedLinks]",test:orgTest,pattern:"link proof refuses"},
  {id:"AP37",name:"ignore the persisted rule signature",file:"organizationApply/preferences.ts",from:"=== p.signature",to:"!== ''",test:orgTest,pattern:"preferences require explicit storage"},
  {id:"AP10",name:"accept a conflicting property",file:"organizationApply/format.ts",from:'insist(props[key] === value, "property")',to:'void props[key]',test:orgTest,pattern:"blocks uncertain frontmatter without coercion: kind: another"},
];
const recall = process.argv.includes("--recall");
assert(!(org && recall), "Select one mutation suite");
const memoryTest = "recall/store/memory.test.ts";
const recallCases = [
  { id: "R23-01", name: "drop the comparison of goals before classification", file: "recall/pairs.ts",
    from: "if(!sameGoal && (match.shared.length<2 || match.score<0.44))", to: "if(false)",
    test: "recall/pairs.test.ts", pattern: "shared answer cannot replace" },
  { id: "R24-01", name: "ignore a different scope after retrieval", file: "recall/pairs.ts",
    from: "if(match.blocked || a.literalOnly || b.literalOnly)", to: "if(a.literalOnly || b.literalOnly)",
    test: "recall/pairs.test.ts", pattern: "compare both orders" },
  { id: "R23-02", name: "allow a pair ticket to be reused", file: "recallAuthoring.ts",
    from: "if (used) throw Error();", to: "",
    test: "recall/authoring.test.ts", pattern: "pair review requires one-shot" },
  { id: "R23-03", name: "retain a count at its expiry boundary", file: "recall/services/recallService.ts",
    from: "at < previous.until", to: "at <= previous.until",
    test: "recall/services/recallService.test.ts", pattern: "expires cached counts" },
  { id: "R23-04", name: "reuse an unfrozen schedule", file: "recall/store/codec.ts",
    from: "Object.freeze(card.schedule);", to: "",
    test: "recall/store/codec.test.ts", pattern: "reuses only immutable cards" },
  { id: "R17-03", name: "accept ambiguous quote", file: "recall/authoring.ts",
    from: "if (start !== source.lastIndexOf(quote)) throw invalid();", to: "",
    test: "recall/intelligence.test.ts", pattern: "accepts only exact evidence" },
  { id: "R18-04", name: "skip backup readback", file: "recall/store/obsidianRecallStorage.ts",
    from: "await this.adapter.read(backup) !== contents", to: "false",
    test: "recall/store/obsidianRecallStorage.test.ts", pattern: "uses only manifest/config-derived" },
  { id: "R18-06", name: "keep an undone grade in counts", file: "recall/store/memory.ts",
    from: " && events[i+1]?.reverses !== e.id", to: "",
    test: memoryTest, pattern: "commit and inverse stay paired" },
  { id: "R18-09", name: "accept a stale policy preview", file: "recall/store/recallStore.ts",
    from: "revision !== this.revision", to: "false", test: memoryTest, pattern: "policy, suspension" },
  { id: "R18-16", name: "grade a suspended card", file: "recall/store/recallStore.ts",
    from: "memory.suspended.includes(id)", to: "false", test: memoryTest, pattern: "policy, suspension" },
  { id: "R19-09", name: "count an ungraded explanation as a wrong answer", file: "recall/domain/exam.ts",
    from: "Number(match !== undefined)", to: "1",
    test: "recall/domain/exercise.test.ts", pattern: "exam excludes ungraded explanations" },
];
const cases = recall ? recallCases : org ? organizationCases : [
  { id: "B", name: "approval skips base hash precondition", file: "proposals/application.ts", from: hashCheck,
    to: '// mutation: base precondition skipped', test: application, pattern: "stale expected hash conflicts" },
  { id: "D", name: "Vault write precedes successful claim", file: "proposals/application.ts",
    from: 'const claim = await this.api.claimProposal(this.vaultId, reviewed.proposalId);',
    to: 'await this.vault.update(reviewed.path, () => reviewed.proposedContent!); const claim = await this.api.claimProposal(this.vaultId, reviewed.proposalId);', test: application, pattern: "claim failure or Companion outage" },
  { id: "E", name: "approval performs two Vault mutations", file: "proposals/application.ts",
    from: 'await this.vault.update(proposal.path, (current) => { check(current); return proposal.proposedContent!; });',
    to: 'await this.vault.update(proposal.path, (current) => { check(current); return proposal.proposedContent!; }); await this.vault.update(proposal.path, () => proposal.proposedContent!);', test: application, pattern: "double click Approve" },
  { id: "F", name: "changed Vault content is applied after claim", file: "proposals/application.ts",
    from: '(current) => { check(current); return proposal.proposedContent!; }', to: '(_current) => proposal.proposedContent!', test: application, pattern: "content changed after claim" },
  { id: "H", name: "Reject modifies Vault", file: "proposals/application.ts",
    from: 'reject(id: string): Promise<ProposalSummary> { return this.api.rejectProposal(this.vaultId, id); }',
    to: 'async reject(id: string): Promise<ProposalSummary> { await this.vault.update("A.md", () => "incorrect reject write"); return this.api.rejectProposal(this.vaultId, id); }', test: application, pattern: "Reject modifies only proposal state" },
  { id: "CLOSE", name: "Close approves a reviewed update", file: "proposals/reviewModal.ts",
    from: 'this.button(navigation, "Close", () => this.close(), "ai-proposal-quiet");',
    to: 'this.button(navigation, "Close", () => { void act(true); this.close(); }, "ai-proposal-quiet");',
    test: "proposals/reviewModal.test.ts", pattern: "INBOX-001" },
];
function run(item, mutated = false) {
  const cwd = scratch;
  const args = [join(cwd, "node_modules/vitest/vitest.mjs"), "run", item.test, "-t", item.pattern];
  if (item.id === "CLOSE" && mutated) args.push("--reporter=json");
  return spawnSync(process.execPath, args, { cwd, encoding: "utf8", timeout: 30000 });
}
function passes(result) { assert.equal(result.status, 0, result.stdout + result.stderr); assert.match(result.stdout, /[1-9][0-9]* passed/); }
try {
  const paths=org || recall ?spawnSync("git",["ls-files","*.ts","package.json","tsconfig.json","manifest.json"],{cwd:root,encoding:"utf8"}).stdout.trim().split("\n"):["package.json","tsconfig.json","proposals","chunking","companionSync","utils"];
  if (!recall && !org) {
    const required = ["B", "D", "E", "F", "H", "CLOSE"];
    for (const id of required) {
      assert.equal(cases.filter((item) => item.id === id).length, 1, `Missing or duplicate proposal mutation ${id}`);
    }
    assert.equal(cases.length, required.length, "Unexpected proposal mutation");
  }
  for (const path of paths) {
    await cp(join(root, path), join(scratch, path), { recursive: true });
  }
  await symlink(join(root, "node_modules"), join(scratch, "node_modules"), "dir");
  for (const item of cases) {
    const path = join(scratch, item.file); const original = await readFile(path, "utf8");
    assert.equal(original.split(item.from).length, 2, `Ambiguous mutation ${item.id}`);
    passes(run(item));
    try {
      await writeFile(path, original.replace(item.from, item.to)); const result = run(item, true);
      assert.notEqual(result.status, 0, `SURVIVED ${item.id}`);
      if (item.id === "CLOSE") {
        assert.equal(result.error, undefined);
        assert.equal(result.signal, null);
        assert.equal(result.status, 1, "CLOSE must fail its assertion");
        const report = JSON.parse(result.stdout);
        const failures = report.testResults.flatMap((suite) => suite.assertionResults.filter((test) => test.status === "failed"));
        assert.equal(report.numFailedTests, 1);
        assert.equal(report.numPassedTests, 0);
        assert.match(failures[0].title, /^INBOX-001 /);
        assert.match(failures[0].failureMessages[0], /^AssertionError: INBOX-001 premature approval on Close:/);
      }
      assert.match(result.stdout + result.stderr, /AssertionError/, `Non-assertion failure ${item.id}: ${result.stdout}${result.stderr}`);
      process.stdout.write(`${item.id}: KILLED — ${item.name}\n`);
    } finally { await writeFile(path, original); }
    passes(run(item));
  }
  process.stdout.write(`${cases.length}/${cases.length} ${recall?"Recall":org?"organization":"Stage 11"} mutations killed; every restored test passed.\n`);
} finally { await rm(scratch, { recursive: true, force: true }); }
