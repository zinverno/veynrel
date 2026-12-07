# Veynrel 2.5.0 · draft release notes

- **Classification through RouterAI.** The DeepSeek V4 Pro 0813 profile uses strict structured output and improved correct routing coverage. Veynrel checks quotations against the source and computes the destination from vault rules. Sending, previewing, applying and undoing changes still require explicit user actions.
- **Manual semantic search refinement.** Choose RouterAI with Cohere Rerank 5 Fast in advanced semantic search settings, enter a separate key and enable refinement. Clicking Refine sends the query and up to ten eligible fragments. If refinement fails, the original order is shown. Existing OpenRouter settings remain available.
- **Upgrade and data integrity.** Native Obsidian checks covered upgrading from 2.4.0, restart recovery, MOC, Recall and preserved schedules.

**Review status.** The independent classification panel met its thresholds. The historical technical threshold and original OpenRouter criterion remain open. The review ZIP retains manifest version 2.4.0. [Release gate](RELEASE_READINESS.md)
