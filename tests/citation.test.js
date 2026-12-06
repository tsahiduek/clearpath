import { describe, expect, it } from "vitest";
import { gradeCase } from "../evals/triage/grade.js";
import { createGitHub } from "../pkg/triage/github.js";
import { mentionsIssue } from "../pkg/triage/mentions.js";
import { validateNote } from "../pkg/triage/note.js";

const ISSUE_1 = "https://github.com/example/widgets/issues/1";
const ISSUE_10 = "https://github.com/example/widgets/issues/10";
const PULL_1 = "https://github.com/example/widgets/pull/1";
const PULL_10 = "https://github.com/example/widgets/pull/10";

describe("citation boundaries", () => {
  it("does not count issue 10 or 12 as a mention of issue 1", () => {
    expect(mentionsIssue(`see ${ISSUE_10}`, 1, ISSUE_1)).toBe(false);
    expect(mentionsIssue(`see ${ISSUE_1}0`, 1, ISSUE_1)).toBe(false);
    expect(mentionsIssue("fixes https://github.com/example/widgets/issues/12", 1, ISSUE_1)).toBe(false);
    expect(mentionsIssue(`see ${ISSUE_1}`, 1, ISSUE_1)).toBe(true);
    expect(mentionsIssue(`fixes ${ISSUE_1}.`, 1, ISSUE_1)).toBe(true);
    expect(mentionsIssue("fixes #1", 1, ISSUE_1)).toBe(true);
    expect(mentionsIssue("fixes #10", 1, ISSUE_1)).toBe(false);
    expect(mentionsIssue("fixes #12", 1, ISSUE_1)).toBe(false);
    expect(mentionsIssue(`see ${ISSUE_1}/`, 1, ISSUE_1)).toBe(true);
    expect(mentionsIssue(`see ${ISSUE_1}/files`, 1, ISSUE_1)).toBe(true);
    expect(mentionsIssue(`see ${ISSUE_1}/commits`, 1, ISSUE_1)).toBe(true);
    expect(mentionsIssue(`see ${ISSUE_1}.diff`, 1, ISSUE_1)).toBe(true);
    expect(mentionsIssue(`see ${ISSUE_10}/files`, 1, ISSUE_1)).toBe(false);
  });

  it("does not accept a longer pull URL or file path as evidence for a shorter one", () => {
    const context = {
      issue: { number: 1, created_at: "2026-01-01T00:00:00Z" },
      open_linked: [{ html_url: PULL_1 }],
      open_unlinked: [],
      landed: [{ html_url: PULL_1 }],
      files: ["src/a.js", "src/cart.js"],
      open_issues: [],
    };
    expect(validateNote(note(`landed in ${PULL_10}`), context)).toBe(
      "already_resolved must cite a default-branch file or a landed URL.",
    );
    expect(validateNote(note(`landed in ${PULL_10}`), { ...context, open_linked: [] })).toMatch(/landed URL|default-branch file/);
    expect(validateNote(note("see src/a.json"), { ...context, open_linked: [], landed: [] })).toMatch(/landed URL|default-branch file/);
    expect(validateNote(note(`landed in ${PULL_1}`), { ...context, open_linked: [{ html_url: PULL_10 }] })).toBeNull();
    expect(validateNote(note("already in src/cart.js."), { ...context, open_linked: [], landed: [] })).toBeNull();
    expect(validateNote(note(`see ${PULL_1}/files and src/cart.js`), context)).toBe(
      "already_resolved cannot cite an open pull request.",
    );
    expect(validateNote(note(`shipped in ${PULL_1}.diff`), { ...context, open_linked: [] })).toBeNull();
    expect(validateNote(note(`shipped in ${PULL_1}/commits`), { ...context, open_linked: [] })).toBeNull();

    const graded = gradeCase(
      { expected_route: "already_resolved", open_linked: [{ html_url: PULL_1 }], open_unlinked: [] },
      { route: "already_resolved", resolution_evidence: `landed in ${PULL_10}` },
    );
    expect(graded.some((error) => /open pull request/.test(error))).toBe(false);
    expect(
      gradeCase(
        { expected_route: "already_resolved", open_linked: [{ html_url: PULL_1 }] },
        { route: "already_resolved", resolution_evidence: PULL_1 },
      ).some((error) => /open pull request/.test(error)),
    ).toBe(true);
    expect(
      gradeCase(
        { expected_route: "already_resolved", open_linked: [{ html_url: PULL_1 }] },
        { route: "already_resolved", resolution_evidence: `${PULL_1}/files and src/cart.js` },
      ).some((error) => /open pull request/.test(error)),
    ).toBe(true);
  });
});

describe("project query failures", () => {
  it("fails the run when GraphQL returns errors or no project", async () => {
    const failed = createGitHub({
      repoUrl: "https://github.com/example/widgets",
      fetchImpl: async () => json({ errors: [{ message: "Something went wrong" }] }),
    });
    await expect(failed.listProjectIssueNumbers("https://github.com/orgs/example/projects/1")).rejects.toThrow(
      /project query failed/i,
    );

    const missing = createGitHub({
      repoUrl: "https://github.com/example/widgets",
      fetchImpl: async () => json({ data: { organization: { projectV2: null } } }),
    });
    await expect(missing.listProjectIssueNumbers("https://github.com/orgs/example/projects/9")).rejects.toThrow(
      /did not return a project/i,
    );
  });

  it("returns an empty list when the project exists and has no issues", async () => {
    const empty = createGitHub({
      repoUrl: "https://github.com/example/widgets",
      fetchImpl: async () =>
        json({
          data: {
            organization: {
              projectV2: { items: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } },
            },
          },
        }),
    });
    await expect(empty.listProjectIssueNumbers("https://github.com/orgs/example/projects/1")).resolves.toEqual([]);
  });

  it("keeps readable issues when one project item cannot be read", async () => {
    const partial = createGitHub({
      repoUrl: "https://github.com/example/widgets",
      fetchImpl: async () =>
        json({
          data: {
            organization: {
              projectV2: {
                items: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [{ content: { number: 4 } }, { content: null }, { content: { number: 9 } }],
                },
              },
            },
          },
          errors: [{ message: "Could not resolve to a node", path: ["organization", "projectV2", "items", "nodes", 1] }],
        }),
    });
    await expect(partial.listProjectIssueNumbers("https://github.com/orgs/example/projects/1")).resolves.toEqual([4, 9]);

    const unreadable = createGitHub({
      repoUrl: "https://github.com/example/widgets",
      fetchImpl: async () =>
        json({
          data: {
            organization: {
              projectV2: {
                items: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [{ content: null }] },
              },
            },
          },
          errors: [{ message: "Could not resolve to a node" }],
        }),
    });
    await expect(unreadable.listProjectIssueNumbers("https://github.com/orgs/example/projects/1")).rejects.toThrow(
      /project query failed/i,
    );
  });
});

function note(resolution_evidence) {
  return {
    route: "already_resolved",
    summary: "The default branch already rejects a zero quantity.",
    affected_areas: ["cart"],
    risk: "low",
    risk_reason: "Behavior already matches the request.",
    suggested_approach: "",
    open_questions: [],
    proposed_pull_request_links: [],
    duplicates_closed: [],
    resolution_evidence,
  };
}

function json(payload) {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    text: async () => JSON.stringify(payload),
  };
}
