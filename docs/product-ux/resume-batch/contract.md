# Durable Batch jobs

Overview → Bulk audit, Tools → Bulk audit, `ai-hub-open-panel` and `ai-batch-process` share the existing folder/tag/date picker. Style, examples, summarize, tags, conclusion, grammar, custom and Recall use one coordinator per vault. Supplement uses the same Recall instruction and its own job identity. The other three Bulk audit panels retain their original owners. Single-note Recall retains its authoring and native undo behavior.

The job freezes canonical paths in order, creation times, exact UTF-8 SHA-256 values, separate Recall material digests and a versioned request recipe. The recipe retains the custom task privately and fingerprints the actual role builder, model and transport defaults. Provider credentials stay in memory. All source operations verify path/object ownership, editor buffers, instruction exclusions, configured template folder and the reviewed source. An in-memory R08 ticket and file revision cover intervening changes. Restart requires fresh preparation and consent. Resume never enumerates the original folder.

## Local storage and commitments

Under the current config directory, `plugins/<id>/batch-jobs/<creation time>-<UUID>/` contains an immutable inventory, bounded receipt pages, validated result blobs and a control file with a separate SHA-256 witness. An update verifies the previous control and page, writes and reads back the new page, then writes and reads back both control and witness. The control pins each page digest and the inventory digest. An interrupted or divergent page/control pair disables execution. A result blob without its acknowledged receipt prevents repeating the attempt. Logical attempt history stays in the page across repeated attempts. These acknowledgements are adapter read-backs; physical disk flush and atomic transactions across the remote provider, editor, Markdown and Recall are outside the protocol.

| Acknowledged evidence | Required observation and next action |
|---|---|
| No dispatch | Exact original and fresh authorization allow a new request. |
| Dispatch only | Provider may have billed. Inspect local evidence and explicitly select and confirm a new attempt. |
| Failed or incomplete response | No output is applied. A repeat is a new intent and begins unchecked. |
| Validated response | Read and verify the private result. Preview and apply locally after checking the exact original. |
| Write intent | Recheck the attempt-specific exact backup. If current bytes equal the expected output, acknowledge the effect without writing again. Original bytes allow guarded local apply. A third state blocks mutation. |
| Saved Markdown | Verify current bytes. Recall checks stored active card identities and invokes its existing single-note import only if needed. |
| Confirmed success | Preserve history. A changed output or missing generated cards requires review. |
| Supplement with all duplicates | Record the validated no-new-cards outcome without modifying Markdown or repeating generation. |

Each batch supports 10,000 files, pages of 64 receipts, 12 attempts per file, an 8 MiB immutable inventory, 2 MiB per payload/page, and 128 MiB per job including reserved control space and acknowledged backups. The job directory index supports 10,000 jobs. The UI displays pages of 32 items. Large selections are refused on overflow. A backup resides at the existing hidden relative-path convention under a unique job and attempt directory. Results and backups can contain the user's full note text. Stop after current allows the authorized unit to reach its durable outcome. Plugin unload invalidates the run and subsequent effects. No action runs automatically on startup.

Inventory preparation reads up to eight selected files concurrently and can be abandoned by closing the picker. Receipt-page reads are grouped by eight. The displayed recipient is the origin; a separate digest pins the full endpoint. Each phase records the run, mode, attempt and timestamp. Save report exports the verified receipt summary as a Markdown note. Local journal cleanup requires an explicit confirmation, a fully completed job and rechecking every file. It moves only the private job directory to the local trash. Backups have a separate lifetime.

For up to 32 files, opening the detail verifies the current saved state for the displayed partition. Larger details show durable receipts and verify the individual source on inspection. History reads job metadata only. An explicit local acknowledgement can classify a dispatch without a retained result as interrupted after checking the exact original again. It changes no note, sends no request and makes no assertion about remote billing. A later repeat still requires a separate selection and fresh confirmation.
