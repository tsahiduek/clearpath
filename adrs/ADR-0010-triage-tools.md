# ADR-0010: Triage tools are functions. The CLI is the adapter.

## Status

Accepted

## Context

The helper steps (pick an issue, claim it, load lists, publish the note) are deterministic. The model decides the route. A hosted MCP server would expose those steps as tools the model calls, and the server would hold the GitHub credential. That is a real service: deploy, auth, and a version of the server apart from the git checkout. This prototype does not need that service.

The steps still need a boundary, so a later hosted MCP can wrap them without rewriting them.

## Decision

Each helper is one function in `pkg/triage` with a JSON input and a JSON result. The function does not call a model. `pkg/triage/tools.js` lists the name, the input fields, and the function. Two adapters call that list. This phase ships the CLI adapter. The MCP adapter is a later file over the same list. It is not a second implementation.

| Tool | What it does |
|------|----------------|
| `issue_picker` | Returns the one eligible issue, or `none`. With an issue number, returns that issue and does not apply the eligible-issue filter. |
| `claim_issue` | Adds this run's claim label, reads the labels, and either adds `clearpath:working` or removes its own claim and returns `lost`. The first parallel check is inside this tool. |
| `load_issue_context` | Returns `landed`, `open_linked`, `open_unlinked`, the other open issues, and the task folder fields. It then reads the labels again, immediately before the model call. Another claim label makes it remove this run's `clearpath:c-<id>` and `clearpath:working` and return `lost`. |
| `publish_triage` | Checks the note, writes `triage.md` and `status.yaml`, sets the route label, removes the claim labels, and posts the comment when asked. Closes the issue when the route is `already_resolved` or `duplicate`. |
| `janitor` | Closes unanswered `clearpath:needs-info` issues. A schedule calls it. The model does not. |

`mark_issue_for_work` and `validate_no_parallel_run` are not separate tools. A model can skip a second tool call. The second label read from ADR-0007 is the last step inside `load_issue_context`, which already runs before the model. `publish_spec` is not a triage tool. Design opens the spec pull request in a later phase.

The CLI is `node pkg/triage/cli.js <tool>`. Its stdout is the JSON result. A future MCP server returns that same JSON for the same input.

## Consequences

- The prototype stays a package in this repository. Nothing is hosted.
- A hosted MCP later is an adapter in front of `tools.js`, plus a place to run it and a credential. The tool names stay.
- Tests call the functions. They do not start a server.
