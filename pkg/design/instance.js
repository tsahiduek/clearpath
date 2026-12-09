import fs from "node:fs/promises";
import path from "node:path";
import { parse } from "yaml";
import { instanceDir, pathExists, tasksDir } from "../../scripts/lib/paths.mjs";
import { ClearPathError, utcTimestamp } from "../../scripts/lib/schema.mjs";
import { assertRecord } from "../triage/record.js";
import { createGitHub } from "./github.js";

export function assertDesignConfig(config) {
  assertRecord(config);
  if (config?.github?.draft_pr_for_design !== true) {
    throw new ClearPathError("github.draft_pr_for_design must be true.");
  }
}

export async function loadInstance(root, project) {
  const configPath = path.join(instanceDir(root, project), "config.yaml");
  if (!(await pathExists(configPath))) {
    throw new ClearPathError(`Instance instances/${project} has no config.yaml.`);
  }
  const config = parse(await fs.readFile(configPath, "utf8"));
  if (config?.project?.name !== project) {
    throw new ClearPathError(`instances/${project}/config.yaml project.name does not match the folder name.`);
  }
  assertDesignConfig(config);
  return config;
}

export function githubFor(config, env, fetchImpl, github) {
  if (github) return github;
  return createGitHub({ repoUrl: config.target.repo_url, env, fetchImpl });
}

export async function listTasks(root, project) {
  const tasksPath = tasksDir(root, project);
  if (!(await pathExists(tasksPath))) return [];
  const entries = await fs.readdir(tasksPath, { withFileTypes: true });
  const tasks = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const statusPath = path.join(tasksPath, entry.name, "status.yaml");
    if (!(await pathExists(statusPath))) continue;
    const status = parse(await fs.readFile(statusPath, "utf8"));
    tasks.push({ folder: entry.name, dir: path.join(tasksPath, entry.name), status, statusPath });
  }
  return tasks;
}

export function fileStamp(date = new Date()) {
  return utcTimestamp(date).replace(/-/g, "").replace(/:/g, "");
}

export function pullNumberFromUrl(url) {
  const match = String(url ?? "").match(/\/pull\/(\d+)\/?$/);
  if (!match) throw new ClearPathError(`draft_pr_url is not a pull request URL: ${url}`);
  return Number(match[1]);
}

export async function newestRevision(taskDir) {
  const approvals = path.join(taskDir, "approvals");
  if (!(await pathExists(approvals))) return null;
  const names = (await fs.readdir(approvals))
    .filter((name) => name.startsWith("design-revision-") && name.endsWith(".md"))
    .sort();
  if (!names.length) return null;
  return fs.readFile(path.join(approvals, names[names.length - 1]), "utf8");
}

export function triageRoute(markdown) {
  const match = String(markdown ?? "").match(/^## Route[ \t]*\r?\n+([^\r\n]+)/m);
  return match ? match[1].trim() : "";
}

export async function selectedTasks(root, project, issueNumber) {
  const tasks = await listTasks(root, project);
  if (issueNumber === undefined || issueNumber === null || issueNumber === "") return tasks;
  const number = Number(issueNumber);
  return tasks.filter((task) => Number(task.status?.issue_number) === number);
}
