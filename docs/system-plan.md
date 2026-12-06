# ClearPath system plan

**Status:** Phase 0 is done on `main`. Phases 1–4 are the core path. Phase 5 is a stretch and is not required for that path.
**Date:** 2 Dec 2026 (America/Los_Angeles)
**Repo:** [tsahiduek/clearpath](https://github.com/tsahiduek/clearpath), MIT. Local checkout `~/dev/clearpath`.

This is the plan for the whole delivery system. Phase 0's scaffold, schemas, and init scripts are specified in [phase-0-plan.md](phase-0-plan.md) and are already in this repository. Later phases start from this document, in plan mode, with tests first. An approved phase plan, when one is written, is committed under `docs/` before that phase's code.

---

## 1. Purpose

ClearPath is a delivery-system template. It turns a GitHub issue into a reviewed, merge-ready pull request and pulls a person in only when a decision matters.

Agents write a complete deliverable, ask for approval with the full context, and continue only after explicit approval. It is not a CI pipeline.

The platform template is this repository. A target application stays in its own repository. An instance is a folder in this repository that points at that external repository.

Every phase starts with tests. The output of one phase is the input of the next. Architecture Decision Records live in `adrs/` and are numbered one by one as decisions are made. A phase may contain several.

---

## 2. Locked decisions

These are already decided. Later phases use them as they are.

| Topic | Decision |
|-------|----------|
| Platform repo | Public [tsahiduek/clearpath](https://github.com/tsahiduek/clearpath), MIT. Local checkout `~/dev/clearpath`. |
| Instance data | Lives in this repo under `instances/<project>/`. The target app repo is external. Config stores URLs only. |
| Example target | Medusa is an example of an external app (`instances/medusa/` pointing at that app's repo). It is not a built-in instance, and this repo does not ship `instances/medusa/`. |
| Naming | Instance folder is the project name. Task folder is `<short-title>-<uuid>`. Branch is `clearpath/<project>/<short-title>` on the writable target. |
| Stage prompts | `agents/<stage>/prompt.md`. An instance may override that file with `instances/<project>/agents/<stage>/prompt.md`. There is no `/prompts` directory. |
| Issue intake | One hosted agent run per GitHub issue event. That run handles only that issue. |
| Task create | Idempotent on the GitHub issue number recorded in `status.yaml`. A duplicate event finds the task and exits 0. |
| Approval timeout | Sets the task `blocked`, posts one comment, and stops. The task folder, branch, and draft pull request stay. A human reply clears `blocked` and restarts the stage. |
| Plans | Live in `docs/` in this repo. |
| Next phase | Always a GitHub issue on this repo, so an agent can be invoked here. |
| Tooling | Node.js ESM, npm, Vitest, YAML config. |
| Auth | URLs only in the repo. Push and pull requests go only to the writable target. Credentials live in GitHub Actions or Cursor secrets. The credential type is a later ADR. |
| Templates | Instance init copies `/templates/instance`. Task init copies `triage.md` from `/templates/task` and writes `status.yaml`. An instance may override either template. Template updates do not rewrite existing instances (ADR-0002). |
| ADRs | Platform ADRs in `adrs/`. Instance notes in `instances/<project>/memory/decisions.md`. |

---

## 3. How a task moves

```text
GitHub issue
    │  one hosted run for that event
    ▼
init-task (idempotent on issue number)
    │
    ▼
Triage  → triage.md  → human approval
    ▼
Design  → design.md + branch + draft pull request → human approval
    ▼
Implement → code and tests on the branch, implement.md → human approval
    ▼
Review/Release → review.md, merge-ready or needs a person → final human approval
    ▼
Person merges the target pull request. Stage becomes done.
```

A stretch personal bot (Phase 5) can sit beside this path. The path does not depend on it.

Two roots, always:

| Root | What it holds |
|------|----------------|
| This repo | Instance config, task folders, stage deliverables, ADRs, plans |
| Writable target repo | Product code, the task branch, the draft pull request |

`instance.repo_url` is the git repository that holds the instance. `target.repo_url` is the app repository. The app checkout is never nested under `instances/`.

### Instance

A person runs instance init once per target:

```bash
npm run init:instance -- \
  --name <project> \
  --instance-repo-url <instance-repo-url> \
  --target-repo-url <app-repo-url> \
  --display-name "<display name>"
```

That creates `instances/<project>/` with `config.yaml`, `memory/`, `rules/`, `agents/`, and `tasks/`. Init asks GitHub for the default branch of the writable URL. Any GitHub repository is handled the same way. Init does not clone.

`config.yaml` records `github.approval_timeout_hours` (template default 72). `instance.repo_url` holds the instance. `target.repo_url` is the app repository.

### Task

Task folders are created by the hosted run, not by a person and not by a poller.

```bash
npm run init:task -- \
  --project <project> \
  --issue-number 123 \
  --issue-url <target-repo-url>/issues/123 \
  --short-title <short-title>
```

`<short-title>` is kebab-case from the issue title, at most 40 characters. It leads the folder name. The UUID is the durable id and the suffix.

Path: `instances/<project>/tasks/<short-title>-<uuid>/`

| Path | Purpose |
|------|---------|
| `status.yaml` | Stage, approval, issue number, branch, draft PR URL, blocked fields, timestamps |
| `triage.md` | Phase 1 deliverable |
| `design.md` | Phase 2 deliverable |
| `implement.md` | Phase 3 change summary |
| `review.md` | Phase 4 verification summary |
| `approvals/` | Snapshots of approval requests and human replies |
| `artifacts/` | Extra outputs |

Task create writes `status.yaml` and `triage.md`. The other notes and `approvals/` appear when that stage runs.

`status.yaml` fields used by every stage:

```yaml
stage: triage          # triage | design | implement | review | done | blocked
approval: pending      # pending | approved | changes_requested
issue_number: 123      # idempotency key
branch: null           # set in Design
draft_pr_url: null     # set in Design
blocked:
  reason: null
  decision: null
  who_must_answer: null
  choices: null        # exactly two choices when blocked
```

On create, `stage` is `triage`, `approval` is `pending`, and `branch` and `draft_pr_url` are null. Task create scans `tasks/*/status.yaml` for `issue_number`. A match exits 0 and leaves the folder unchanged.

### Branch

Created during Design, on the writable target only:

```text
clearpath/<project>/<short-title>
```

If that name already exists, append `-<first 8 characters of the uuid>`. Leave the name unsuffixed when it is free. `scripts/lib/branch.mjs` implements this. One branch per task.

### Stage instructions

The run reads `instances/<project>/agents/<stage>/prompt.md` when that file exists, otherwise `agents/<stage>/prompt.md`.

Phase 0 left placeholder prompts. They do not run a stage, post a comment, or edit `status.yaml`. Each later phase replaces the placeholder for its stage.

### Building ClearPath itself

Product tasks start from issues on the writable target. Work on ClearPath itself starts from issues on this repo. Each next phase is one of those issues. Agents are invoked on this repo. Approved plans are committed under `docs/`.

---

## 4. Human approval

Every stage uses the same loop. Phase 0 stored the fields and the contract. Stage agents enforce it from Phase 1 on.

1. The agent writes a complete deliverable into the task folder and a snapshot under `approvals/`.
2. The agent asks for approval on GitHub, with the deliverable and the decision in the comment.
3. Surfaces:
   - Triage asks on the issue (no pull request exists yet).
   - Design, Implement, and Review ask on the draft pull request. The issue stays the place for the task's conversation.
   - A project board is available when `github.projects_enabled` is true. It does not replace the comment.
4. Explicit approval sets `approval: approved` and is the only way into the next stage.
5. A revision comment sets `approval: changes_requested`, restarts that same stage with the comment, and the updated deliverable returns `approval` to `pending`.
6. The next stage does not start while approval is pending or changes have been requested.

### Timeout

When `approval_timeout_hours` passes with no approval, the run does all of the following and then stops:

1. Post one comment. The comment names the blocked decision, who must answer, and two choices.
2. Set `stage: blocked`. Leave `approval` as it was. Fill `blocked.reason`, `blocked.decision`, `blocked.who_must_answer`, and `blocked.choices`.
3. Keep the task folder, the branch, and the draft pull request.

There is no second comment for the same timeout and no background retry.

When a person replies while the task is blocked:

1. Clear `blocked.*` back to null.
2. Set `stage` back to the stage that was waiting.
3. Restart that stage with the reply as new context.

---

## 5. Where the repository stands

```text
adrs/             ADR-0001, ADR-0002, ADR-0003, template
agents/           triage, design, implement, review — prompt.md per stage
scripts/          init-instance.mjs, init-task.mjs, branch naming
instances/        empty until a person inits a project
templates/        instance and task trees
docs/             this plan, the Phase 0 plan, the proposed Phase 1 plan, architecture, config, hosted agents
tests/            Vitest for init, branch names, and prompt paths
.github/workflows CI runs npm test on push and pull request
```

Supporting docs: [architecture](architecture.md), [instance config](instance-config.md), [hosted agents](hosted-agents.md), [phase map](phase-map.md), [Phase 0 plan](phase-0-plan.md), [Phase 1 plan](phase-1-plan.md), [Phase 2 plan](phase-2-plan.md) (proposed).

---

## 6. Phase 0 — Platform template, instance model, initialization

**Done on `main`.** Landed in [pull request #1](https://github.com/tsahiduek/clearpath/pull/1).

### 0a. Local

Inputs: none. This was the greenfield template.

Outputs, all present:

- Repository structure, MIT license, Node ESM package, Vitest, GitHub Actions `test.yml`
- ADR template, ADR-0001 (standalone template, no platform-wide managed configuration), ADR-0002 (overridable instance and task templates), ADR-0003 (instance data stays in this repo)
- `init-instance` (a person, once) and `init-task` (idempotent on issue number)
- Task and instance templates, including `triage.md`, `design.md`, `implement.md`, `review.md`, and `status.yaml`
- Tests that create an instance, create a task, reject a second folder for the same issue number, and leave `branch` null

### 0b. Hosted

The hosted model is documented in [hosted-agents.md](hosted-agents.md), and task create already behaves as that model requires: one issue, one folder, a duplicate event exits 0.

Event delivery is not wired. There is no GitHub App and no webhook. That wiring arrives with the first hosted agent, Phase 1b, because Phase 0 had no stage agent to invoke.

Phase 0 does not run Triage, Design, Implement, or Review. The files under `agents/` are placeholders.

---

## 7. Phase 1 — Triage

**Kickoff:** [Phase 1 triage agent](https://github.com/tsahiduek/clearpath/issues/2), on this repo.

**Design:** [phase-1-plan.md](phase-1-plan.md) (accepted). This section stays the phase boundary. That plan is the contract for the note, the three routes, the selector, and the tests. It does not implement them.

The agent lives in `pkg/triage`. In generic mode it takes the oldest open issue that has no `clearpath:` label, or that has `clearpath:ready-for-triage`. An empty list exits 0 with no model call. The route is `needs_info`, `already_resolved`, `spec`, or `duplicate`. A duplicate is closed with a reference to the older issue. The decisions are ADR-0004 through ADR-0008. The contract is [phase-1-plan.md](phase-1-plan.md).

### Inputs

- The issue number the command printed, or the issue number a person passed
- Issue title, body, and labels
- Open pull requests that do not mention any issue, listed by the command
- `instances/<project>/config.yaml`
- The existing task folder, when this issue was triaged before

### Outputs

`triage.md` in that task folder, with one route. The code sets the matching `clearpath:` label and posts one issue comment.

`spec` does not open a pull request. Design does that later. `already_resolved` closes the issue. `needs_info` leaves it open until the requester answers or the janitor closes it after 5 days.

A manual re-run uses the same folder. It does not create a branch or a second pull request.

### 7a. Local

The test list is in [phase-1-plan.md](phase-1-plan.md). Tests run against a temporary ClearPath root. They do not write the real `instances/` tree.

Then replace `agents/triage/prompt.md`. An instance override at `instances/<project>/agents/triage/prompt.md` still wins.

### 7b. Hosted

One selector run prints one issue number. One agent run triages that issue, writes `triage.md`, and stops. A manual run is given the issue number and uses the existing folder.

The run's workspace is this repo. It may attach the writable target as a second checkout so triage can name real areas. That checkout is never placed under `instances/`.

### Done when

Local tests pass. A local run writes a complete `triage.md`, sets one route label, and posts one comment. A re-run of an issue that already has a design pull request URL keeps that URL.

---

## 8. Phase 2 — Design

**Kickoff:** [Phase 2 design agent](https://github.com/tsahiduek/clearpath/issues/6), on this repo.

**Design:** [phase-2-plan.md](phase-2-plan.md) (proposed). This section stays the phase boundary. That plan is the contract for the spec, the branch, the draft pull request, and the tests. It does not implement them.

The design agent turns a triage whose route is `spec` into a design, a branch, and one draft spec pull request. A person approves that pull request. Design adds the label `clearpath:fast-track` when that approval is recorded, and leaves the pull request open. The label means implementation may start on that same branch and pull request. The person merges it after Review. The phase plan is the contract for that timing: merging at approval time would close the only pull request on the task branch.

### Inputs

- `triage.md` whose route is `spec`
- Instance config and the task UUID
- The same task folder, with `route: spec`

### Outputs

- `design.md` in the task folder
- Branch `clearpath/<project>/<short-title>` on the writable target, with the UUID suffix only on collision
- A draft pull request whose body carries the design
- `status.yaml` updated with `branch`, `draft_pr_url`, `stage: design`, `approval: pending`
- Approval request on the draft pull request
- Snapshot under `approvals/`

`design.md` covers the problem and constraints from triage, the proposed change, the areas to touch, the test plan, and the remaining risks. [ADR-0011](../adrs/ADR-0011-design-spec-schema.md) is the proposed schema for that shape.

### 8a. Local

Plan mode, tests first.

Tests:

- Design spec structure, including the sections above and a link back to the approved triage
- Branch name matches `clearpath/<project>/<short-title>`, and the 8-character UUID suffix appears only when that name is taken
- Draft pull request body contains the design
- Design does not run when triage is unapproved
- Timeout sets `blocked` and keeps the branch and the draft pull request

Then replace `agents/design/prompt.md`.

### 8b. Hosted

The same steps against the real writable repository: create the branch, push the design commit if the design lives in-repo as well as in the pull request body, open the draft pull request, and request approval. The phase plan resolves that condition: the design stays in the task folder and the pull request body. The branch commit is empty so GitHub can open the pull request. The target repository does not receive a copy of `design.md`. Pushes go only to the writable target. Credentials come from GitHub Actions or Cursor secrets, under the auth ADR. Until that ADR exists, hosted push stays behind it; local tests can use a stand-in, as Phase 0 tests do for the GitHub API.

### Candidate ADRs

Proposed with the Phase 2 plan, and accepted when that plan is accepted:

- [ADR-0011](../adrs/ADR-0011-design-spec-schema.md) — design spec schema
- [ADR-0012](../adrs/ADR-0012-draft-pull-request-review-surface.md) — draft pull request as the design review surface
- [ADR-0013](../adrs/ADR-0013-design-tools.md) — design helpers are functions, and the CLI is the adapter

Auth for push and pull request stays a later ADR. Phase 2 does not choose it. The branch name is already locked. An ADR records it only if Phase 2 has to change it.

### Done when

Local tests pass. A local run produces `design.md`, the branch name, and a draft pull request body. The hosted run opens that draft pull request on the writable target and waits for approval.

---

## 9. Phase 3 — Implement

The implement agent writes the code the approved design describes, on the task branch.

### Inputs

- Approved `design.md`
- Existing branch and draft pull request
- Task folder

### Outputs

- Code and tests committed on the task branch
- The draft pull request updated with those commits
- `implement.md`: what changed, how it was tested, and what is left
- Approval request on the pull request
- Snapshot under `approvals/`

The agent keeps the checkpoints it needs to revise from a review comment without throwing away the branch.

### 9a. Local

Plan mode, tests first.

Tests:

- Focused tests for the sample change the design describes
- The existing ClearPath suite still passes
- `implement.md` records the change summary and points at the branch
- Implement does not run when design is unapproved
- A revision comment restarts implement on the same branch and updates `implement.md`
- Timeout keeps the branch and the pull request

The sample change is a small, real edit in a temporary checkout of a target, or a fixture that stands in for one. It is not a Medusa tree inside this repo.

Then replace `agents/implement/prompt.md`.

### 9b. Hosted

The hosted run implements on the remote branch, pushes to the writable target, updates the pull request, and asks a person to review the code. Same credential rule as Phase 2.

### Candidate ADRs

- Model choice for implementation, if more than one model is in play
- Checkpoint and rollback policy
- How implementation comments are folded back into the branch

### Done when

The sample change is on the branch with its tests passing, `implement.md` is filled in, and the pull request asks for human review.

---

## 10. Phase 4 — Review and release

The review agent checks the finished pull request and asks for the final human decision. A person merges. The agent does not merge.

### Inputs

- The implemented pull request, including its diff
- CI status, or local mocks of those signals
- `triage.md`, `design.md`, and `implement.md`

### Outputs

- `review.md`: what was verified, which signals passed or failed, and the recommendation
- Status on the task: `merge-ready`, or `needs-human` with the decision, the context, and the choices
- A final approval request
- After the person approves, `stage: done` and `approval: approved`
- Snapshot under `approvals/`

`merge-ready` means the agent found no blocking gap. It is not a merge. `needs-human` means a person has to decide before anything else happens. Either way the agent stops at the approval request.

### 10a. Local

Plan mode, tests first.

Tests:

- Passing signals produce a merge-ready summary and an approval request
- A failing required signal produces `needs-human` with the failing signal named
- Review does not run when implement is unapproved
- Approval of a merge-ready review sets `stage: done`
- Timeout keeps the pull request and does not merge
- No test path merges the pull request

Then replace `agents/review/prompt.md`.

### 10b. Hosted

The hosted run reads the live CI status, writes `review.md`, comments on the pull request, and sets the task status. The person merges on the writable target after approving.

### Candidate ADRs

- Which signals are required (tests, and any later target checks)
- Escalation criteria for `needs-human`
- Final merge policy: a person merges after review approval

### Done when

Local tests cover both recommendations. A hosted run posts the verification and the final approval request, and leaves the merge to the person.

---

## 11. Phase 5 — Personal bot (stretch)

Not part of the core path. Phases 1–4 are complete without it.

A personal Grok bot reads the task folders and GitHub activity for one engineer's areas and keeps a private continuity: a digest of what is in flight, and a memory of decisions and exceptions that engineer has already made.

### Inputs

- Task folders under the instances that engineer cares about
- GitHub activity on those tasks (issue comments, review comments, pull request state)

### Outputs

- A personal digest
- A memory of decisions and exceptions for that engineer

The bot reads ClearPath artifacts. It does not take a stage's approval, does not push to a target, and does not merge.

### 5a. Local

Plan mode, tests first. Tests should show that a fixture task folder and a fixture comment produce a digest entry, and that a recorded decision is still there on the next run.

### 5b. Hosted

The hosted bot runs for one engineer and keeps that digest current as tasks move. Personal memory stays with the engineer. It is not written into another project's `memory/decisions.md` unless that engineer puts it there.

### Done when

A local run produces a digest from fixture tasks. The core Triage → Review path still works with the bot absent.

---

## 12. Decisions already recorded

| Record | Where |
|--------|--------|
| Standalone template, no platform-wide managed configuration | [ADR-0001](../adrs/ADR-0001-standalone-template-autonomy.md) |
| Overridable instance and task templates | [ADR-0002](../adrs/ADR-0002-overridable-instance-task-templates.md) |
| Instance data stays in this repo | [ADR-0003](../adrs/ADR-0003-instance-data-stays-in-clearpath.md) |
| Branch naming and collision suffix | `scripts/lib/branch.mjs`, [phase map](phase-map.md) |
| Hosted run and timeout contract | [hosted-agents.md](hosted-agents.md) |

Still open, and intentionally unspecified here: the credential type for push, pull request, and issue comments. Store secrets in GitHub Actions or Cursor secrets. Do not commit them.

---

## 13. Walkthrough

Once Phases 1–4 exist, a demo looks like this:

1. A person inits one instance against an external target repo.
2. A GitHub issue on that target starts one hosted run. Triage writes `triage.md` and asks for approval.
3. The person approves, or comments and gets an updated triage. Approval starts Design.
4. Design creates `clearpath/<project>/<short-title>` and a draft pull request.
5. Implement pushes the change and its tests onto that branch.
6. Review posts a verification and asks for final approval. The person merges.
7. The task folder and the ADRs are the trace.

A Medusa app would show up in that demo as `instances/medusa/` plus an external Medusa repo. The demo can use any other target the same way.

Phase 5, if it is built, adds the personal digest at the end. The demo is complete without it.

---

## Next

Phase 1 is implemented in `pkg/triage`. The contract is [phase-1-plan.md](phase-1-plan.md).

Phase 2 is the open issue on this repo: [Phase 2 design agent](https://github.com/tsahiduek/clearpath/issues/6).

The proposed design is [phase-2-plan.md](phase-2-plan.md). It decides the spec shape, the draft pull request, and the tests. Implementation follows approval of that plan. This system plan does not implement the agent.
