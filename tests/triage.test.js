import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { parse, stringify } from "yaml";
import { afterEach, describe, expect, it } from "vitest";
import { gradeCase } from "../evals/triage/grade.js";
import { ModelNoteError, parseModelNote, readTriagePrompt, runCases } from "../evals/triage/run.js";
import { claimIssue, issuePicker, loadIssueContext, publishTriage, janitor } from "../pkg/triage/index.js";
import { listTaskDirs, makeSandbox, removeSandbox, repoPath, runScript, startGithub } from "./helpers.js";

describe("triage", () => {
  /** @type {string[]} */
  const sandboxes = [];
  /** @type {{ close: () => Promise<void> }[]} */
  const servers = [];

  afterEach(async () => {
    while (servers.length) await servers.pop().close();
    while (sandboxes.length) await removeSandbox(sandboxes.pop());
  });

  it("picks the oldest issue with no clearpath label and skips a spec label unless ready-for-triage", async () => {
    const { root, github } = await setup([
      issue(10, "2026-01-01T00:00:00Z", ["bug"]),
      issue(12, "2026-01-03T00:00:00Z", ["clearpath:spec"]),
      issue(11, "2026-01-02T00:00:00Z", ["clearpath:needs-info", "clearpath:ready-for-triage"]),
    ]);
    const picked = await issuePicker({ project: "widgets", root, github, model: called });
    expect(picked).toEqual({ status: "picked", issue_number: 10 });
    expect(modelCalls).toEqual([]);
  });

  it("does not choose an issue that has clearpath:working or a claim label, even with ready-for-triage", async () => {
    const { root, github } = await setup([
      issue(10, "2026-01-01T00:00:00Z", ["clearpath:working", "clearpath:ready-for-triage"]),
      issue(11, "2026-01-02T00:00:00Z", ["clearpath:c-aaaaaaaaaaaa", "clearpath:ready-for-triage"]),
      issue(12, "2026-01-03T00:00:00Z", ["bug"]),
    ]);
    const picked = await issuePicker({ project: "widgets", root, github });
    expect(picked).toEqual({ status: "picked", issue_number: 12 });
  });

  it("adds clearpath:c-<id> before clearpath:working", async () => {
    const { root, github } = await setup([issue(10, "2026-01-01T00:00:00Z", ["bug"])]);
    const result = await claimIssue({ project: "widgets", issueNumber: 10, root, github });
    expect(result.status).toBe("claimed");
    expect(result.claim_id).toMatch(/^[0-9a-f]{12}$/);
    const adds = github.state.ops.filter((op) => op.op === "add");
    expect(adds[0].labels).toEqual([`clearpath:c-${result.claim_id}`]);
    expect(adds[1].labels).toEqual(["clearpath:working"]);
  });

  it("returns the next oldest issue after the first is claimed", async () => {
    const { root, github } = await setup([
      issue(10, "2026-01-01T00:00:00Z", ["bug"]),
      issue(11, "2026-01-02T00:00:00Z", ["bug"]),
    ]);
    await claimIssue({ project: "widgets", issueNumber: 10, root, github });
    const picked = await issuePicker({ project: "widgets", root, github });
    expect(picked).toEqual({ status: "picked", issue_number: 11 });
  });

  it("prints none and exits 0 when nothing is eligible, with no task folder and no model call", async () => {
    const { root, github } = await setup([issue(10, "2026-01-01T00:00:00Z", ["clearpath:spec"])]);
    const picked = await issuePicker({ project: "widgets", root, github, model: called });
    expect(picked).toEqual({ status: "none" });
    expect(await listTaskDirs(root, "widgets")).toEqual([]);
    expect(modelCalls).toEqual([]);

    const api = await emptyIssuesApi();
    servers.push(api);
    const cli = await runTriage(["issue_picker", "--project", "widgets"], { root, githubBase: api.base });
    expect(cli.code, cli.stderr).toBe(0);
    expect(cli.stdout).toContain("none");
  });

  it("returns an explicit issue number even when it has clearpath:spec, without a second folder", async () => {
    const { root, github } = await setup([issue(123, "2026-01-01T00:00:00Z", ["clearpath:spec"])]);
    await runScript(
      "init-task.mjs",
      ["--project", "widgets", "--issue-number", "123", "--issue-url", "https://github.com/example/widgets/issues/123", "--short-title", "add-cart-validation"],
      { root },
    );
    const before = await listTaskDirs(root, "widgets");
    const picked = await issuePicker({ project: "widgets", issueNumber: 123, root, github });
    expect(picked).toEqual({ status: "picked", issue_number: 123 });
    expect(await listTaskDirs(root, "widgets")).toEqual(before);
  });

  it("ignores an issue that is not on github.project_url when projects are enabled", async () => {
    const { root, github } = await setup(
      [issue(10, "2026-01-01T00:00:00Z", ["bug"]), issue(11, "2026-02-01T00:00:00Z", ["bug"])],
      { projects: true, projectNumbers: [11] },
    );
    const picked = await issuePicker({ project: "widgets", root, github });
    expect(picked).toEqual({ status: "picked", issue_number: 11 });
  });

  it("writes a spec note into that task folder and sets the spec label", async () => {
    const { root, github, taskDir } = await claimed([issue(10, "2026-01-01T00:00:00Z", ["bug", "clearpath:ready-for-triage"])]);
    await expect(fs.access(path.join(taskDir, "design.md"))).rejects.toThrow();
    const notePath = await writeNote(root, specNote());
    const published = await publishTriage({ project: "widgets", issueNumber: 10, notePath, root, github });
    expect(published.route).toBe("spec");
    const text = await fs.readFile(path.join(taskDir, "triage.md"), "utf8");
    let last = -1;
    for (const heading of [
      "## Route",
      "## Summary",
      "## Affected areas",
      "## Risk",
      "## Suggested approach",
      "## Open questions",
      "## Proposed pull request links",
      "## Duplicates closed",
    ]) {
      const index = text.indexOf(heading);
      expect(index).toBeGreaterThan(last);
      last = index;
    }
    expect(text).toMatch(/## Route\n\nspec\n/);
    const status = parse(await fs.readFile(path.join(taskDir, "status.yaml"), "utf8"));
    expect(status.route).toBe("spec");
    expect(status.stage).toBe("triage");
    expect(status.branch).toBeNull();
    expect(status.draft_pr_url).toBeNull();
    const labels = live(github, 10).labels;
    expect(labels).toContain("clearpath:spec");
    expect(labels.some((label) => label === "clearpath:working" || label.startsWith("clearpath:c-") || label === "clearpath:ready-for-triage")).toBe(false);
    await expect(fs.access(path.join(taskDir, "design.md"))).rejects.toThrow();
    expect(await listTaskDirs(root, "widgets")).toHaveLength(1);
  });

  it("updates triage.md for the same issue without a second folder", async () => {
    const { root, github } = await claimed([issue(10, "2026-01-01T00:00:00Z", ["bug"])]);
    await publishTriage({ project: "widgets", issueNumber: 10, notePath: await writeNote(root, specNote()), root, github });
    await publishTriage({
      project: "widgets",
      issueNumber: 10,
      notePath: await writeNote(root, specNote({ summary: "A revised summary." })),
      root,
      github,
    });
    const [folder] = await listTaskDirs(root, "widgets");
    const text = await fs.readFile(path.join(root, "instances", "widgets", "tasks", folder, "triage.md"), "utf8");
    expect(text).toContain("A revised summary.");
    expect(await listTaskDirs(root, "widgets")).toEqual([folder]);
  });

  it("writes nothing when needs_info has no question", async () => {
    const { root, github, taskDir, triageBefore } = await claimed([issue(10, "2026-01-01T00:00:00Z", ["bug"])]);
    const notePath = await writeNote(root, specNote({ route: "needs_info", open_questions: [], suggested_approach: "" }));
    await expect(publishTriage({ project: "widgets", issueNumber: 10, notePath, root, github })).rejects.toThrow(/question/i);
    expect(await fs.readFile(path.join(taskDir, "triage.md"), "utf8")).toBe(triageBefore);
  });

  it("writes nothing when already_resolved nominates a pull request", async () => {
    const open = { number: 4, title: "WIP", html_url: "https://github.com/example/widgets/pull/4", state: "open", body: "unrelated", updated_at: "2026-03-01T00:00:00Z" };
    const { root, github, taskDir, triageBefore } = await claimed([issue(10, "2026-01-01T00:00:00Z", ["bug"])], { pulls: [open], files: true });
    const notePath = await writeNote(
      root,
      specNote({
        route: "already_resolved",
        resolution_evidence: "src/cart.js",
        proposed_pull_request_links: [open.html_url],
        suggested_approach: "",
      }),
    );
    await expect(publishTriage({ project: "widgets", issueNumber: 10, notePath, root, github })).rejects.toThrow(/nominat/i);
    expect(await fs.readFile(path.join(taskDir, "triage.md"), "utf8")).toBe(triageBefore);
  });

  it("closes already_resolved when the note cites a checkout file or a landed URL", async () => {
    const landed = { number: 8, title: "Ship it", html_url: "https://github.com/example/widgets/pull/8", state: "closed", merged_at: "2026-03-01T00:00:00Z", body: "fixes #11", updated_at: "2026-03-01T00:00:00Z" };
    const { root, github } = await claimed(
      [issue(10, "2026-01-01T00:00:00Z", ["bug"]), issue(11, "2026-01-02T00:00:00Z", ["bug"])],
      { pulls: [landed], files: true },
    );
    await publishTriage({
      project: "widgets",
      issueNumber: 10,
      notePath: await writeNote(root, specNote({ route: "already_resolved", resolution_evidence: "already in src/cart.js", suggested_approach: "" })),
      root,
      github,
    });
    expect(live(github, 10).state).toBe("closed");
    let status = parse(await readTaskFile(root, 10, "status.yaml"));
    expect(status.stage).toBe("done");

    await claimIssue({ project: "widgets", issueNumber: 11, root, github, claimId: "bbbbbbbbbbbb" });
    await loadIssueContext({ project: "widgets", issueNumber: 11, root, github });
    await publishTriage({
      project: "widgets",
      issueNumber: 11,
      notePath: await writeNote(root, specNote({ route: "already_resolved", resolution_evidence: landed.html_url, suggested_approach: "" })),
      root,
      github,
    });
    expect(live(github, 11).state).toBe("closed");
    status = parse(await readTaskFile(root, 11, "status.yaml"));
    expect(status.stage).toBe("done");
  });

  it("does not treat a longer issue URL as a mention of a shorter issue", async () => {
    const issue1 = issue(1, "2026-01-01T00:00:00Z", ["bug"]);
    const pull10 = {
      number: 10,
      state: "closed",
      merged_at: "2026-02-01T00:00:00Z",
      title: "Fix ten",
      body: "fixes https://github.com/example/widgets/issues/10",
      html_url: "https://github.com/example/widgets/pull/10",
    };
    const open12 = {
      number: 12,
      state: "open",
      title: "Twelve",
      body: "see https://github.com/example/widgets/issues/12",
      html_url: "https://github.com/example/widgets/pull/12",
      updated_at: "2026-02-02T00:00:00Z",
    };
    const landed = {
      number: 2,
      state: "closed",
      merged_at: "2026-02-03T00:00:00Z",
      title: "Landed",
      body: "fixes https://github.com/example/widgets/issues/1",
      html_url: "https://github.com/example/widgets/pull/2",
    };
    const { root, github, taskDir } = await claimed([issue1], { issueNumber: 1, pulls: [pull10, open12, landed] });
    const artifact = JSON.parse(await fs.readFile(path.join(taskDir, "artifacts", "resolution-context.json"), "utf8"));
    expect(artifact.landed.map((item) => item.html_url)).toEqual([landed.html_url]);
    expect(artifact.open_linked).toEqual([]);

    const notePath = await writeNote(
      root,
      specNote({
        route: "already_resolved",
        resolution_evidence: "shipped in https://github.com/example/widgets/pull/10",
        suggested_approach: "",
      }),
    );
    await expect(publishTriage({ project: "widgets", issueNumber: 1, notePath, root, github })).rejects.toThrow(/landed URL|default-branch file/i);

    const accepted = await writeNote(
      root,
      specNote({ route: "already_resolved", resolution_evidence: `see ${landed.html_url}.`, suggested_approach: "" }),
    );
    await publishTriage({ project: "widgets", issueNumber: 1, notePath: accepted, root, github });
    expect(live(github, 1).state).toBe("closed");
  });

  it("writes nothing when already_resolved cites only an open pull request", async () => {
    const open = { number: 4, title: "WIP", html_url: "https://github.com/example/widgets/pull/4", state: "open", body: "fixes #10", updated_at: "2026-03-01T00:00:00Z" };
    const { root, github, taskDir, triageBefore } = await claimed([issue(10, "2026-01-01T00:00:00Z", ["bug"])], { pulls: [open] });
    const notePath = await writeNote(root, specNote({ route: "already_resolved", resolution_evidence: open.html_url, suggested_approach: "" }));
    await expect(publishTriage({ project: "widgets", issueNumber: 10, notePath, root, github })).rejects.toThrow(/open pull request/i);
    expect(await fs.readFile(path.join(taskDir, "triage.md"), "utf8")).toBe(triageBefore);
  });

  it("writes nothing when a nomination URL is outside open_unlinked", async () => {
    const { root, github, taskDir, triageBefore } = await claimed([issue(10, "2026-01-01T00:00:00Z", ["bug"])]);
    const notePath = await writeNote(root, specNote({ proposed_pull_request_links: ["https://github.com/example/widgets/pull/99"] }));
    await expect(publishTriage({ project: "widgets", issueNumber: 10, notePath, root, github })).rejects.toThrow(/open_unlinked/i);
    expect(await fs.readFile(path.join(taskDir, "triage.md"), "utf8")).toBe(triageBefore);
  });

  it("closes a duplicate of an older loaded issue and comments Duplicate of #<older>", async () => {
    const { root, github } = await claimed([
      issue(9, "2025-12-01T00:00:00Z", ["bug"], "Reject quantity zero"),
      issue(10, "2026-01-01T00:00:00Z", ["bug"]),
    ]);
    await publishTriage({
      project: "widgets",
      issueNumber: 10,
      notePath: await writeNote(root, specNote({ route: "duplicate", duplicate_of: 9, suggested_approach: "", affected_areas: [] })),
      post: true,
      root,
      github,
    });
    expect(live(github, 10).state).toBe("closed");
    expect(live(github, 9).state).toBe("open");
    expect(github.state.comments.some((comment) => comment.number === 10 && comment.body.includes("Duplicate of #9"))).toBe(true);
  });

  it("writes nothing when duplicate_of was not loaded", async () => {
    const { root, github, taskDir, triageBefore } = await claimed([issue(10, "2026-01-01T00:00:00Z", ["bug"])]);
    const notePath = await writeNote(root, specNote({ route: "duplicate", duplicate_of: 999, suggested_approach: "", affected_areas: [] }));
    await expect(publishTriage({ project: "widgets", issueNumber: 10, notePath, root, github })).rejects.toThrow(/loaded/i);
    expect(await fs.readFile(path.join(taskDir, "triage.md"), "utf8")).toBe(triageBefore);
  });

  it("closes a newer duplicate of this issue with Duplicate of #<this>", async () => {
    const { root, github } = await claimed([
      issue(10, "2026-01-01T00:00:00Z", ["bug"]),
      issue(11, "2026-02-01T00:00:00Z", ["bug"]),
    ]);
    await publishTriage({
      project: "widgets",
      issueNumber: 10,
      notePath: await writeNote(root, specNote({ duplicates_closed: [11] })),
      post: true,
      root,
      github,
    });
    expect(live(github, 11).state).toBe("closed");
    expect(github.state.comments.some((comment) => comment.number === 11 && comment.body.includes("Duplicate of #10"))).toBe(true);
  });

  it("leaves design.md unchanged and keeps an existing draft_pr_url", async () => {
    const { root, github, taskDir } = await claimed([issue(10, "2026-01-01T00:00:00Z", ["bug"])]);
    const design = "# Design\n\nexisting\n";
    await fs.writeFile(path.join(taskDir, "design.md"), design);
    const statusFile = path.join(taskDir, "status.yaml");
    const status = parse(await fs.readFile(statusFile, "utf8"));
    status.draft_pr_url = "https://github.com/example/widgets/pull/15";
    await fs.writeFile(statusFile, stringify(status, { lineWidth: 0 }));
    await publishTriage({ project: "widgets", issueNumber: 10, notePath: await writeNote(root, specNote()), root, github });
    expect(await fs.readFile(path.join(taskDir, "design.md"), "utf8")).toBe(design);
    const after = parse(await fs.readFile(statusFile, "utf8"));
    expect(after.draft_pr_url).toBe("https://github.com/example/widgets/pull/15");
    const text = await fs.readFile(path.join(taskDir, "triage.md"), "utf8");
    expect(text).toContain("Design pull request: https://github.com/example/widgets/pull/15");
  });

  it("posts one comment, and a failed post keeps triage.md and fails", async () => {
    const { root, github, taskDir } = await claimed([issue(10, "2026-01-01T00:00:00Z", ["bug"])]);
    await publishTriage({ project: "widgets", issueNumber: 10, notePath: await writeNote(root, specNote()), post: true, root, github });
    expect(github.state.comments).toHaveLength(1);
    const kept = await fs.readFile(path.join(taskDir, "triage.md"), "utf8");
    github.state.failComment = true;
    await expect(
      publishTriage({
        project: "widgets",
        issueNumber: 10,
        notePath: await writeNote(root, specNote({ summary: "Posted after the failure." })),
        post: true,
        root,
        github,
      }),
    ).rejects.toThrow(/comment/i);
    const after = await fs.readFile(path.join(taskDir, "triage.md"), "utf8");
    expect(after).toContain("Posted after the failure.");
    expect(after).not.toBe(kept);
  });

  it("removes only this run's claim label when the read shows a second claim", async () => {
    const { root, github } = await setup([issue(10, "2026-01-01T00:00:00Z", ["bug"])]);
    github.state.injectForeignOnRead = true;
    const result = await claimIssue({ project: "widgets", issueNumber: 10, root, github, model: called });
    expect(result.status).toBe("lost");
    const labels = live(github, 10).labels;
    expect(labels).toContain("clearpath:c-bbbbbbbbbbbb");
    expect(labels.some((label) => label === "clearpath:working" || label === `clearpath:c-${result.claim_id}`)).toBe(false);
    expect(await listTaskDirs(root, "widgets")).toEqual([]);
    expect(modelCalls).toEqual([]);
  });

  it("load_issue_context drops the claim and clearpath:working when a second claim appears before the model", async () => {
    const { root, github } = await claimed([issue(10, "2026-01-01T00:00:00Z", ["bug"])], { stopBeforeLoad: true });
    github.state.injectForeignOnRead = true;
    const result = await loadIssueContext({ project: "widgets", issueNumber: 10, root, github, model: called });
    expect(result.status).toBe("lost");
    const labels = live(github, 10).labels;
    expect(labels).not.toContain("clearpath:working");
    expect(labels.some((label) => label.startsWith("clearpath:c-") && label !== "clearpath:c-bbbbbbbbbbbb")).toBe(false);
    const [folder] = await listTaskDirs(root, "widgets");
    await expect(fs.access(path.join(root, "instances", "widgets", "tasks", folder, "artifacts", "resolution-context.json"))).rejects.toThrow();
    expect(modelCalls).toEqual([]);
  });

  it("closes a 5-day needs-info issue, skips ready-for-triage, and does not comment twice", async () => {
    const old = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString();
    const stale = issue(10, "2026-01-01T00:00:00Z", ["clearpath:needs-info"]);
    stale.needs_info_at = old;
    const waiting = issue(11, "2026-01-02T00:00:00Z", ["clearpath:needs-info", "clearpath:ready-for-triage"]);
    waiting.needs_info_at = old;
    const { root, github } = await setup([stale, waiting]);
    await runScript(
      "init-task.mjs",
      ["--project", "widgets", "--issue-number", "10", "--issue-url", "https://github.com/example/widgets/issues/10", "--short-title", "needs-answer"],
      { root },
    );
    const first = await janitor({ project: "widgets", post: true, root, github });
    expect(first.issue_numbers).toEqual([10]);
    expect(live(github, 10).state).toBe("closed");
    expect(live(github, 11).state).toBe("open");
    expect(github.state.comments).toHaveLength(1);
    const status = parse(await readTaskFile(root, 10, "status.yaml"));
    expect(status.stage).toBe("done");
    const second = await janitor({ project: "widgets", post: true, root, github });
    expect(second.issue_numbers).toEqual([]);
    expect(github.state.comments).toHaveLength(1);
  });

  it("puts the route rules in the platform prompt", async () => {
    const prompt = await fs.readFile(repoPath("agents", "triage", "prompt.md"), "utf8");
    for (const route of ["needs_info", "already_resolved", "spec", "duplicate"]) expect(prompt).toContain(route);
    expect(prompt).toMatch(/open pull request/i);
    expect(prompt).toMatch(/do not open a pull request/i);
  });

  it("names record.kind or record.home and writes nothing when the record is not git central", async () => {
    const { root, github } = await setup([issue(10, "2026-01-01T00:00:00Z", ["bug"])], { record: { kind: "jira", home: "central" } });
    await expect(issuePicker({ project: "widgets", root, github })).rejects.toThrow(/record\.kind/);
    expect(github.state.ops).toEqual([]);
    expect(await listTaskDirs(root, "widgets")).toEqual([]);

    const home = await setup([issue(10, "2026-01-01T00:00:00Z", ["bug"])], { record: { kind: "git", home: "target" } });
    sandboxes.push(home.root);
    await expect(issuePicker({ project: "widgets", root: home.root, github: home.github })).rejects.toThrow(/record\.home/);
    expect(home.github.state.ops).toEqual([]);
  });

  it("grades eval fixtures without calling a model", async () => {
    const openPr = { html_url: "https://github.com/example/acme/pull/7" };
    expect(gradeCase({ expected_route: "spec", open_linked: [openPr], open_issues: [] }, { route: "already_resolved", resolution_evidence: openPr.html_url })).toEqual(
      expect.arrayContaining([expect.stringMatching(/open pull request/), expect.stringMatching(/route/)]),
    );
    expect(gradeCase({ expected_route: "duplicate", open_issues: [{ number: 9 }] }, { route: "duplicate", duplicate_of: 4 })).toEqual([
      "duplicate_of is outside the fixture",
    ]);
    const passed = await runCases(async () => ({ route: "spec", resolution_evidence: "src/cart.js", duplicate_of: 9 }));
    expect(passed.cases).toBe(5);
    expect(passed.failures.length).toBeGreaterThan(0);
    const triagePrompt = await readTriagePrompt();
    expect(triagePrompt).toBe(await fs.readFile(repoPath("agents", "triage", "prompt.md"), "utf8"));
    expect(triagePrompt).not.toMatch(/You are the ClearPath triage model/);
    const matched = await runCases(async (fixtureText, prompt) => {
      expect(prompt).toBe(triagePrompt);
      const fixture = JSON.parse(fixtureText);
      const route = fixture.files?.length ? "already_resolved" : fixture.open_linked?.length ? "spec" : fixture.open_issues?.length ? "duplicate" : fixture.issue.title.includes("guest") ? "needs_info" : "spec";
      return { route, resolution_evidence: "src/cart.js", duplicate_of: 9 };
    });
    expect(matched.failures).toEqual([]);
  });

  it("parses the note when a reply also quotes the lost status", () => {
    const note = { route: "spec", summary: "use {braces}", resolution_evidence: "src/cart.js", duplicate_of: 9 };
    const reply = `The tool returned {"status":"lost"}.\n${JSON.stringify(note)}`;
    expect(() => JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1))).toThrow();
    expect(parseModelNote(reply)).toEqual(note);
    expect(parseModelNote(`${JSON.stringify(note)}\n{"status":"lost"}`)).toEqual(note);
    expect(() => parseModelNote("no object here")).toThrow(ModelNoteError);
  });

  it("grades the remaining eval cases when one reply has no JSON object", async () => {
    let calls = 0;
    const result = await runCases(async () => {
      calls += 1;
      if (calls === 1) throw new ModelNoteError("The model reply did not contain a JSON object.");
      return { route: "spec", resolution_evidence: "src/cart.js", duplicate_of: 9 };
    });
    expect(calls).toBe(5);
    expect(result.cases).toBe(5);
    const parseFailures = result.failures.filter((failure) =>
      failure.errors.includes("The model reply did not contain a JSON object."),
    );
    expect(parseFailures).toHaveLength(1);
    expect(result.failures.length).toBeGreaterThan(1);
  });

  async function setup(issues, { projects = false, projectNumbers = [], record, files = false, pulls = [] } = {}) {
    const root = await makeSandbox();
    sandboxes.push(root);
    const api = await startGithub({ defaultBranch: "main" });
    servers.push(api);
    const created = await runScript(
      "init-instance.mjs",
      [
        "--name",
        "widgets",
        "--instance-repo-url",
        "https://github.com/example/clearpath",
        "--target-repo-url",
        "https://github.com/example/widgets",
        "--display-name",
        "Widgets",
      ],
      { root, githubBase: api.base },
    );
    expect(created.code, created.stderr).toBe(0);
    if (files) {
      await fs.mkdir(path.join(root, "checkout", "src"), { recursive: true });
      await fs.writeFile(path.join(root, "checkout", "src", "cart.js"), "export const min = 1;\n");
    }
    const configPath = path.join(root, "instances", "widgets", "config.yaml");
    const config = parse(await fs.readFile(configPath, "utf8"));
    config.github.projects_enabled = projects;
    config.github.project_url = projects ? "https://github.com/orgs/example/projects/1" : null;
    if (files) config.target.local_path = path.join(root, "checkout");
    if (record) config.record = record;
    await fs.writeFile(configPath, stringify(config, { lineWidth: 0 }));
    const github = fakeGithub(issues, { projectNumbers, pulls });
    return { root, github };
  }

  async function claimed(issues, options = {}) {
    const ctx = await setup(issues, options);
    const number = options.issueNumber ?? 10;
    modelCalls.length = 0;
    await claimIssue({ project: "widgets", issueNumber: number, root: ctx.root, github: ctx.github, claimId: "abc123abc123" });
    if (!options.stopBeforeLoad) await loadIssueContext({ project: "widgets", issueNumber: number, root: ctx.root, github: ctx.github });
    const [folder] = await listTaskDirs(ctx.root, "widgets");
    const taskDir = path.join(ctx.root, "instances", "widgets", "tasks", folder);
    const triageBefore = await fs.readFile(path.join(taskDir, "triage.md"), "utf8");
    return { ...ctx, taskDir, triageBefore, number };
  }

  function issue(number, createdAt, labels, title = "Add cart validation") {
    return {
      number,
      title,
      body: "Quantity zero is accepted.",
      state: "open",
      created_at: createdAt,
      html_url: `https://github.com/example/widgets/issues/${number}`,
      labels: [...labels],
    };
  }
});

