# Hosted agents and issue events

Phase 0b locks the operating model. This repository ships the docs and idempotent task init. It does not ship stage agents, a GitHub App, or webhook delivery.

## Model

1. The primary workspace is ClearPath (`tsahiduek/clearpath`), local or hosted.
2. The instance is the folder `instances/<project>/`. It points at the external target app repo `<target-repo-url>`.
3. **One hosted agent run per GitHub issue event** on the writable repository. That run handles only that issue.
4. On start, the run calls task init. Task init is idempotent on the issue number stored in `status.yaml`. A duplicate event finds the task and exits 0.
5. The run reads `instances/<project>/config.yaml` for `instance.repo_url` and `target.repo_url`. It may clone or attach the app repository as a second checkout. That checkout is never nested under `instances/`.
6. Artifacts go in `instances/<project>/tasks/<short-title>-<uuid>/`.
7. Stage instructions: `instances/<project>/agents/<stage>/prompt.md` if present, otherwise `agents/<stage>/prompt.md`.

Phase 0 does not poll for issues, and a person does not create task folders by hand. That sentence is the Phase 0 rule. Phase 1 is `pkg/triage`: a person or a schedule runs `node pkg/triage/cli.js`. The cron that starts a cloud agent is `terraform/automations/triage/`. Applying it needs a Cursor credential and is left to the person who holds it. Phase 2 is `pkg/design`: a person or a schedule runs `node pkg/design/cli.js`. The cron that starts a cloud agent is `terraform/automations/design/`. Applying it waits on the credential ADR and is left to the person who holds `CURSOR_TOKEN`.

Pushes and pull requests go to the writable repository only. How that run authenticates is a later ADR. Phase 0 stores URLs only. Use GitHub Actions or Cursor secrets when a later phase needs credentials. Do not commit them.

## Human approval

Each stage writes a complete deliverable into the task folder, then requests approval on GitHub (an issue comment, a draft pull request review, or both). The next stage starts only after explicit approval.

`github.approval_timeout_hours` in instance config is the waiting period (the template default is 72).

## Timeout: blocked, with something to do

A timeout is actionable. It is not a silent retry and it is not a deleted task.

When the wait exceeds `approval_timeout_hours` and nobody has approved:

1. Post **one** comment. That comment names the blocked decision, who must answer, and the two choices.
2. Set `stage: blocked` in `status.yaml`. Leave `approval` as it was. Fill `blocked.reason`, `blocked.decision`, `blocked.who_must_answer`, and `blocked.choices` (exactly two choices).
3. **Stop.** Do not discard the task folder, the branch, or the draft pull request. Do not open a second comment for the same timeout. Do not retry in the background.

When a person replies while the task is blocked:

1. Clear `blocked.*` back to null.
2. Set `stage` back to the stage that was waiting.
3. Restart **that** stage with the reply as new context.

Phase 0 stores the fields and this contract. Stage agents enforce it from Phase 1 onward. The files in `agents/<stage>/prompt.md` do not post comments or edit `status.yaml`.
