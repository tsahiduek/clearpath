import fs from "node:fs/promises";
import path from "node:path";
import { findTask, requireTask, writeStatus } from "../triage/task.js";
import { pickDecision, reviewDecisionEvents } from "./decisions.js";
import { fileStamp, githubFor, loadInstance, pullNumberFromUrl, selectedTasks } from "./instance.js";

const CLEARED = { reason: null, decision: null, who_must_answer: null, choices: null };

export async function readDesignReview({ project, issueNumber, root, env, fetchImpl, github, now = new Date() } = {}) {
  const config = await loadInstance(root, project);
  const gh = githubFor(config, env, fetchImpl, github);
  const tasks = await tasksFor(root, project, issueNumber);
  const results = [];
  for (const task of tasks) {
    results.push(await reviewOne(task, gh, now));
  }
  return oneOrMany(issueNumber, results);
}

async function reviewOne(task, github, now) {
  const issueNumber = Number(task.status.issue_number);
  if (task.status.stage !== "design" || task.status.approval !== "pending" || !task.status.draft_pr_url) {
    return { status: "waiting", issue_number: issueNumber };
  }
  const events = await reviewDecisionEvents(github, pullNumberFromUrl(task.status.draft_pr_url), task.status.updated_at);
  const winner = pickDecision(qualifying(events));
  if (!winner) return { status: "waiting", issue_number: issueNumber };
  if (winner.kind === "approve") {
    await writeStatus(task, { approval: "approved", stage: "design" }, now);
    return { status: "approved", issue_number: issueNumber };
  }
  await writeRevision(task, winner.text, now);
  await writeStatus(task, { approval: "changes_requested", stage: "design" }, now);
  return { status: "changes_requested", issue_number: issueNumber };
}

export async function resumeDesign({ project, issueNumber, root, env, fetchImpl, github, now = new Date() } = {}) {
  const config = await loadInstance(root, project);
  const gh = githubFor(config, env, fetchImpl, github);
  const tasks = await tasksFor(root, project, issueNumber);
  const results = [];
  for (const task of tasks) results.push(await resumeOne(task, gh, now));
  return oneOrMany(issueNumber, results);
}

async function resumeOne(task, github, now) {
  const issueNumber = Number(task.status.issue_number);
  if (task.status.stage !== "blocked" || !task.status.draft_pr_url) {
    return { status: "skipped", issue_number: issueNumber };
  }
  const events = await reviewDecisionEvents(github, pullNumberFromUrl(task.status.draft_pr_url), task.status.updated_at);
  const winner = pickDecision(qualifying(events));
  if (!winner) return { status: "blocked", issue_number: issueNumber };
  if (winner.kind === "approve") {
    await writeStatus(task, { approval: "approved", stage: "design", blocked: CLEARED }, now);
    return { status: "approved", issue_number: issueNumber };
  }
  await writeRevision(task, winner.text, now);
  await writeStatus(task, { approval: "changes_requested", stage: "design", blocked: CLEARED }, now);
  return { status: "changes_requested", issue_number: issueNumber };
}

function qualifying(events) {
  return events.filter((event) => event.kind === "approve" || event.kind === "revise");
}

async function writeRevision(task, text, now) {
  const approvals = path.join(task.dir, "approvals");
  await fs.mkdir(approvals, { recursive: true });
  const body = text.endsWith("\n") ? text : `${text}\n`;
  await fs.writeFile(path.join(approvals, `design-revision-${fileStamp(now)}.md`), body, "utf8");
}

async function tasksFor(root, project, issueNumber) {
  if (issueNumber === undefined || issueNumber === null || issueNumber === "") {
    return selectedTasks(root, project);
  }
  const task = requireTask(await findTask(root, project, issueNumber), project, issueNumber);
  return [task];
}

function oneOrMany(issueNumber, results) {
  if (issueNumber === undefined || issueNumber === null || issueNumber === "") return { status: "ok", results };
  return results[0] ?? { status: "skipped", issue_number: Number(issueNumber) };
}
