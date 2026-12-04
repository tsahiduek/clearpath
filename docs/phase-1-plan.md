# ClearPath Phase 1 Plan — Triage agent

**Status:** Proposed. This pull request is the design. Implementation waits until it is approved.
**Date:** 3 Dec 2026 (America/Los_Angeles)
**Issue:** [Phase 1 triage agent](https://github.com/tsahiduek/clearpath/issues/2)
**Scope:** Phase 1 only. Local library, tests, and the triage prompt (1a), plus the hosted run notes (1b). Design, Implement, and Review stay placeholders.

The boundary for this phase is [system plan §7](system-plan.md). This document decides the note shape, the approval phrases, the status transitions, and the tests. It does not implement them.

---

## 0. Decisions this plan locks

These become [ADR-0004](../adrs/README.md) when this plan is accepted. The implementation pull request writes that ADR as Accepted. This pull request does not add the ADR file.

| Topic | Decision |
|-------|----------|
| Who produces the prose | The hosted agent writes the note. The repository code checks the shape, writes the files, and moves `status.yaml`. The repository does not call a model. |
| Note | `triage.md` in the task folder. Preamble plus five sections, in order: Summary, Affected areas, Risk, Suggested approach, Open questions. |
| Risk | The agent picks `low`, `medium`, or `high` using the criteria in §6. The library checks that the token is one of those three and that a rationale is present. The library does not re-score the risk. |
| Approval surface | One issue comment on the writable repository. Triage does not open a pull request. `github.projects_enabled` does not add a second surface. |
| Approval phrase | A comment whose trimmed body is `Approve triage` or `Approve triage.` |
| Revision phrase | A comment that is `Revise triage` plus the change to make. |
| Other comments | While `approval` is `pending`, a comment that is neither phrase leaves the task unchanged. |
| After approval | `approval: approved`, `stage` stays `triage`. That is the gate Design will read. This phase does not start Design, create a branch, or set `draft_pr_url`. |
| Re-run | A second triage for the same issue number updates `triage.md` in the existing folder. |
| Timeout | The caller invokes the block function. The function posts nothing itself until the CLI is told to post. It sets `stage: blocked`, leaves `approval` as it was, records one decision, one person who must answer, and exactly two choices, and writes one snapshot. A second call while already blocked writes nothing. |
| Reply while blocked | Any non-empty reply clears `blocked`, restores `stage` to `blocked.waiting_stage`, and restarts triage with that reply. |
| Credentials | Same rule as Phase 0. `GITHUB_TOKEN` or `GH_TOKEN` may be sent on a comment post. The value stays in the environment. The credential type stays a later ADR. |
| Prompt path | `instances/<project>/agents/triage/prompt.md` when that file exists, otherwise `agents/triage/prompt.md`. |

---

## 1. Intent

Triage reads one GitHub issue and writes a note a person can approve before any branch exists.

The agent fills the note. A deterministic writer in this repo is what the tests exercise: given a note object and an existing task folder, it writes `triage.md`, records the approval request, and updates `status.yaml`. A later hosted run follows `agents/triage/prompt.md`, calls that writer, and stops.

Phase 1 is done locally when the tests in §9 pass and a local run writes a complete note plus an approval-request snapshot. The hosted run is done when one issue event does the same write and stops until a person approves.

---

## 2. What stays as Phase 0 left it

- `init-task` remains the only creator of task folders, and it stays idempotent on `issue_number`.
- Tests keep using a temporary root (`CLEARPATH_ROOT`) and the GitHub stand-in. They do not write this checkout's `instances/`.
- The target checkout, when a hosted run attaches one, stays outside `instances/`.
- `scripts/lib/branch.mjs` stays unused by triage. `branch` and `draft_pr_url` stay null.
- Design, Implement, and Review prompts stay the Phase 0 placeholders.
- No GitHub App and no webhook. Phase 1b is a hosted agent run a person or an existing automation starts. Delivery wiring remains the out-of-scope item in the [phase map](phase-map.md).

---

## 3. Note shape

`writeTriage` replaces the task's `triage.md` with UTF-8 LF text and a trailing newline. Validation failure changes no file.

Preamble, then the five headings, in this order, at heading level 2. The headings are exact.

```markdown
# Triage

Issue: https://github.com/example/acme/issues/123
Title: Add cart validation
Labels: bug

## Summary

Reject a cart whose quantity is below one, and cover that rule with a test.

## Affected areas

- cart validation in the target app — the quantity check
- the cart unit tests — the new case

## Risk

medium

The change rejects a cart the app currently accepts. It stays inside one validation path and can be reverted by restoring that check.

## Suggested approach

Add the quantity check beside the existing cart validators and add one test for quantity zero. Leave pricing and checkout untouched.

## Open questions

- Should a missing quantity fail the same way as quantity zero?
```

Rules the writer enforces:

| Field | Rule |
|-------|------|
| Title | Non-empty string. Stored in the preamble. The task's `short_title` is not reused as the title. |
| Labels | Array of strings from the issue. Empty renders `Labels: none`. |
| Issue URL | Taken from the task's `status.yaml`, not from the note. |
| Summary | Non-empty string. |
| Affected areas | At least one non-empty string. Each string becomes a bullet. The writer does not check that a path exists. |
| Risk | `low`, `medium`, or `high`. |
| Risk rationale | Non-empty string, placed under the risk token. |
| Suggested approach | Non-empty string. |
| Open questions | Array of strings. Empty renders the single line `None.` |

`design.md`, `implement.md`, and `review.md` are not rewritten.

The approval snapshot is a separate file under `approvals/`. Its name uses a colon-free timestamp so it is a legal filename: `20261203T035300Z-triage-request.md`. Kinds: `request`, `approved`, `revision`, `timeout`, `unblock`. The file records the kind, the UTC timestamp, the issue URL, and the comment body.

---

## 4. Status transitions

`init-task` gains two fields, both null on create:

```yaml
approval_requested_at: null
blocked:
  reason: null
  decision: null
  who_must_answer: null
  choices: null
  waiting_stage: null
```

`waiting_stage` is how a later reply knows which stage to restore. Phase 1 only ever stores `triage` there. `approval_requested_at` is the start of the wait. `updated_at` is not the start of the wait, because a later status write would move it.

Every successful status write sets `updated_at` and leaves `created_at` as it was. `branch` and `draft_pr_url` stay null on every path in this phase.

| Call | From | Writes |
|------|------|--------|
| `writeTriage` | `approval` is `pending` or `changes_requested`, and `stage` is `triage` | Replaces `triage.md`. Sets `approval: pending`, `approval_requested_at` to now, and a `request` snapshot. |
| `approveTriage` | `stage` is `triage` and `approval` is `pending`, comment is the approval phrase | Sets `approval: approved`. Writes an `approved` snapshot. `stage` stays `triage`. |
| `recordRevision` | `stage` is `triage` and `approval` is `pending`, comment is the revision phrase | Sets `approval: changes_requested`. Does not change `triage.md`. Writes a `revision` snapshot. The following `writeTriage` returns `approval` to `pending`. |
| `blockTriageForTimeout` | `approval` is `pending`, a request timestamp exists, and the wait has elapsed | Sets `stage: blocked`, copies the current stage into `waiting_stage`, fills `blocked.reason`, `blocked.decision`, `blocked.who_must_answer`, and `blocked.choices` with exactly two strings. Leaves `approval` as it was. Writes one `timeout` snapshot. |
| `unblockTriage` | `stage` is `blocked` and the comment is non-empty | Clears every `blocked.*` field to null, sets `stage` from `waiting_stage`, and writes an `unblock` snapshot. |

Refusals, which change nothing:

- `writeTriage` when `stage` is `blocked`, when `approval` is `approved`, or when no task exists for the issue number.
- `approveTriage` when the comment is not the approval phrase, or when `approval` is already `approved`. A second approve of an already approved task exits 0 and writes no second snapshot.
- `recordRevision` when the revision text is empty.
- `blockTriageForTimeout` when no approval request is waiting, when the wait has not elapsed, or when `approval` is `approved`.
- `blockTriageForTimeout` when the task is already blocked: exit 0, no second snapshot, no second comment.
- `unblockTriage` when `stage` is not `blocked`.

Elapsed means `now` is at or after `approval_requested_at` plus `github.approval_timeout_hours` from the instance config. A missing timeout uses 72. A non-positive timeout is an error. The library does not sleep and does not schedule a retry.

Blocked fields use these values:

| Field | Value |
|-------|--------|
| `reason` | `Approval timeout of <hours> hours passed with approval still pending.` |
| `decision` | `Whether to approve the triage written for this issue.` |
| `who_must_answer` | `A person who can comment on this issue.` |
| `choices` | `Approve triage`, then `Revise triage` |
| `waiting_stage` | `triage` |

A reply that is `Approve triage` unblocks and approves in one call. A reply that is `Revise triage` plus text unblocks, sets `approval: changes_requested`, and returns that text for the next `writeTriage`. Any other non-empty reply unblocks, sets `approval: changes_requested`, and uses the whole comment as the revision text.

The caller decides which comments are from a person. The library treats the body it is given as that comment. The prompt tells the agent to ignore comments it posted itself.

---

## 5. Comment bodies

Approval request, posted after a successful `writeTriage` when the CLI is given `--post`:

```markdown
## Triage approval

Decision: approve this triage, or send it back with a revision.
Who must answer: a person who can comment on this issue.

Reply with one of these lines:

- `Approve triage`
- `Revise triage` followed by what to change

Full note:

<triage.md contents>
```

Timeout comment:

```markdown
## Triage blocked

Decision: whether to approve the triage written for this issue.
Who must answer: a person who can comment on this issue.
This wait passed the approval timeout. One comment, then the task stops.

Choices:

1. Approve triage
2. Revise triage
```

`parseApprovalComment` is case-sensitive.

- Trimmed body `Approve triage` or `Approve triage.` returns approve.
- Trimmed body `Revise triage` plus either a space or a newline, with non-empty text after that, returns revise and that text.
- Anything else returns neither.

Posting uses `POST /repos/{owner}/{repo}/issues/{issue_number}/comments` on the API base Phase 0 already uses (`CLEARPATH_GITHUB_API_BASE`, otherwise `https://api.github.com`). The owner and repo come from the task's `issue_url`, and they must match `target.fork_url`. A mismatch writes nothing and posts nothing.

`--post` runs only after the files are written. A failed post leaves the files in place and exits non-zero. A later run may post again. Phase 1 does not deduplicate GitHub comments.

Without `--post`, the CLI writes the files and prints the task path. Tests read the snapshot. Local runs do not post.

---

## 6. Risk levels

The prompt carries these criteria. The writer stores the token and the rationale.

| Level | When the agent uses it |
|-------|------------------------|
| `low` | Docs, tests, or copy. No user-visible behavior change. The affected areas are named. |
| `medium` | A behavior change inside one area, reversible by reverting that change. |
| `high` | Auth, data loss, a public API, more than one repository, or an irreversible migration. Also used when the agent cannot name a concrete area. |

An unknown area is written as `unknown — <why>` and the risk is `high`. Labels are hints. A label does not set the level by itself.

---

## 7. Library and CLI

New modules, same style as `scripts/lib/init-task.mjs`: Node ESM, `yaml`, `ClearPathError`, `clearpathRoot()`.

`scripts/lib/triage.mjs` exports:

- `writeTriage({ root, project, issueNumber, note, now })`
- `approveTriage({ root, project, issueNumber, commentBody, now })`
- `recordRevision({ root, project, issueNumber, commentBody, now })`
- `blockTriageForTimeout({ root, project, issueNumber, now })`
- `unblockTriage({ root, project, issueNumber, commentBody, now })`
- `renderTriageMarkdown(note, { issueUrl })`
- `renderApprovalRequest(markdown)`
- `renderTimeoutComment({ timeoutHours })`
- `parseApprovalComment(body)`

`scripts/lib/github.mjs` gains `postIssueComment({ repoUrl, issueNumber, body, fetchImpl, env })`, using the token header `fetchDefaultBranch` already uses.

`scripts/triage.mjs` is the CLI. `package.json` gains `"triage": "node scripts/triage.mjs"`.

```bash
node scripts/triage.mjs write \
  --project <project> \
  --issue-number 123 \
  --note note.json \
  [--post]

node scripts/triage.mjs approve \
  --project <project> \
  --issue-number 123 \
  --comment-body "Approve triage"

node scripts/triage.mjs revise \
  --project <project> \
  --issue-number 123 \
  --comment-body "Revise triage Cover quantity zero."

node scripts/triage.mjs timeout \
  --project <project> \
  --issue-number 123 \
  [--post]

node scripts/triage.mjs unblock \
  --project <project> \
  --issue-number 123 \
  --comment-body "Approve triage"
```

`revise` calls `recordRevision`. The agent then calls `write` with the updated note. One command does not hide the `changes_requested` state.

`note.json`:

```json
{
  "title": "Add cart validation",
  "labels": ["bug"],
  "summary": "Reject a cart whose quantity is below one, and cover that rule with a test.",
  "affected_areas": [
    "cart validation in the target app — the quantity check",
    "the cart unit tests — the new case"
  ],
  "risk": "medium",
  "risk_rationale": "The change rejects a cart the app currently accepts. It stays inside one validation path and can be reverted by restoring that check.",
  "suggested_approach": "Add the quantity check beside the existing cart validators and add one test for quantity zero. Leave pricing and checkout untouched.",
  "open_questions": [
    "Should a missing quantity fail the same way as quantity zero?"
  ]
}
```

The CLI reads the note from a file so the prose is not a shell argument. The hosted agent writes that file under the task's `artifacts/` and passes the path. `artifacts/` is scratch for the run. `triage.md` remains the deliverable.

---

## 8. Prompt

Implementation replaces `agents/triage/prompt.md` with the following. Until that pull request, the file stays the Phase 0 placeholder.

```markdown
# Triage

You are the ClearPath triage stage for one GitHub issue. Write the triage note and request approval. Then stop.

Read `instances/<project>/agents/triage/prompt.md` when that file exists. Otherwise follow this file.

## Inputs

- The issue title, body, and labels.
- `instances/<project>/config.yaml`.
- The task folder from `init-task`. Run `npm run init:task` first. A duplicate issue number exits 0 and keeps the existing folder.

The writable repository may be checked out beside this repo. Use it to name affected areas. Do not put that checkout under `instances/`. Do not push. The upstream URL is a reference.

## Write the note

Fill a note JSON file in the task's `artifacts/` directory:

- summary: one paragraph
- affected_areas: at least one bullet naming a path or area and why it is in scope
- risk: `low`, `medium`, or `high`
- risk_rationale: why that level fits
- suggested_approach: the change you recommend, and what you would leave alone
- open_questions: what a person still needs to answer; an empty list when nothing is open
- title and labels copied from the issue

Risk levels:

- low — docs, tests, or copy, with no user-visible behavior change, and the areas are named
- medium — a behavior change inside one area, reversible by reverting that change
- high — auth, data loss, a public API, more than one repository, or an irreversible migration

When you cannot name a concrete area, use `unknown — <why>` and set risk to high. Labels are hints. A label does not set the level by itself.

Run:

    node scripts/triage.mjs write --project <project> --issue-number <n> --note <artifacts>/note.json --post

`--post` comments on the issue recorded in the task. The comment asks a person to reply `Approve triage` or `Revise triage` followed by what to change.

## Then stop

Leave `branch` and `draft_pr_url` null. Leave `stage` at `triage`. Do not open a pull request. Do not start Design, Implement, or Review. Do not change product code. Do not commit tokens.

## Revision

A comment that starts with `Revise triage` restarts this stage. Run `node scripts/triage.mjs revise` with that comment, rewrite the note, then run `write` again and post. Ignore comments you posted yourself. A comment that is neither `Approve triage` nor `Revise triage` leaves a pending task unchanged.

## Approval

`Approve triage` is the only approval. Run `node scripts/triage.mjs approve` with that comment. Approval sets `approval: approved` and leaves `stage` at `triage`. Design starts from that state in a later phase. Do not start it here.

## Timeout

When the approval wait exceeds `github.approval_timeout_hours`, run `node scripts/triage.mjs timeout --post` once. That sets `stage: blocked`, records the decision, who must answer, and the two choices, and stops. Do not post a second timeout comment. Do not delete the task folder.

A later reply clears `blocked`. Run `node scripts/triage.mjs unblock` with that reply, then continue triage with the reply as the new context.
```

An instance override replaces this whole file. The platform file is the contract the tests check. An override is that team's responsibility.

---

## 9. Tests

`tests/triage.test.js`, on a temporary root, after `init-instance` and `init-task` the way `tests/init-task.test.js` already runs them. Assert file contents and `status.yaml`. Do not require a live model or a live GitHub comment.

The issue and the system plan require these:

1. A note object becomes `triage.md` with the preamble and the five headings in order.
2. The file is `instances/<project>/tasks/<folder>/triage.md` for the task whose `issue_number` matches.
3. After the write, `stage` is `triage`, `approval` is `pending`, `branch` is null, `draft_pr_url` is null, and `blocked.*` is null.
4. A second write for the same issue updates that file and does not create a folder.
5. The timeout path sets `stage: blocked`, one decision, one person who must answer, and exactly two choices, and leaves the folder in place. `approval` stays `pending`. `branch` stays null.
6. `Approve triage` sets `approval: approved` and leaves `stage` at `triage`.

Also cover:

7. `Revise triage Cover quantity zero.` sets `approval: changes_requested` and leaves `triage.md` bytes unchanged until the following write, which sets `approval` back to `pending` and updates the summary.
8. A comment that says `looks good` while pending changes nothing.
9. An empty summary, an empty affected-areas list, an unknown risk token, or an empty revision leaves every file unchanged.
10. An empty open-questions list renders `None.`
11. `writeTriage` is refused when the task is blocked or already approved.
12. A second approve exits 0 and does not add a snapshot.
13. Timeout before `approval_requested_at` plus the configured hours is refused. Timeout after that hour count blocks. The test uses a fixed `now`.
14. A second timeout returns success and does not add a snapshot.
15. Unblock with `Approve triage` clears `blocked.*`, sets `stage: triage`, and sets `approval: approved`.
16. Unblock with other text clears `blocked.*` and sets `approval: changes_requested`.
17. The request snapshot and the timeout snapshot contain the decision, who must answer, and both phrases.
18. `design.md` bytes survive a write.
19. Posting is refused when the issue URL's repository differs from `target.fork_url`. The test uses the GitHub stand-in and records one POST when they match.
20. A failed POST after a successful write leaves `triage.md` in place and returns a non-zero CLI status.
21. `agents/triage/prompt.md` in this repo contains the five headings, `Approve triage`, `Revise triage`, `unknown —`, and the instruction to leave `branch` null. `resolveStagePrompt` already prefers an instance file; keep that test.

`tests/init-task.test.js` gains assertions that new tasks store `approval_requested_at: null` and `blocked.waiting_stage: null`.

---

## 10. Hosted run (1b)

One hosted agent run per GitHub issue event on the writable repository. The run's workspace is this repo.

1. Read the issue title, body, and labels for that event only.
2. Run `init-task`. A duplicate event finds the folder and continues in it.
3. Read `instances/<project>/config.yaml`.
4. Follow the resolved triage prompt.
5. Write the note, post the approval request, and stop.

The run may attach the writable repository as a second checkout. That checkout is never placed under `instances/`. Pushes wait for Design. The approval comment is the only write to the target in this phase.

A duplicate event that finds `approval: pending` may rewrite the note. A duplicate event that finds `approval: approved` stops. A duplicate event that finds `stage: blocked` stops until a person replies.

---

## 11. Docs and template updates in the implementation

- Replace `agents/triage/prompt.md` with §8.
- Note in `agents/README.md` that triage is the Phase 1 prompt and the other stages are still placeholders.
- Add `approval_requested_at` and `blocked.waiting_stage` to `templates/task/status.yaml` and to the object `init-task` writes.
- Document the `triage` script in the README.
- Point the phase map's Phase 1 row at this plan and, once the code lands, at the tests.
- Add ADR-0004, Accepted, covering the note shape, the three risk tokens, and the two comment phrases.
- Leave `docs/hosted-agents.md` as the timeout contract. Phase 1 implements it for triage only.

---

## 12. Implementation checklist (after this plan is approved)

1. Add the failing tests in §9.
2. Add `scripts/lib/triage.mjs`, `postIssueComment`, and `scripts/triage.mjs`.
3. Extend `init-task` and the task template with the two new fields.
4. Replace the triage prompt.
5. Write ADR-0004.
6. Update the README, the phase map, and `agents/README.md`.
7. `npm test` passes. Tests still do not write this checkout's `instances/`.

The hosted run is a follow-up that uses that prompt against one real issue. It is not required for the implementation pull request to merge, and it does not add a GitHub App.

---

## 13. Out of scope

- Design, Implement, and Review behavior, including creating `clearpath/<project>/<short-title>` and opening a draft pull request.
- A model call, a model choice, or a prompt-evaluation harness inside this repository.
- GitHub App or webhook delivery.
- Choosing the credential type for push and pull request.
- Cloning the target into this repo, pushing to upstream, posting to a project board, and merging.
- Deduplicating GitHub comments after a timed-out POST.
- Phase 5.

---

## Approval

Proposed. Approving this pull request accepts §0 and allows the checklist in §12. It does not implement the triage agent.
