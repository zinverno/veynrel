# Safety, history and recovery

> **2.5.0 candidate branch.** Check the [published releases](https://github.com/zinverno/veynrel/releases/latest) for the stable download. The [2.3.1 guide](https://github.com/zinverno/veynrel/tree/2.3.1/docs/wiki) covers the earlier interface.

## Choose the correct contract

| Operation | Recovery boundary |
| --- | --- |
| 2.3.1 Studio explicit source Apply | Journaled, exact guarded source change; separate guarded Undo |
| 2.3.1 Studio separate Markdown result | New file; no automatic delete/Undo |
| Studio diagram (public 2.3.1 only) | New file; no automatic delete/Undo; development preserves it and the archived journal |
| 2.4.0 floating Style | Preview, separate Apply, native editor Undo/Redo in the originating note |
| Inbox organization | Exact route and file diff, separate confirmation, local history and an inverse preview before Undo |
| Supported consolidation | Operation-specific Apply/Undo and dependencies |
| Batch, MOC, generative atomization | Separate contracts; no universal rollback |

In 2.3.1, Studio preparation and generation do not write notes. Review is immutable. Changes to source identity/content, destination collisions, unsaved or unsupported editors, or damaged journals can block writes. Supported original YAML is retained literally for source changes. A separate Markdown result does not copy the source's properties.

![Native review of a source-preserving result](../../assets/showcase/2.3.0/studio-review.png)

Synthetic workflow, not an assurance that a model preserved every fact.

## Organize an incoming note

Open Vault rules and choose the Inbox folder, material types and destination rules. Open Inbox, select a saved material and use **Choose manually**, or inspect and approve the classification request. Review the type, project, title and proposed folder. Resolve conflicting rules explicitly. For ambiguous material, pick a supported option, edit it yourself, or defer the item.

Select **Prepare changes**, inspect the diff and affected paths, then confirm. Formatting is optional. Undo in operation history rechecks the current files, links and stored inverse before allowing a change. If a link is ambiguous, a destination exists, or the source changed after review, inspect the material and prepare a fresh preview.

## History and interruption

In 2.3.1, open **Studio → History** to inspect Markdown runs and applicable recovery. In 2.4.0 Studio stays hidden. The plugin preserves legacy `studio/diagrams/` records; retain/copy them from the filesystem when needed. An interrupted generation never automatically resumes. An unconfirmed write must not be replayed: first inspect the actual file and preserve the journal. Later edits can block Undo. Restore from your own verified backup when automatic recovery is unavailable; do not delete journal evidence to unlock a button.

Studio data lives under `<Vault.configDir>/plugins/ai-knowledge-hub/studio/`, including recipes, retained recipe backups, run receipts, operations and creation history. Operation records can contain full before/after text in plaintext. There is no automatic retention cleanup or encryption. Preserve settings, indexes and journals during updates. Other plugins/OS processes can introduce races beyond the tested in-process guards.

For corrupted or uncertain data, stop writes and follow [Troubleshooting](Troubleshooting.md). Detailed storage contracts: [Studio safety reference](../studio-safety-and-recovery.md), [creation recovery](../studio-source-preservation-v1/create-recovery.md).
