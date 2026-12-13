# Providers and privacy

For Veynrel 2.5.0. [Published downloads](https://github.com/zinverno/veynrel/releases/latest) · [2.3.1 guide](https://github.com/zinverno/veynrel/tree/2.3.1/docs/wiki)

## RouterAI

Open **Settings → Veynrel**. Each feature has its own provider and key. Use a RouterAI API key in the fields for the features you enable.

1. In **Language model**, choose **RouterAI**, enter the key and paste a model ID or use **Search model catalog**. The initial text-model preset is `openai/gpt-4o-mini`. For Inbox classification, use the measured recommendation `deepseek/deepseek-v4-pro-0813`. **Test connection** sends a short chat request.
2. In **Semantic search**, choose **RouterAI** as the embedding provider, enter the embedding key and select an embedding model. `openai/text-embedding-3-small` is one configuration example. The embedding test sends a probe. Explicitly build the first index. When the embedding provider or model changes, rebuild the index for the new configuration.
3. In the advanced **Semantic search** settings, switch **Rerank provider** to **RouterAI**, enter the rerank key and enable **Search refinement / Rerank**. Changing the provider switches refinement off until you enable it. RouterAI uses `cohere/rerank-5-fast`. Click **Refine** on a search result to send the query and up to ten eligible excerpts. On failure, the original order remains available. OpenRouter is still selectable with its own settings.

Veynrel uses the fixed base URL `https://routerai.ru/api/v1` for RouterAI. The three endpoints are `/chat/completions`, `/embeddings` and `/rerank`. Catalog discovery fetches public model metadata without credentials or note contents. Requests for chat, embeddings and rerank can incur charges, including an in-flight request whose response was lost or canceled. Provider selections and keys persist in local plugin settings. Keys are stored in plaintext in `data.json`; exclude this file from shared ZIPs, bug reports and repository commits. [RouterAI guide](https://routerai.ru/docs/guides) · [Catalog](https://routerai.ru/models) · [RouterAI rerank](https://routerai.ru/pages/reranking)

**По-русски.** Откройте **Настройки → Veynrel**. Для языковой модели выберите RouterAI, введите ключ и ID модели. Для эмбеддингов выберите RouterAI отдельно в разделе семантического поиска, задайте ключ и модель и запустите построение индекса. Для уточнения выберите RouterAI в расширенных настройках семантического поиска, заполните отдельный ключ, включите уточнение и нажмите соответствующую кнопку в результатах. Настройки уже подключённых провайдеров сохраняются. Проверки соединений могут расходовать средства. Храните `data.json` вместе с закрытой резервной копией хранилища.

In Inbox, inspect the disclosed source, catalog, instructions and any selected excerpts before sending. The result can suggest a type and project. Only confirmed vault rules determine the destination. If a response abstains, fails validation or does not justify the suggestion, choose the fields manually, inspect the diff and confirm. A timeout can leave the billed outcome unknown. A new classification request requires fresh consent. Apply, history and Undo work locally.

| Feature | What leaves the device |
| --- | --- |
| Local Health, topology, Recall study and local rules, existing-index views | No LLM request for these operations |
| Optional temporary Recall card search | Confirm the complete filtered set of 2–256 question and answer strings. Batches of up to 32 go to the previewed, keyless OpenAI-compatible endpoint at 127.0.0.1. No paths, schedules or IDs are included. Only use a trusted offline service. Cancellation stops remaining batches. |
| Local Recall pair advice | One explicit send of the previewed instruction and pair to a keyless Ollama profile on 127.0.0.1. Verify the service will not relay data. |
| Cloud Recall pair advice on the R25.1 review candidate | Separate preview and consent for one paid request to RouterAI, DeepSeek V4 Pro 0813 via Baidu in China. Sends the instruction and displayed card content, including questions, accepted answers, exercise type, languages and direction where applicable. Excludes paths, card IDs, settings and schedules. Inspect the text for private content. A positive key allowance, balance and live route prices are checked. The local IndexedDB journal retains a request hash, consent, route, billing ID, cost and outcome. It blocks unresolved sends across restarts of this profile. A manual receipt lookup sends only the ID and credential to RouterAI. Clearing or switching profiles loses this protection. No implicit retries. |
| Semantic index and text search | Note chunks or query to the selected embedding endpoint; Ollama may be local |
| Optional local Discover refinement | With external reranking off and a keyless OpenAI-compatible `bge-m3` model at `http://127.0.0.1:port/v1`, choose **Preview passages** to inspect the endpoint, model, query and up to 96 passages from the first ten notes. **Send locally** transmits up to eight strings per request. Trust the server only if you know how it handles logs and forwarding. This changes the displayed order and leaves the index intact. |
| RouterAI search refinement | Search query and up to ten eligible excerpts after you click Refine |
| Style, Recall generation, pair analysis and other generative tools | Disclosed selected inputs and instructions to the configured model endpoint |
| 2.3.1 only: diagram capability discovery | Model/endpoint metadata request to public OpenRouter; no note body or authorization in discovery |
| 2.3.1 only: diagram generation | Selected source and structured request after consent |
| 2.3.1 only: online Community | Public catalog and recipe GETs; no note bodies or provider keys |
| Optional Companion | Configured mirror to the selected server, under its own opt-in contract |

Local Health and Recall need no API key. An installed recipe is data, not a model execution. The first semantic index build is explicit, but configured incremental indexing can subsequently run on changes. Review your settings before using a sensitive vault.

Remote endpoints have their own logging, retention and charges. Local cancellation does not guarantee that a dispatched request was cancelled or unbilled. Model output is untrusted and can omit facts or invent details. Lexical checks and schema validation do not establish factual accuracy.

Settings and operation journals are local plaintext, not encrypted storage. Journals can hold before/after note text and may be copied by vault Sync/backup tools. Never include keys, entire private vaults, private model responses or raw account metadata in issue reports.

[Studio](Studio-recipes.md) · [Recovery](Safety-history-and-recovery.md) · [Security policy](../../SECURITY.md)

### Transport and recovery

RouterAI chat, embeddings and rerank use the official endpoint and an upload that the browser cannot replay. Unsupported upload engines stop before dispatch. Catalog discovery is a separate, explicit action. Desktop connections to the other configured models, Decisions, OpenRouter rerank and Companion use direct buffered HTTP or HTTPS with redirects disabled. HTTPS verifies the certificate. Desktop HTTP/1 services such as local Ollama remain supported. Corporate proxies and physical mobile deployments require separate verification. The mobile protected upload path requires compatible web streaming, HTTP/2 or higher, and CORS.

If a provider fails during a vault embedding update, confirm an update before resuming the pending work. A lost response can still incur a charge. Consult the attempt state and your provider account before sending a new request. [R11 transport evidence](../../delivery/verification/provider-errors)

Veynrel also checks the actual Markdown for service records, instruction notes and unreadable frontmatter before sending note content. With a cold Obsidian metadata cache, a selected note can still show the confirmation dialog. Inspection of its local bytes determines whether a request can proceed. [Native source-boundary checks](../../delivery/verification/ingress)
