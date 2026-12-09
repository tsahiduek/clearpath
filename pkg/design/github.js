import { ClearPathError, parseGitHubRepoUrl } from "../../scripts/lib/schema.mjs";

export function createGitHub({ repoUrl, env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const repo = parseGitHubRepoUrl(repoUrl);
  const apiBase = (env.CLEARPATH_GITHUB_API_BASE || "https://api.github.com").replace(/\/$/, "");
  const token = env.GITHUB_TOKEN || env.GH_TOKEN || "";
  const repoPath = `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}`;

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
    return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers };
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

  return {
    owner: repo.owner,
    repo: repo.repo,
    async getIssue(number) {
      const { body, status } = await request(`${repoPath}/issues/${number}`, { tolerate: [404] });
      if (status === 404 || !body) return null;
      return {
        number: body.number,
        title: body.title ?? "",
        body: body.body ?? "",
        state: body.state,
        html_url: body.html_url,
      };
    },
    async listComments(number) {
      const items = await getAll(`${repoPath}/issues/${number}/comments?per_page=100`);
      return items.map(mapComment);
    },
    async listReviews(number) {
      const items = await getAll(`${repoPath}/pulls/${number}/reviews?per_page=100`);
      return items.map((review) => ({
        id: review.id,
        user: { login: review.user?.login ?? "" },
        state: review.state ?? "",
        body: review.body ?? "",
        submitted_at: review.submitted_at,
      }));
    },
    async permission(username) {
      const { body, status } = await request(
        `${repoPath}/collaborators/${encodeURIComponent(username)}/permission`,
        { tolerate: [404] },
      );
      if (status === 404 || !body) return null;
      return body.permission ?? null;
    },
    async listBranchNames() {
      const items = await getAll(`${repoPath}/branches?per_page=100`);
      return items.map((item) => item.name).filter(Boolean);
    },
    async tip(branch) {
      const { body } = await request(`${repoPath}/commits/${encodeURIComponent(branch)}`);
      const sha = body?.sha;
      const tree = body?.commit?.tree?.sha;
      if (!sha || !tree) throw new ClearPathError(`GitHub did not return a commit for ${branch}.`);
      return { sha, tree };
    },
    async createBranchAtTip({ branch, message, base }) {
      const tip = await this.tip(base);
      const { body } = await request(`${repoPath}/git/commits`, {
        method: "POST",
        body: { message, tree: tip.tree, parents: [tip.sha] },
      });
      if (!body?.sha) throw new ClearPathError(`GitHub did not return a commit for ${branch}.`);
      await request(`${repoPath}/git/refs`, {
        method: "POST",
        body: { ref: `refs/heads/${branch}`, sha: body.sha },
      });
      return { sha: body.sha, tree: tip.tree, parent: tip.sha };
    },
    async createPull({ title, body, base, head }) {
      const { body: created } = await request(`${repoPath}/pulls`, {
        method: "POST",
        body: { title, body, base, head, draft: true },
      });
      return { number: created.number, html_url: created.html_url, draft: true, base, head };
    },
    async updatePull(number, { body }) {
      await request(`${repoPath}/pulls/${number}`, { method: "PATCH", body: { body } });
    },
    async getPull(number) {
      const { body, status } = await request(`${repoPath}/pulls/${number}`, { tolerate: [404] });
      if (status === 404 || !body) return null;
      return {
        number: body.number,
        state: body.state,
        merged: Boolean(body.merged_at) || body.merged === true,
        draft: Boolean(body.draft),
        html_url: body.html_url,
      };
    },
    async postComment(number, body) {
      await request(`${repoPath}/issues/${number}/comments`, { method: "POST", body: { body } });
    },
    async addLabels(number, labels) {
      for (const name of labels) {
        await request(`${repoPath}/labels`, {
          method: "POST",
          body: { name, color: "ededed" },
          tolerate: [422],
        });
      }
      await request(`${repoPath}/issues/${number}/labels`, { method: "POST", body: { labels } });
    },
  };
}

function mapComment(comment) {
  return {
    id: comment.id,
    user: { login: comment.user?.login ?? "" },
    body: comment.body ?? "",
    created_at: comment.created_at,
    author_association: comment.author_association,
  };
}

function nextLink(headers) {
  const link = headers?.get?.("link") || headers?.get?.("Link") || "";
  const match = link.match(/<([^>]+)>;\s*rel="next"/);
  if (!match) return null;
  const url = new URL(match[1]);
  return `${url.pathname}${url.search}`;
}
