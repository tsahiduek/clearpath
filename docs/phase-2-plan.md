# ClearPath Phase 2 Plan — Design

**Status:** Proposed. Implement it only after this plan is accepted. This document does not implement the agent.
**Date:** 6 Dec 2026
**Issue:** [Phase 2 design agent](https://github.com/tsahiduek/clearpath/issues/6)

Approving this plan accepts these records:

| ADR | Decision |
|-----|----------|
| [ADR-0011](../adrs/ADR-0011-design-spec-schema.md) | The design spec is checked markdown rendered from JSON. |
| [ADR-0012](../adrs/ADR-0012-draft-pull-request-review-surface.md) | The draft pull request is where Design is approved. |
| [ADR-0013](../adrs/ADR-0013-design-tools.md) | Design helpers are functions. The CLI calls them. |

The credential type for push and pull request stays open. This plan does not add that ADR. Branch naming stays as `taskBranchName` in `scripts/lib/branch.mjs`.

Phase 2 turns one triaged issue into a design, one branch, and one draft pull request. It starts only when the triage route is `spec` and a person has approved that triage. It does not write product code, merge the pull request, or start Implement.

The agent is the package plus the model call. The package is part of the agent. A step that does not call a model says so.

Phase 1 is accepted and implemented in `pkg/triage`. This plan does not change its routes or its spec comment. After a `spec` route, Phase 1 leaves `stage: triage`, `route: spec`, and `approval: pending`, and the spec comment asks for pull request numbers to link. Design posts its own issue comment asking a person with write access on the target repository for a reply whose first line is `approve`, then reads that reply. The triage comment text stays as Phase 1 specified.

---

## The task folder

The folder is the one Phase 1 created for the issue:

```text
instances/<project>/tasks/<short-title>-<uuid>/
```

`design.md` is created in that folder when Design publishes. Task create writes `status.yaml` and `triage.md` only. `triage.md` stays as triage wrote it. Design does not create `implement.md` or `review.md`. The branch and the draft pull request live on `target.repo_url`. The folder stores the branch name and the pull request URL.

---

## When Design runs

`gate_design` decides. It does not call a model. `publish_design` uses the same check, so a publish skips the gate only in the sense that it runs the check itself.

| Status it returns | When | What is written |
|-------------------|------|-----------------|
| `ready` | `route` is `spec`, `stage` is `triage`, and triage is approved | The approval field, when the approve comment was what proved it |
| `revise` | `stage` is `design` and `approval` is `changes_requested` | Nothing |
| `waiting` | `route` is `spec` and triage is not approved, or the design is published and still `pending` | Nothing |
| `approved` | `stage` is `design` and `approval` is `approved` | Nothing |
| `refused` | `route` is not `spec`, or `stage` is `needs_info`, `done`, `implement`, `review`, or `blocked` | Nothing |

Triage is approved when `approval` is already `approved`, or when an issue comment has a first line `approve` (comparison is case-insensitive), that comment's `created_at` is at or after the task's `updated_at`, and the comment author has write access on `target.repo_url`. The gate then sets `approval: approved` and leaves `stage` at `triage`.

Write access means `GET /repos/{owner}/{repo}/collaborators/{username}/permission` returns `admin`, `maintain`, or `write`. `read`, `triage`, a missing user, and any other value do not count. `author_association` is not the check: an organization member can have read-only access. The same check applies to every `approve` or `revise` comment on the issue and on the pull request, including a reply that clears `blocked`. A comment that fails the check is left unread. It does not approve, and it is not stored as revision text.

A pull request review uses the same permission check on its author. On a public repository GitHub accepts review states `APPROVED` and `CHANGES_REQUESTED` from users who do not have write access, so the review state alone is not the check. A review counts only when its author has `admin`, `maintain`, or `write`. A review whose state is `COMMENTED` is an ordinary comment: it still needs that permission, and its body must use the `approve` or `revise` first line.

These comments are ClearPath's own and are never an approval or a revision, even when the token user has write access: a body that starts with `## Triage approval`, a first line `Design opened a draft pull request:`, a body that starts with `## Design approval`, and a body that starts with `## Design: approval timed out`.

`record.kind` other than `git`, or `record.home` other than `central`, is an error that names the field, before any write. `github.draft_pr_for_design` other than `true` is an error that names the field, before any write.

A refused or waiting gate is a normal stop. The command exits 0. An invalid spec exits non-zero and writes no design.

The task on `main` for Medusa issue 1 is `route: spec` and `approval: pending`. Until an `approve` comment from a user with write access exists, the gate returns `waiting`.

---

## Package

The agent lives in `pkg/design/`, as a Node library. Files are `.js` ES modules, same as `pkg/triage`.

```text
pkg/design/
  index.js
  tools.js
  cli.js
  gate.js
  context.js
  spec.js
  publish.js
  review.js
  timeout.js
  fast-track.js
  github.js
```

`github.js` speaks to the target repository. It uses the same headers, the same `GH_TOKEN` or `GITHUB_TOKEN`, and the same `CLEARPATH_GITHUB_API_BASE` as `pkg/triage/github.js`. It leaves the triage client unchanged. Tests pass a stand-in. They do not call `api.github.com`.

```bash
node pkg/design/cli.js request_triage_approval --project <project> [--issue-number 123] [--post]
node pkg/design/cli.js next_design --project <project>
node pkg/design/cli.js gate_design --project <project> --issue-number 123
node pkg/design/cli.js load_design_context --project <project> --issue-number 123
node pkg/design/cli.js publish_design --project <project> --issue-number 123 --note <file> [--post]
node pkg/design/cli.js read_design_review --project <project> [--issue-number 123]
node pkg/design/cli.js block_design --project <project> [--issue-number 123] [--post]
node pkg/design/cli.js resume_design --project <project> [--issue-number 123]
node pkg/design/cli.js mark_fast_track --project <project> [--issue-number 123]
```

Stdout is the JSON result. A later MCP tool returns that same JSON for the same input.

`npm test` runs the tests. It does not call a model. `npm run eval:design` runs the evals and does call a model. The eval script is absent from `npm test`. CI runs it only when `agents/design/prompt.md` changes, the same way triage evals run.

---

## Same package on a machine and in an automation

ADR-0009 still holds. The design automation is a second module. It is not applied in this phase, because the credential ADR is still open. The files are committed so a later apply has something to point at.

```text
terraform/automations/design/
  versions.tf
  main.tf
  variables.tf
  runner.md.tftpl
  example.tfvars
```

The runner is a short prompt stored at apply time. It is not a copy of `agents/design/prompt.md`. It says:

1. Run `request_triage_approval`, then `read_design_review`, then `block_design`, then `resume_design`, then `mark_fast_track`, then `next_design`, for this project. Pass `--post` to `request_triage_approval` and to `block_design`.
2. When `next_design` returns `none`, stop.
3. Otherwise read `instances/<project>/agents/design/prompt.md` when that file exists, otherwise `agents/design/prompt.md`, and follow it for that issue number.

`request_triage_approval`, `read_design_review`, `block_design`, `resume_design`, and `mark_fast_track` do not call a model. `next_design` does not call a model. It returns the oldest task that needs a model, by `updated_at`, then by lowest issue number:

- `gate_design` would return `ready` (a spec triage that is approved, and no draft pull request yet)
- or `approval` is `changes_requested` and `approvals/design-revision-*.md` exists

A `changes_requested` task with no revision file is skipped. It stays `changes_requested`, and its `updated_at` stays put, so a later task can be picked. A task that is `waiting`, `approved`, `blocked`, or `refused` is not returned.

A person on a laptop runs the same commands. The cron is the only difference. `git_branch` defaults to `main`. Applying needs `CURSOR_TOKEN` and is done by the person who holds it. This phase does not apply it.

---

## Context the model reads

`load_design_context` reads the task folder and the issue. It writes nothing. It returns:

| Field | Source |
|-------|--------|
| `issue_number`, `issue_url`, `title` | `status.yaml` and the issue |
| `triage_markdown` | `triage.md` |
| `route`, `stage`, `approval`, `branch`, `draft_pr_url` | `status.yaml` |
| `default_branch` | instance config |
| `revision` | The newest `approvals/design-revision-*.md` when `approval` is `changes_requested`. Otherwise `null`. If that approval is set and the file is missing, the value is `null` and `publish_design` writes nothing |

The prompt tells the model to take the problem and the constraints from that triage, including the affected areas, the risk, and the suggested approach.

---

## Spec

The model writes UTF-8 JSON:

```json
{
  "problem": "Drawer and FocusModal close buttons have no accessible name.",
  "constraints": "Name the two existing buttons. Leave pointer behavior unchanged.",
  "proposed_change": "Set the accessible name Close on both IconButtons.",
  "areas": ["packages/design-system/ui/src/components/drawer/drawer.tsx — close button"],
  "tests": ["The drawer close button exposes the name Close."],
  "risks": []
}
```

`publish_design` checks the note with ADR-0011. A failed check exits non-zero and leaves `design.md`, `branch`, and `draft_pr_url` as they were.

The rendered file is UTF-8 LF with a trailing newline:

```markdown
# Design

Issue: https://github.com/example/acme/issues/123
Triage: instances/acme/tasks/<short-title>-<uuid>/triage.md
Task: <uuid>

## Problem

Drawer and FocusModal close buttons have no accessible name.

## Constraints

Name the two existing buttons. Leave pointer behavior unchanged.

## Proposed change

Set the accessible name Close on both IconButtons.

## Areas to touch

- packages/design-system/ui/src/components/drawer/drawer.tsx — close button

## Test plan

- The drawer close button exposes the name Close.

## Remaining risks

None.
```

The `Triage:` line is the link back to the triage. The package writes it from the task folder path. `Issue:` comes from `status.yaml`. `Task:` is the task UUID.

Heading order is fixed. `areas` and `tests` render as a bullet list. An empty `risks` list renders `None.` A non-empty list renders bullets.

`publish_design` also reads `triage.md` and requires its Route section to be `spec`. A mismatch writes nothing.

---

## Branch and draft pull request

`publish_design` lists branch names on the target and calls `taskBranchName` before it writes `design.md`. The name is `clearpath/<project>/<short-title>`. The suffix `-<first 8 characters of the uuid>` appears only when that name is already taken. When the suffixed name is taken too, `taskBranchName` throws and Design writes nothing, including no `design.md`.

The branch is created through the GitHub Git Data API, without a clone:

1. Read the default-branch tip and its tree.
2. Create one commit with that tree, that tip as the only parent, and the message `Design for #<issue number>`.
3. Create `refs/heads/<branch>` at that commit.

The pull request is then:

| Field | Value |
|-------|--------|
| Title | `Design: <issue title>` |
| Body | The exact `design.md` text |
| Base | `target.default_branch` |
| Head | The branch name |
| Draft | true |

`status.yaml` then has `stage: design`, `approval: pending`, `route: spec`, `branch` set, and `draft_pr_url` set. `blocked.*` stays null.

Write order:

1. Pass the gate and the spec check. A failure here writes nothing, except the gate's `approval: approved` when an approve comment was found.
2. Resolve the branch name when `status.branch` is null. A throw from `taskBranchName` writes nothing.
3. Write `design.md`.
4. When `branch` is null, create the branch, then store the name.
5. When `draft_pr_url` is null, open the draft pull request, then store the URL, `stage`, and `approval: pending`.
6. When `--post` is set, post each comment that is not already on GitHub. The approval request is missing when the pull request has no comment that starts with `## Design approval`. The issue pointer is missing when the issue has no comment that starts with `Design opened a draft pull request:`.
7. Write `approvals/design-request-<yyyyMMddTHHmmssZ>.md` after those posts succeed. When `--post` is omitted, write that snapshot here and do not post.

A GitHub failure after step 3 keeps `design.md`. A retry reuses a stored `branch` and a stored `draft_pr_url`. It does not create a second branch or a second pull request. A failed comment post exits non-zero and leaves the snapshot unwritten. The next `publish_design --post` sends only the missing comment.

An empty title uses `Design: <short-title>`.

### Comments when `--post` is set

On the pull request:

```markdown
## Design approval

The design is in this pull request's body and in the task folder.

A person with write access to this repository can reply `approve` to accept this design.
Reply `revise` and then what should change, to send it back.
Comments from other people are not an approval and are not a revision.

Design does not merge this pull request.
After you approve it, ClearPath adds clearpath:fast-track and leaves this pull request open so implementation can commit here.
```

On the issue, one comment:

```markdown
Design opened a draft pull request: <draft_pr_url>
Approval is on that pull request.
```

Without `--post`, the pull request is still opened and the snapshot is still written. The two comments are not sent.

### Snapshot

`approvals/design-request-<yyyyMMddTHHmmssZ>.md` contains the approval-request comment and the full `design.md`. The timestamp is UTC.

---

## Review, revision, timeout

### Reading the review

`read_design_review` looks at pull-request reviews and comments created after the task's `updated_at`. It ignores the ClearPath comments listed above. It does not call a model.

| What it finds | Result |
|---------------|--------|
| Nothing | `{ "status": "waiting" }` for that issue. Status is unchanged. |
| Review state `APPROVED` from a user with write access, or an `approve` comment from a user with write access | Sets `approval: approved`. Leaves `stage` at `design`. |
| Review state `CHANGES_REQUESTED` from a user with write access, or a `revise` comment from a user with write access | Sets `approval: changes_requested` and writes `approvals/design-revision-<yyyyMMddTHHmmssZ>.md`. |

`approve` and `revise` match the whole first line after trimming, case-insensitive. `approve the design` does not count.

When more than one qualifying comment or review is newer than `updated_at`, the newest wins. A comment uses `created_at`. A review uses `submitted_at`. When two share that timestamp, `revise` or `CHANGES_REQUESTED` wins over `approve` or `APPROVED`. `resume_design` uses this same rule.

The revision file is the text the next design pass must follow. A `revise` comment stores the body after the first line. A `CHANGES_REQUESTED` review stores the review body. Both require the author's write access. A review is not an issue comment, so the review body is copied on its own. An empty body still writes the file, with the single line `(no text)`. `load_design_context` reads the newest of these files. It does not look only at issue comments.

### Revision

A picked revision runs the model again. The model follows the revision file. `publish_design` updates `design.md` and the pull request body, writes a new snapshot, and sets `approval` back to `pending`. The branch name and `draft_pr_url` stay. The empty commit is not repeated. When `approval` is `changes_requested` and the revision file is missing, `publish_design` writes nothing. `next_design` does not pick that task.

### Timeout

`block_design` does not call a model. For a task with `approval: pending` and a `draft_pr_url`, when `stage` is `design` and the elapsed time from `updated_at` is greater than or equal to `github.approval_timeout_hours` (default 72), it does the following. When `stage` is already `blocked` and the timeout comment is absent, it starts at step 3.

1. Sets `stage: blocked` when it is not already blocked. Leaves `approval` as `pending`.
2. Sets `blocked.reason` to `approval timeout`, `blocked.decision` to `approve this design or ask for a revision`, `blocked.who_must_answer` to `a person with write access to the target repository`, and `blocked.choices` to exactly `approve` and `revise`.
3. When `--post` is set and the pull request has no comment that starts with `## Design: approval timed out`, posts that comment.
4. Writes `approvals/design-timeout-<yyyyMMddTHHmmssZ>.md` after that post succeeds. When `--post` is omitted and that snapshot is absent, writes it in this step and does not post.

```markdown
## Design: approval timed out

Decision: approve this design or ask for a revision.
Who must answer: a person with write access to the target repository.
Choices:
1. approve
2. revise

The task folder, the branch, and this draft pull request stay.
```

The branch, the draft pull request URL, and the task folder stay. A later run that finds the timeout comment does not post again. A later `--post` run that finds `stage: blocked` and no such comment posts once.

A task one minute inside the window is left pending.

### Reply while blocked

`resume_design` reads comments and reviews created after `updated_at`, ignoring the timeout comment. No reply leaves the task blocked. The timeout comment names two choices, `approve` and `revise`. A reply that is one of those choices, from a user with write access, clears `blocked.reason`, `blocked.decision`, `blocked.who_must_answer`, and `blocked.choices` to null, and sets `stage` back to `design`. Any other reply, including a note from a user with write access, leaves the task blocked and writes no revision file. The same rule is what `read_design_review` uses while the design is pending.

| Reply | `approval` | What the runner does next |
|-------|------------|---------------------------|
| First line `approve`, or review state `APPROVED`, from a user with write access | `approved` | Stops for this issue. The design file stays. |
| First line `revise`, or review state `CHANGES_REQUESTED`, from a user with write access | `changes_requested` | Writes the same revision file as `read_design_review`. `next_design` can pick it. |
| Any other reply, including from a user with write access | unchanged | The task stays blocked. No revision file is written. |

### Asking for triage approval

`request_triage_approval` does not call a model. For each task with `route: spec`, `stage: triage`, and `approval: pending`, when no qualifying `approve` comment exists:

- If an issue comment already starts with `## Triage approval`, it leaves the issue alone.
- Otherwise it writes `approvals/triage-approval-request-<yyyyMMddTHHmmssZ>.md`. When `--post` is set, it posts this comment once on the issue:

```markdown
## Triage approval

The route is spec. Design has not opened a pull request.

A person with write access to this repository replies with a comment whose first line is approve, to start Design.
Comments from other people do not start Design.
```

A second run sees that heading and does not post again. `branch` and `draft_pr_url` stay null. Phase 1's spec comment is not edited.

### Fast-track

`mark_fast_track` does not call a model and does not call the merge API. When `approval` is `approved`, `draft_pr_url` is set, and that pull request is still open, it adds `clearpath:fast-track` to the issue. `stage` stays `design`. The pull request stays open and draft so Implement can push commits onto this branch and this pull request.

The system plan says the label is added when the pull request merges. Merging now would close the only pull request before those commits exist, and the task has one branch. This plan adds the label on approval instead. The person merges that pull request after Review.

A pull request that is already merged does not get the label. The tool returns `{ "status": "merged" }` and leaves the issue unchanged. An open pull request whose approval is still `pending` does not get the label.

---

## Prompt

Implementation replaces `agents/design/prompt.md`. Until this plan is accepted, that file stays the Phase 0 placeholder.

The prompt is the model step only. The gate, the branch, the pull request, the timeout, and the label are `pkg/design`.

The prompt says: you have one issue number; run `gate_design`; stop unless the status is `ready` or `revise`; run `load_design_context`; when the status was `revise`, follow `revision` and stop if it is null; write the spec JSON from that triage; run `publish_design`; do not merge; do not add `clearpath:fast-track`; do not edit `triage.md`, `implement.md`, or `review.md`; do not open a second pull request; do not create a second branch.

An instance may replace the file with `instances/<project>/agents/design/prompt.md`. The tests check the platform file. The existing prompt-resolution test already checks that the instance file wins.

---

## Tests

`tests/design.test.js`, on a temporary root, after `init-instance` and a task whose `route` is `spec`. No model. GitHub is a stand-in.

1. An approved `spec` task renders `design.md` with the headings in order, a `Triage:` line pointing at that task's `triage.md`, and `Issue:` and `Task:` lines. `risks: []` renders `None.`
2. A note missing `problem`, `constraints`, `proposed_change`, `areas`, or `tests` writes nothing and creates no branch and no pull request. The command exits non-zero.
3. The branch name is `clearpath/<project>/<short-title>` when the stand-in does not already have it. `status.branch` is that name. `draft_pr_url` is the stand-in URL. `stage` is `design`. `approval` is `pending`.
4. When `clearpath/<project>/<short-title>` already exists, the name gains `-<first 8 characters of the uuid>`. When that suffixed name also exists, nothing is written, including no `design.md`.
5. The draft pull request body equals `design.md`. The pull request is draft. The base is the default branch. The head is the branch name. The stand-in received one empty commit whose tree is the default-branch tree.
6. A second publish while `approval` is `pending` does not create a second branch or a second pull request. With `--post`, if the pull request has no comment that starts with `## Design approval`, that call posts the missing comment and still does not open another pull request.
7. `approval: pending` and no `approve` comment: `gate_design` returns `waiting`, `publish_design` writes nothing, and `branch` and `draft_pr_url` stay null. The command exits 0.
8. `route` of `needs_info`, `already_resolved`, or `duplicate` returns `refused` and writes nothing.
9. An issue comment `approve` at or after `updated_at`, from a user whose permission is `write`, `maintain`, or `admin`, makes the gate return `ready` and sets `approval: approved` while `stage` stays `triage`. The same comment from `read`, `triage`, or a missing user does not. A comment `approve the design` does not. `author_association` is not consulted.
10. `stage: design` and `approval: changes_requested`, with a revision file, updates `design.md` and the same pull request body, keeps the branch and the URL, sets `approval` back to `pending`, and does not create another empty commit. The same state with no revision file writes nothing.
11. With the clock at exactly `approval_timeout_hours` after `updated_at`, `block_design --post` sets `stage: blocked`, fills the four `blocked` fields, stores exactly the choices `approve` and `revise`, names a person with write access as who must answer, posts one comment, and keeps `branch` and `draft_pr_url`. A later call does not post again once that comment exists. A later `--post` call posts once when `stage` is `blocked` and the comment is absent. One minute earlier, the task stays `pending`.
12. `resume_design` with no reply leaves the task blocked. A reply `approve`, or a review state `APPROVED`, from a user with write access clears `blocked.*`, sets `stage: design` and `approval: approved`, and leaves `design.md` unchanged. A reply `revise` plus text, or a review state `CHANGES_REQUESTED`, from a user with write access clears `blocked.*`, sets `approval: changes_requested`, and writes a revision file whose body is that text. Any other reply, including a note from a user with write access, leaves the task blocked and writes no revision file. The same replies and reviews from a user without write access leave the task blocked and write no revision file. When both an approval and a revision are newer than `updated_at`, the newer timestamp wins, and equal timestamps choose the revision.
13. `read_design_review` sets `approval: approved` on an `APPROVED` review or an `approve` comment only when the author has write access. A `revise` comment and a `CHANGES_REQUESTED` review each set `changes_requested` and write a revision file only when the author has write access. The review file's body is the review body, and `load_design_context` returns that body. When both an approval and a revision are newer than `updated_at`, the newer timestamp wins, and equal timestamps choose the revision. An `APPROVED` review, a `CHANGES_REQUESTED` review, or an `approve` or `revise` comment from a user without write access returns `waiting` and writes no revision file. Another comment returns `waiting`.
14. `mark_fast_track` adds `clearpath:fast-track` when `approval` is `approved` and the pull request is open. `stage` stays `design` and `draft_pr_url` stays. The stand-in records no merge call. An open pull request with `approval: pending` gains no label. A merged pull request gains no label and the tool returns `merged`.
15. `publish_design` does not add `clearpath:fast-track` and does not change `triage.md`.
16. `record.kind` other than `git`, `record.home` other than `central`, or `github.draft_pr_for_design` other than `true`, exits with an error that names the field, before any write.
17. The approvals snapshot contains the design text and the approval-request comment.
18. A failed pull-request create after `design.md` is written keeps the file and the branch name, leaves `draft_pr_url` null, and a retry opens one pull request on that same branch.
19. The platform prompt contains the six section names, tells the agent to stop unless the gate is `ready` or `revise`, tells it to stop when a revision has no `revision` text, and tells it not to merge and not to add `clearpath:fast-track`.
20. `request_triage_approval --post` on an unapproved spec posts one issue comment that tells a person with write access to reply with a first line `approve`, writes a snapshot, and leaves `branch` and `draft_pr_url` null. A second call does not post again. The Phase 1 spec comment text is not changed.
21. `next_design` skips a `changes_requested` task that has no `approvals/design-revision-*.md` and returns the next eligible task. The skipped task stays `changes_requested`.

---

## Evals

`evals/design/cases/` holds fixtures: a `triage.md` whose route is `spec`, and the issue title. Each fixture names an area the design must mention.

`npm run eval:design` sends each fixture through the design prompt and checks the JSON. It is not part of `npm test`. CI runs it only when `agents/design/prompt.md` changes.

An eval fails when `problem`, `constraints`, or `proposed_change` is empty, when `areas` or `tests` is empty, or when no area mentions the fixture's area.

---

## Docs and template updates in the implementation

- Replace `agents/design/prompt.md`.
- Add `pkg/design/` and the `design` npm script.
- Add `terraform/automations/design/`. Leave apply to the person who holds `CURSOR_TOKEN`.
- Add `evals/design`, `npm run eval:design`, and a workflow that matches `.github/workflows/eval-triage.yml`.
- Point the phase map, the architecture page, and `agents/README.md` at the accepted plan.
- Mark ADR-0011, ADR-0012, and ADR-0013 Accepted.
- In `docs/hosted-agents.md`, say a person or a schedule runs `pkg/design`, and that hosted apply waits on the credential ADR.

`templates/task/status.yaml` already has the fields this phase fills. `templates/task/design.md` remains the shape reference. Task create does not copy it. `publish_design` creates `design.md`, and creates `approvals/` when that directory is absent.

## Implementation checklist (after this plan is approved)

1. Add the failing tests above.
2. Add `pkg/design` and the `design` npm script. Leave `pkg/triage` behavior unchanged.
3. Replace the design prompt.
4. Add `evals/design` and `npm run eval:design`.
5. Add `terraform/automations/design/`. Do not apply it.
6. Mark ADR-0011, ADR-0012, and ADR-0013 Accepted.
7. `npm test` passes and does not call a model. Tests do not write this checkout's `instances/`.

## Out of scope

- Implementing the product change, writing `implement.md`, and starting Phase 3.
- Merging the draft pull request.
- Choosing the credential type, adding a GitHub App, or applying the design Terraform.
- Cloning the target into ClearPath, or committing `design.md` into the target repository.
- Restarting triage from a `revise` comment on the issue. Design only reads `approve` there.
- A lock service for two design runs that both see `branch: null`. A retry that finds `branch` or `draft_pr_url` already set reuses them.
- `record.home` of `dedicated` or `target`.
- Running the evals in `npm test`.
- A hosted MCP server. `pkg/design/tools.js` is the list that server would wrap.
- Editing the committed Medusa task folder.

## Approval

Proposed. ADR-0011, ADR-0012, and ADR-0013 are proposed with this plan. Accepting the plan accepts those records. This document does not implement the agent.
