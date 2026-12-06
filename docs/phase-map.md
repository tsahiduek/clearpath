# Phase map

Phase 0 is the scaffold in this repository. Later phases are not implemented. Do not treat the placeholders under `agents/` as those phases.

| Phase | What it covers | In this repository |
|-------|----------------|--------------------|
| 0 | Platform template, instance model, ADRs, `init-instance`, `init-task`, tests | This scaffold |
| 0b | One hosted run per GitHub issue event; timeout contract | Documented in `hosted-agents.md`. Task init is idempotent. Event delivery is not wired |
| 1 | Triage. The agent picks one eligible issue, including `clearpath:ready-for-triage`, and sets one route | Design accepted in [phase-1-plan.md](phase-1-plan.md). Implement from [phase-1b-implementation.md](phase-1b-implementation.md). Prompt is still a placeholder |
| 2 | Design agent, `design.md`, branch, draft pull request | Placeholder prompt only. Branch naming rule is implemented for later use |
| 3 | Implement agent, `implement.md` | Placeholder prompt only |
| 4 | Review agent, `review.md`, human approval before merge | Placeholder prompt only |
| 5 | Personal overlay | Out of scope |

Also out of scope until a later plan: GitHub App or webhook details beyond one run per issue event, cloning the target into ClearPath, the credential type for push and pull request, and merging without a person's final approval.

## Branch collision

Locked for when Design creates branches:

```text
clearpath/<project>/<short-title>
```

Append `-<first 8 characters of the uuid>` only if that name already exists. The helper is `taskBranchName` in `scripts/lib/branch.mjs`. Task init leaves `branch: null`.
