# Recall

Recall schedules questions and vocabulary locally using FSRS-6. This page covers the **unreleased 2.6.0 review candidate**. The public release is [2.5.0](../releases/2.5.0.md). [Русский](Recall-ru.md). Back up your entire vault, including the hidden configuration directory, before testing.

## Study topics

Open a saved Markdown note and choose **Recall · review current note or resume session** in the command palette. This returns to the current card if a session is open. Otherwise it starts with available cards from that note. If no card is due, check the selected scope and dates. A folder scope may require confirmation. Existing shortcuts are unchanged.

Put questions in an ATX heading named exactly `Flashcards`. Legacy `Question::Answer` remains supported. Put one or more study tags before a question:

```markdown
## Flashcards
#flashcards/databases/indexes Why can an index slow down writes?::Writes must update the index too.
#flashcards/databases/transactions #flashcards/reliability What does atomicity mean?::A transaction completes entirely or its changes are not saved.
An older question::An older answer
```

Tags are metadata, not part of the displayed question. Multiple tags share one schedule. Select a parent topic to include its descendants: `flashcards/db` includes `flashcards/db/indexes`, but not `flashcards/db2`. Comparison ignores case; saved spelling is retained. Ordinary note tags are not automatically attached to study questions. Legacy cards appear under **No study tag**.

Open **Veynrel: Open Veynrel**, then **Review** (Recall). Choose the mode and topic, then start reviewing. Queue, due/active/new counts and next review date use the same filters. Changing filters ends the current session. Reveal the answer and rate it with Again / Hard / Good / Easy or keys 1–4. Answers are displayed as text; HTML and remote embeds are not executed.

## Generate questions

Open a saved note, then choose **Create from current note** in Recall. The compact settings block offers count, study tag with existing-tag suggestions, optional goal, and additional instructions. The expandable base instruction can be saved or reset. A saved override survives restart and is never silently replaced by an updated default.

The note's study tag is suggested explicitly; another note's last tag is not carried over. The output follows the source language. A selected passage in the active editor becomes the source, and its length is shown before generation. Otherwise the note's study material is used, excluding properties and existing Flashcards sections. Material above 32,000 UTF-16 characters is rejected before a request; select a shorter passage and retry. Requested count is a maximum, not a quota.

Generation makes one explicit request. Public 2.5.0 already shows a preview. This candidate lets you edit questions and answers or exclude rows before Apply. Structured drafts need a literal quote with unambiguous or explicit UTF-16 offsets in the submitted text. A matched quote still needs a fact check. Unquoted legacy rows require manual inclusion. Cancel leaves the source untouched. Malformed, refused and truncated output never triggers paid repair. A batch uses its saved fixed preview.

Insertion extends the first suitable ATX Flashcards section, immediately before the next same/higher heading, or creates one if absent. Existing sections, properties, trailing spaces and line endings are retained by the serializer. Unclosed code/comments/frontmatter block insertion. In an open editor, insertion uses the host's CodeMirror history isolation: one generation is one Undo operation, separate from adjacent typing. Redo restores the same block. Obsidian's own editor saving behavior still governs file encoding and line endings.

Save unsaved edits before generation. Divergent buffers, source replacement/deletion/edits, model or prompt changes, and plugin unload prevent an unissued insertion. The captured editor receives the change even if another note is opened. Batch uses the same generator and guarded backup writes for closed files; those writes do not promise editor Ctrl+Z. Markdown and Recall metadata are separate commits. If metadata updating fails after insertion, keep the questions and refresh Recall; do not generate again just to import them.

Generating from Reading view switches the captured note to editing before insertion. Recall verifies that the questions reached the saved file. If editor saving fails, the message says that the questions are in the editor but not confirmed saved; save the note, then refresh Recall. If Recall metadata is unavailable, use Retry loading first. A partial result is not a reason to generate another copy.

## Vocabulary

Use one note per learning language and topic. Set properties once and write pairs in an ATX `Vocabulary` section. The format is `expression::translation`; no per-entry tags, UUIDs, generated questions or duplicate Flashcards section are needed.

```markdown
---
veynrel-recall: vocabulary
recall-language: en
recall-translation-language: ru
recall-direction: forward
tags:
  - flashcards/languages/en/travel
---

## Vocabulary
luggage::багаж
boarding pass::посадочный талон
Could you repeat that?::Не могли бы вы повторить?
```

Copy the template into a note and use **Refresh flashcards**. Recall never creates properties automatically or changes unrelated properties such as `type` or `project`. The Vocabulary view includes a template and language/note filters.

Language values accept BCP-47-shaped identifiers beyond English, such as `de`, `ar` or `pt-BR`. `recall-direction` accepts `forward` (default), `reverse` or `both`. Each direction has its own schedule. Disabling one retires its cards while retaining progress; enabling it again restores that history. The card shows the language direction and hides the other side until reveal. Evaluate acceptable translations yourself; no exact-answer matcher or AI grader is used.

