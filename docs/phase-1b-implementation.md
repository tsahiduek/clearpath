# Phase 1b — Implement the triage agent

Implemented in `pkg/triage`. The design is accepted. Do not reopen it.

Contract: [phase-1-plan.md](phase-1-plan.md). Records: ADR-0004 through ADR-0010, all Accepted.

The sketch in `docs/examples/triage-minimal/` shows the shape of the CLI, the prompt, and the Terraform. Its GitHub data is fake. Replace that behavior with the real tools. Do not leave the sketch as the implementation.

## Build

Follow the implementation checklist in the plan. Tests come first, in `tests/triage.test.js`, on a temporary root, with no model call.

Then add `pkg/triage/` (`tools.js`, `cli.js`, and the functions those tools call), replace `agents/triage/prompt.md`, and add `terraform/automations/triage/` using `templatefile` for the runner. Add `evals/triage` and `npm run eval:triage`. The eval reads `agents/triage/prompt.md`. CI runs it only when that file changes.

`npm test` must pass. Tests must not write this checkout's `instances/`.

## How a run is steered

There is no agent loop in this repository. Cursor is the harness.

- `terraform/automations/triage/runner.md.tftpl` is the first instruction, stored in the Cursor automation at apply time. It runs `issue_picker` and stops when the status is `none`.
- `agents/triage/prompt.md` is the second instruction. The session opens it from the checkout and runs `claim_issue`, `load_issue_context`, and `publish_triage`.
- `pkg/triage` is the tools. They do not call a model.

A manual run is this same sequence in a local Cursor session. An automation run is this same sequence in a cloud session started by the cron.

## Repository URLs

Config has two repository URLs and no others:

| Field | Meaning |
|-------|---------|
| `instance.repo_url` | Git repository that holds the instance |
| `target.repo_url` | App repository whose issues are triaged |

Do not add a third repository field.

## Leave out

Design, a spec pull request, a hosted MCP server, a lock service, and applying Terraform with a real `CURSOR_TOKEN`. Those are named in the plan's out-of-scope list.
