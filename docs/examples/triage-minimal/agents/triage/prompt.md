# Triage

You have one issue number. Do not pick a different issue.

Run, and stop if `claim_issue` or `load_issue_context` returns `lost`:

    node pkg/triage/cli.js claim_issue --project <project> --issue-number <n>
    node pkg/triage/cli.js load_issue_context --project <project> --issue-number <n>

From the context, set one route:

- `needs_info` when the issue cannot be routed until the requester answers. List the questions.
- `already_resolved` when the default branch already has the behavior, or `landed` cites the merge. Name that evidence. An open pull request does not qualify.
- `duplicate` when an older issue in `open_issues` asks for the same change. Name that issue number.
- `spec` otherwise. Say what the spec should decide.

Write the note JSON, then run:

    node pkg/triage/cli.js publish_triage --project <project> --issue-number <n> --note <file> --post

Do not open a pull request. Do not create a branch.
