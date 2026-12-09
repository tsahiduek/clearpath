import fs from "node:fs/promises";
import path from "node:path";
import { ClearPathError } from "../../scripts/lib/schema.mjs";
import { findTask, requireTask, writeStatus } from "../triage/task.js";
import { authorCanWrite, decisionKind, isOwnComment, atOrAfter } from "./decisions.js";
import { fileStamp, githubFor, loadInstance, selectedTasks } from "./instance.js";
import { TRIAGE_APPROVAL_COMMENT } from "./messages.js";

const REFUSED_STAGES = new Set(["needs_info", "done", "implement", "review", "blocked"]);

export async function gateDesign({ project, issueNumber, root, env, fetchImpl, github, now = new Date() } = {}) {
  if (issueNumber === undefined || issueNumber === null || issueNumber === "") {
    throw new ClearPathError("Missing --issue-number.");
  }
  const config = await loadInstance(root, project);
  const gh = githubFor(config, env, fetchImpl, github);
  const task = requireTask(await findTask(root, project, issueNumber), project, issueNumber);
  const status = await decide(task, gh, now);
  return { status, issue_number: Number(task.status.issue_number) };
}

async function decide(task, github, now) {
  const { route, stage, approval } = task.status;
  if (route !== "spec" || REFUSED_STAGES.has(stage)) return "refused";
  if (stage === "design" && approval === "changes_requested") return "revise";
  if (stage === "design" && approval === "approved") return "approved";
  if (stage === "design" && approval === "pending") return "waiting";
  if (stage === "triage" && route === "spec") {
    if (approval === "approved") return "ready";
    if (await hasTriageApproval(github, task)) {
      task.status = await writeStatus(task, { approval: "approved" }, now);
      return "ready";
    }
    return "waiting";
  }
  return "refused";
}

export async function hasTriageApproval(github, task) {
  if (task.status.approval === "approved") return true;
  const comments = await github.listComments(task.status.issue_number);
  for (const comment of comments) {
    if (isOwnComment(comment.body)) continue;
    if (!atOrAfter(comment.created_at, task.status.updated_at)) continue;
    if (decisionKind(comment.body) !== "approve") continue;
    if (await authorCanWrite(github, comment.user?.login)) return true;
  }
  return false;
}

export async function requestTriageApproval({
  project,
  issueNumber,
  post = false,
  root,
  env,
  fetchImpl,
  github,
  now = new Date(),
} = {}) {
  const config = await loadInstance(root, project);
  const gh = githubFor(config, env, fetchImpl, github);
  const tasks = await selectedTasks(root, project, issueNumber);
  const results = [];
  for (const task of tasks) {
    if (task.status.route !== "spec" || task.status.stage !== "triage" || task.status.approval !== "pending") {
      results.push({ status: "skipped", issue_number: Number(task.status.issue_number) });
      continue;
    }
    if (await hasTriageApproval(gh, task)) {
      results.push({ status: "approved", issue_number: Number(task.status.issue_number) });
      continue;
    }
    const comments = await gh.listComments(task.status.issue_number);
    if (comments.some((comment) => String(comment.body ?? "").trim().startsWith("## Triage approval"))) {
      results.push({ status: "posted", issue_number: Number(task.status.issue_number) });
      continue;
    }
    await fs.mkdir(path.join(task.dir, "approvals"), { recursive: true });
    const snapshot = path.join(task.dir, "approvals", `triage-approval-request-${fileStamp(now)}.md`);
    await fs.writeFile(snapshot, TRIAGE_APPROVAL_COMMENT, "utf8");
    if (post) await gh.postComment(task.status.issue_number, TRIAGE_APPROVAL_COMMENT);
    results.push({ status: "requested", issue_number: Number(task.status.issue_number) });
  }
  if (issueNumber !== undefined && issueNumber !== null && issueNumber !== "") {
    return results[0] ?? { status: "skipped", issue_number: Number(issueNumber) };
  }
  return { status: "ok", results };
}

export async function nextDesign({ project, root, env, fetchImpl, github } = {}) {
  const config = await loadInstance(root, project);
  const gh = githubFor(config, env, fetchImpl, github);
  const tasks = await selectedTasks(root, project);
  const eligible = [];
  for (const task of tasks) {
    if (task.status.approval === "changes_requested") {
      const revision = await revisionExists(task.dir);
      if (!revision) continue;
      eligible.push(task);
      continue;
    }
    if (await readyForDesign(task, gh)) eligible.push(task);
  }
  eligible.sort(
    (left, right) =>
      String(left.status.updated_at).localeCompare(String(right.status.updated_at)) ||
      Number(left.status.issue_number) - Number(right.status.issue_number),
  );
  if (!eligible.length) return { status: "none" };
  return { status: "picked", issue_number: Number(eligible[0].status.issue_number) };
}

async function readyForDesign(task, github) {
  if (task.status.route !== "spec" || task.status.stage !== "triage") return false;
  if (task.status.draft_pr_url) return false;
  if (task.status.approval === "approved") return true;
  return hasTriageApproval(github, task);
}

async function revisionExists(taskDir) {
  const approvals = path.join(taskDir, "approvals");
  try {
    const names = await fs.readdir(approvals);
    return names.some((name) => name.startsWith("design-revision-") && name.endsWith(".md"));
  } catch {
    return false;
  }
}