Unicode, RTL text, phrases, apostrophes, punctuation and multiple meanings remain ordinary text. Commas do not split answers, and homonyms with different translations remain distinct. Only explicit vocabulary notes and their Vocabulary sections are read as vocabulary; ordinary `::` prose elsewhere is ignored. Missing/invalid entries produce path/line diagnostics. An incomplete capture can add valid cards but cannot retire unseen ones.

The heading must be exactly `Vocabulary`, with a capital V, outside code/comments and outside another active Flashcards section. An unrecognized or absent heading reports the note and preserves existing vocabulary cards. A malformed pair reports its line. To intentionally remove all entries, leave an empty recognized `## Vocabulary` section; that complete capture can retire the removed cards while retaining their history.

## Review candidate only

Open **Add manually without AI** with a saved note. Choose a format and inspect the exact insertion. For source editing, write one record per line under `## Flashcards`. Use one literal `[…]` gap, distinct choices and one correct option copied exactly. The versioned JSON is part of the Markdown. Keep existing plain Q&A and Vocabulary rows as they are.

```markdown
## Flashcards
@veynrel-card-v1 {"type":"typed","prompt":"A greeting in Spanish?","answers":["hola","buenos días"],"example":"¡Hola, Ana!"}
@veynrel-card-v1 {"type":"cloze","prompt":"A triangle has […] sides.","answers":["three","3"]}
@veynrel-card-v1 {"type":"choice","prompt":"Which is even?","answers":["4"],"options":["3","4","5"]}
@veynrel-card-v1 {"type":"practice","prompt":"Why test a backup?","answers":["Explain how to check restoration and verify the recovered files."]}
```

Typed answers ignore case and extra spaces but retain accents. Compare meaning yourself. Open **Cards and quality** to search the current scope, filter by format or lapses, suspend a card, or follow its path to edit the source. Editing Q&A content makes a new identity. A literal gap means the excerpt was not found. The local index action is available only for an existing ready index. It compares notes, which may have changed since indexing. Check both sources. Similar terms and different answers are prompts for review. No card or schedule is merged.

**Check duplicates** scans the active scope and shows up to 100 leads. It checks answer alternatives, direction, numbers, negation and some explicit conditions. Free paraphrases can escape detection.

Expand a card and choose **Quick review**. The first group includes the top two neighbors in either direction and local duplicate or conflict leads. With an index ready, **Quick review with local index** also considers a card from the closest note. If many cards cover the same topic, choose **Deep review**. It widens the first group when scores cluster, checks up to eight peers in that note and considers up to three cards in each of the five closest indexed notes.

For temporary card search, configure a keyless OpenAI-compatible embedding service at `http://127.0.0.1:port/v1`. In **Cards and quality**, narrow the results to 2–256 cards and expand **Compare cards locally**. Check the endpoint, model and complete list of questions and answers before sending. Use a trusted offline server. Select a card to view up to eight neighbors. The plugin discards the vectors when you leave this comparison. The server may keep logs.

With more than 32 cards, the first view shows five neighbors and any of the next three within 0.06 of the highest similarity. Use **Show remaining pairs** to see the rest without sending the cards again. Similarity alone cannot establish a duplicate or conflict.

Both modes run locally. **Show remaining pairs** reveals weaker matches. Check both sources for interchangeable questions, matching conditions and whether multiple answers can be correct. **Defer** hides a row for this run only. The cards and schedules stay separate.

For a separate opinion, choose **Preview for local model**. This requires an Ollama profile at an HTTP address on 127.0.0.1 with an explicit port, /v1 path and no key. Verify that your server does not forward data. **Send this pair** sends the displayed instruction and two cards to the displayed model. Card text may contain private information. Cancelling stops the wait and cannot recall data already sent. The model may be wrong. Its response does not change sources, grades or schedules.

Open **Exam on selected topic** for up to 100 unsuspended cards. Select **Next** to save each result. Resume in the same scope on this device. The attempt stores IDs, order, a random seed and counters in vault-local application storage. Clear the attempt to start over. The score counts exact matches only. Open explanations have a self-check rubric. Neither changes the schedule.

**Progress and schedule** separates actual review-phase successes from FSRS estimates. The observed denominator counts recorded review-phase grades in the active scope after reversals. Earlier grades are unknown. The table shows current due dates including suspended items. Daily limits reset at UTC midnight across the vault. Session size and daily limits restrict presentation. Current due counts can exceed the available queue. A policy change affects future grades only. Undo requires a current, unchanged card and records an inverse. Export copies all events to a selectable JSON field. Import only validates a preview. Optional FSRS fitting uses local grades only on request. No history is sent to a language model.

## Planning on a test copy

Open **Progress and schedule**. Set a daily or session minute budget (zero disables that limit). Recall checks the remaining budget before offering another card. The local timer runs until reveal in the visible, focused review. It excludes manual pauses, loss of focus and inactivity beyond 30 seconds between interactions. Confirming a grade stores elapsed milliseconds. No typed characters or interaction log are saved. Without measured time, earlier grades cannot contribute minutes.

