import fs from "node:fs/promises";
import path from "node:path";
import { ClearPathError } from "../../scripts/lib/schema.mjs";
import { listCheckoutFiles } from "./checkout.js";
import { claimLabel, foreignClaim } from "./claim.js";
import { labelNames } from "./github.js";
import { mentionsAnyIssue, mentionsIssue } from "./mentions.js";
import { githubFor, loadInstance } from "./select.js";
import { findTask, requireTask } from "./task.js";

export async function loadIssueContext({ project, issueNumber, root, env, fetchImpl, github } = {}) {
  const number = Number(issueNumber);
  const config = await loadInstance(root, project);
  const gh = githubFor(config, env, fetchImpl, github);
  const task = requireTask(await findTask(root, project, number), project, number);
  const claimId = task.status?.claim_id;
  if (!claimId) {
    throw new ClearPathError("claim_id is not set. Run claim_issue before load_issue_context.");
  }

  const issue = await gh.getIssue(number);
  const pulls = await gh.listPulls("all");
  const openPulls = pulls.filter((pull) => pull.state === "open");
  const merged = pulls.filter((pull) => pull.merged_at).sort((a, b) => String(b.merged_at).localeCompare(String(a.merged_at)));
  const commits = await gh.listCommits(config.target.default_branch);
  const openIssues = (await gh.listOpenIssues()).filter((item) => item.number !== number);

  const landedPulls = merged
    .filter((pull) => mentionsIssue(`${pull.title}\n${pull.body}`, number, issue.html_url))
    .slice(0, 30);
  const landedCommits = commits
    .filter((commit) => mentionsIssue(commit.message, number, issue.html_url))
    .slice(0, 30);
  const landed = [
    ...landedPulls.map((pull) => ({ kind: "pull_request", number: pull.number, html_url: pull.html_url, title: pull.title })),
    ...landedCommits.map((commit) => ({ kind: "commit", sha: commit.sha, html_url: commit.html_url, message: commit.message })),
  ];
  const openLinked = openPulls.filter((pull) => mentionsIssue(`${pull.title}\n${pull.body}`, number, issue.html_url));
  const openUnlinked = openPulls
    .filter((pull) => !mentionsAnyIssue(`${pull.title}\n${pull.body}`))
    .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))
    .slice(0, 30)
    .map((pull) => ({ number: pull.number, title: pull.title, html_url: pull.html_url, updated_at: pull.updated_at }));

  const labels = await gh.readClaimLabels(number);
  if (foreignClaim(labels, claimId)) {
    await gh.removeLabel(number, claimLabel(claimId));
    await gh.removeLabel(number, "clearpath:working");
    return { status: "lost", claim_id: claimId };
  }

  const context = {
    issue: {
      number: issue.number,
      title: issue.title,
      body: issue.body,
      html_url: issue.html_url,
      created_at: issue.created_at,
      labels: labelNames(issue),
    },
    landed,
    open_linked: openLinked.map((pull) => ({ number: pull.number, title: pull.title, html_url: pull.html_url })),
    open_unlinked: openUnlinked,
    open_issues: openIssues.map((item) => ({
      number: item.number,
      title: item.title,
      body: item.body,
      created_at: item.created_at,
    })),
    files: await listCheckoutFiles(root, config.target.local_path),
    task_folder: `instances/${project}/tasks/${task.folder}`,
  };
  await fs.mkdir(path.join(task.dir, "artifacts"), { recursive: true });
  await fs.writeFile(
    path.join(task.dir, "artifacts", "resolution-context.json"),
    `${JSON.stringify(context, null, 2)}\n`,
    "utf8",
  );
  return { status: "ready", ...context, claim_id: claimId };
}
