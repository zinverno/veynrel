# Material classification, R09.2

A workspace leaf owns one transient `MaterialSession`. The classifier accepts a pasted string, a verified saved Markdown file or a single range captured from the active editor by the command. Selection requires identical saved/editor contents and a live originating leaf. The source reference contains its kind, path when applicable, UTF-16 range and SHA-256 digest. The text, excerpts and tickets live in memory.

## Read and consent boundaries

Opening the page only mounts controls and subscribes to changes. File inventory begins when opening the picker. It renders at most 40 eligible suggestions. Explicit preparation reads the saved authority through `OrganizationRegistry` and resolves the effective `material-classify` instruction through `PromptRegistry.ticket`. The other 27 workflows retain their frozen default-role checks.

`prepareClassification()` returns a one-use consent object with endpoint, model, source, instruction origin and the exact serialized body from `buildChatBody`. `classifyAfterConsent(consent)` consumes the matching object before asynchronous dispatch. `callOpenRouter` performs one buffered call with a 60-second timeout, an explicit stop requirement and 2,048 output tokens. Headers and API keys stay inside the transport. Cancellation stops local waiting. A remote server can still bill a dispatched request.

The UTF-16 source limit is 16,000 units. The type and project lists each allow 128 entries and their JSON allows 16 KiB. Up to eight checked excerpts of 800 units each can enter the request. The complete request allows 48 KiB and the response envelope allows 32 KiB. The immutable System instruction specifies the closed JSON schema in `classification/contract.ts`. Offsets identify exact half-open slices in the original material. A result can be classified, ambiguous or unclassified. Mixed material requires a user choice.

`prepareRelated()` borrows the semantic owner’s initialized, compatible runtime. An indexed source must match freshly reconstructed chunks. For an eligible indexed note, the discovery owner ranks existing vectors. For a pasted or unindexed source, a separate one-use consent discloses the trimmed query actually accepted by the search owner, model, recipient and payload. The limit is 2,000 Unicode code points. Candidate scope is enforced before ranking. Verified excerpts start unchecked. Manual excerpts also require selection before transmission.

## Read-only handoff

`resolveProposal(fields, option?, chosenRuleId?)` delegates to `OrganizationRegistry.resolve` at the captured revision. The user can choose a rule only from the current conflict. The return value exposes origin, source digest, selected fields, registry path and revision, verified evidence, related references, route, literal properties, tags, template and blockers. Unrepresented YAML does not get converted to strings. A conflicting complex value blocks the proposal. Changing the fields creates a manual proposal.

`finish()` revalidates the live session and returns a copy of a resolved proposal. A future Inbox or Apply caller must independently verify the source and build a new write plan. Closing or disabling destroys the session. A pending consent cannot be transferred to another leaf or restored after restart.

## Synthetic evaluation

The ten frozen cases under `scripts/native/fixtures/classification` contain human-assigned expected intent, project or explicit abstention, acceptable alternatives for mixed material, scripted responses and independent route expectations. Seven negative cases and additional unit tests exercise the validator. A future authorized live benchmark should report exact type and project matches, ambiguity and abstention separately, invalid envelopes and provider-reported cost when available. Loopback measurements here verify integration, routing and grounding checks. They do not measure a model’s classification quality.
