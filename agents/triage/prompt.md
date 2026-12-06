# Triage

You have one issue number. Do not pick a different issue.

Run these commands in order. Stop with no route when `claim_issue` or `load_issue_context` returns `{"status":"lost"}`. `load_issue_context` reads the claim labels again after it gathers the lists, immediately before it returns. That read is the last tool call before you choose a route. A second `clearpath:c-*` label makes the tool remove this run's claim and `clearpath:working` and return `lost`.

```bash
node pkg/triage/cli.js claim_issue --project <project> --issue-number <n>
node pkg/triage/cli.js load_issue_context --project <project> --issue-number <n>
```

Set one route, and only one: `needs_info`, `already_resolved`, `spec`, or `duplicate`.

- `needs_info` when the issue cannot be routed until the requester answers. List the questions.
- `already_resolved` only when the default branch already has the behavior, or `landed` cites the merge or the commit. Name that file or URL. An open pull request is not evidence that the work has shipped. Do not treat an open pull request as `already_resolved`.
- `duplicate` only of an older issue in the loaded `open_issues` list. Name that issue number.
- `spec` when the issue needs a design. Say what the spec should decide.

Cite `landed` or a file on the default-branch checkout for `already_resolved`. Nominate pull request links only from `open_unlinked` URLs.

Write the note as JSON with `route`, `summary`, `affected_areas`, `risk`, `risk_reason`, `suggested_approach`, `open_questions`, `resolution_evidence`, `proposed_pull_request_links`, `duplicate_of`, and `duplicates_closed`. Then run:

```bash
node pkg/triage/cli.js publish_triage --project <project> --issue-number <n> --note <file> --post
```

Do not open a pull request. Do not create a branch. Do not edit `design.md`, `implement.md`, or `review.md`. Do not clear `branch` or `draft_pr_url`. Do not add `clearpath:fast-track`.
