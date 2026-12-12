# Tools and Floating Actions

Development build · **OWNER_UX_ACCEPTED** · 2026-12-12

The project owner accepted the Tools workspace and the floating menu with two arcs in corners. This decision covers the interface. Merge and release approvals are separate.

## Find and open a tool

1. Open **Overview → Tools**. The wheel and list share the same 16 entries. Typing in **Search tools** filters the list by name, label or description. Narrow panes show the list automatically.
2. Hover or move focus to read a preview. Click an entry or press **Enter** or **Space** to select it. Moving away from a different preview restores the selection.
3. Choose **Open tool** and review the explanation before continuing. In a narrow pane the button appears under the selected row. An unavailable tool explains why it cannot open. **Choose by name** also includes the existing editor commands.

Use the arrow keys to move around the wheel, **Home** or **End** to jump to the first or last item, and **Tab** to reach **Open tool** after selection. **Escape** closes keyboard help, clears a search, or clears the selection, in that order. Preview and selection alone make no provider request or note change.

![Ask your Vault selected on the wheel in Obsidian, using a synthetic vault](V02-tools-selected.png)

## Act on a note

The toolbar starts disabled. Run **Veynrel: Show/hide floating actions** from the Command palette. Open a Markdown note, select text if needed, then activate the grid button. It stays in place as the actions open around it. The menu uses a circle where space permits, a fan along edges, two arcs in corners, or a scrollable list in tight spaces.

| Action | What it uses |
| --- | --- |
| Improve style | One selection or the whole note in editing mode. Review the draft before applying it. |
| Create cards | One selection or the whole note in editing mode. Review the source and card generation options. |
| Add tag | The whole saved file. The tag workflow can refuse a write when the note is open in an editor. |
| Split note | The whole saved file, including text outside the selection. |
| Semantic search | The semantic index. The search opens without submitting selected text. If the index is unavailable, settings open instead. |
| More | Toolbar controls for resetting the position or hiding the toolbar. |

Use **Tab** or the arrow keys to inspect actions. The caption shows the name, scope and any reason an action is unavailable. **Escape** returns from More to its button or closes the menu. Clicking outside also closes it. Drag the grip to move the toolbar or focus the grip and use the arrow keys. Hold **Shift** for larger steps or press **Home** to reset its position.

If the source or range changes while choosing an action, reopen the menu on the intended note. Losing a selection does not authorize processing the whole note. Each tool retains its own [consent, write and recovery rules](../semantic-floating/contract.md#captured-editor-actions).

## Native examples and reproduction

These are captures from Obsidian Desktop 1.13.7 on Linux with synthetic notes. Narrow views are resized desktop windows. The development build retains the 2.5.0 manifest version. Its UI differs from the published release.

| View | English, dark | Russian, light | Narrow desktop |
| --- | --- | --- | --- |
| Tools | [Selected tool](V02-tools-selected.png) | [Vault portrait](V04-tools-light.png) | [Filtered list](V03-tools-search.png) |
| Floating Actions | [Saved file with text selected](hover-bottom-right-tag.png) | [Reading mode](ru-saved-file.png) | [List at 165% zoom](V08-list-light.png) |

The [isolated native runner](../../native-testing.md) uses a disposable profile. Build first, then run each scenario from the repository root. The editor scenarios use controlled local responses.

```sh
npm run build
python3 scripts/native/run.py semantic-floating radial . --timeout 240
python3 scripts/native/run.py semantic-floating panel . --timeout 240
python3 scripts/native/run.py semantic-floating edges . --timeout 240
```
