export const TRIAGE_APPROVAL_COMMENT = `## Triage approval

The route is spec. Design has not opened a pull request.

A person with write access to this repository replies with a comment whose first line is approve, to start Design.
Comments from other people do not start Design.
`;

export const DESIGN_APPROVAL_COMMENT = `## Design approval

The design is in this pull request's body and in the task folder.

A person with write access to this repository can reply \`approve\` to accept this design.
Reply \`revise\` and then what should change, to send it back.
Comments from other people are not an approval and are not a revision.

Design does not merge this pull request.
After you approve it, ClearPath adds clearpath:fast-track and leaves this pull request open so implementation can commit here.
`;

export const TIMEOUT_COMMENT = `## Design: approval timed out

Decision: approve this design or ask for a revision.
Who must answer: a person with write access to the target repository.
Choices:
1. approve
2. revise

The task folder, the branch, and this draft pull request stay.
`;

export function issuePointer(draftPrUrl) {
  return `Design opened a draft pull request: ${draftPrUrl}\nApproval is on that pull request.\n`;
}
