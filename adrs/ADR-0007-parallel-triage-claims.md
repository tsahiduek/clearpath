# ADR-0007: Two triage runs on one issue

## Status

Accepted

## Context

Two generic triage runs can select the same issue before either has marked it. A lock service would serialize them and add a component to run. A single `clearpath:working` label cannot say which run owns the issue, so the loser cannot remove only its own mark.

GitHub label names are at most 50 characters, so a full UUID does not fit beside the `clearpath:` prefix.

## Decision

Each run generates 12 hex characters, `id`.

1. The agent adds the label `clearpath:c-<id>` and no other label.
2. The agent reads the issue labels.
3. If any other `clearpath:c-*` label is present, the agent removes `clearpath:c-<id>`, prints nothing further, exits 0, and does not call a model. It does not add `clearpath:working`.
4. If `clearpath:c-<id>` is the only claim label, the agent adds `clearpath:working` and continues.
5. Immediately before the model call, `load_issue_context` reads the labels again and repeats step 3 if another claim appeared. When it returns `lost` at this step it also removes `clearpath:working`. This read is not a separate tool, so a model cannot skip it.

On a finished route the agent removes `clearpath:working` and `clearpath:c-<id>`.

The alternative of committing `claim_id` into the task folder and using the git push as the compare-and-swap is stronger, and it needs both runs to push the record repository. Phase 1 does not require that push. The labels are the check both runs can see.

A stale read can still hide the other claim. The second read, immediately before the model call, is the mitigation in this phase. There is no waiting and no lock process.

## Consequences

- The loser exits without a model call and without leaving `clearpath:working` behind.
- Both runs can lose if each sees the other's claim. They each remove their own label, and the issue is eligible again.
- A run that dies after adding `clearpath:working` leaves that label. A later change has to clear a claim that no run is still using. This phase does not add that sweeper.
