import fs from "node:fs/promises";
import path from "node:path";
import { ClearPathError } from "../../scripts/lib/schema.mjs";
import { findTask, requireTask } from "../triage/task.js";
import { githubFor, loadInstance, newestRevision } from "./instance.js";

export async function loadDesignContext({ project, issueNumber, root, env, fetchImpl, github } = {}) {
  if (issueNumber === undefined || issueNumber === null || issueNumber === "") {
    throw new ClearPathError("Missing --issue-number.");
  }
  const config = await loadInstance(root, project);
  const gh = githubFor(config, env, fetchImpl, github);
  const task = requireTask(await findTask(root, project, issueNumber), project, issueNumber);
  const issue = await gh.getIssue(task.status.issue_number);
  const triagePath = path.join(task.dir, "triage.md");
  const triageMarkdown = await fs.readFile(triagePath, "utf8");
  let revision = null;
  if (task.status.approval === "changes_requested") revision = await newestRevision(task.dir);
  return {
    issue_number: Number(task.status.issue_number),
    issue_url: task.status.issue_url,
    title: issue?.title ?? "",
    triage_markdown: triageMarkdown,
    route: task.status.route,
    stage: task.status.stage,
    approval: task.status.approval,
    branch: task.status.branch ?? null,
    draft_pr_url: task.status.draft_pr_url ?? null,
    default_branch: config.target.default_branch,
    revision,
  };
}
