// Sketch of the proposed Phase 1 tools. Not the implementation.
// A later MCP server would call these same functions.

const sampleIssues = [
  { number: 10, created_at: "2026-01-01T00:00:00Z", labels: ["bug"] },
  { number: 12, created_at: "2026-02-01T00:00:00Z", labels: ["clearpath:spec"] },
  { number: 11, created_at: "2026-01-02T00:00:00Z", labels: ["clearpath:needs-info", "clearpath:ready-for-triage"] },
];

function eligible(issue) {
  const labels = issue.labels;
  const claimed = labels.some((label) => label === "clearpath:working" || label.startsWith("clearpath:c-"));
  if (claimed) return false;
  const clearpath = labels.filter((label) => label.startsWith("clearpath:"));
  return clearpath.length === 0 || clearpath.includes("clearpath:ready-for-triage");
}

export const tools = {
  async issue_picker({ project, "issue-number": issueNumber }) {
    if (issueNumber) return { status: "picked", issue_number: Number(issueNumber) };
    const picked = sampleIssues
      .filter(eligible)
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.number - b.number)[0];
    if (!picked) return { status: "none", project };
    return { status: "picked", project, issue_number: picked.number };
  },

  async claim_issue({ project, "issue-number": issueNumber }) {
    const claimId = "a1b2c3d4e5f6";
    return { status: "claimed", project, issue_number: Number(issueNumber), claim_id: claimId };
  },

  async load_issue_context({ project, "issue-number": issueNumber }) {
    return {
      project,
      issue_number: Number(issueNumber),
      landed: [],
      open_linked: [],
      open_unlinked: [],
      open_issues: [{ number: 9, title: "Reject a cart with quantity zero", created_at: "2025-12-01T00:00:00Z" }],
    };
  },

  async publish_triage({ project, "issue-number": issueNumber }) {
    return { status: "published", project, issue_number: Number(issueNumber), route: "spec" };
  },
};
