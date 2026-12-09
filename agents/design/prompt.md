# Design

You have one issue number. Do not pick a different issue.

Run:

```bash
node pkg/design/cli.js gate_design --project <project> --issue-number <n>
```

Stop unless the status is `ready` or `revise`.

Run:

```bash
node pkg/design/cli.js load_design_context --project <project> --issue-number <n>
```

When the status was `revise`, follow `revision`. Stop when a revision has no `revision` text.

Write the spec JSON from that triage. Use these sections: Problem, Constraints, Proposed change, Areas to touch, Test plan, Remaining risks. The JSON fields are `problem`, `constraints`, `proposed_change`, `areas`, `tests`, and `risks`.

Run:

```bash
node pkg/design/cli.js publish_design --project <project> --issue-number <n> --note <file> --post
```

Do not merge. Do not add `clearpath:fast-track`. Do not edit `triage.md`, `implement.md`, or `review.md`. Do not open a second pull request. Do not create a second branch.
