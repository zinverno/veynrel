# Installation and updates

For Veynrel 2.5.0. [Published downloads](https://github.com/zinverno/veynrel/releases/latest) · [2.3.1 guide](https://github.com/zinverno/veynrel/tree/2.3.1/docs/wiki)

## Stable installation

Open **Settings → Community plugins → Browse**, search **Veynrel**, install and enable. The plugin ID remains `ai-knowledge-hub`.

For manual installation download the installer ZIP or matching `main.js`, `manifest.json` and `styles.css` from the same [published release](https://github.com/zinverno/veynrel/releases/latest). Verify the download against `SHA256SUMS`. With Obsidian closed, copy those three files to `<vault>/<configDir>/plugins/ai-knowledge-hub/`; normally `configDir` is `.obsidian`.

## Upgrade an existing installation

1. Back up your vault and plugin data with Obsidian closed.
2. Replace only the three runtime files from one release.
3. Preserve `data.json`, semantic indexes, Recall state, decisions, `studio/` and other journals. Do not delete or replace the plugin directory.
4. Restart Obsidian, enable the plugin if necessary, and verify settings and existing local state before starting new work.

Veynrel 2.5.0 requires Obsidian 1.13.7 or later. Older compatible clients retain the 2.3.1 fallback (1.8.7). The 2.5.0 manifest permits mobile installation. Native verification used Linux desktop. Before a downgrade, archive any new edits and restore the complete pre-upgrade snapshot. [2.5.0 release notes](../releases/2.5.0.md)

[First tasks](Getting-started.md) · [Recovery](Safety-history-and-recovery.md)
