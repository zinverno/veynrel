# Vault portrait verification

The desktop runs used generated Markdown in disposable Obsidian 1.13.7 profiles on Linux with Electron 43.6.0. The manual control files come from the supplied archive. The installation under test reports plugin version 2.4.0. See the [method, limits and reference inventory](contract.md), [native run receipts](evidence/native-results.json) and [continuous desktop recording](evidence/native/portrait-journey.mp4).

## Acceptance matrix

| ID | Result and evidence |
| --- | --- |
| P01 | The existing catalog adds one segment. Native keyboard focus and Enter open the explanation. The name chooser selects the same tool. Opening it performs zero Markdown reads. [Ring](evidence/native/ring-portrait.png) and [explanation](evidence/native/ring-explanation.png). |
| P02 | The registered palette command opens the idle portrait. The outer Back returns to Tools. Context Back restores the selected metric, page, focus and scroll. See the full and lifecycle receipts. |
| P03 | A fresh profile with no saved plugin configuration opens the first-use surface and analyzes locally. An upgrade from the pinned public 2.4.0 assets preserves the synthetic settings byte for byte. [First use](evidence/native/first-use.png) and [fresh install](evidence/native/fresh-summary.png). |
| P04 | All eight manual count/document-count pairs match. Three analyzed notes contain 11, 4 and 3 words, totalling 18 and eight unique forms. One template is excluded. «индекс» occurs six times across two notes. [Native result](evidence/native/known-corpus.png) and [contract tests](../../../tests/portrait.test.ts). |
| P05 | Extraction tests exercise YAML, code, URLs, embeds, aliases, comments, nested lists, repeated Flashcards and marked Vocabulary. Quotes add precisely two control words. Native fixtures cover configured template folders, service markers and missing metadata. Unsupported structures have a file-level reason. |
| P06 | Tests slice the original UTF-16 text for NFC/NFD matches, distinguish ё/е, and exercise emoji, combining marks, apostrophes, hyphens, BOM, CR and CRLF. Native source navigation checks the editor range. Synthetic Markdown hashes match before and after. |
| P07 | Overlapping two- and three-word phrases preserve punctuation, markup, exclusion and file boundaries. «sql запрос» occurs twice across two notes. [Phrases](evidence/native/phrases.png) and [source context](evidence/native/phrase-context.png). |
| P08 | Writing system changes the counted tokens. Displaying or hiding stopwords uses the existing totals. Mixed, Latin, Cyrillic and other scripts have separate treatment. See extraction tests and [filters](evidence/native/filters.png). |
| P09 | Folder descendants and exact tags intersect. The native journey exercises a selected folder and an empty selection. Missing metadata contributes to unknown coverage. [Empty scope](evidence/native/empty.png). |
| P10 | Font size increases with the chosen measure. Stable tie ordering, all-result pagination, visible counts, native focus and the long single-word layout have targeted checks. [Occurrence ranking](evidence/native/summary-dark.png), [document ranking](evidence/native/summary-document-count.png) and [long token at 390 px](evidence/native/long-singleton-390.png). |
| P11 | Cloud and list use one context route. Native CDP input opens the saved file, verifies the exact editor selection and returns via its original workspace tab. Context Back restores the original list state. [Context](evidence/native/word-context.png) and [selected source](evidence/native/verified-source.png). |
| P12 | Checks cover identity changes, old digests, rename and deletion. Editing a displayed source removes the verified opening action. [Changed source](evidence/native/stale-context.png). |
| P13 | Explicit tag paths and existing semantic family members have separate groups. The 154-note semantic fixture exercises real family computation over a synthetic pre-existing index and projects members into analyzed paths. Opening R07 makes zero provider requests. [Without index](evidence/native/topics-no-index.png) and [with families](evidence/native/topics-ready.png). |
| P14 | Each path contributes to its immediate folder. TTR on the control corpus is 8/18. The empty denominator is displayed as unavailable. [Statistics](evidence/native/statistics.png). |
| P15 | The full and edge journeys exercise idle, progress, empty, read error, incomplete results, stale and cancelled work. Changed scope clears the displayed results. [Coverage](evidence/native/coverage.png), [partial](evidence/native/partial.png), [error](evidence/native/read-error.png) and [cancel](evidence/native/cancelled.png). |
| P16 | A warm run reads zero Markdown files. A changed file and a renamed file each cause one read. Deletion causes zero. Unit tests compare the new counts to a clean scan, including near-cap admission. |
| P17 | Delayed A → B → A, cancel, independent split and popout, closure and plugin disable are exercised. The worker cannot publish into the later selection. [Split](evidence/native/split.png) and [popout](evidence/native/popout.png). |
| P18 | All R07 phases recorded zero provider requests and zero renderer HTTP(S) requests. The full scenario instrumented zero plugin Markdown writes and two explicit harness writes to change and restore the synthetic file. Saved settings changes originate from the language selector. |
| P19 | Real 1k, 5k and 10k vaults include one 25k-word note. The table below covers cold, warm, one-file update, paint, timer gap, heap, DOM size and cancel. Host metadata readiness was measured separately. |
| P20 | Native RU/EN, dark/light, Minimal 9.1.4, wide/390 px, keyboard, focus, split, popout and reduced-motion emulation are covered. Header controls have distinct hit targets. [Light](evidence/native/summary-light.png), [Minimal](evidence/native/theme-summary.png), [390 px](evidence/native/cloud-390.png) and [English](evidence/native/summary-en-light.png). |
| P21 | The existing native semantic/floating suite exercises seven routes in RU and EN, Style and Recall with synthetic loopback data. R05 exercises the source, explicit Apply and Undo. Vitest covers SSE, Bulk, Deep and the Studio/Community registration boundary. [Overview](evidence/native/overview.png) and [ring](evidence/native/ring.png). |
| P22 | The final PR description and installation verification identify the tested head, check results and asset digests. The existing CI workflow runs verify plus both scanner installs. Mutation audit retains all five probes. |

