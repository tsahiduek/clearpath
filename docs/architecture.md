# Architecture

ClearPath is a delivery-system template. It turns a GitHub issue into a merge-ready pull request and brings a person in only when a decision matters. It is not a CI pipeline.

The platform template is this repository (`https://github.com/tsahiduek/clearpath`). An instance points at an external target repository. The target is never cloned into this tree.

Two roots:

| Root | What it holds |
|------|----------------|
| ClearPath | Instance config, task folders, stage deliverables, ADRs |
| Writable target repository | Product code, task branches, draft pull requests |

Upstream is a reference URL. Agents do not push to it.

## Layout

```text
adrs/           platform decisions
agents/         default stage instructions at agents/<stage>/prompt.md
scripts/        init-instance (a person, once) and init-task (one issue event)
instances/      one folder per target; the only place for target-specific data
docs/           architecture, config, hosted usage
templates/      default instance and task trees, copied at init
tests/          Vitest
```

There is no `/prompts` directory. An instance replaces a stage by adding `instances/<project>/agents/<stage>/prompt.md`. That file wins over `agents/<stage>/prompt.md`.

Significant platform decisions are ADRs under `/adrs`. Instance notes stay in `instances/<project>/memory/decisions.md`. See ADR-0001, ADR-0002, and ADR-0003. Instance data stays in this repository under `instances/<project>/`, not in the target app repo.

## Stages

Triage, then Design, then Implement, then Review. Each stage writes its deliverable into the task folder and waits for explicit human approval before the next stage. The Phase 1 triage design is proposed in `docs/phase-1-plan.md`. The triage prompt stays a placeholder until that plan is approved.

Design creates the branch and the draft pull request. Phase 0 does not run these stages. The prompt files are placeholders. Timeout handling is specified in `hosted-agents.md` and is not implemented here.

## Task identity

Every task has a UUID. The folder is `instances/<project>/tasks/<uuid>-<short-title>/`. The short title is kebab-case, at most 40 characters, taken from the issue title. The UUID is the durable id. The title segment is for people.

`status.yaml` starts at `stage: triage` and `approval: pending`. `branch` and `draft_pr_url` stay null until Design.

## Branches

On the writable repository only:

```text
clearpath/<project>/<short-title>
```

Example: `clearpath/<project>/add-cart-validation`.

If that branch already exists, append a hyphen and the first 8 characters of the task UUID: `clearpath/<project>/add-cart-validation-550e8400`. Do not suffix a branch that is free. `scripts/lib/branch.mjs` implements the rule. Phase 0 does not create the branch.

The `<project>` segment is the instance folder name for whatever target the instance points at.

## What Phase 0 does not do

No stage agents, no GitHub App, no webhook delivery, no clone of the target into ClearPath, and no credentials in the repository. Push and pull-request credentials are a later ADR.