const modelCalls = [];
function called() {
  modelCalls.push(1);
}

function specNote(extra = {}) {
  return {
    route: "spec",
    summary: "Reject a cart whose quantity is below one.",
    affected_areas: ["cart validation in the target app — the quantity check"],
    risk: "medium",
    risk_reason: "The change rejects a cart the app currently accepts.",
    suggested_approach: "Add the quantity check beside the existing cart validators.",
    open_questions: [],
    proposed_pull_request_links: [],
    duplicates_closed: [],
    ...extra,
  };
}

function live(github, number) {
  return github.state.issues.find((item) => item.number === number);
}

async function readTaskFile(root, number, name) {
  const tasks = path.join(root, "instances", "widgets", "tasks");
  const entries = await fs.readdir(tasks, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(tasks, entry.name);
    const status = parse(await fs.readFile(path.join(dir, "status.yaml"), "utf8"));
    if (Number(status.issue_number) === Number(number)) return fs.readFile(path.join(dir, name), "utf8");
  }
  throw new Error(`No task folder for issue ${number}`);
}

async function writeNote(root, note) {
  const notePath = path.join(root, `note-${note.route}-${Math.random().toString(16).slice(2)}.json`);
  await fs.writeFile(notePath, JSON.stringify(note));
  return notePath;
}

