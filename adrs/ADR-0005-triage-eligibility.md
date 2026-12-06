# ADR-0005: Which issues triage takes

## Status

Accepted

## Context

Triage has to choose an issue before it spends a model call. A later step may need to run before triage. An issue that already carries a `clearpath:` label may also need to return to triage, by a person or by an agent, with no other work started.

## Decision

The triage agent picks issues with its own package, `pkg/triage`. In generic mode (no issue number was passed) an open issue is eligible when it has no `clearpath:working` label, no `clearpath:c-*` claim label, and either of these is true:

- it has no label whose name starts with `clearpath:`
- it has the label `clearpath:ready-for-triage`

Ordinary labels such as `bug` do not affect eligibility. There is no `clearpath:ready` label.

The agent takes the eligible issue with the oldest `created_at`, then the lowest issue number. It takes one issue. A second run skips an issue that this run has claimed.

When the eligible list is empty, the agent prints `none`, exits 0, and does not call a model.

Passing `--issue-number` skips this filter and triages that issue.

`clearpath:ready-for-triage` is how any earlier step, or a person, hands an issue to triage. When triage finishes a route, it removes that label.

## Consequences

- A step that does not exist yet can feed triage by adding one label.
- An issue can return to triage without deleting the history of its other labels, by adding `clearpath:ready-for-triage`.
- An issue marked `clearpath:working`, or carrying a claim label, is left alone until that run finishes or drops the claim.
- The same package runs on a machine and inside an automation that checks out this repository. The automation does not keep a second copy of the filter.