Enter increasing learning or relearning steps in minutes, separated by commas. An empty list skips those steps. **Workload forecast** reads the form without saving it. Choose 7, 30 or 90 days and edit the assumed seconds per answer. Scheduled reviews are the current calendar. The other columns summarize nine possible paths and depend on assumptions about grading and rest days. They cannot establish learning outcomes.

**FSRS-6 personalization** checks earlier training grades against later validation and test periods, all locally. It needs at least 400, 100 and 100 eligible interday results respectively. A rejected or insufficient fit leaves your policy untouched. A successful proposal requires confirmation. You can restore the standard weights. Use **Reschedule reviews** for a separate, vault-wide change to mature review dates. Check the preview and both dates before confirming. You can restore the policy and dates until the next write, including after reopening the vault.

### Segmented history

Make a complete backup including the hidden configuration directory and pause synchronization on all devices. On a disposable copy, choose **Switch to segmented history**, verify your backup and select **Verify and migrate history**. This optional v5 layout needs serialized file updates from Obsidian. It keeps all grades across checkpoints. The original 10,000-event limit no longer applies. The 10,000-card limit still includes retired cards and separate directions. Select **Verify and open history** to load the full log for planning, export or fitting. The review build has no automatic cleanup. Keep the entire Recall directory together. Older builds cannot read the new layout. When in doubt, close Obsidian, preserve both copies and restore the whole matching vault backup.

### Vocabulary and transfers

After a refresh, end the session and open the vocabulary and transfer panel. Give each meaning a hint, accepted answers, example and directions. A reverse card has its own schedule. Review changes in the Markdown preview before creating a new note. Check the destination, repeat warnings and any normalization. Only supported rows can be confirmed. Use Undo while the result is open and unchanged. CSV and plain two-column Anki text use UTF-8. Limits are 500 records and 256 KiB. Veynrel CSV exports content without review schedules. APKG, HTML, media and foreign schedules are unsupported.

### Optional cloud advice

Local review, audit and import work without credentials. A separate pair preview can use an explicitly configured RouterAI DeepSeek V4 Pro 0813 profile through Baidu in China. Review the instruction, card questions, accepted answers, exercise types and language or direction labels before sending. Private text may be present. Each paid request needs separate consent and an external spending limit. The ₽0.45 estimate can change. If a charge is uncertain, check the provider account before doing anything else. Skip sending when no budget is authorized. Suggestions require your judgment and never combine cards or schedules.

## Progress and recovery

Line order and study tags do not define identity. Observed file rename/move events preserve IDs and schedules. Editing an expression, translation or language creates new knowledge with a new schedule; the old card remains retired. Identical text in different notes is not merged. Ambiguous rename collisions fail closed. Arbitrary offline moves, file replacement and Sync conflicts are not automatically inferred.

A new independent note at a renamed note's old path receives its own identity, even when its questions or vocabulary overlap. It does not inherit the moved note's history. Existing pre-fix v4 histories remain readable and keep their IDs.

Once Recall has been initialized, saved note changes are refreshed locally after a short debounce. Starting and rating a card verifies its source, including open buffers; stale or unsaved content blocks review. Undo/removal retires absent entries only after a complete current note capture; Redo restores unchanged entries and their schedules. No full-vault scan or model request runs on filter changes.

Saved prose edits with no Recall changes do not rewrite metadata, trigger migration backup or end first-run state. New questions/pairs, changed tags/directions, removal and reactivation still persist normally.

Loading valid v1 through v4 is read-only. Ordinary edits can migrate older schemas to v4 with a verified backup. The first grade, suspension or policy change upgrades storage to v5 and verifies a copy of existing bytes in a unique `recall/cards.pre-v5-*.json`. Subsequent v5 writes also keep `cards.previous.json`. Older readers cannot use v5. Stop Obsidian before recovery and restore the complete matching backup. Preserve all copies if loading fails. The original snapshot layout is bounded to 10,000 cards including retired identities and vocabulary directions, 10,000 history events including inverses, and 32 Mi UTF-16 units. A warning appears at 9,000 events. Grading stops at 9,999 events to keep one slot for Undo. The separate size limit can prevent saving earlier. Export and back up the entire vault before reaching either limit. Exporting does not free capacity. History is never pruned automatically.

[Verification and limitations](../recall-topics/verification.md) · [Getting started](Getting-started.md) · [Privacy](Providers-and-privacy.md)

### R25.1 review build

Use **Add scope and quote instructions** under additional instructions to append an experimental, editable generation prompt. Verify the resulting drafts against the source.

Cloud pair checks validate the route, current rates, a positive key limit, remaining allowance and balance before dispatch. The two-minute preview covers one pair. The ₽0.45 estimate includes a margin at 3,500 input and 256 output tokens. A hard per-request cap is unconfirmed. Verify the meaning behind all four excerpts. After a lost response use **Check previous RouterAI charge**. This only retrieves a receipt. A missing verifiable ID keeps submissions blocked. The local Obsidian profile retains consent, digest, route, status, receipt ID, category and charge without the key or card text. Preserve this profile while reconciling.
