import { randomBytes } from "node:crypto";
import { initTask } from "../../scripts/lib/init-task.mjs";
import { ClearPathError } from "../../scripts/lib/schema.mjs";
import { githubFor, loadInstance } from "./select.js";
import { findTask, writeStatus } from "./task.js";

export function createClaimId() {
  return randomBytes(6).toString("hex");
}

export function shortTitleFromIssue(title) {
  const slug = String(title ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return slug || "issue";
}

export function claimLabel(claimId) {
  return `clearpath:c-${claimId}`;
}

export function foreignClaim(labels, claimId) {
  return (labels ?? []).some((label) => label.startsWith("clearpath:c-") && label !== claimLabel(claimId));
}

export async function claimIssue({
  project,
  issueNumber,
  root,
  env,
  fetchImpl,
  github,
  claimId = createClaimId(),
  now = new Date(),
} = {}) {
  const number = Number(issueNumber);
  const config = await loadInstance(root, project);
  const gh = githubFor(config, env, fetchImpl, github);
  const issue = await gh.getIssue(number);
  if (!issue) throw new ClearPathError(`Issue ${number} was not found.`);

  await gh.addLabels(number, [claimLabel(claimId)]);
  const labels = await gh.readClaimLabels(number);
  if (foreignClaim(labels, claimId)) {
    await gh.removeLabel(number, claimLabel(claimId));
    return { status: "lost", claim_id: claimId };
  }

  await gh.addLabels(number, ["clearpath:working"]);
  let task = await findTask(root, project, number);
  if (!task) {
    await initTask({
      project,
      issueNumber: number,
      issueUrl: issue.html_url,
      shortTitle: shortTitleFromIssue(issue.title),
      root,
      now,
    });
    task = await findTask(root, project, number);
  }
  await writeStatus(task, { claim_id: claimId }, now);
  return {
    status: "claimed",
    claim_id: claimId,
    task_folder: `instances/${project}/tasks/${task.folder}`,
  };
}
