# ADR-0008: Duplicate issues

## Status

Accepted

## Context

Two open issues can ask for the same change. Triage that starts a spec for both of them doubles the later work. The record of which issue is the original has to be on the issue that gets closed, or the next run cannot see it.

## Decision

The agent compares the issue it is triaging with the other open issues it loaded (number, title, `created_at`, and body).

When this issue asks for the same change as an older open issue, the route is `duplicate`. The agent writes the evidence in `triage.md`, comments `Duplicate of #<older>`, closes this issue, and adds `clearpath:duplicate`. The older issue stays open. The agent does not start a spec for the closed issue.

When this issue is the older one and newer open issues duplicate it, the agent closes each newer issue with `Duplicate of #<this issue>`, then routes this issue as `needs_info`, `already_resolved`, or `spec`.

A duplicate number must be one of the open issues the agent loaded, and it must be a different issue. The agent rejects a note that names any other number, and it writes nothing.

## Consequences

- The closed issue points at the one that remains open.
- The comparison is a model judgment over a list the agent gathered. The number check stops a citation of an issue that was not in that list.
- Closed issues are not scanned. A duplicate of an already closed issue is out of this decision.
