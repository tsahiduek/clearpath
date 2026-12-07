import fs from "node:fs/promises";
import path from "node:path";
import { parse, stringify } from "yaml";
import { clearpathRoot, instanceDir, pathExists, tasksDir } from "./paths.mjs";
import { ClearPathError, assertIssueNumber, assertProjectName, assertShortTitle, assertHttpsUrl, utcTimestamp } from "./schema.mjs";
import { createUuid } from "./uuid.mjs";

/**
 * Hosted agent runs this for one GitHub issue event.
 * Idempotent on issue_number recorded in status.yaml: a duplicate event exits without a new folder.
 */
export async function initTask({
  project,
  issueNumber,
  issueUrl,
  shortTitle,
  root = clearpathRoot(),
  uuid = createUuid(),
  now = new Date(),
} = {}) {
  const projectName = assertProjectName(project);
  const title = assertShortTitle(shortTitle);
  const number = typeof issueNumber === "number" ? issueNumber : assertIssueNumber(String(issueNumber ?? ""));
  if (!Number.isInteger(number) || number < 1) {
    throw new ClearPathError(`--issue-number must be a positive integer. Received: ${issueNumber}`);
  }
  const url = assertHttpsUrl(issueUrl, "--issue-url");

  const instancePath = instanceDir(root, projectName);
  if (!(await pathExists(instancePath))) {
    throw new ClearPathError(
      `Instance instances/${projectName} does not exist. A person runs init-instance once for the target repository.`,
    );
  }

  const configPath = path.join(instancePath, "config.yaml");
  if (!(await pathExists(configPath))) {
    throw new ClearPathError(`Instance instances/${projectName} has no config.yaml. Run init-instance again only if this folder is disposable.`);
  }
  const instanceConfig = parse(await fs.readFile(configPath, "utf8"));
  if (instanceConfig?.project?.name !== projectName) {
    throw new ClearPathError(`instances/${projectName}/config.yaml project.name does not match the folder name.`);
  }

  const tasksPath = tasksDir(root, projectName);
  await fs.mkdir(tasksPath, { recursive: true });
  const existing = await findTaskByIssue(tasksPath, number);
  if (existing) {
    return {
      created: false,
      folder: existing.folder,
      message: `Task already exists for issue ${number}: instances/${projectName}/tasks/${existing.folder}`,
    };
  }

  const override = path.join(instancePath, "templates", "task");
  const platform = path.join(root, "templates", "task");
  const source = (await pathExists(override)) ? override : platform;
  if (!(await pathExists(source))) {
    throw new ClearPathError(`Missing task template at ${source}`);
  }

  const folder = `${title}-${uuid}`;
  const destination = path.join(tasksPath, folder);
  const usingPlatform = source === platform;
  await fs.cp(source, destination, {
    recursive: true,
    filter(src) {
      if (!usingPlatform) return true;
      const rel = path.relative(source, src);
      return rel === "" || rel === "triage.md";
    },
  });
  if (!usingPlatform) {
    await fs.mkdir(path.join(destination, "approvals"), { recursive: true });
    await fs.mkdir(path.join(destination, "artifacts"), { recursive: true });
  }

  const timestamp = utcTimestamp(now);
  const status = {
    uuid,
    project: projectName,
    short_title: title,
    folder,
    stage: "triage",
    approval: "pending",
    route: null,
    claim_id: null,
    issue_number: number,
    issue_url: url,
    branch: null,
    draft_pr_url: null,
    blocked: {
      reason: null,
      decision: null,
      who_must_answer: null,
      choices: null,
    },
    created_at: timestamp,
    updated_at: timestamp,
  };
  const statusYaml = `# branch stays null until Design. blocked is filled only on an approval timeout.\n${stringify(status, { lineWidth: 0 })}`;
  await fs.writeFile(path.join(destination, "status.yaml"), statusYaml, "utf8");

  return {
    created: true,
    folder,
    message: `Created task instances/${projectName}/tasks/${folder}`,
  };
}

async function findTaskByIssue(tasksPath, issueNumber) {
  const entries = await fs.readdir(tasksPath, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const statusPath = path.join(tasksPath, entry.name, "status.yaml");
    if (!(await pathExists(statusPath))) continue;
    let status;
    try {
      status = parse(await fs.readFile(statusPath, "utf8"));
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      throw new ClearPathError(`Could not parse ${statusPath}: ${reason}`);
    }
    if (Number(status?.issue_number) === issueNumber) {
      return { folder: entry.name, status };
    }
  }
  return null;
}
