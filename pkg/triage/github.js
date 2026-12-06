import { ClearPathError, parseGitHubRepoUrl } from "../../scripts/lib/schema.mjs";

export function labelNames(issue) {
  return (issue?.labels ?? []).map((label) => (typeof label === "string" ? label : label.name)).filter(Boolean);
}

export function createGitHub({ repoUrl, env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const repo = parseGitHubRepoUrl(repoUrl);
  const apiBase = (env.CLEARPATH_GITHUB_API_BASE || "https://api.github.com").replace(/\/$/, "");
  const token = env.GITHUB_TOKEN || env.GH_TOKEN || "";

  async function request(urlPath, { method = "GET", body, tolerate = [] } = {}) {
    const headers = {
      Accept: "application/vnd.github+json",
      "User-Agent": "clearpath",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    let response;
    try {
      response = await fetchImpl(`${apiBase}${urlPath}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      throw new ClearPathError(`GitHub request failed for ${repo.url} (${reason}).`);
    }
    if (tolerate.includes(response.status)) {
      await response.text().catch(() => "");
      return { status: response.status, body: null, headers: response.headers };
    }
    if (!response.ok) {
      throw new ClearPathError(`GitHub request failed for ${repo.url} (HTTP ${response.status}).`);
    }
    if (response.status === 204) return { status: 204, body: null, headers: response.headers };
    const text = await response.text();
    const parsed = text ? JSON.parse(text) : null;
    return { status: response.status, body: parsed, headers: response.headers };
  }

  async function getAll(urlPath) {
    const items = [];
    let next = urlPath;
    for (let page = 0; page < 10 && next; page += 1) {
      const { body, headers } = await request(next);
      if (Array.isArray(body)) items.push(...body);
      next = nextLink(headers);
    }
    return items;
  }

  function issuePath(number) {
    return `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/issues/${number}`;
  }

  function mapIssue(issue) {
    if (!issue || issue.pull_request) return null;
    return {
      number: issue.number,
      title: issue.title ?? "",
      body: issue.body ?? "",
      state: issue.state,
      created_at: issue.created_at,
      html_url: issue.html_url,
      labels: labelNames(issue),
    };
  }

  return {
    owner: repo.owner,
    repo: repo.repo,
    async listOpenIssues() {
      const items = await getAll(
        `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/issues?state=open&per_page=100`,
      );
      return items.map(mapIssue).filter(Boolean);
    },
    async listProjectIssueNumbers(projectUrl) {
      const project = parseProjectUrl(projectUrl);
      const numbers = [];
      let cursor = null;
      for (let page = 0; page < 10; page += 1) {
        const query = projectQuery(project);
        const { body } = await request("/graphql", {
          method: "POST",
          body: { query, variables: { ...project.variables, cursor } },
        });
        const projectNode = projectOwner(body, project.ownerType);
        const connection = projectNode?.projectV2?.items;
        const errors = Array.isArray(body?.errors) ? body.errors : [];
        if (!connection) {
          throw new ClearPathError(projectQueryFailure(projectUrl, errors));
        }
        const pageNumbers = [];
        for (const node of connection.nodes ?? []) {
          if (node?.content?.number) pageNumbers.push(node.content.number);
        }
        if (errors.length && pageNumbers.length === 0) {
          throw new ClearPathError(projectQueryFailure(projectUrl, errors));
        }
        numbers.push(...pageNumbers);
        if (!connection.pageInfo?.hasNextPage) break;
        cursor = connection.pageInfo.endCursor;
      }
      return numbers;
    },
    async getIssue(number) {
      const { body, status } = await request(issuePath(number), { tolerate: [404] });
      if (status === 404) return null;
      return mapIssue(body);
    },
    async readClaimLabels(number) {
      const issue = await this.getIssue(number);
      return issue ? issue.labels : [];
    },
    async addLabels(number, labels) {
      for (const name of labels) {
        await request(`/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/labels`, {
          method: "POST",
          body: { name, color: "ededed" },
          tolerate: [422],
        });
      }
      await request(`${issuePath(number)}/labels`, { method: "POST", body: { labels } });
    },
    async removeLabel(number, name) {
      await request(`${issuePath(number)}/labels/${encodeURIComponent(name)}`, {
        method: "DELETE",
        tolerate: [404],
      });
    },
    async listPulls(state) {
      const items = await getAll(
        `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/pulls?state=${state}&per_page=100&sort=updated&direction=desc`,
      );
      return items.map((pull) => ({
        number: pull.number,
        title: pull.title ?? "",
        body: pull.body ?? "",
        html_url: pull.html_url,
        updated_at: pull.updated_at,
        merged_at: pull.merged_at ?? null,
        state: pull.state,
      }));
    },
    async listCommits(branch) {
      const items = await getAll(
        `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/commits?sha=${encodeURIComponent(branch)}&per_page=30`,
      );
      return items.map((commit) => ({
        sha: commit.sha,
        message: commit.commit?.message ?? "",
        html_url: commit.html_url,
        date: commit.commit?.author?.date ?? "",
      }));
    },
    async postComment(number, body) {
      await request(`${issuePath(number)}/comments`, { method: "POST", body: { body } });
    },
    async closeIssue(number) {
      await request(issuePath(number), { method: "PATCH", body: { state: "closed" } });
    },
    async listNeedsInfoIssues() {
      const items = await getAll(
        `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/issues?state=open&labels=${encodeURIComponent("clearpath:needs-info")}&per_page=100`,
      );
      return items.map(mapIssue).filter(Boolean);
    },
    async labelAddedAt(number, labelName) {
      const events = await getAll(`${issuePath(number)}/events?per_page=100`);
      const labeled = events.filter((event) => event.event === "labeled" && event.label?.name === labelName);
      if (!labeled.length) return null;
      return labeled[labeled.length - 1].created_at;
    },
  };
}

function nextLink(headers) {
  const link = headers?.get?.("link") || headers?.get?.("Link") || "";
  const match = link.match(/<([^>]+)>;\s*rel="next"/);
  if (!match) return null;
  const url = new URL(match[1]);
  return `${url.pathname}${url.search}`;
}

export function parseProjectUrl(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new ClearPathError(`github.project_url is not a GitHub project URL: ${raw}`);
  }
  if (parsed.hostname !== "github.com") {
    throw new ClearPathError(`github.project_url is not a GitHub project URL: ${raw}`);
  }
  const parts = parsed.pathname.split("/").filter(Boolean);
  if (parts[0] === "orgs" && parts[2] === "projects" && parts[3]) {
    return { ownerType: "organization", variables: { login: parts[1], number: Number(parts[3]) } };
  }
  if (parts[0] === "users" && parts[2] === "projects" && parts[3]) {
    return { ownerType: "user", variables: { login: parts[1], number: Number(parts[3]) } };
  }
  if (parts.length >= 4 && parts[2] === "projects") {
    return { ownerType: "repository", variables: { owner: parts[0], name: parts[1], number: Number(parts[3]) } };
  }
  throw new ClearPathError(`github.project_url is not a GitHub project URL: ${raw}`);
}

function projectQuery(project) {
  if (project.ownerType === "organization") {
    return `query($login:String!,$number:Int!,$cursor:String){ organization(login:$login){ projectV2(number:$number){ items(first:100, after:$cursor){ pageInfo { hasNextPage endCursor } nodes { content { ... on Issue { number } } } } } } }`;
  }
  if (project.ownerType === "user") {
    return `query($login:String!,$number:Int!,$cursor:String){ user(login:$login){ projectV2(number:$number){ items(first:100, after:$cursor){ pageInfo { hasNextPage endCursor } nodes { content { ... on Issue { number } } } } } } }`;
  }
  return `query($owner:String!,$name:String!,$number:Int!,$cursor:String){ repository(owner:$owner, name:$name){ projectV2(number:$number){ items(first:100, after:$cursor){ pageInfo { hasNextPage endCursor } nodes { content { ... on Issue { number } } } } } } }`;
}

function projectQueryFailure(projectUrl, errors) {
  const message = errors.map((error) => error?.message).filter(Boolean).join("; ");
  if (message) return `GitHub project query failed for ${projectUrl} (${message}).`;
  return `GitHub project query did not return a project for ${projectUrl}.`;
}

function projectOwner(body, ownerType) {
  const data = body?.data;
  if (ownerType === "organization") return data?.organization;
  if (ownerType === "user") return data?.user;
  return data?.repository;
}
