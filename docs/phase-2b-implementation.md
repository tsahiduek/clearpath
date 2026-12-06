# Phase 2b — Implement the design agent

The design is proposed. Implement it only after [phase-2-plan.md](phase-2-plan.md) says Accepted. Until then, do not add `pkg/design`.

Contract: [phase-2-plan.md](phase-2-plan.md). Records, once accepted: ADR-0011, ADR-0012, and ADR-0013.

## Build

Follow the implementation checklist in the plan. Tests come first, in `tests/design.test.js`, on a temporary root, with no model call. GitHub is a stand-in. Tests must not write this checkout's `instances/`.

Then add `pkg/design/` (`tools.js`, `cli.js`, and the functions those tools call), replace `agents/design/prompt.md`, and add `terraform/automations/design/` using `templatefile` for the runner. Add `evals/design` and `npm run eval:design`. Evals do not run in `npm test`.

`npm test` must pass. `pkg/triage` behavior stays as it is.

## How a run is steered

There is no agent loop in this repository. Cursor is the harness.

- `terraform/automations/design/runner.md.tftpl` is the first instruction, stored in the Cursor automation at apply time. It runs the no-model tools, then `next_design`, and stops when the status is `none`.
- `agents/design/prompt.md` is the second instruction. The session opens it from the checkout and runs `gate_design`, `load_design_context`, and `publish_design`.
- `pkg/design` is the tools. They do not call a model.

Do not apply the Terraform. The credential type for push and pull request is still an open ADR. The client reads `GH_TOKEN` or `GITHUB_TOKEN` the same way triage does.

## Leave out

Product code on the branch, merging, `clearpath:fast-track` before the pull request is merged, a hosted MCP server, a lock service, and applying Terraform with a real `CURSOR_TOKEN`. Those are named in the plan's out-of-scope list.
