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

## R10 independent acceptance

The preregistered panel uses 24 new materials. Results from local HTTPS stubs measure transport, consent, routing and recovery. Live technical and semantic scores remain pending separate owner authorization. The historical 14 and synthetic controls do not contribute to either R10 threshold. [Panel and scoring rubric](../tests/fixtures/r10/README.md)
