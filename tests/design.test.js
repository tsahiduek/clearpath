import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { parse, stringify } from "yaml";
import { afterEach, describe, expect, it } from "vitest";
import {
  blockDesign,
  gateDesign,
  loadDesignContext,
  markFastTrack,
  nextDesign,
  publishDesign,
  readDesignReview,
  requestTriageApproval,
  resumeDesign,
} from "../pkg/design/index.js";
import { makeSandbox, removeSandbox, repoPath, runScript, startGithub } from "./helpers.js";

const UPDATED = "2026-01-01T00:00:00Z";
const LATER = "2026-01-02T00:00:00Z";
const LATEST = "2026-01-03T00:00:00Z";
/** @type {string[]} */
const sandboxes = [];
/** @type {{ close: () => Promise<void> }[]} */
const servers = [];

describe("design", () => {
  afterEach(async () => {
    while (servers.length) await servers.pop().close();
    while (sandboxes.length) await removeSandbox(sandboxes.pop());
  });

  it("renders design.md from an approved spec", async () => {
    const world = await setup();
    await approve(world);
    const published = await publishDesign(input(world, { notePath: await writeNote(world.root, specNote()) }));
    expect(published.status).toBe("published");
    const text = await fs.readFile(path.join(world.taskDir, "design.md"), "utf8");
    let last = -1;
    for (const heading of ["## Problem", "## Constraints", "## Proposed change", "## Areas to touch", "## Test plan", "## Remaining risks"]) {
      const index = text.indexOf(heading);
      expect(index).toBeGreaterThan(last);
      last = index;
    }
    const status = await readStatus(world);
    expect(text).toContain(`Triage: instances/widgets/tasks/${status.folder}/triage.md`);
    expect(text).toContain(`Issue: ${status.issue_url}`);
    expect(text).toContain(`Task: ${status.uuid}`);
    expect(text).toMatch(/## Remaining risks\n\nNone\.\n$/);
  });

  it("rejects a note that is missing a required field and writes nothing", async () => {
    const world = await setup();
    await approve(world);
    for (const field of ["problem", "constraints", "proposed_change", "areas", "tests"]) {
      const note = specNote();
      delete note[field];
      const notePath = await writeNote(world.root, note);
      const cli = await runDesign(["publish_design", "--project", "widgets", "--issue-number", "10", "--note", notePath], { root: world.root });
      expect(cli.code, cli.stderr).not.toBe(0);
      expect(cli.stderr).toContain(field);
    }
    await expect(fs.access(path.join(world.taskDir, "design.md"))).rejects.toThrow();
    const status = await readStatus(world);
    expect(status.branch).toBeNull();
    expect(status.draft_pr_url).toBeNull();
    expect(world.github.state.commits).toEqual([]);
    expect(world.github.state.pulls).toEqual([]);
  });

  it("uses clearpath/<project>/<short-title> and records the draft pull request", async () => {
    const world = await setup();
    await approve(world);
    await publishDesign(input(world, { notePath: await writeNote(world.root, specNote()) }));
    const status = await readStatus(world);
    expect(status.branch).toBe(`clearpath/widgets/${status.short_title}`);
    expect(status.draft_pr_url).toBe(world.github.state.pulls[0].html_url);
    expect(status.stage).toBe("design");
    expect(status.approval).toBe("pending");
  });

  it("adds the uuid suffix when the base branch exists, and writes nothing when both names are taken", async () => {
    const world = await setup();
    await approve(world);
    const status = await readStatus(world);
    const base = `clearpath/widgets/${status.short_title}`;
    const suffixed = `${base}-${status.uuid.slice(0, 8)}`;
    world.github.state.branches.push(base);
    await publishDesign(input(world, { notePath: await writeNote(world.root, specNote()) }));
    expect((await readStatus(world)).branch).toBe(suffixed);

    const blocked = await setup({ issueNumber: 11, shortTitle: "focus-close" });
    await approve(blocked);
    const other = await readStatus(blocked);
    const otherBase = `clearpath/widgets/${other.short_title}`;
    blocked.github.state.branches.push(otherBase, `${otherBase}-${other.uuid.slice(0, 8)}`);
    await expect(publishDesign(input(blocked, { notePath: await writeNote(blocked.root, specNote()) }))).rejects.toThrow(/taken too/);
    await expect(fs.access(path.join(blocked.taskDir, "design.md"))).rejects.toThrow();
  });

  it("opens one draft pull request whose body is the design and whose commit reuses the default-branch tree", async () => {
    const world = await setup();
    await approve(world);
    await publishDesign(input(world, { notePath: await writeNote(world.root, specNote()) }));
    const design = await fs.readFile(path.join(world.taskDir, "design.md"), "utf8");
    const pull = world.github.state.pulls[0];
    const status = await readStatus(world);
    expect(pull.body).toBe(design);
    expect(pull.draft).toBe(true);
    expect(pull.base).toBe("develop");
    expect(pull.head).toBe(status.branch);
    expect(world.github.state.commits).toEqual([
      expect.objectContaining({ message: "Design for #10", tree: "tree111", base: "develop" }),
    ]);
  });

  it("does not open a second pull request, and posts a missing approval comment", async () => {
    const world = await setup();
    await approve(world);
    const notePath = await writeNote(world.root, specNote());
    await publishDesign(input(world, { notePath }));
    const firstRequests = await listFiles(world.taskDir, "design-request-");
    expect(firstRequests).toHaveLength(1);
    await publishDesign(input(world, { notePath, post: true }));
    expect(world.github.state.commits).toHaveLength(1);
    expect(world.github.state.pulls).toHaveLength(1);
    const approval = world.github.state.comments.find((comment) => comment.body.startsWith("## Design approval"));
    expect(approval).toBeTruthy();
    expect(approval.number).toBe(world.github.state.pulls[0].number);
    expect(await listFiles(world.taskDir, "design-request-")).toEqual(firstRequests);

    await fs.rm(path.join(world.taskDir, "approvals", firstRequests[0]));
    await publishDesign(input(world, { notePath, post: true }));
    expect(world.github.state.pulls).toHaveLength(1);
    expect(world.github.state.comments.filter((comment) => comment.body.startsWith("## Design approval"))).toHaveLength(1);
    expect(await listFiles(world.taskDir, "design-request-")).toHaveLength(1);
  });

  it("stays waiting when triage is not approved", async () => {
    const world = await setup();
    const gate = await gateDesign(input(world));
    expect(gate.status).toBe("waiting");
    const published = await publishDesign(input(world, { notePath: await writeNote(world.root, specNote()) }));
    expect(published.status).toBe("waiting");
    await expect(fs.access(path.join(world.taskDir, "design.md"))).rejects.toThrow();
    const status = await readStatus(world);
    expect(status.branch).toBeNull();
    expect(status.draft_pr_url).toBeNull();

    const api = await jsonServer();
    servers.push(api);
    const cli = await runDesign(
      ["publish_design", "--project", "widgets", "--issue-number", "10", "--note", await writeNote(world.root, specNote())],
      { root: world.root, githubBase: api.base },
    );
    expect(cli.code, cli.stderr).toBe(0);
    expect(cli.stdout).toContain("waiting");
  });

  it("refuses needs_info, already_resolved, and duplicate", async () => {
    const world = await setup();
    for (const route of ["needs_info", "already_resolved", "duplicate"]) {
      await patchStatus(world.statusPath, { route, stage: "triage", approval: "pending" });
      const gate = await gateDesign(input(world));
      expect(gate.status).toBe("refused");
      const published = await publishDesign(input(world, { notePath: await writeNote(world.root, specNote()) }));
      expect(published.status).toBe("refused");
      await expect(fs.access(path.join(world.taskDir, "design.md"))).rejects.toThrow();
    }
  });

  it("accepts approve only from a user with write, maintain, or admin", async () => {
    const world = await setup();
    await patchStatus(world.statusPath, { updated_at: UPDATED });
    for (const permission of ["write", "maintain", "admin"]) {
      await patchStatus(world.statusPath, { approval: "pending", stage: "triage", updated_at: UPDATED });
      world.github.state.comments = [
        note(10, { login: "ada", body: "approve", created_at: UPDATED, association: "OWNER" }),
      ];
      world.github.state.permissions = { ada: permission };
      const gate = await gateDesign(input(world));
      expect(gate.status).toBe("ready");
      const status = await readStatus(world);
      expect(status.approval).toBe("approved");
      expect(status.stage).toBe("triage");
    }
    for (const permission of ["read", "triage", null]) {
      await patchStatus(world.statusPath, { approval: "pending", stage: "triage", updated_at: UPDATED });
      world.github.state.comments = [
        note(10, { login: "ada", body: "approve", created_at: UPDATED, association: "OWNER" }),
      ];
      world.github.state.permissions = permission ? { ada: permission } : {};
      const gate = await gateDesign(input(world));
      expect(gate.status).toBe("waiting");
      expect((await readStatus(world)).approval).toBe("pending");
    }
    world.github.state.comments = [note(10, { login: "ada", body: "approve the design", created_at: LATER })];
    world.github.state.permissions = { ada: "write" };
    expect((await gateDesign(input(world))).status).toBe("waiting");
  });

  it("revises the same pull request when a revision file exists, and writes nothing without one", async () => {
    const world = await setup();
    await publishReady(world);
    const status = await readStatus(world);
    const beforeCommits = world.github.state.commits.length;
    await patchStatus(world.statusPath, { approval: "changes_requested", stage: "design" });
    const skipped = await publishDesign(input(world, { notePath: await writeNote(world.root, specNote({ problem: "Unused." })) }));
    expect(skipped.revision).toBeNull();
    expect(world.github.state.commits).toHaveLength(beforeCommits);
    expect((await readStatus(world)).draft_pr_url).toBe(status.draft_pr_url);

    await fs.mkdir(path.join(world.taskDir, "approvals"), { recursive: true });
    await fs.writeFile(path.join(world.taskDir, "approvals", "design-revision-20260102T000000Z.md"), "Use Close.\n");
    await publishDesign(input(world, { notePath: await writeNote(world.root, specNote({ problem: "A revised problem." })) }));
    const design = await fs.readFile(path.join(world.taskDir, "design.md"), "utf8");
    expect(design).toContain("A revised problem.");
    expect(world.github.state.pulls[0].body).toBe(design);
    expect(world.github.state.commits).toHaveLength(beforeCommits);
    const after = await readStatus(world);
    expect(after.branch).toBe(status.branch);
    expect(after.draft_pr_url).toBe(status.draft_pr_url);
    expect(after.approval).toBe("pending");
  });

  it("keeps a review that arrives while a revised publish is retrying its comments", async () => {
    const world = await setup();
    await publishReady(world);
    await patchStatus(world.statusPath, { approval: "changes_requested", stage: "design" });
    await fs.writeFile(path.join(world.taskDir, "approvals", "design-revision-20260102T000000Z.md"), "Use Close.\n");
    const notePath = await writeNote(world.root, specNote({ problem: "A revised problem." }));
    const publishedAt = new Date("2026-12-10T00:00:00Z");
    world.github.state.failComment = true;
    await expect(publishDesign(input(world, { notePath, post: true, now: publishedAt }))).rejects.toThrow(/comment failed/);
    const opened = await readStatus(world);
    expect(opened.approval).toBe("pending");
    expect(opened.updated_at).toBe("2026-12-10T00:00:00Z");
    const revised = await listFiles(world.taskDir, "design-request-");
    expect(revised).toHaveLength(2);
    expect(await newestFile(world.taskDir, "design-request-")).toContain("A revised problem.");

    await reply(world, { kind: "comment", body: "approve", login: "ada", permission: "write", at: "2026-12-10T00:30:00Z" });
    world.github.state.failComment = false;
    await publishDesign(input(world, { notePath, post: true, now: new Date("2026-12-10T01:00:00Z") }));
    const retried = await readStatus(world);
    expect(retried.approval).toBe("pending");
    expect(retried.updated_at).toBe(opened.updated_at);
    expect(await listFiles(world.taskDir, "design-request-")).toEqual(revised);
    expect((await readDesignReview(input(world, { now: new Date("2026-12-10T02:00:00Z") }))).status).toBe("approved");
  });

  it("blocks at the timeout and posts the comment once", async () => {
    const world = await setup();
    await publishReady(world);
    await patchStatus(world.statusPath, { updated_at: UPDATED });
    const hours = 72;
    const exact = new Date(Date.parse(UPDATED) + hours * 60 * 60 * 1000);
    const early = new Date(exact.getTime() - 60 * 1000);
    const stayed = await blockDesign(input(world, { post: true, now: early }));
    expect(stayed.status).toBe("pending");
    expect((await readStatus(world)).stage).toBe("design");

    const blocked = await blockDesign(input(world, { post: true, now: exact }));
    expect(blocked.status).toBe("blocked");
    const status = await readStatus(world);
    expect(status.stage).toBe("blocked");
    expect(status.approval).toBe("pending");
    expect(status.blocked).toEqual({
      reason: "approval timeout",
      decision: "approve this design or ask for a revision",
      who_must_answer: "a person with write access to the target repository",
      choices: ["approve", "revise"],
    });
    expect(status.branch).toBeTruthy();
    expect(status.draft_pr_url).toBeTruthy();
    const timeoutComments = () => world.github.state.comments.filter((comment) => comment.body.startsWith("## Design: approval timed out"));
    expect(timeoutComments()).toHaveLength(1);
    await blockDesign(input(world, { post: true, now: new Date(exact.getTime() + 60 * 1000) }));
    expect(timeoutComments()).toHaveLength(1);

    const retry = await setup({ issueNumber: 12, shortTitle: "modal-close" });
    await publishReady(retry);
    await patchStatus(retry.statusPath, { updated_at: UPDATED });
    retry.github.state.failComment = true;
    await expect(blockDesign(input(retry, { post: true, now: exact }))).rejects.toThrow(/comment failed/);
    expect((await readStatus(retry)).stage).toBe("blocked");
    expect(retry.github.state.comments.filter((comment) => comment.body.startsWith("## Design: approval timed out"))).toHaveLength(0);
    retry.github.state.failComment = false;
    await blockDesign(input(retry, { post: true, now: new Date(exact.getTime() + 60 * 1000) }));
    expect(retry.github.state.comments.filter((comment) => comment.body.startsWith("## Design: approval timed out"))).toHaveLength(1);
  });

  it("resumes a blocked design only for approve or revise from a user with write access", async () => {
    const world = await setup();
    await publishReady(world);
    await asBlocked(world);
    expect((await resumeDesign(input(world))).status).toBe("blocked");
    expect((await readStatus(world)).stage).toBe("blocked");

    const designBefore = await fs.readFile(path.join(world.taskDir, "design.md"), "utf8");
    await reply(world, { kind: "comment", body: "approve", login: "ada", permission: "write", at: LATER });
    expect((await resumeDesign(input(world))).status).toBe("approved");
    const approved = await readStatus(world);
    expect(approved.stage).toBe("design");
    expect(approved.approval).toBe("approved");
    expect(approved.blocked).toEqual({ reason: null, decision: null, who_must_answer: null, choices: null });
    expect(await fs.readFile(path.join(world.taskDir, "design.md"), "utf8")).toBe(designBefore);

    await asBlocked(world);
    await reply(world, { kind: "review", state: "APPROVED", login: "ada", permission: "write", at: LATER });
    expect((await resumeDesign(input(world))).status).toBe("approved");

    await asBlocked(world);
    await reply(world, { kind: "comment", body: "revise\nUse Close.\n", login: "ada", permission: "write", at: LATER });
    expect((await resumeDesign(input(world, { now: new Date("2026-01-02T03:00:00Z") }))).status).toBe("changes_requested");
    expect((await readStatus(world)).approval).toBe("changes_requested");
    const revision = await newestFile(world.taskDir, "design-revision-");
    expect(revision.trim()).toBe("Use Close.");

    await asBlocked(world);
    await reply(world, { kind: "review", state: "CHANGES_REQUESTED", body: "Name both buttons.", login: "ada", permission: "write", at: LATER });
    await resumeDesign(input(world, { now: new Date("2026-01-02T04:00:00Z") }));
    expect((await newestFile(world.taskDir, "design-revision-")).trim()).toBe("Name both buttons.");

    await asBlocked(world);
    await reply(world, { kind: "comment", body: "thanks", login: "ada", permission: "write", at: LATER });
    expect((await resumeDesign(input(world))).status).toBe("blocked");
    expect(await listFiles(world.taskDir, "design-revision-")).toEqual([]);

    await asBlocked(world);
    await reply(world, { kind: "comment", body: "approve", login: "ada", permission: "write", at: LATER });
    await reply(world, { kind: "comment", body: "thanks", login: "ada", permission: "write", at: LATEST });
    expect((await resumeDesign(input(world, { now: new Date("2026-01-03T05:00:00Z") }))).status).toBe("approved");
    expect((await readStatus(world)).stage).toBe("design");
    expect(await listFiles(world.taskDir, "design-revision-")).toEqual([]);

    await asBlocked(world);
    await reply(world, { kind: "comment", body: "approve", login: "lee", permission: "read", at: LATER });
    await reply(world, { kind: "review", state: "CHANGES_REQUESTED", body: "nope", login: "lee", permission: "read", at: LATER });
    expect((await resumeDesign(input(world))).status).toBe("blocked");
    expect(await listFiles(world.taskDir, "design-revision-")).toEqual([]);

    await asBlocked(world);
    await reply(world, { kind: "comment", body: "approve", login: "ada", permission: "write", at: LATER });
    await reply(world, { kind: "comment", body: "revise\nLater note.\n", login: "ada", permission: "write", at: LATEST });
    await resumeDesign(input(world, { now: new Date("2026-01-03T01:00:00Z") }));
    expect((await readStatus(world)).approval).toBe("changes_requested");

    await asBlocked(world);
    await reply(world, { kind: "comment", body: "approve", login: "ada", permission: "write", at: LATER });
    await reply(world, { kind: "comment", body: "revise\nTie.\n", login: "ada", permission: "write", at: LATER });
    await resumeDesign(input(world, { now: new Date("2026-01-03T02:00:00Z") }));
    expect((await readStatus(world)).approval).toBe("changes_requested");
    expect((await newestFile(world.taskDir, "design-revision-")).trim()).toBe("Tie.");
  });

  it("reads a pull request review into the revision file", async () => {
    const world = await setup();
    await publishReady(world);
    await patchStatus(world.statusPath, { updated_at: UPDATED, approval: "pending", stage: "design" });
    await reply(world, { kind: "review", state: "APPROVED", login: "ada", permission: "write", at: LATER });
    expect((await readDesignReview(input(world))).status).toBe("approved");
    expect((await readStatus(world)).approval).toBe("approved");
    expect((await readStatus(world)).stage).toBe("design");

    await patchStatus(world.statusPath, { updated_at: UPDATED, approval: "pending", stage: "design" });
    clearTalk(world);
    await reply(world, { kind: "comment", body: "revise\nFrom the comment.\n", login: "ada", permission: "write", at: LATER });
    await readDesignReview(input(world, { now: new Date("2026-01-02T05:00:00Z") }));
    expect((await readStatus(world)).approval).toBe("changes_requested");

    await patchStatus(world.statusPath, { updated_at: UPDATED, approval: "pending", stage: "design" });
    clearTalk(world);
    await fs.rm(path.join(world.taskDir, "approvals"), { recursive: true, force: true });
    await reply(world, { kind: "review", state: "CHANGES_REQUESTED", body: "From the review.", login: "ada", permission: "write", at: LATER });
    await readDesignReview(input(world, { now: new Date("2026-01-02T06:00:00Z") }));
    const context = await loadDesignContext(input(world));
    expect(context.revision.trim()).toBe("From the review.");
    const before = await readStatus(world);
    await loadDesignContext(input(world));
    expect(await readStatus(world)).toEqual(before);

    await patchStatus(world.statusPath, { updated_at: UPDATED, approval: "pending", stage: "design" });
    clearTalk(world);
    await reply(world, { kind: "comment", body: "approve", login: "ada", permission: "write", at: LATER });
    await reply(world, { kind: "review", state: "CHANGES_REQUESTED", body: "Newer.", login: "ada", permission: "write", at: LATEST });
    await readDesignReview(input(world, { now: new Date("2026-01-03T03:00:00Z") }));
    expect((await readStatus(world)).approval).toBe("changes_requested");

    await patchStatus(world.statusPath, { updated_at: UPDATED, approval: "pending", stage: "design" });
    clearTalk(world);
    await reply(world, { kind: "review", state: "APPROVED", login: "ada", permission: "write", at: LATER });
    await reply(world, { kind: "review", state: "CHANGES_REQUESTED", body: "Same time.", login: "ada", permission: "write", at: LATER });
    await readDesignReview(input(world, { now: new Date("2026-01-03T04:00:00Z") }));
    expect((await readStatus(world)).approval).toBe("changes_requested");

    await patchStatus(world.statusPath, { updated_at: UPDATED, approval: "pending", stage: "design" });
    clearTalk(world);
    await fs.rm(path.join(world.taskDir, "approvals"), { recursive: true, force: true });
    for (const event of [
      { kind: "review", state: "APPROVED", login: "lee", permission: "read", at: LATER },
      { kind: "review", state: "CHANGES_REQUESTED", body: "secret", login: "lee", permission: "triage", at: LATER },
      { kind: "comment", body: "approve", login: "lee", permission: "read", at: LATER },
      { kind: "comment", body: "revise\nno\n", login: "lee", permission: null, at: LATER },
      { kind: "comment", body: "looks fine", login: "ada", permission: "write", at: LATER },
    ]) {
      clearTalk(world);
      await patchStatus(world.statusPath, { updated_at: UPDATED, approval: "pending", stage: "design" });
      await reply(world, event);
      expect((await readDesignReview(input(world))).status).toBe("waiting");
      expect((await readStatus(world)).approval).toBe("pending");
      expect(await listFiles(world.taskDir, "design-revision-")).toEqual([]);
    }
  });

  it("adds clearpath:fast-track only when the approved pull request is open", async () => {
    const world = await setup();
    await publishReady(world);
    expect((await markFastTrack(input(world))).status).toBe("skipped");
    expect(world.github.state.labels).toEqual([]);
    await patchStatus(world.statusPath, { approval: "approved" });
    expect((await markFastTrack(input(world))).status).toBe("labeled");
    expect(world.github.state.labels).toEqual([{ number: 10, labels: ["clearpath:fast-track"] }]);
    expect((await readStatus(world)).stage).toBe("design");
    expect((await readStatus(world)).draft_pr_url).toBe(world.github.state.pulls[0].html_url);
    expect(world.github.state.merges).toEqual([]);
    world.github.state.pulls[0].merged = true;
    world.github.state.pulls[0].state = "closed";
    expect((await markFastTrack(input(world))).status).toBe("merged");
    expect(world.github.state.labels).toHaveLength(1);
    expect(world.github.state.merges).toEqual([]);
  });

  it("does not label fast-track or edit triage.md while publishing", async () => {
    const world = await setup();
    const triage = await fs.readFile(path.join(world.taskDir, "triage.md"), "utf8");
    await approve(world);
    await publishDesign(input(world, { notePath: await writeNote(world.root, specNote()) }));
    expect(await fs.readFile(path.join(world.taskDir, "triage.md"), "utf8")).toBe(triage);
    expect(world.github.state.labels).toEqual([]);
  });

  it("names record.kind, record.home, and github.draft_pr_for_design before any write", async () => {
    const world = await setup();
    const original = await fs.readFile(path.join(world.root, "instances", "widgets", "config.yaml"), "utf8");
    const cases = [
      ["record", "kind", "jira", "record.kind"],
      ["record", "home", "target", "record.home"],
      ["github", "draft_pr_for_design", false, "github.draft_pr_for_design"],
    ];
    for (const [group, field, value, named] of cases) {
      const config = parse(original);
      config[group][field] = value;
      await fs.writeFile(path.join(world.root, "instances", "widgets", "config.yaml"), stringify(config), "utf8");
      const cli = await runDesign(["gate_design", "--project", "widgets", "--issue-number", "10"], { root: world.root });
      expect(cli.code, cli.stderr).not.toBe(0);
      expect(cli.stderr).toContain(named);
      await expect(fs.access(path.join(world.taskDir, "design.md"))).rejects.toThrow();
    }
  });

  it("stores the design and the approval request in the snapshot", async () => {
    const world = await setup();
    await approve(world);
    await publishDesign(input(world, { notePath: await writeNote(world.root, specNote()) }));
    const design = await fs.readFile(path.join(world.taskDir, "design.md"), "utf8");
    const snapshot = await newestFile(world.taskDir, "design-request-");
    expect(snapshot).toContain(design);
    expect(snapshot).toContain("## Design approval");
  });

  it("keeps design.md and the branch when opening the pull request fails, then retries once", async () => {
    const world = await setup();
    await approve(world);
    world.github.state.failPulls = 1;
    const notePath = await writeNote(world.root, specNote());
    await expect(publishDesign(input(world, { notePath }))).rejects.toThrow(/pull failed/);
    const design = await fs.readFile(path.join(world.taskDir, "design.md"), "utf8");
    expect(design).toContain("## Problem");
    const status = await readStatus(world);
    expect(status.branch).toBe(`clearpath/widgets/${status.short_title}`);
    expect(status.draft_pr_url).toBeNull();
    await publishDesign(input(world, { notePath }));
    const after = await readStatus(world);
    expect(after.branch).toBe(status.branch);
    expect(world.github.state.pulls).toHaveLength(1);
    expect(world.github.state.commits).toHaveLength(1);
    expect(after.draft_pr_url).toBe(world.github.state.pulls[0].html_url);
  });

  it("tells the model the six sections and the stops", async () => {
    const prompt = await fs.readFile(repoPath("agents", "design", "prompt.md"), "utf8");
    for (const section of ["Problem", "Constraints", "Proposed change", "Areas to touch", "Test plan", "Remaining risks"]) {
      expect(prompt).toContain(section);
    }
    expect(prompt).toMatch(/stop unless the status is `ready` or `revise`/i);
    expect(prompt).toMatch(/stop when a revision has no `revision` text/i);
    expect(prompt).toMatch(/do not merge/i);
    expect(prompt).toContain("clearpath:fast-track");
  });

  it("posts one triage approval request and leaves the Phase 1 comment alone", async () => {
    const world = await setup();
    const phase1 = "Design will open one draft spec pull request. This run did not open a pull request.\n\nProposed pull request links: none.\n";
    world.github.state.comments.push(note(10, { login: "clearpath", body: phase1, created_at: "2025-12-01T00:00:00Z" }));
    const first = await requestTriageApproval(input(world, { post: true }));
    expect(first.status).toBe("requested");
    const posted = world.github.state.comments.filter((comment) => comment.body.startsWith("## Triage approval"));
    expect(posted).toHaveLength(1);
    expect(posted[0].body).toMatch(/write access/);
    expect(posted[0].body).toMatch(/first line is approve/);
    expect(await newestFile(world.taskDir, "triage-approval-request-")).toContain("## Triage approval");
    const status = await readStatus(world);
    expect(status.branch).toBeNull();
    expect(status.draft_pr_url).toBeNull();
    await requestTriageApproval(input(world, { post: true }));
    expect(world.github.state.comments.filter((comment) => comment.body.startsWith("## Triage approval"))).toHaveLength(1);
    expect(world.github.state.comments.find((comment) => comment.body === phase1)).toBeTruthy();
  });

  it("skips a changes_requested task that has no revision file", async () => {
    const world = await setup();
    await patchStatus(world.statusPath, {
      approval: "changes_requested",
      stage: "design",
      updated_at: "2026-01-01T00:00:00Z",
      branch: "clearpath/widgets/drawer-close",
      draft_pr_url: "https://github.com/example/widgets/pull/20",
    });
    const second = await addTask(world, { issueNumber: 11, shortTitle: "focus-close" });
    await patchStatus(second.statusPath, {
      route: "spec",
      stage: "triage",
      approval: "approved",
      updated_at: "2026-01-02T00:00:00Z",
    });
    const picked = await nextDesign({ project: "widgets", root: world.root, github: world.github });
    expect(picked).toEqual({ status: "picked", issue_number: 11 });
    const skipped = await readStatus(world);
    expect(skipped.approval).toBe("changes_requested");
    expect(skipped.updated_at).toBe("2026-01-01T00:00:00Z");
  });
});

function specNote(overrides = {}) {
  return {
    problem: "Drawer and FocusModal close buttons have no accessible name.",
    constraints: "Name the two existing buttons. Leave pointer behavior unchanged.",
    proposed_change: "Set the accessible name Close on both IconButtons.",
    areas: ["packages/design-system/ui/src/components/drawer/drawer.tsx — close button"],
    tests: ["The drawer close button exposes the name Close."],
    risks: [],
    ...overrides,
  };
}

function input(world, extras = {}) {
  return { project: "widgets", issueNumber: world.issueNumber, root: world.root, github: world.github, ...extras };
}

async function setup({ issueNumber = 10, shortTitle = "drawer-close" } = {}) {
  const api = await startGithub({ defaultBranch: "develop" });
  const root = await makeSandbox();
  servers.push(api);
  sandboxes.push(root);
  const init = await runScript(
    "init-instance.mjs",
    ["--name", "widgets", "--instance-repo-url", "https://github.com/example/clearpath", "--target-repo-url", "https://github.com/example/widgets"],
    { root, githubBase: api.base },
  );
  if (init.code !== 0) throw new Error(init.stderr);
  const created = await addTask({ root, github: null, issueNumber: null }, { issueNumber, shortTitle });
  return { root, github: fakeGithub(), issueNumber, ...created, api };
}

async function addTask(world, { issueNumber, shortTitle }) {
  const created = await runScript(
    "init-task.mjs",
    [
      "--project",
      "widgets",
      "--issue-number",
      String(issueNumber),
      "--issue-url",
      `https://github.com/example/widgets/issues/${issueNumber}`,
      "--short-title",
      shortTitle,
    ],
    { root: world.root },
  );
  if (created.code !== 0) throw new Error(created.stderr);
  const tasks = path.join(world.root, "instances", "widgets", "tasks");
  const folders = await fs.readdir(tasks, { withFileTypes: true });
  let taskDir;
  for (const folder of folders) {
    if (!folder.isDirectory()) continue;
    const statusPath = path.join(tasks, folder.name, "status.yaml");
    const status = parse(await fs.readFile(statusPath, "utf8"));
    if (Number(status.issue_number) === issueNumber) taskDir = path.join(tasks, folder.name);
  }
  const statusPath = path.join(taskDir, "status.yaml");
  await fs.writeFile(
    path.join(taskDir, "triage.md"),
    `# Triage\n\nIssue: https://github.com/example/widgets/issues/${issueNumber}\n\n## Route\n\nspec\n\n## Summary\n\nButtons have no name.\n`,
    "utf8",
  );
  await patchStatus(statusPath, { route: "spec", stage: "triage", approval: "pending" });
  return { taskDir, statusPath, issueNumber };
}

async function approve(world) {
  await patchStatus(world.statusPath, { route: "spec", stage: "triage", approval: "approved" });
}

async function publishReady(world) {
  await approve(world);
  await publishDesign(input(world, { notePath: await writeNote(world.root, specNote()) }));
}

async function asBlocked(world) {
  clearTalk(world);
  const approvals = path.join(world.taskDir, "approvals");
  for (const name of await listFiles(world.taskDir, "design-revision-")) {
    await fs.rm(path.join(approvals, name));
  }
  await patchStatus(world.statusPath, {
    stage: "blocked",
    approval: "pending",
    updated_at: UPDATED,
    blocked: {
      reason: "approval timeout",
      decision: "approve this design or ask for a revision",
      who_must_answer: "a person with write access to the target repository",
      choices: ["approve", "revise"],
    },
  });
}

async function reply(world, { kind, body = "", state = "COMMENTED", login, permission, at }) {
  const pull = world.github.state.pulls[0].number;
  if (permission) world.github.state.permissions[login] = permission;
  if (kind === "review") {
    world.github.state.reviews.push({
      pull,
      state,
      body,
      submitted_at: at,
      user: { login },
    });
    return;
  }
  world.github.state.comments.push(note(pull, { login, body, created_at: at }));
}

function clearTalk(world) {
  world.github.state.comments = [];
  world.github.state.reviews = [];
}

function note(number, { login, body, created_at, association = "NONE" }) {
  return { number, body, created_at, user: { login }, author_association: association };
}

async function patchStatus(statusPath, updates) {
  const raw = await fs.readFile(statusPath, "utf8");
  const status = parse(raw);
  Object.assign(status, updates);
  const comment = raw.startsWith("#") ? raw.slice(0, raw.indexOf("\n") + 1) : "";
  await fs.writeFile(statusPath, `${comment}${stringify(status, { lineWidth: 0 })}`, "utf8");
  return status;
}

async function readStatus(world) {
  return parse(await fs.readFile(world.statusPath, "utf8"));
}

async function writeNote(root, noteBody) {
  const notePath = path.join(root, `note-${Math.random().toString(16).slice(2)}.json`);
  await fs.writeFile(notePath, JSON.stringify(noteBody));
  return notePath;
}

async function listFiles(taskDir, prefix) {
  const approvals = path.join(taskDir, "approvals");
  try {
    return (await fs.readdir(approvals)).filter((name) => name.startsWith(prefix)).sort();
  } catch {
    return [];
  }
}

async function newestFile(taskDir, prefix) {
  const names = await listFiles(taskDir, prefix);
  return fs.readFile(path.join(taskDir, "approvals", names[names.length - 1]), "utf8");
}

function fakeGithub() {
  const state = {
    branches: [],
    commits: [],
    pulls: [],
    comments: [],
    reviews: [],
    labels: [],
    merges: [],
    permissions: {},
    tip: { sha: "abc111", tree: "tree111" },
    failPulls: 0,
    failComment: false,
    nextPull: 20,
  };
  return {
    state,
    async getIssue(number) {
      return { number: Number(number), title: "Drawer close", body: "", state: "open", html_url: "" };
    },
    async listComments(number) {
      return state.comments.filter((comment) => comment.number === Number(number)).map((comment) => ({ ...comment, user: { ...comment.user } }));
    },
    async listReviews(number) {
      return state.reviews.filter((review) => review.pull === Number(number)).map((review) => ({ ...review, user: { ...review.user } }));
    },
    async permission(username) {
      if (!Object.prototype.hasOwnProperty.call(state.permissions, username)) return null;
      return state.permissions[username];
    },
    async listBranchNames() {
      return [...state.branches];
    },
    async tip() {
      return { ...state.tip };
    },
    async createBranchAtTip({ branch, message, base }) {
      state.commits.push({ branch, message, tree: state.tip.tree, parent: state.tip.sha, base });
      state.branches.push(branch);
      return { sha: `sha-${state.commits.length}`, tree: state.tip.tree, parent: state.tip.sha };
    },
    async createPull(pull) {
      if (state.failPulls > 0) {
        state.failPulls -= 1;
        throw new Error("pull failed");
      }
      const number = state.nextPull;
      state.nextPull += 1;
      const stored = { ...pull, number, html_url: `https://github.com/example/widgets/pull/${number}`, draft: true, state: "open", merged: false };
      state.pulls.push(stored);
      return stored;
    },
    async updatePull(number, { body }) {
      const pull = state.pulls.find((item) => item.number === Number(number));
      pull.body = body;
    },
    async getPull(number) {
      const pull = state.pulls.find((item) => item.number === Number(number));
      return pull ? { ...pull } : null;
    },
    async postComment(number, body) {
      if (state.failComment) throw new Error("comment failed");
      state.comments.push({ number: Number(number), body, user: { login: "clearpath" }, created_at: new Date().toISOString() });
    },
    async addLabels(number, labels) {
      state.labels.push({ number: Number(number), labels: [...labels] });
    },
    async merge() {
      state.merges.push("merge");
    },
  };
}

function jsonServer() {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end("[]");
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        base: `http://127.0.0.1:${port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

function runDesign(args, { root, githubBase } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [repoPath("pkg", "design", "cli.js"), ...args], {
      cwd: repoPath(),
      env: {
        ...process.env,
        CLEARPATH_ROOT: root,
        ...(githubBase ? { CLEARPATH_GITHUB_API_BASE: githubBase } : {}),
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
