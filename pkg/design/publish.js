import fs from "node:fs/promises";
import path from "node:path";
import { taskBranchName } from "../../scripts/lib/branch.mjs";
import { ClearPathError } from "../../scripts/lib/schema.mjs";
import { findTask, requireTask, writeStatus } from "../triage/task.js";
import { firstLine } from "./decisions.js";
import { gateDesign } from "./gate.js";
import { fileStamp, githubFor, loadInstance, newestRevision, pullNumberFromUrl, triageRoute } from "./instance.js";
import { DESIGN_APPROVAL_COMMENT, issuePointer } from "./messages.js";
import { renderDesign, validateSpec } from "./spec.js";

export async function publishDesign({
  project,
  issueNumber,
  notePath,
  post = false,
  root,
  env,
  fetchImpl,
  github,
  now = new Date(),
} = {}) {
  if (issueNumber === undefined || issueNumber === null || issueNumber === "") {
    throw new ClearPathError("Missing --issue-number.");
  }
  if (!notePath) throw new ClearPathError("Missing --note.");
  const config = await loadInstance(root, project);
  const gh = githubFor(config, env, fetchImpl, github);
  let task = requireTask(await findTask(root, project, issueNumber), project, issueNumber);

  if (pendingDesign(task)) {
    await sendApprovalComments(gh, task, { post, now });
    return {
      status: "pending",
      issue_number: Number(task.status.issue_number),
      branch: task.status.branch,
      draft_pr_url: task.status.draft_pr_url,
    };
  }

  const gate = await gateDesign({ project, issueNumber, root, env, fetchImpl, github: gh, now });
  task = requireTask(await findTask(root, project, issueNumber), project, issueNumber);
  if (gate.status !== "ready" && gate.status !== "revise") return gate;

  let revision = null;
  if (gate.status === "revise") {
    revision = await newestRevision(task.dir);
    if (!revision) return { status: "revise", issue_number: Number(issueNumber), revision: null };
  }

  const spec = validateSpec(JSON.parse(await fs.readFile(notePath, "utf8")));
  const triagePath = path.join(task.dir, "triage.md");
  const triageMarkdown = await fs.readFile(triagePath, "utf8");
  if (triageRoute(triageMarkdown) !== "spec") {
    return { status: "refused", issue_number: Number(issueNumber) };
  }

  let branch = task.status.branch || null;
  if (!branch) {
    const existing = await gh.listBranchNames();
    branch = taskBranchName({
      project,
      shortTitle: task.status.short_title,
      uuid: task.status.uuid,
      existingBranches: existing,
    });
  }

  const issue = await gh.getIssue(task.status.issue_number);
  const title = issue?.title?.trim() ? `Design: ${issue.title.trim()}` : `Design: ${task.status.short_title}`;
  const relativeTriage = path.posix.join("instances", project, "tasks", task.folder, "triage.md");
  const markdown = renderDesign({
    issueUrl: task.status.issue_url,
    triagePath: relativeTriage,
    uuid: task.status.uuid,
    spec,
  });
  await fs.writeFile(path.join(task.dir, "design.md"), markdown, "utf8");

  if (!task.status.branch) {
    await gh.createBranchAtTip({
      branch,
      message: `Design for #${task.status.issue_number}`,
      base: config.target.default_branch,
    });
    task.status = await writeStatus(task, { branch }, now);
  }

  const revising = Boolean(task.status.draft_pr_url) && gate.status === "revise";
  if (!task.status.draft_pr_url) {
    const pull = await gh.createPull({
      title,
      body: markdown,
      base: config.target.default_branch,
      head: task.status.branch,
    });
    task.status = await writeStatus(
      task,
      {
        draft_pr_url: pull.html_url,
        stage: "design",
        approval: "pending",
        route: "spec",
      },
      now,
    );
  } else if (revising) {
    await gh.updatePull(pullNumberFromUrl(task.status.draft_pr_url), { body: markdown });
    await writeRequestSnapshot(task, markdown, now);
    task.status = await writeStatus(task, { approval: "pending", stage: "design", route: "spec" }, now);
  }

  await sendApprovalComments(gh, task, { post, now, forceSnapshot: !revising });
  return {
    status: "published",
    issue_number: Number(task.status.issue_number),
    branch: task.status.branch,
    draft_pr_url: task.status.draft_pr_url,
    revision,
  };
}

function pendingDesign(task) {
  return Boolean(
    task.status.stage === "design" &&
      task.status.approval === "pending" &&
      task.status.branch &&
      task.status.draft_pr_url,
  );
}

async function sendApprovalComments(github, task, { post, now, forceSnapshot = false }) {
  const pull = pullNumberFromUrl(task.status.draft_pr_url);
  const design = await fs.readFile(path.join(task.dir, "design.md"), "utf8");
  const pointer = issuePointer(task.status.draft_pr_url);
  if (post) {
    const [pullComments, issueComments] = await Promise.all([
      github.listComments(pull),
      github.listComments(task.status.issue_number),
    ]);
    if (!pullComments.some((comment) => String(comment.body ?? "").trim().startsWith("## Design approval"))) {
      await github.postComment(pull, DESIGN_APPROVAL_COMMENT);
    }
    if (!issueComments.some((comment) => firstLine(comment.body).startsWith("Design opened a draft pull request:"))) {
      await github.postComment(task.status.issue_number, pointer);
    }
  }
  if (forceSnapshot || (post && !(await designRequestExists(task)))) await writeRequestSnapshot(task, design, now);
}

async function designRequestExists(task) {
  try {
    const names = await fs.readdir(path.join(task.dir, "approvals"));
    return names.some((name) => name.startsWith("design-request-") && name.endsWith(".md"));
  } catch {
    return false;
  }
}

async function writeRequestSnapshot(task, design, now) {
  const approvals = path.join(task.dir, "approvals");
  await fs.mkdir(approvals, { recursive: true });
  const body = `${DESIGN_APPROVAL_COMMENT}\n${design}`;
  await fs.writeFile(path.join(approvals, `design-request-${fileStamp(now)}.md`), body, "utf8");
}
