import fs from "node:fs/promises";
import path from "node:path";
import { ClearPathError } from "../../scripts/lib/schema.mjs";
import { claimLabel } from "./claim.js";
import { closeNewerDuplicates } from "./duplicates.js";
import { githubFor, loadInstance } from "./select.js";
import { findTask, requireTask, writeStatus } from "./task.js";
import { commentFor, janitorComment, renderNote, validateNote } from "./note.js";

const ROUTE_LABEL = {
  needs_info: "clearpath:needs-info",
  already_resolved: "clearpath:already-resolved",
  spec: "clearpath:spec",
  duplicate: "clearpath:duplicate",
};

const STAGE = {
  needs_info: "needs_info",
  already_resolved: "done",
  spec: "triage",
  duplicate: "done",
};

export async function publishTriage({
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
  const number = Number(issueNumber);
  const config = await loadInstance(root, project);
  const gh = githubFor(config, env, fetchImpl, github);
  const task = requireTask(await findTask(root, project, number), project, number);
  const days = Number(config.github?.needs_info_close_days ?? 5);

  let raw;
  try {
    raw = await fs.readFile(notePath, "utf8");
  } catch {
    throw new ClearPathError(`Could not read the note file ${notePath}.`);
  }
  let note;
  try {
    note = JSON.parse(raw);
  } catch {
    await dropClaim(gh, number, task.status?.claim_id);
    throw new ClearPathError("The note file is not JSON. Nothing was written.");
  }

  const contextPath = path.join(task.dir, "artifacts", "resolution-context.json");
  let context;
  try {
    context = JSON.parse(await fs.readFile(contextPath, "utf8"));
  } catch {
    throw new ClearPathError("load_issue_context has not written artifacts/resolution-context.json.");
  }

  const problem = validateNote(note, context);
  if (problem) {
    await dropClaim(gh, number, task.status?.claim_id);
    throw new ClearPathError(`${problem} Nothing was written.`);
  }

  const issue = await gh.getIssue(number);
  const markdown = renderNote(note, context, task.status, issue);
  await fs.writeFile(path.join(task.dir, "triage.md"), markdown, "utf8");
  await writeStatus(
    task,
    {
      route: note.route,
      stage: STAGE[note.route],
      branch: task.status.branch ?? null,
      draft_pr_url: task.status.draft_pr_url ?? null,
    },
    now,
  );

  await dropClaim(gh, number, task.status.claim_id);
  await gh.removeLabel(number, "clearpath:ready-for-triage");
  await gh.addLabels(number, [ROUTE_LABEL[note.route]]);
  if (note.route === "already_resolved" || note.route === "duplicate") await gh.closeIssue(number);
  await closeNewerDuplicates({ github: gh, note, issueNumber: number, post });

  if (post) {
    try {
      await gh.postComment(number, commentFor(note, days));
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      throw new ClearPathError(`Could not post the triage comment (${reason}). triage.md was kept.`);
    }
  }

  return { status: "published", route: note.route, task_folder: `instances/${project}/tasks/${task.folder}` };
}

export async function janitor({ project, post = false, root, env, fetchImpl, github, now = new Date() } = {}) {
  const config = await loadInstance(root, project);
  const gh = githubFor(config, env, fetchImpl, github);
  const days = Number(config.github?.needs_info_close_days ?? 5);
  const cutoff = days * 24 * 60 * 60 * 1000;
  const closed = [];
  for (const issue of await gh.listNeedsInfoIssues()) {
    if ((issue.labels ?? []).includes("clearpath:ready-for-triage")) continue;
    const labeledAt = await gh.labelAddedAt(issue.number, "clearpath:needs-info");
    if (!labeledAt) continue;
    if (now.getTime() - new Date(labeledAt).getTime() < cutoff) continue;
    if (post) await gh.postComment(issue.number, janitorComment(days));
    await gh.closeIssue(issue.number);
    const task = await findTask(root, project, issue.number);
    if (task) await writeStatus(task, { stage: "done" }, now);
    closed.push(issue.number);
  }
  return { status: "closed", issue_numbers: closed };
}

async function dropClaim(github, issueNumber, claimId) {
  if (claimId) await github.removeLabel(issueNumber, claimLabel(claimId));
  await github.removeLabel(issueNumber, "clearpath:working");
}
