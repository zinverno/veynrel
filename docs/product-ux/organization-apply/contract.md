# Apply organization decisions

The selected Inbox record supplies a freshly checked handoff. The standalone classifier supplies the result of MaterialSession.finish and the current source text. Both use OrganizationRegistry to calculate the destination. Apply has no model or network port. The native preview uses the existing paginated plan diff. OperationHistoryModal presents evidence alongside earlier R05 families.

| Failure | Boundary |
|---|---|
| Source, authority, selected excerpt or settings change | Rebuild the manifest before consuming the preview and again before dispatch. |
| Incomplete link evidence or name collision | Refuse the operation. Never invoke the file manager's automatic link rewriting. |
| Unavailable private storage | Verify the manifest and backup through the adapter before writing Markdown. |
| Crash between independent file operations | Compare live bytes with before and after. Never retry a write during recovery. |
| Later edit or open editor | Refuse Undo. Present the inverse route and diff before new consent. |
| Overlapping selections | Reject the package or ask for a new selection. R05 owns the execution lock. |

The authority is the connected Markdown document. A same-path format may treat exactly its verified existing source as the destination. All other occupied paths stay occupied. The journal binds the material kind, selection range, saved identity, current rule revision, content digests, destination and ordered steps. The live classifier retains ownership of transient editor consent. A batch that loses a member shows its unavailable row again on review.

Formatting accepts a flat frontmatter mapping with scalar properties and an inline string list for tags. It preserves untouched lines, line endings and the body. The template supports literal text, `{{title}}` and a single optional `{{content}}`. Uncertain syntax, conflicting properties, duplicate headings and executable templates require manual handling. Sources and templates are bounded to 256 KiB and rendered output to 512 KiB. Up to 128 retained operation records and 256 preference entries are supported. Reaching a bound stops the operation.

The move uses Vault.rename, which leaves Markdown in dependent notes alone. Each explicit preparation checks available Markdown metadata, both link indexes, open leaves, aliases, collisions and outgoing expressions. A supported wiki target must name the same exact vault-relative file in both locations. Uncertain short or relative links, ambiguous coverage, Canvas/Base, referenced basenames and target aliases prevent a write. No vault-wide note-body scan runs in the background.

Each inverse requires the currently observed after-state and new consent. Undo of a created note explicitly moves its exact bytes to a reviewed, unoccupied local trash path. A user preference for permanent deletion cannot turn this action into a permanent delete. The Obsidian adapter provides no physical power-loss transaction or cross-process filesystem lock.

When an item already occupies the proposed route, Inbox retains the matched rule’s template fingerprint even though the ordinary R09.2 result reports a collision. If an older proposal lacks this proof, the user can recalculate it locally. A rule chosen explicitly to settle a classifier conflict remains bound to that choice during the in-place check.
