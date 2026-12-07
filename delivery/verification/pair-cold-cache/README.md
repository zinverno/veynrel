# Pair Inspector while Obsidian resolves metadata

The embedded Health Pair Inspector opened two Markdown sources with ordinary Unicode frontmatter titles and CRLF line endings. Both are identified by canonical paths. The controlled fixture calls the production `mountPairReview` entry in native desktop Obsidian 1.13.7; it does not measure navigation into that view. No paid operation was requested. Each run has its own synthetic vault, profile and isolated loopback-only network namespace. The two builds observed zero HTTP requests in the application network log.

| Event during the first two real reads | Pre-fix previews | Fixed previews | Expected state |
| --- | ---: | ---: | --- |
| No event | 2 | 2 | Ready |
| Global metadata resolution | 0 | 2 | Ready |
| Metadata changed for an unrelated note | 0 | 2 | Ready |
| Vault modified the selected file on disk | 0 | 0 | Stale |
| Inspector closed while reading | 0 | 0 | Closed |

The fixture withheld completion of both real vault reads, returned an empty metadata cache for the selected pair, and delivered the event before releasing the reads. Only Refresh issued another pair of reads. Following the selected-file change it displayed the edited text and both previews. Two red regression cases failed on the previous implementation. The complete semantic modal suite passed all 70 cases after the correction, including superseded refreshes, selected-file staleness and close/reopen.

`before.json` and `after.json` record per-scenario counts, status, file content checks and the exact plugin SHA-256. `builds.json` maps both hashes to source commits. The selected-file metadata-change safeguard remains explicit; the tests distinguish it from global cache resolution and changes to other files.
