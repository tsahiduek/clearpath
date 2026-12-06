import { claimIssue } from "./claim.js";
import { loadIssueContext } from "./context.js";
import { janitor, publishTriage } from "./publish.js";
import { issuePicker } from "./select.js";

export const tools = {
  issue_picker: {
    input: ["project", "issue-number"],
    run: issuePicker,
  },
  claim_issue: {
    input: ["project", "issue-number"],
    run: claimIssue,
  },
  load_issue_context: {
    input: ["project", "issue-number"],
    run: loadIssueContext,
  },
  publish_triage: {
    input: ["project", "issue-number", "note", "post"],
    run: publishTriage,
  },
  janitor: {
    input: ["project", "post"],
    run: janitor,
  },
};
