# ADR-0012: The draft pull request is where Design is approved

## Status

Proposed

## Context

Design needs a branch and one draft pull request on the target repository. A person approves that pull request. The system plan says Design, Implement, and Review ask on the draft pull request, and the issue stays the place for the task's conversation.

GitHub opens a pull request only when the head branch has a commit the base does not. The design record stays in the task folder (ADR-0004). Copying `design.md` into the target repository would put that record in a second history.

The branch name is already locked: `clearpath/<project>/<short-title>`, with the 8-character UUID suffix only when that name is taken. This record does not change that name.

How the run authenticates is a separate, still open decision. This record does not choose a token type or a GitHub App.

## Decision

1. The draft pull request on `target.repo_url` is the approval surface. Its body is the full text of `design.md`. Its base is `target.default_branch`. Its head is the task branch. It is opened as a draft.
2. The branch is one empty commit on top of the default-branch tip: same tree, parent is that tip, message `Design for #<issue number>`. The target repository does not gain a design file. Design does not clone the target.
3. One task has one branch and one pull request. A revision updates `design.md` and the pull request body on that same branch.
4. Approval is a pull-request review with state `APPROVED`, or a comment whose first line is `approve`. A revision is a review with state `CHANGES_REQUESTED`, or a comment whose first line is `revise`. Design does not merge the pull request.
5. After the pull request is merged and the design approval is `approved`, Design adds the label `clearpath:fast-track` on the issue. That label means implementation may start. Design does not start implementation.
6. The issue receives one comment that links the draft pull request. The approval request itself is a comment on the pull request.

`github.draft_pr_for_design` must be `true`. Any other value is an error that names the field, before any write.

## Consequences

- The pull request can open before Implement has a product diff.
- The design people review is the pull request body, and the same text is in the task folder.
- A second pull request is not part of a revision.
- Merging is a person's action. The fast-track label is the handoff to Phase 3.
- Real pushes still use `GH_TOKEN` or `GITHUB_TOKEN`, the same variables triage uses. Choosing a different credential is a later ADR. Until that ADR, the design automation is not applied.
