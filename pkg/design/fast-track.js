import { findTask, requireTask } from "../triage/task.js";
import { githubFor, loadInstance, pullNumberFromUrl, selectedTasks } from "./instance.js";

export async function markFastTrack({ project, issueNumber, root, env, fetchImpl, github } = {}) {
  const config = await loadInstance(root, project);
  const gh = githubFor(config, env, fetchImpl, github);
  const tasks = await targets(root, project, issueNumber);
  const results = [];
  for (const task of tasks) results.push(await markOne(task, gh));
  if (issueNumber === undefined || issueNumber === null || issueNumber === "") return { status: "ok", results };
  return results[0] ?? { status: "skipped", issue_number: Number(issueNumber) };
}

async function markOne(task, github) {
  const issueNumber = Number(task.status.issue_number);
  if (task.status.approval !== "approved" || !task.status.draft_pr_url) {
    return { status: "skipped", issue_number: issueNumber };
  }
  const pull = await github.getPull(pullNumberFromUrl(task.status.draft_pr_url));
  if (pull?.merged) return { status: "merged", issue_number: issueNumber };
  if (!pull || pull.state !== "open") return { status: "closed", issue_number: issueNumber };
  await github.addLabels(issueNumber, ["clearpath:fast-track"]);
  return { status: "labeled", issue_number: issueNumber };
}

async function targets(root, project, issueNumber) {
  if (issueNumber === undefined || issueNumber === null || issueNumber === "") return selectedTasks(root, project);
  return [requireTask(await findTask(root, project, issueNumber), project, issueNumber)];
}
