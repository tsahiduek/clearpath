import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function repoPath(...parts) {
  return path.join(repoRoot, ...parts);
}

async function writeMinimalTemplates(root) {
  const instance = path.join(root, "templates", "instance");
  await fs.mkdir(path.join(instance, "memory"), { recursive: true });
  await fs.mkdir(path.join(instance, "rules"), { recursive: true });
  await fs.mkdir(path.join(instance, "agents"), { recursive: true });
  await fs.mkdir(path.join(instance, "tasks"), { recursive: true });
  await fs.writeFile(path.join(instance, "memory", "README.md"), "# Memory\n");
  await fs.writeFile(path.join(instance, "rules", "README.md"), "# Rules\n");

  const task = path.join(root, "templates", "task");
  await fs.mkdir(path.join(task, "approvals"), { recursive: true });
  await fs.mkdir(path.join(task, "artifacts"), { recursive: true });
  await fs.writeFile(path.join(task, "approvals", ".gitkeep"), "");
  await fs.writeFile(path.join(task, "artifacts", ".gitkeep"), "");
  await fs.writeFile(path.join(task, "status.yaml"), "stage: placeholder\n");
  for (const name of ["triage.md", "design.md", "implement.md", "review.md"]) {
    await fs.writeFile(path.join(task, name), `# ${name}\n`);
  }
}

export async function makeSandbox() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "clearpath-"));
  const templatesSrc = repoPath("templates");
  try {
    await fs.access(templatesSrc);
    await fs.cp(templatesSrc, path.join(root, "templates"), { recursive: true });
  } catch {
    await writeMinimalTemplates(root);
  }
  await fs.mkdir(path.join(root, "instances"), { recursive: true });
  return root;
}

export async function removeSandbox(root) {
  if (root) await fs.rm(root, { recursive: true, force: true });
}

/**
 * Local stand-in for GET /repos/{owner}/{repo}. Records every request.
 * defaultBranch may be a string or a function of { owner, repo }.
 */
export function startGithub({ defaultBranch = "develop", statusFor } = {}) {
  const requests = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    requests.push({ method: req.method, path: url.pathname });
    const match = url.pathname.match(/^\/repos\/([^/]+)\/([^/]+)$/);
    if (!match) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "Not Found" }));
      return;
    }
    const owner = decodeURIComponent(match[1]);
    const repo = decodeURIComponent(match[2]);
    const status = statusFor ? statusFor({ owner, repo }) : 200;
    if (status !== 200) {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "No such repository" }));
      return;
    }
    const branch = typeof defaultBranch === "function" ? defaultBranch({ owner, repo }) : defaultBranch;
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ default_branch: branch, full_name: `${owner}/${repo}` }));
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        base: `http://127.0.0.1:${port}`,
        requests,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

export function runScript(scriptName, args, { root, githubBase, env = {} } = {}) {
  const script = repoPath("scripts", scriptName);
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: repoRoot,
      env: {
        ...process.env,
        CLEARPATH_ROOT: root,
        ...(githubBase ? { CLEARPATH_GITHUB_API_BASE: githubBase } : {}),
        ...env,
      },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

export async function walkFiles(dir) {
  const out = [];
  async function visit(current) {
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await visit(full);
      else if (entry.isFile()) out.push(full);
    }
  }
  await visit(dir);
  return out;
}

export async function listTaskDirs(root, project) {
  const tasks = path.join(root, "instances", project, "tasks");
  let entries;
  try {
    entries = await fs.readdir(tasks, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}
