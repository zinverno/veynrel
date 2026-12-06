# Providers and privacy

> **2.5.0 candidate branch.** Check the [published releases](https://github.com/zinverno/veynrel/releases/latest) for the stable download. The [2.3.1 guide](https://github.com/zinverno/veynrel/tree/2.3.1/docs/wiki) covers the earlier interface.

## RouterAI

Select RouterAI in the language-model settings and use your own ordinary API key. Model discovery reads the public catalog without credentials. Search results require text input and the selected output capability. You can also paste an exact model ID. Connection testing sends a small billable chat message. Separate embedding settings accept a different RouterAI key and filter the catalog to embedding outputs. The embedding test sends a probe. If automatic RouterAI indexing fails, synchronization pauses until you confirm another index update. The base URL is fixed at `https://routerai.ru/api/v1`. Stored keys are local plaintext. [Official guide](https://routerai.ru/docs/guides) · [Model catalog](https://routerai.ru/models)

In Inbox, inspect the disclosed source, catalog, instructions and any selected excerpts before sending. The result can suggest a type and project. Only confirmed vault rules determine the destination. If a response abstains, fails validation or does not justify the suggestion, choose the fields manually, inspect the diff and confirm. A timeout can leave the billed outcome unknown. A new classification request requires fresh consent. Apply, history and Undo work locally.

| Feature | What leaves the device |
| --- | --- |
| Local Health, topology, Recall, existing-index views | No LLM request for these operations |
| Semantic index and text search | Note chunks or query to the selected embedding endpoint; Ollama may be local |
| Style, Recall generation, pair analysis and other generative tools | Disclosed selected inputs and instructions to the configured model endpoint |
| 2.3.1 only: diagram capability discovery | Model/endpoint metadata request to public OpenRouter; no note body or authorization in discovery |
| 2.3.1 only: diagram generation | Selected source and structured request after consent |
| 2.3.1 only: online Community | Public catalog and recipe GETs; no note bodies or provider keys |
| Optional Companion | Configured mirror to the selected server, under its own opt-in contract |

Local Health and Recall need no API key. An installed recipe is data, not a model execution. The first semantic index build is explicit, but configured incremental indexing can subsequently run on changes. Review your settings before using a sensitive vault.

Remote endpoints have their own logging, retention and charges. Local cancellation does not guarantee that a dispatched request was cancelled or unbilled. Model output is untrusted and can omit facts or invent details. Lexical checks and schema validation do not establish factual accuracy.

Settings and operation journals are local plaintext, not encrypted storage. Journals can hold before/after note text and may be copied by vault Sync/backup tools. Never include keys, entire private vaults, private model responses or raw account metadata in issue reports.

[Studio](Studio-recipes.md) · [Recovery](Safety-history-and-recovery.md) · [Security policy](../../SECURITY.md)

### R11 transport and recovery

RouterAI chat, streaming and embeddings use the official endpoint and an upload that the browser cannot replay. Unsupported upload engines stop before dispatch. Catalog discovery is a separate, explicit action. Desktop connections to the other configured models, Decisions, rerank and Companion use direct buffered HTTP or HTTPS with redirects disabled. HTTPS verifies the certificate. Desktop HTTP/1 services such as local Ollama remain supported. Corporate proxies and physical mobile deployments require separate verification. The mobile protected upload path requires compatible web streaming, HTTP/2 or higher, and CORS.

If a provider fails during a vault embedding update, confirm an update before resuming the pending work. A lost response can still incur a charge. Consult the attempt state and your provider account before sending a new request. [R11 transport evidence](../../delivery/verification/provider-errors)

Veynrel also checks the actual Markdown for service records, instruction notes and unreadable frontmatter before sending note content. With a cold Obsidian metadata cache, a selected note can still show the confirmation dialog. Inspection of its local bytes determines whether a request can proceed. [Native source-boundary checks](../../delivery/verification/ingress)
