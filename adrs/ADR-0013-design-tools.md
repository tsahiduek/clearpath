# ADR-0013: Design tools are functions. The CLI is the adapter.

## Status

Accepted

## Context

The design steps other than the spec text are deterministic: the gate, the branch name, the empty commit, the draft pull request, the timeout, and the fast-track label. The model writes the spec JSON. ADR-0010 kept the triage helpers as functions with a CLI adapter so a later MCP server could wrap the same list. Design needs the same boundary.

## Decision

Each helper is one function in `pkg/design` with a JSON result. The function does not call a model. `pkg/design/tools.js` lists the name, the input fields, and the function. This phase ships the CLI adapter. An MCP adapter is a later file over the same list.

| Tool | What it does |
|------|----------------|
| `request_triage_approval` | Posts one issue comment asking for a reply whose first line is `approve`. A schedule calls it. The model does not. |
| `next_design` | Returns one issue that needs a design written or revised, or `none`. |
| `gate_design` | Returns whether this issue may be designed, revised, or must stop. |
| `load_design_context` | Returns the triage note, the issue, the task fields, and the stored revision text. |
| `publish_design` | Checks the spec, writes `design.md`, opens or updates the draft pull request, and writes `status.yaml`. |
| `read_design_review` | Applies `approve` and `revise` on the draft pull request, and stores a review body as the revision text. |
| `block_design` | Applies the approval timeout. A schedule calls it. The model does not. |
| `resume_design` | Clears `blocked` when a person has replied, classifies that reply, and stores revision text. |
| `mark_fast_track` | Adds `clearpath:fast-track` when the design is approved and the draft pull request is still open. It does not merge. |

The CLI is `node pkg/design/cli.js <tool>`. Its stdout is the JSON result.

## Consequences

- Tests call the functions. They do not start a server and they do not call a model.
- The model step stays in `agents/design/prompt.md`.
- A hosted MCP later wraps `tools.js`. The tool names stay.
