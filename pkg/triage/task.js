import fs from "node:fs/promises";
import path from "node:path";
import { parse, stringify } from "yaml";
import { tasksDir, pathExists } from "../../scripts/lib/paths.mjs";
import { ClearPathError, utcTimestamp } from "../../scripts/lib/schema.mjs";

export async function findTask(root, project, issueNumber) {
  const tasksPath = tasksDir(root, project);
  if (!(await pathExists(tasksPath))) return null;
  const entries = await fs.readdir(tasksPath, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const statusPath = path.join(tasksPath, entry.name, "status.yaml");
    if (!(await pathExists(statusPath))) continue;
    const status = parse(await fs.readFile(statusPath, "utf8"));
    if (Number(status?.issue_number) === Number(issueNumber)) {
      return { folder: entry.name, dir: path.join(tasksPath, entry.name), status, statusPath };
    }
  }
  return null;
}

export async function writeStatus(task, updates, now = new Date()) {
  const raw = await fs.readFile(task.statusPath, "utf8");
  const status = parse(raw);
  Object.assign(status, updates, { updated_at: utcTimestamp(now) });
  const comment = raw.startsWith("#") ? raw.slice(0, raw.indexOf("\n") + 1) : "";
  await fs.writeFile(task.statusPath, `${comment}${stringify(status, { lineWidth: 0 })}`, "utf8");
  return status;
}

export function requireTask(task, project, issueNumber) {
  if (!task) {
    throw new ClearPathError(
      `No task folder for issue ${issueNumber} under instances/${project}. claim_issue creates it.`,
    );
  }
  return task;
}
