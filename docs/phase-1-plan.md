# ClearPath Phase 1 Plan — Triage

**Status:** Accepted. Implement it from [phase-1b-implementation.md](phase-1b-implementation.md). Do not reopen the decisions below.
**Date:** 5 Dec 2026
**Issue:** [Phase 1 triage agent](https://github.com/tsahiduek/clearpath/issues/2)

Approving this plan accepts these records:

| ADR | Decision |
|-----|----------|
| [ADR-0004](../adrs/ADR-0004-task-folder-is-the-record.md) | The task record is a git folder. The default home is this repository. |
| [ADR-0005](../adrs/ADR-0005-triage-eligibility.md) | Which issues are eligible, and the empty generic run. |
| [ADR-0006](../adrs/ADR-0006-orphan-pull-request-links.md) | Orphan pull requests are nominated for a person to link. |
| [ADR-0007](../adrs/ADR-0007-parallel-triage-claims.md) | Two runs that take the same issue. |
| [ADR-0008](../adrs/ADR-0008-duplicate-issues.md) | Duplicate issues are closed with a reference to the older issue. |
| [ADR-0009](../adrs/ADR-0009-automation-terraform.md) | The Cursor automation is Terraform in this repository. |
| [ADR-0010](../adrs/ADR-0010-triage-tools.md) | Triage helpers are functions. The CLI calls them. A hosted MCP is a later adapter. |

Phase 1 triages one issue and sets one route. It does not open a pull request, create a branch, or start Design.

The agent is the package plus the model call. The package is part of the agent. This plan does not describe a second actor that "the code" performs beside the agent. A step that does not call a model says so.

---

## The task folder

The task folder is a directory of files, one per GitHub issue. The default place is this repository:

```text
instances/<project>/tasks/<uuid>-<short-title>/
```

Example: `instances/acme/tasks/550e8400-e29b-41d4-a716-446655440000-add-cart-validation/`.

`status.yaml` stores the issue number, the route, the claim id, and, once Design exists, the branch name and the pull request URL. `triage.md` stores the triage note. Later phases write `design.md`, `implement.md`, and `review.md` in the same directory.

The branch and the pull requests live on the target app. The folder stores their names and URLs. One issue keeps one folder. The spec pull request and the implementation pull request are recorded in that folder.

---

## Package

The agent lives in `pkg/triage/`, as a Node library. `package.json` has `"type": "module"` and `"engines.node": ">=20"`, so these files are `.js` ES modules. Phase 0's `scripts/*.mjs` files stay where they are. `.mjs` was that phase's way of marking an ES module. It is not a different language. New agent files use `.js`.

```text
pkg/triage/
  index.js     the functions
  tools.js     name, input fields, and function for each tool
  cli.js       adapter: arguments in, JSON result out
  select.js
  claim.js
  note.js
  duplicates.js
```

ADR-0010 names the tools. `tools.js` is the list a hosted MCP server would wrap later. This phase does not run an MCP server. The CLI is the only adapter.

| Tool | Result |
|------|--------|
| `issue_picker` | `{ "status": "picked", "issue_number": 123 }` or `{ "status": "none" }` |
| `claim_issue` | `{ "status": "claimed", "claim_id": "<12 hex>", "task_folder": "<path>" }` or `{ "status": "lost" }` |
| `load_issue_context` | The three pull-request lists, the other open issues, and the task folder fields |
| `publish_triage` | The folder path, after the note, labels, and comment are written |
| `janitor` | The issue numbers it closed |

`claim_issue` includes the parallel check from ADR-0007. There is no separate validate tool. `publish_spec` is not a tool in this phase. Design opens the spec pull request later.

```bash
node pkg/triage/cli.js issue_picker --project <project>
node pkg/triage/cli.js issue_picker --project <project> --issue-number 123
node pkg/triage/cli.js claim_issue --project <project> --issue-number 123
node pkg/triage/cli.js load_issue_context --project <project> --issue-number 123
node pkg/triage/cli.js publish_triage --project <project> --issue-number 123 --note <file> [--post]
node pkg/triage/cli.js janitor --project <project> [--post]
```

Stdout is the JSON result. A later MCP tool returns that same JSON for the same input.

`npm test` runs the tests. It does not call a model. `npm run eval:triage` reads `agents/triage/prompt.md`, sends each fixture to a model, and compares the route. CI runs that command only when `agents/triage/prompt.md` changes.

## Same package on a machine and in an automation

A local run and a Cursor automation both use the files in a checkout of this repository. ADR-0009 is the decision.

Cursor stores the automation's own prompt as a string. Terraform builds that string at apply time with `templatefile`, filling in the instance name. Cursor does not re-read a path from git on later runs, so that stored string is a short runner, `terraform/automations/triage/runner.md.tftpl`. It is not a copy of the agent prompt. A sketch of all three pieces is in `docs/examples/triage-minimal/`. The runner says:

1. Run `node pkg/triage/cli.js issue_picker` for this project.
2. When the JSON status is `none`, stop.
3. Otherwise read `agents/triage/prompt.md` from this checkout and follow it for that issue number. That file tells the agent which CLI command to run next.

### One cron tick

Terraform does not upload the agent. Applying it saves the runner text, the cron, and the repository URL in Cursor. On a tick, Cursor starts a cloud agent and clones this repository at `git_branch`. The clone is a normal checkout: `pkg/triage/cli.js` and `agents/triage/prompt.md` are files on that machine. The cloud environment runs `npm install` before the agent starts, so the CLI can load its dependencies. `GH_TOKEN` is a secret on that environment. The CLI reads it the same way a local run does.

The cloud agent has a shell. The runner text is what it is told to do first. It runs:

```bash
node pkg/triage/cli.js issue_picker --project <project>
```

That process is Node on the same machine. It calls `issue_picker` in `pkg/triage` and prints JSON. It exits. It does not call a model.

- `{"status":"none"}` — the agent stops. It does not open `agents/triage/prompt.md`.
- `{"status":"picked","issue_number":123}` — the agent opens `agents/triage/prompt.md` from the clone and follows it.

That file is the only copy of the triage instructions. It tells the agent to run, in order, and to stop when a result says so:

```bash
node pkg/triage/cli.js claim_issue --project <project> --issue-number 123
node pkg/triage/cli.js load_issue_context --project <project> --issue-number 123
node pkg/triage/cli.js publish_triage --project <project> --issue-number 123 --note <file> --post
```

`claim_issue` returning `{"status":"lost"}` ends the run. `load_issue_context` is the last tool before the model call. After it gathers the lists, it reads the labels again. Another `clearpath:c-*` label makes it remove `clearpath:c-<id>` and `clearpath:working` and return `{"status":"lost"}`. The prompt stops, and the model is not called. Otherwise the agent reads the context JSON, writes the note, and runs `publish_triage`. The model chooses the route between `load_issue_context` and `publish_triage`. The tools themselves stay in the package.

A person on a laptop runs the same commands in a clone of the same branch. The cron is the only difference.

```text
terraform/automations/triage/
  versions.tf    provider cursor/cursor
  main.tf        one cursor_platform_workflow per instance
  variables.tf
  runner.md      the three steps above
  example.tfvars
```

`instances/<project>/automation.tfvars` holds the instance name, the cron, this repository, `git_branch`, and enabled. `git_branch` defaults to `main`. Every instance on `main` gets the next merge of any agent on the next tick. That is one release channel, not a version number per agent. An instance that must stay still sets `git_branch` to a pin, such as the branch `release` or a tag `clearpath-v1`. The pin is the whole checkout. Triage and later agents are files in the same commit, so a pin cannot take a new triage while keeping an old design. Moving a pinned instance is a change to its tfvars and an apply. This phase does not publish an npm package.

```bash
terraform -chdir=terraform/automations/triage apply \
  -var-file=../../instances/<project>/automation.tfvars
```

`CURSOR_TOKEN` is the provider credential, in the environment of the apply and nowhere in git. State is not committed.

What updates when:

| Change | What picks it up |
|--------|------------------|
| `pkg/triage/` or `agents/triage/prompt.md` merged to the configured branch | The next automation run, because it checks out that branch |
| Cron, repository, branch, or `runner.md` | The next `terraform apply` |

The checkout is this repository. A cron tick of one automation always starts one cloud agent. When `issue_picker` returns `none`, the runner stops and the run does not read `agents/triage/prompt.md`.

### Base and instance

The automation code is not copied into the instance. It lives once, at the ClearPath root. The instance holds the values that differ, and it may replace the prompt.

```text
pkg/triage/                         base. Tools. Every instance on this checkout runs these files.
agents/triage/prompt.md             base. Model instructions.
terraform/automations/triage/       base. The module and runner.md.

instances/<project>/config.yaml     instance. App repository, GitHub Project URL, flags.
instances/<project>/automation.tfvars
                                    instance. Cron, enabled, git_branch, instance name.
instances/<project>/agents/triage/prompt.md
                                    optional. When this file exists, the run follows it
                                    instead of agents/triage/prompt.md.
```

`init-instance` does not copy `pkg/triage` or `terraform/automations/triage/` into the instance. ADR-0002 already covers the optional prompt file. `automation.tfvars` is the same kind of file as `config.yaml`: values for this app, no workflow source.

A run still checks out the ClearPath root. `--project acme` selects `instances/acme/`. The tools and the runner come from the base folders on that checkout.

### One automation per instance

The module is shared. The Cursor automation is not. `main.tf` has one `cursor_platform_workflow` for each instance that has an `automation.tfvars`. Acme and Medusa are two automations. They share `runner.md` and they share the ClearPath checkout. Each one passes its own instance name:

```bash
node pkg/triage/cli.js issue_picker --project acme
```

`--project acme` is the folder `instances/acme/`. It is not a GitHub URL. The agent reads `instances/acme/config.yaml` and uses the URLs written there.

| Setting | What it is |
|---------|------------|
| `--project` | The instance folder name in this repository |
| `instance.repo_url` | The git repository that holds this instance. For the default layout, `https://github.com/tsahiduek/clearpath` |
| `target.repo_url` | The app repository whose issues are triaged. For the Medusa example, `https://github.com/tsahiduek/medusa` |
| `github.project_url` | A GitHub Project URL. Used only when `github.projects_enabled` is true. The picker lists open issues that are items on that project. Columns are ignored |
| `GH_TOKEN` | A secret on that automation's cloud environment. It is not in git and not in the tfvars |

`GH_TOKEN` must be able to read and write issues on `target.repo_url`: list issues, list pull requests, add and remove labels, comment, and close. When `github.projects_enabled` is true, the same token must be able to read items on `github.project_url`. When that flag is false, the picker lists open issues in `target.repo_url` and the token does not need a project.

Cursor's own GitHub connection clones this ClearPath repository. That connection is separate from `GH_TOKEN`. A new instance runs locally as soon as its `config.yaml` exists. It gets a schedule only after `terraform apply` with its tfvars, and only if its `GH_TOKEN` can reach its app repository.

---

## When generic mode finds nothing

Generic mode means `issue_picker` was run without `--issue-number`.

The agent loads the eligible issues. The list is empty. The agent prints `none` and exits 0. It does not create a task folder. It does not add a label. It does not call a model.

That exit is the whole behavior for an empty list. The tests assert the exit status, the output `none`, and that no model client was invoked.

---

## Which issue

ADR-0005 is the decision. The behavior is:

An open issue is eligible when it has neither `clearpath:working` nor a `clearpath:c-*` label, and either it has no `clearpath:` label or it has `clearpath:ready-for-triage`.

`clearpath:ready-for-triage` is how a person, or a later agent, sends an issue back to triage, including an issue that already has another `clearpath:` label. A step that runs before triage uses the same label to hand an issue over. The agent removes `clearpath:ready-for-triage` when it finishes a route.

The agent sorts by oldest `created_at`, then lowest issue number, and takes the first. With `github.projects_enabled: true` it reads open issues that are items on `github.project_url`. It ignores project columns. With `github.projects_enabled: false` it reads open issues in the target app repository.

`--issue-number 123` triages issue 123 even when it already has `clearpath:` labels. The claim steps below still run.

## Two runs, one issue

ADR-0007 is the decision.

1. The agent generates 12 hex characters.
2. The agent adds `clearpath:c-<id>`.
3. The agent reads the labels. If another `clearpath:c-*` label is present, the agent removes its own claim label and exits 0. It does not add `clearpath:working`. It does not call a model.
4. The agent adds `clearpath:working`, writes `claim_id` into `status.yaml`, and creates the task folder through `init-task` when the folder is missing.
5. Immediately before the model call, `load_issue_context` reads the labels again. Another claim label means it removes `clearpath:c-<id>` and `clearpath:working` and returns `lost`. The prompt stops. It does not call a model. There is no second tool for this read.

A finished route removes `clearpath:working` and `clearpath:c-<id>`.

A git push of `claim_id` would be a stronger compare-and-swap. It needs both runs to push the record repository. This phase uses the labels, which both runs can see without that push. A stale read can still hide the other claim. The second read is there to shrink that window. There is no lock service and no waiting.

---

## Routes

The agent calls a model once it holds the only claim. The model fills the note. The agent then checks the note, writes `triage.md`, sets the labels, and posts one comment when `--post` is set. A failed check writes nothing and changes no label except the claim cleanup on exit.

The route is one of `needs_info`, `already_resolved`, `spec`, or `duplicate`.

```text
needs_info
  The agent writes the questions in the note.
  The agent adds clearpath:needs-info.
  The agent removes clearpath:working, clearpath:c-<id>, and clearpath:ready-for-triage.
  The agent comments on the issue with the questions.
  The issue stays open. The task folder stays.
  A person or an agent adds clearpath:ready-for-triage to send it back.
  Five days after clearpath:needs-info was added, the agent janitor comments once and closes the issue, unless clearpath:ready-for-triage is present.

already_resolved
  The default branch already behaves as the issue asks, or a merged pull request or a default-branch commit that mentions this issue brought that behavior in.
  The agent writes the file path or the merged URL in the note.
  The agent adds clearpath:already-resolved, removes the claim labels and clearpath:ready-for-triage, comments with the evidence, and closes the issue.
  The task folder stays. stage becomes done.
  An open pull request is not evidence. The route is then spec, and the note names that pull request.

spec
  The issue needs a design.
  The agent adds clearpath:spec, removes the claim labels and clearpath:ready-for-triage, and comments.
  The comment says Design will open one draft spec pull request.
  The agent does not open that pull request and does not create a branch.
  Design, later, revises the draft from review comments. A person approves that pull request.
  When it merges, Design adds clearpath:fast-track, meaning implementation may start.

duplicate
  This issue asks for the same change as an older open issue.
  The agent writes the evidence and the older issue number.
  The agent adds clearpath:duplicate, removes the claim labels and clearpath:ready-for-triage, comments "Duplicate of #<older>", and closes this issue.
  The older issue stays open. The agent does not start a spec.
```

`needs_info` has at least one question. `spec` has a suggested approach. `already_resolved` has resolution evidence and no nominated pull request. `duplicate` has `duplicate_of` set to an older issue from the list the agent loaded. Any other combination makes the agent write nothing.

When this issue is the older one, the agent closes each newer open duplicate with `Duplicate of #<this issue>`, then sets `needs_info`, `already_resolved`, or `spec` on this issue.

### Already shipped, and open pull requests

The agent gathers three lists itself, with no model call, and writes them to `artifacts/resolution-context.json` for the model step to read.

A mention is `#<this issue number>`, the issue URL, or a closing word (`close`, `closes`, `closed`, `fix`, `fixes`, `fixed`, `resolve`, `resolves`, `resolved`) followed by that number or URL.

| List | What the agent puts in it | What it is for |
|------|---------------------------|----------------|
| `landed` | Merged pull requests that mention this issue, and commits on the default branch whose message mentions this issue. At most 30 of each, newest first. | Evidence that the work has shipped. |
| `open_linked` | Open pull requests that mention this issue. | Work in progress. The note names them. They do not make the route `already_resolved`. |
| `open_unlinked` | Open pull requests that mention no issue. At most the 30 most recently updated. | Link nominations. ADR-0006. |

The agent also reads a checkout of the default branch when one is attached. That checkout is how a behavior can be recognized when the commit message never mentioned the issue.

The agent accepts `already_resolved` only when the evidence cites a file on that checkout's file list, or a URL in `landed`, and cites no open pull request. The agent copies `open_linked` into the top of `triage.md` as `Open linked pull requests:`.

### Orphan pull requests

ADR-0006. Each nomination is a URL from `open_unlinked` plus a short paragraph: what the pull request changes, and why it might be this issue. The agent rejects any other URL. The comment asks a person to reply with the pull request numbers to link. The agent does not create the link.

### Duplicates

ADR-0008. The agent loads the other open issues (number, title, `created_at`, body) with no model call. The model names duplicates from that list. The agent rejects a number that was not loaded.

### Risk level

The agent sets `low`, `medium`, or `high`, and writes a reason. The agent rejects a note whose level is any other word, or whose reason is empty. The agent does not compute the level with a second model call. The level is part of the same note.

| Level | When the agent uses it |
|-------|------------------------|
| `low` | Docs, tests, or copy. No user-visible behavior change. The affected areas are named. |
| `medium` | A behavior change inside one area of the repository. Reverting that change restores the old behavior. |
| `high` | Auth, data loss, a public API, or a migration that cannot be reverted by restoring the old code. Also used when the agent cannot name a concrete area. |

This phase targets a monorepo. The risk level does not have a case for work that spans repositories.

An area the agent cannot name is written `unknown — <why>`, and the level is `high`. A label such as `bug` does not set the level.

### Needs-info janitor

```bash
node pkg/triage/cli.js janitor --project <project> [--post]
```

`janitor` is a tool in `tools.js`. A schedule runs it. The model does not.

The agent lists open issues labeled `clearpath:needs-info` whose label is at least `github.needs_info_close_days` days old (default 5). It skips any issue that also has `clearpath:ready-for-triage`. For each remaining issue it comments once, closes the issue, and sets `stage: done` in the task folder when the folder exists. It does not delete the folder. It does not call a model. A second run finds the issue closed and does not comment again.

```markdown
## Triage: closed, no answer

This issue had the label clearpath:needs-info for 5 days.
clearpath:ready-for-triage was not added.
ClearPath is closing it. The task record stays.
```

---

## Note

The agent replaces `triage.md` with UTF-8 LF text and a trailing newline. A failed check changes no file.

```markdown
# Triage

Issue: https://github.com/example/acme/issues/123
Title: Add cart validation
Labels: bug
Design pull request: none
Open linked pull requests: none

## Route

spec

## Summary

Reject a cart whose quantity is below one, and cover that rule with a test.

## Affected areas

- cart validation in the target app — the quantity check

## Risk

medium

The change rejects a cart the app currently accepts. It stays inside one validation path.

## Suggested approach

Add the quantity check beside the existing cart validators and add one test for quantity zero.

## Open questions

None.

## Proposed pull request links

None.

## Duplicates closed

None.
```

| Field | Rule |
|-------|------|
| Route | `needs_info`, `already_resolved`, `spec`, or `duplicate`. |
| Summary | Non-empty. |
| Affected areas | At least one entry for `spec` and `already_resolved`. Empty renders `None.` for `needs_info` and `duplicate`. |
| Risk level | `low`, `medium`, or `high`, then a non-empty reason. |
| Suggested approach | Non-empty for `spec`. Empty renders `None.` for the other routes. |
| Open questions | At least one for `needs_info`. Empty renders `None.` |
| Resolution evidence | Required for `already_resolved`, placed after Summary. The other routes omit the heading. |
| Proposed pull request links | URLs from `open_unlinked` only. Empty renders `None.` |
| Duplicates closed | Newer issues this run closed. Empty renders `None.` |
| `duplicate_of` | Required for route `duplicate`. An older issue number from the loaded list. Rendered in Summary's following section `Duplicate of`. |
| Design pull request | Copied from `status.yaml` by the agent. The model does not supply it. |
| Open linked pull requests | Copied from `open_linked` by the agent. |

Heading order for `spec` and `needs_info`: Route, Summary, Affected areas, Risk, Suggested approach, Open questions, Proposed pull request links, Duplicates closed.

`already_resolved` inserts Resolution evidence after Summary. `duplicate` inserts `Duplicate of` after Summary and omits Resolution evidence.

A manual re-run keeps the folder, the UUID, `design.md`, `implement.md`, `review.md`, `branch`, and `draft_pr_url`. When `draft_pr_url` is set, the agent copies it into `Design pull request:` and the comment says this run did not open another pull request.

### Comments

`--post` sends the comment. Without `--post`, the agent writes the files and prints the folder path.

Needs info: the questions, plus "Add the label clearpath:ready-for-triage to send this issue back to triage. After 5 days without that label, ClearPath closes the issue."

Already resolved: the evidence, plus "ClearPath is closing this issue. The task record stays."

Spec: "Design will open one draft spec pull request. This run did not open a pull request." Then the nominations, or `Proposed pull request links: none.` The comment asks for the pull request numbers to link and says this run does not create the link.

Duplicate: `Duplicate of #<older>.` ClearPath is closing this issue. The earlier issue stays open.

---

## Status file

`init-task` adds `route: null` and `claim_id: null`.

| After | `stage` | `route` | Issue on GitHub |
|-------|---------|---------|-----------------|
| `needs_info` | `needs_info` | `needs_info` | Open, `clearpath:needs-info` |
| Janitor closes it | `done` | `needs_info` | Closed |
| `already_resolved` | `done` | `already_resolved` | Closed, `clearpath:already-resolved` |
| `spec` | `triage` | `spec` | Open, `clearpath:spec` |
| `duplicate` | `done` | `duplicate` | Closed, `clearpath:duplicate` |

`branch` and `draft_pr_url` stay as they were. On a new task they are null.

---

## Prompt

Implementation replaces `agents/triage/prompt.md`. Until then the file stays the Phase 0 placeholder. The prompt is the model step only. Eligibility, the empty exit, the claim, the list gathering, and the note check are `pkg/triage`.

The prompt says: you have one issue number; do not pick another; set one route; cite `landed` or a default-branch file for `already_resolved`; do not treat an open pull request as shipped; nominate only `open_unlinked` URLs; close this issue as `duplicate` only of an older issue from the loaded list; do not open a pull request; do not create a branch; do not edit `design.md`, `implement.md`, or `review.md`; do not clear `branch` or `draft_pr_url`; do not add `clearpath:fast-track`.

An instance may replace the file with `instances/<project>/agents/triage/prompt.md`. The tests check the platform file.

---

## Tests

`tests/triage.test.js`, on a temporary root, after `init-instance`. No model.

1. Of three open issues, the oldest with no `clearpath:` label is chosen. An issue labeled `bug` is eligible. An issue labeled `clearpath:spec` is not, unless it also has `clearpath:ready-for-triage`.
2. An issue with `clearpath:working` or `clearpath:c-*` is not chosen, even with `clearpath:ready-for-triage`.
3. The chosen issue receives `clearpath:c-<id>` before `clearpath:working`.
4. A second select returns the next oldest issue.
5. An empty eligible list prints `none`, exits 0, creates no folder, and records no model call.
6. `--issue-number 123` returns 123 even when it has `clearpath:spec`, and does not create a second folder.
7. With `github.projects_enabled: true`, an issue off `github.project_url` is not chosen.
8. A `spec` note becomes `triage.md` with the headings in order, in that task's folder. `route` is `spec`, `stage` stays `triage`, `branch` and `draft_pr_url` stay null, and the labels are `clearpath:spec` without the claim labels or `clearpath:ready-for-triage`.
9. A second write for the same issue updates `triage.md` and does not create a folder.
10. `needs_info` with no question writes nothing.
11. `already_resolved` with a nomination writes nothing.
12. `already_resolved` that cites a file on the supplied file list, or a URL in `landed`, sets `stage: done` and closes.
13. `already_resolved` that cites only an open pull request writes nothing.
14. A nomination URL outside `open_unlinked` writes nothing.
15. `duplicate` of an older loaded issue closes this issue and comments `Duplicate of #<older>`.
16. `duplicate` of a number that was not loaded writes nothing.
17. On the older issue, a listed newer duplicate is closed with `Duplicate of #<this>`.
18. A write leaves `design.md` unchanged and keeps an existing `draft_pr_url`.
19. `--post` sends one comment. A failed post leaves `triage.md` in place and exits non-zero.
20. After this run adds its claim label, a read that shows a second `clearpath:c-*` label makes this run remove only its own claim label, leave `clearpath:working` unset, exit 0, and record no model call.
21. The janitor closes a 5-day `clearpath:needs-info` issue and skips one that also has `clearpath:ready-for-triage`. A second run does not comment again.
22. The platform prompt contains the four route names, the open-pull-request rule, and the instruction not to open a pull request.
23. `record.kind` other than `git`, or `record.home` other than `central`, exits with an error that names the field, before any write.

## Evals

`evals/triage/cases/` holds fixtures: issue title and body, the three pull-request lists, a file list, and the other open issues. Each fixture names the expected route.

`npm run eval:triage` sends each fixture through `agents/triage/prompt.md` and compares the route. It is not part of `npm test`. CI runs it only when that prompt file changes.

The set includes:

- a duplicate of an older issue
- a missing fact that must be `needs_info`
- a default-branch file that already has the behavior (`already_resolved`)
- a change that needs a spec
- an open pull request that contains the behavior and is not merged, which must not be `already_resolved`

An eval fails when the route differs, when `already_resolved` cites an open pull request, or when `duplicate_of` is an issue number outside the fixture.

---

## Docs and template updates in the implementation

- Add `github.project_url`, `github.needs_info_close_days`, `record.kind: git`, and `record.home: central` to the instance config template.
- Add `route` and `claim_id` to `templates/task/status.yaml`.
- Replace `agents/triage/prompt.md`.
- Point the phase map at this plan.
- Mark ADR-0004 through ADR-0010 Accepted.
- Add `terraform/automations/triage/` and `instances/<project>/automation.tfvars` from the example file. Do not commit a token or a state file.
- In `docs/hosted-agents.md`, say a person or a schedule runs `pkg/triage`. Phase 0's "no poller" sentence then describes Phase 0 only.

## Implementation checklist (after this plan is approved)

1. Add the failing tests above.
2. Add `pkg/triage` and the `triage` npm script. Leave Phase 0 files in `scripts/`.
3. Extend `init-task` with `route` and `claim_id`.
4. Replace the triage prompt.
5. Add `evals/triage` and `npm run eval:triage`.
6. Add `terraform/automations/triage/`. Leave apply to the person who holds `CURSOR_TOKEN`.
7. Mark ADR-0004 through ADR-0010 Accepted.
8. `npm test` passes and does not call a model. Tests do not write this checkout's `instances/`.

Applying the Terraform needs a Cursor credential and is done by that person. It does not add a GitHub App.

## Out of scope

- Opening the draft spec pull request, creating the branch, merging it, and adding `clearpath:fast-track`.
- Creating the GitHub link for a nominated pull request.
- A lock service, and the git-push compare-and-swap for claims.
- Clearing a `clearpath:working` label left by a dead run.
- Scanning closed issues for duplicates.
- Work that spans more than one repository.
- `record.home` of `dedicated` or `target`, and `record.kind` of `jira` or `monday`.
- A hosted MCP server. `pkg/triage/tools.js` is the list that server would wrap.
- Committing `CURSOR_TOKEN` or Terraform state.
- A GitHub Actions scheduler that starts the automation only after `select` prints an issue number.

## Approval

Accepted. ADR-0004 through ADR-0010 are accepted with this plan. This document does not implement the agent.