## Desktop measurements

Single runs on this host. Times are milliseconds. Peak heap is the largest sample of JS heap in MiB, including Obsidian. The timer gap is the largest observed interval on an 8 ms sampler. Indicator time is the first animation frame following explicit launch. Cancel measures the UI request, while the lifecycle check verifies rejection of late work.

| Files | Cold | Warm | One changed | Reads cold/warm/changed | First frame | Max timer gap, cold | Peak JS MiB, cold | DOM, cold | Cancel |
| ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 1000 | 434.8 | 20.3 | 20.7 | 1000 / 0 / 1 | 20.1 | 34.7 | 72.2 | 174 | 0.5 |
| 5000 | 1838.7 | 47.1 | 58.8 | 5000 / 0 / 1 | 8.4 | 30.4 | 90.6 | 174 | 0.3 |
| 10000 | 3249.9 | 107.2 | 85.9 | 10000 / 0 / 1 | 25.0 | 33.7 | 123.5 | 174 | 0.4 |

## Comparison with the visual references

The native Overview retains its entry cards. The ring acquires one catalog-driven segment and keeps its explanation modal. Across dark, light and Minimal, the portrait uses the host theme, four summary metrics, the cloud and ranked list, and the lower phrases and topics panels. Word contexts expose both counts and a verified source action. At 390 px the two-column content stacks, long tokens wrap, and the complete ranked list remains accessible. Line breaks, font metrics, window chrome and actual corpus counts differ from the HTML reference. The selected-source image and the uncut video include the native Obsidian editor.

## Failed attempts and coverage limits

Initial harness runs exposed an inherited Electron Node-mode variable, two invalid CDP expressions and an insufficient host metadata wait on the first large fixture. A small synthetic index initially returned insufficient family evidence. The ready-family run uses the existing 154-note semantic fixture. An initial full Vitest run failed two catalog-size assertions after adding the new segment. A strict typecheck caught a missing local annotation. A candidate desktop run timed out on its first CDP screenshot. One intermediate build reported seven context-pager exceptions after a visual change. The corrected full run checks unfiltered exceptions. The historical R05 launcher also waited for an obsolete Overview control and folder selector. The regression now uses the current Check entry and folder chooser. One multi-suite wrapper ended with exit 143 before completing the scale series. A separate completed run supplied all three scale receipts.

Device coverage is desktop Linux. The installed Minimal manifest declares a minimum host version of 1.14.0. The capture verifies this installed stylesheet on 1.13.7. Physical mobile, hardware touch/GPU, IME, screen-reader behavior and real embedding quality are outside the evidence. The R06 cold-10k benchmark and historical Obsidian/CDP and Community ownership issues retain their original status. Owner design acceptance is separate.


## Captured assets

| File | SHA-256 |
| --- | --- |
| main.js | 6cbbcbfcb9ec0e70bceac1655b18066dccec02bb7fc9212e090bc2a5538a2240 |
| manifest.json | 9f9cb4e095ecc9f0cb67bf62ebf0539cfe57795744b846a3dfe90a12fc713bc3 |
| styles.css | 006cd2fa3a56e2d3d532bfdb890a0c2df26d19b1bbb87ba3e1920cb75b910bc5 |

The source commit and observed diff digest for each capture are in the native receipts. The R05 legacy harness identifies its build by all three asset hashes. The packaged final-head rerun is linked from the PR.