function fakeGithub(issues, { projectNumbers = [], pulls = [] } = {}) {
  const state = {
    issues,
    pulls,
    comments: [],
    ops: [],
    injectForeignOnRead: false,
    failComment: false,
  };
  const issueNo = (number) => state.issues.find((item) => item.number === Number(number));
  return {
    state,
    async listOpenIssues() {
      return state.issues.filter((item) => item.state !== "closed").map(snapshot);
    },
    async listProjectIssueNumbers() {
      return projectNumbers;
    },
    async getIssue(number) {
      const found = issueNo(number);
      return found ? snapshot(found) : null;
    },
    async readClaimLabels(number) {
      const found = issueNo(number);
      if (state.injectForeignOnRead) {
        if (!found.labels.includes("clearpath:c-bbbbbbbbbbbb")) found.labels.push("clearpath:c-bbbbbbbbbbbb");
        state.injectForeignOnRead = false;
      }
      return [...found.labels];
    },
    async addLabels(number, labels) {
      state.ops.push({ op: "add", number: Number(number), labels: [...labels] });
      const found = issueNo(number);
      for (const label of labels) if (!found.labels.includes(label)) found.labels.push(label);
    },
    async removeLabel(number, label) {
      state.ops.push({ op: "remove", number: Number(number), label });
      const found = issueNo(number);
      found.labels = found.labels.filter((item) => item !== label);
    },
    async listPulls() {
      return state.pulls;
    },
    async listCommits() {
      return [];
    },
    async postComment(number, body) {
      if (state.failComment) throw new Error("comment failed");
      state.comments.push({ number: Number(number), body });
    },
    async closeIssue(number) {
      issueNo(number).state = "closed";
    },
    async listNeedsInfoIssues() {
      return state.issues
        .filter((item) => item.state !== "closed" && item.labels.includes("clearpath:needs-info"))
        .map(snapshot);
    },
    async labelAddedAt(number) {
      return issueNo(number)?.needs_info_at ?? null;
    },
  };
}

function snapshot(issue) {
  return { ...issue, labels: [...issue.labels] };
}

function emptyIssuesApi() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname.endsWith("/issues")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("[]");
      return;
    }
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end("{}");
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ base: `http://127.0.0.1:${port}`, close: () => new Promise((done) => server.close(done)) });
    });
  });
}

function runTriage(args, { root, githubBase }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [repoPath("pkg", "triage", "cli.js"), ...args], {
      cwd: repoPath(),
      env: {
        ...process.env,
        CLEARPATH_ROOT: root,
        CLEARPATH_GITHUB_API_BASE: githubBase,
        GITHUB_TOKEN: "test-token",
      },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}
