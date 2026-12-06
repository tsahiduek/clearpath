export class ClearPathError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.name = "ClearPathError";
    this.exitCode = exitCode;
  }
}

const PROJECT_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHORT_TITLE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHORT_TITLE_MAX = 40;

export function assertProjectName(name) {
  if (typeof name !== "string" || !PROJECT_NAME.test(name)) {
    throw new ClearPathError(
      `Project name must match ${PROJECT_NAME} (lowercase kebab-case). Received: ${name || "(empty)"}`,
    );
  }
  return name;
}

export function assertShortTitle(title) {
  if (typeof title !== "string" || !SHORT_TITLE.test(title) || title.length > SHORT_TITLE_MAX) {
    throw new ClearPathError(
      `--short-title must be kebab-case and at most ${SHORT_TITLE_MAX} characters. Received: ${title || "(empty)"}`,
    );
  }
  return title;
}

export function assertIssueNumber(raw) {
  if (typeof raw !== "string" || !/^[1-9]\d*$/.test(raw)) {
    throw new ClearPathError(`--issue-number must be a positive integer. Received: ${raw || "(empty)"}`);
  }
  return Number(raw);
}

export function assertHttpsUrl(raw, label) {
  if (typeof raw !== "string" || raw.trim() === "") {
    throw new ClearPathError(`${label} is required and must be an HTTPS URL.`);
  }
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new ClearPathError(`${label} is not a valid URL: ${raw}`);
  }
  if (parsed.protocol !== "https:") {
    throw new ClearPathError(`${label} must be HTTPS: ${raw}`);
  }
  if (parsed.username || parsed.password) {
    throw new ClearPathError(`${label} must not embed credentials.`);
  }
  return raw;
}

/**
 * Parse any https://github.com/<owner>/<repo> URL (.git and trailing slash allowed).
 * Returns the canonical URL with no credentials and no .git suffix.
 */
export function parseGitHubRepoUrl(raw) {
  assertHttpsUrl(raw, "Repository URL");
  const parsed = new URL(raw);
  if (parsed.hostname !== "github.com") {
    throw new ClearPathError(`Repository URL must be https://github.com/<owner>/<repo>. Received: ${raw}`);
  }
  const pathname = parsed.pathname.replace(/\/+$/, "").replace(/\.git$/, "");
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length !== 2) {
    throw new ClearPathError(`Repository URL must be https://github.com/<owner>/<repo>. Received: ${raw}`);
  }
  const [owner, repo] = parts;
  return { owner, repo, url: `https://github.com/${owner}/${repo}` };
}

export function assertDefaultBranch(name, repoUrl) {
  if (typeof name !== "string" || name.trim() === "" || /\s/.test(name) || name.includes("..")) {
    throw new ClearPathError(`GitHub did not return a usable default branch for ${repoUrl}.`);
  }
  return name;
}

export function utcTimestamp(date = new Date()) {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function buildInstanceConfig({ name, displayName, instanceRepoUrl, targetRepoUrl, defaultBranch, localPath }) {
  const projectName = assertProjectName(name);
  const instanceRepo = parseGitHubRepoUrl(instanceRepoUrl);
  const targetRepo = parseGitHubRepoUrl(targetRepoUrl);
  const branch = assertDefaultBranch(defaultBranch, targetRepo.url);
  const config = {
    schema_version: 1,
    project: {
      name: projectName,
      display_name: displayName && displayName.trim() !== "" ? displayName.trim() : projectName,
    },
    instance: {
      repo_url: instanceRepo.url,
    },
    target: {
      repo_url: targetRepo.url,
      default_branch: branch,
      local_path: localPath && localPath.trim() !== "" ? localPath : null,
    },
    github: {
      issues_enabled: true,
      projects_enabled: true,
      project_url: null,
      draft_pr_for_design: true,
      approval_timeout_hours: 72,
      needs_info_close_days: 5,
    },
    record: {
      kind: "git",
      home: "central",
    },
    paths: {
      instance_root: `instances/${projectName}`,
      tasks_root: `instances/${projectName}/tasks`,
    },
    memory: {
      project_file: "memory/project.md",
      decisions_file: "memory/decisions.md",
    },
    agents: {
      triage: "agents/triage",
      design: "agents/design",
      implement: "agents/implement",
      review: "agents/review",
    },
  };
  if (config.paths.instance_root !== `instances/${config.project.name}`) {
    throw new ClearPathError("paths.instance_root must equal instances/<project.name>.");
  }
  return config;
}
