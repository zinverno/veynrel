# Vault portrait

R07 adds a local, explicit analysis of saved Markdown to the Tools catalog. The release baseline is Veynrel 2.4.0 at `b48046fa0e8b37dbf0fbff262b270b5a8b441db2`.

| Responsibility | Implementation |
| --- | --- |
| Catalog, explanation, ring, name chooser, Overview tool count | One page entry in `health/ui/toolsViewModel.ts`. The existing renderers consume it. |
| Command and return to Tools | `registerHealth`, `VeynrelHealthView`, `renderWorkspaceShell`. The palette opens the same first-use surface. |
| Scope and file identity | Workspace folder index, canonical Health paths, configured template folder, Tools port for the linked organization registry, Obsidian metadata cache for explicit tags and service markers. |
| Local analysis | `health/portrait/extract.ts` and `portraitScan.ts`. The view owns its generation, cancellation, in-memory file contributions and last published snapshot. |
| Family membership | `semanticFamilies` over the existing view-local semantic map if present, otherwise the global map owner. Only an existing ready snapshot supplies families. |
| Source navigation | `obsidianSource.ts` resolves the captured file and validates saved content before opening a tab and selecting an editor range. |

## What the numbers mean

A word is a run of Unicode letters, digits and combining marks containing a letter. Internal hyphens and apostrophes are allowed. Each token retains UTF-16 offsets into the original file. Counting uses lowercase and NFC. Inflected forms stay distinct. Writing-system filters apply before aggregation. The mixed category includes Latin or Cyrillic combined with another script. The stopword display filter hides individual stopwords and phrases made entirely of stopwords. Corpus totals and phrase adjacency are independent of this filter.

Each word or phrase has an occurrence count and a count of distinct source paths. Rank uses the selected measure, the other measure, then ascending normalized key. The cloud includes up to 25 ranked words. Its font size in em is `0.82 + 1.7 × sqrt(selected measure / maximum)`. Stable horizontal wrapping accommodates long words. The table provides all results in pages of 12. Context pages contain up to eight individual occurrences. A folder gets credit for the words of its immediate children. TTR divides the number of normalized word forms by total words and is undefined for zero words.

Phrases are overlapping runs of two or three neighboring tokens in a single visible fragment. Whitespace inside a line preserves adjacency. Punctuation, a skipped token, markup boundaries, a new line and a new file break the run. The default minimum is two occurrences. Each explicit tag counts distinct analyzed paths. Group sizes may overlap. Family numbers describe membership of existing semantic groups intersected with analyzed paths.

## Source policy and limits

The folder scope includes descendants by segment. Tag matching uses the complete lowercased NFC tag. Filter paths can exclude individual files or folder subtrees. The configured Obsidian templates folder, legacy root `templates/`, hidden and backup paths, `node_modules`, the linked registry, known `veynrel-service` markers and generated audit report types are excluded. A missing metadata record is unknown. User-defined prompt paths can be entered in Filters.

The extractor handles headings, paragraphs, ordinary lists and visible link labels. It skips YAML, code, comments, raw HTML, embeds, URLs, tags, generated Flashcards sections and Vocabulary sections with the Recall marker. Quoted text is opt-in. Imported or translated passages carry no authorship claim. Ambiguous constructs such as unclosed markup, nested same-tag raw HTML or complex link labels can exclude a file as unsupported. Coverage lists the file and reason.

The current limits are 1 MiB per Markdown file, 16,384 UTF-16 units per line, 256 per token, 32,000 words per file, 500,000 words per snapshot and 100,000 distinct indexed words and phrases combined. An over-limit file contributes zero words, with its path reported. Deterministic path order makes limit admission reproducible. The complete selected inventory is considered. Coverage shows analyzed, eligible, excluded and unknown files and lists failures.

Analysis yields between batches and within long documents. Warm scans reuse revision- and policy-matched file postings, subtract obsolete contributions and add replacements. Near the distinct-term limit they can replay accepted contributions in canonical order to preserve cold-scan admission semantics. Source digests, normalized forms, offsets and file metadata stay in the view session. Context re-reads only the files needed for the visible page. Opening checks identity, revision, SHA-256, displayed editor content and exact range. The host writes no portrait cache.

## Reference inspection

The attached gallery and local interactive HTML were opened in Chromium. The archive checksums and all three specifications, the source notes, manual expectations and control Markdown were inspected before implementation. Target images 01–03 cover the dark, light and warm summary. Images 04–10 cover words, contexts, phrases, both family states and statistics. Images 11–17 cover filters, coverage, partial, first use, empty, ring and explanation. Images 18–23 cover narrow layouts, English, document counts and stale state. Image 24 is the contact sheet. The three preserved mockups show Overview, the tool ring and the semantic landing page.

Native evidence uses actual Obsidian theme tokens, the existing workspace header, newly counted synthetic Markdown and native menus. The reference browser chrome and demonstration controls belong only to the HTML prototype.
