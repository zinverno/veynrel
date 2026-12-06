# Material classification in Veynrel

## R09 research closure

R09.5 established local fixtures and a native safety panel. R09.5.1 stopped its initial network pilot at the billing reconciliation gate. R09.5.2 reconciled the initial check and retained a request with an unknown outcome. R09.5.3 investigated the timeout and compared quotation handling offline. R09.5.4 finished the remaining pilot observations. The original, unchanged R09.4 source is commit `e575d6e3a7f606895a600eb56b4d49850a496a5b`, tree `c180510865f4e9642062fb90c8b57aa379cef469`. Five separately checksummed research archives remain with the owner. Their receipts and configurations are private.

The pilot observed 81 tool/material/track slots. It collected 58 complete chat responses across participants. Veynrel contributed 14 responses from 15 slots, covering 11 distinct source texts. The common track reused some rich-track materials. The counts below refer to responses.

| Historical Veynrel outcome | Original validator | R10 offline replay |
| --- | ---: | ---: |
| Technically accepted | 8/14 | 14/14 |
| Accepted with a classified primary | 0 | 4 |
| Accepted with ambiguous options | 0 | 2 |
| Accepted abstentions | 8 | 8 |
| Full semantic match among accepted, original track rubric | 2/8 | 5/14 |

All eight originally accepted responses explicitly abstained. Six responses with options contained nine incorrect ranges. All nine quotations occurred exactly once. Native sessions rejected these responses before routing. The pilot required a primary to resolve a route and explicit confirmation to apply. It recorded zero Apply attempts. A failure rate for attempted writes cannot be computed.

On the same bytes C1 changes only the nine offsets. Offline routing gives the reference folder for three of four classified primaries. One exact quotation described two equally important purposes and did not justify the proposed type. The original semantic result across the corpus remains 5/14. For a private replay, run `node scripts/replay-r09-classification.mjs <verified-r09-6-1-directory>` from this checkout after installing the locked development dependencies.

## Limits and open questions

The small pilot covered differing capabilities across tools. Some responses and billing outcomes were missing. The panel did not measure a human user's time. A crash witness demonstrated a specific interrupted state, with limited crash-point coverage. Link safety depends on supported syntax and checked physical targets. A collision, uncertain link or stale source can require manual resolution. There is no general ranking of products from these observations.

C2 was studied only as a local projection. Whether a different prompt, model or output contract improves classification is open. The 120/36 comparison was not run.

## R10 independent acceptance · 6 December 2026

The run used RouterAI Chat Completions, `openai/gpt-4o-mini`, the default English v1 instruction, temperature 0 and a limit of 2,048 output tokens. The panel contains 16 clear assignments, four mixed materials and four insufficient fragments in Russian and English. One author prepared the sources and references before dispatch. The 24 native consent bodies matched the frozen requests byte for byte. The model received one source and the public catalog per request, with no related notes or answer key. [Panel, reference labels and scoring rubric](../tests/fixtures/r10/README.md)

| Measure | Observed | Required |
| --- | ---: | ---: |
| Technically eligible on the frozen panel | 11/24 | 22/24 |
| Fully correct on clear materials | 4/16 | 13/16 |
| Technically eligible among complete responses | 11/11 | Descriptive |
| Fully correct among clear materials with a response | 4/7 | Descriptive |
| Both purposes recognized on mixed materials | 3/4 (3 received) | Descriptive |
| Abstained on insufficient material | 1/4 (1 received) | Descriptive |

**Release acceptance remains open.** The first eleven requests produced complete, reconciled responses. The request for M12 timed out without a response or a generation ID. Dispatch stopped immediately. M13–M24 were never sent. The missing outcomes earn zero credit in the frozen denominators. They provide no information about how the model would have classified those materials.

| Materials | Recorded outcome |
| --- | --- |
| M02, M06, M07, M09 | Correct primary, project, folder, supported evidence and faithful title and reason. |
| M03, M08 | Added a second purpose to a clear idea or a personal reflection. Both stayed in manual review. |
| M04 | Abstained on a clear first-person journal entry. |
| M01, M05, M10 | Returned both expected purposes, with no committed route. |
| M11 | Abstained on an insufficient fragment. |
| M12 | Unknown transport outcome. |
| M13–M24 | Unsent after the stop. |

The desktop run used Obsidian 1.13.7 and candidate source `74e75c3029b9ec95bd7aeb926701b03f2e309128`. A private acceptance relay compared the native request with the authorized bytes before forwarding it once. The first native test session timed out while waiting for the result. A new desktop session read the already received M01 answer locally and continued with M02. No material was submitted to the provider twice. An independent offline replay of the received message texts checks technical eligibility and destination folders. [Public observations](../tests/fixtures/r10/gpt-4o-mini-observations.json)

For M02, M06, M07 and M09, the desktop test reopened the original Inbox records after restart and reviewed the source and destination. Each confirmed Apply moved exactly the intended file. History and a separately confirmed Undo restored the original vault contents. No further model requests were made. Correcting quotation offsets proves that the quote occurs at the stated position. The semantic score also required the right purpose, project, destination and a source-supported title and explanation. This partial, single-author panel does not establish a population accuracy estimate or a product ranking.

If another model is evaluated, `openai/gpt-4.1-mini` is a candidate for the instruction-following errors observed on M03 and M08. The catalog lists text output and Chat Completions. Its accuracy on this task is unmeasured, and a model change would require its own evaluation. [RouterAI model card](https://routerai.ru/models/openai/gpt-4.1-mini)
