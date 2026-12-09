import fs from "node:fs/promises";
import path from "node:path";
import { findTask, requireTask, writeStatus } from "../triage/task.js";
import { fileStamp, githubFor, loadInstance, pullNumberFromUrl, selectedTasks } from "./instance.js";
import { TIMEOUT_COMMENT } from "./messages.js";

export async function blockDesign({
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
  const hours = Number(config.github?.approval_timeout_hours ?? 72);
  const tasks = await blockTargets(root, project, issueNumber);
  const results = [];
  for (const task of tasks) results.push(await blockOne(task, gh, hours, post, now));
  if (issueNumber === undefined || issueNumber === null || issueNumber === "") return { status: "ok", results };
  return results[0] ?? { status: "skipped", issue_number: Number(issueNumber) };
}

async function blockOne(task, github, hours, post, now) {
  const issueNumber = Number(task.status.issue_number);
  if (task.status.approval !== "pending" || !task.status.draft_pr_url) {
    return { status: "skipped", issue_number: issueNumber };
  }
  const pull = pullNumberFromUrl(task.status.draft_pr_url);
  const due = Date.parse(task.status.updated_at) + hours * 60 * 60 * 1000;
  const timedOut = task.status.stage === "design" && now.getTime() >= due;
  const retry = task.status.stage === "blocked";
  if (!timedOut && !retry) return { status: "pending", issue_number: issueNumber };

  if (task.status.stage !== "blocked") {
    task.status = await writeStatus(
      task,
      {
        stage: "blocked",
        approval: "pending",
        blocked: {
          reason: "approval timeout",
          decision: "approve this design or ask for a revision",
          who_must_answer: "a person with write access to the target repository",
          choices: ["approve", "revise"],
        },
      },
      now,
    );
  }

  const present = await hasTimeoutComment(github, pull);
  if (post && !present) await github.postComment(pull, TIMEOUT_COMMENT);
  if (!post || !present) await writeTimeoutSnapshot(task, now);
  return { status: "blocked", issue_number: issueNumber };
}

async function hasTimeoutComment(github, pull) {
  const comments = await github.listComments(pull);
  return comments.some((comment) => String(comment.body ?? "").trim().startsWith("## Design: approval timed out"));
}

async function writeTimeoutSnapshot(task, now) {
  const approvals = path.join(task.dir, "approvals");
  await fs.mkdir(approvals, { recursive: true });
  const names = await fs.readdir(approvals);
  if (names.some((name) => name.startsWith("design-timeout-") && name.endsWith(".md"))) return;
  await fs.writeFile(path.join(approvals, `design-timeout-${fileStamp(now)}.md`), TIMEOUT_COMMENT, "utf8");
}

async function blockTargets(root, project, issueNumber) {
  if (issueNumber === undefined || issueNumber === null || issueNumber === "") return selectedTasks(root, project);
  return [requireTask(await findTask(root, project, issueNumber), project, issueNumber)];
}
