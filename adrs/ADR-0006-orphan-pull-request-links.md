# ADR-0006: Orphan pull requests are nominated, then a person links them

## Status

Accepted

## Context

A pull request can change the same area as an issue and never mention that issue. Triage should notice those pull requests. Attaching the link from the agent's guess would be wrong when the guess is weak, and it would be hard to undo quietly.

## Decision

The agent loads the open pull requests on the writable repository that mention no issue. It nominates the ones that belong to the issue it is triaging, and it writes the evidence in the triage note and in an issue comment: what the pull request changes, and why it might be this issue.

The agent does not create the GitHub link. The comment asks a person to confirm the pull request numbers. A nomination cannot be the reason the route is `already_resolved`.

## Consequences

- A person sees the evidence before any link exists.
- A wrong nomination leaves the pull request and the issue unlinked.
- The agent can still name an open pull request inside a `spec` note so Design continues from that pull request instead of opening a second one.
