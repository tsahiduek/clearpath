import { ClearPathError, parseGitHubRepoUrl } from "./schema.mjs";

/**
 * Ask GitHub for the default branch of whatever repository URL was given.
 * The lookup is GET /repos/{owner}/{repo}. It does not look up a parent repository.
 */
export async function fetchDefaultBranch(repoUrl, { fetchImpl = globalThis.fetch, env = process.env } = {}) {
  const repo = parseGitHubRepoUrl(repoUrl);
  const base = (env.CLEARPATH_GITHUB_API_BASE || "https://api.github.com").replace(/\/$/, "");
  const apiUrl = `${base}/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}`;
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "clearpath",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const token = env.GITHUB_TOKEN || env.GH_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetchImpl(apiUrl, { headers });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new ClearPathError(
      `Could not read the default branch for ${repo.url} from GitHub (${reason}). Check the repository URL and network access.`,
    );
  }

  if (!response.ok) {
    throw new ClearPathError(
      `Could not read the default branch for ${repo.url} from GitHub (HTTP ${response.status}). Check that the repository exists and is visible.`,
    );
  }

  let body;
  try {
    body = await response.json();
  } catch {
    throw new ClearPathError(`GitHub did not return JSON when asked for the default branch of ${repo.url}.`);
  }

  if (typeof body?.default_branch !== "string" || body.default_branch === "") {
    throw new ClearPathError(`GitHub response for ${repo.url} did not include a default branch.`);
  }
  return body.default_branch;
}
