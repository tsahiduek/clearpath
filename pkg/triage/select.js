import fs from "node:fs/promises";
import path from "node:path";
import { parse } from "yaml";
import { instanceDir, pathExists } from "../../scripts/lib/paths.mjs";
import { ClearPathError } from "../../scripts/lib/schema.mjs";
import { createGitHub, labelNames } from "./github.js";
import { assertRecord } from "./record.js";

export async function loadInstance(root, project) {
  const configPath = path.join(instanceDir(root, project), "config.yaml");
  if (!(await pathExists(configPath))) {
    throw new ClearPathError(`Instance instances/${project} has no config.yaml.`);
  }
  const config = parse(await fs.readFile(configPath, "utf8"));
  if (config?.project?.name !== project) {
    throw new ClearPathError(`instances/${project}/config.yaml project.name does not match the folder name.`);
  }
  assertRecord(config);
  return config;
}

export function githubFor(config, env, fetchImpl, github) {
  if (github) return github;
  return createGitHub({ repoUrl: config.target.repo_url, env, fetchImpl });
}

export function eligible(labels) {
  const names = labels ?? [];
  if (names.some((label) => label === "clearpath:working" || label.startsWith("clearpath:c-"))) return false;
  const clearpath = names.filter((label) => label.startsWith("clearpath:"));
  return clearpath.length === 0 || clearpath.includes("clearpath:ready-for-triage");
}

export async function issuePicker({ project, issueNumber, root, env, fetchImpl, github } = {}) {
  const config = await loadInstance(root, project);
  const gh = githubFor(config, env, fetchImpl, github);
  if (issueNumber) {
    const issue = await gh.getIssue(Number(issueNumber));
    if (!issue) throw new ClearPathError(`Issue ${issueNumber} was not found.`);
    return { status: "picked", issue_number: issue.number };
  }
  let issues = await gh.listOpenIssues();
  if (config.github?.projects_enabled) {
    if (!config.github.project_url) {
      throw new ClearPathError("github.project_url is required when github.projects_enabled is true.");
    }
    const onProject = new Set(await gh.listProjectIssueNumbers(config.github.project_url));
    issues = issues.filter((issue) => onProject.has(issue.number));
  }
  const picked = issues
    .filter((issue) => issue.state !== "closed" && eligible(labelNames(issue)))
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || a.number - b.number)[0];
  if (!picked) return { status: "none" };
  return { status: "picked", issue_number: picked.number };
}
