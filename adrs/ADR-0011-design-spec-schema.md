# ADR-0011: The design spec is a checked markdown file

## Status

Proposed

## Context

Phase 2 writes `design.md` in the task folder. The system plan names the sections: the problem and the constraints from triage, the proposed change, the areas to touch, the test plan, and the remaining risks. It also asks for a link back to the triage.

A free-form note can skip a section and still look finished. Triage already separates the model text from the file: the model writes JSON, and the package checks it and renders the markdown. A failed check writes nothing.

## Decision

The model writes JSON with `problem`, `constraints`, `proposed_change`, `areas`, `tests`, and `risks`. `publish_design` checks that JSON and renders `design.md`. The package writes the link to `triage.md`. The model does not supply that link.

`problem`, `constraints`, and `proposed_change` are non-empty strings. `areas` and `tests` are lists with at least one non-empty entry. `risks` is a list; an empty list renders `None.`

A failed check writes no `design.md`, no branch, and no pull request.

The heading order is Problem, Constraints, Proposed change, Areas to touch, Test plan, Remaining risks.

## Consequences

- A design that omits the change or the test plan does not publish.
- Tests can render a fixture note and read the headings back.
- The package, not the model, keeps the link to triage intact when the design is revised.
- Paraphrasing the triage is a model judgment. The checker does not compare sentences.
