import fs from "node:fs/promises";
import path from "node:path";
import { parse } from "yaml";
import { afterEach, describe, expect, it } from "vitest";
import { listTaskDirs, makeSandbox, removeSandbox, repoPath, runScript, startGithub, walkFiles } from "./helpers.js";

const SCRIPT = "init-instance.mjs";

describe("init-instance", () => {
  /** @type {string[]} */
  const sandboxes = [];
  /** @type {{ close: () => Promise<void> }[]} */
  const servers = [];

  afterEach(async () => {
    while (servers.length) await servers.pop().close();
    while (sandboxes.length) await removeSandbox(sandboxes.pop());
  });

  async function setup({ defaultBranch = "trunk" } = {}) {
    const root = await makeSandbox();
    sandboxes.push(root);
    const github = await startGithub({ defaultBranch });
    servers.push(github);
    return { root, github };
  }

  function initArgs(overrides = {}) {
    return [
      "--name",
      overrides.name ?? "widgets",
      "--fork-url",
      overrides.forkUrl ?? "https://github.com/example/widgets",
      "--upstream-url",
      overrides.upstreamUrl ?? "https://github.com/upstream/widgets",
      "--display-name",
      overrides.displayName ?? "Example Widgets",
    ];
  }

  it("creates the instance tree and records the GitHub default branch of the given repo", async () => {
    const { root, github } = await setup({ defaultBranch: "trunk" });
    const result = await runScript(SCRIPT, initArgs(), { root, githubBase: github.base });

    expect(result.code, result.stderr).toBe(0);
    const instance = path.join(root, "instances", "widgets");
    for (const dir of ["memory", "rules", "agents", "tasks"]) {
      const stat = await fs.stat(path.join(instance, dir));
      expect(stat.isDirectory()).toBe(true);
    }

    const config = parse(await fs.readFile(path.join(instance, "config.yaml"), "utf8"));
    expect(config.project.name).toBe("widgets");
    expect(config.project.display_name).toBe("Example Widgets");
    expect(config.target.fork_url).toBe("https://github.com/example/widgets");
    expect(config.target.upstream_url).toBe("https://github.com/upstream/widgets");
    expect(config.target.default_branch).toBe("trunk");
    expect(config.paths.instance_root).toBe("instances/widgets");
    expect(config.paths.tasks_root).toBe("instances/widgets/tasks");
    expect(github.requests.map((request) => request.path)).toEqual(["/repos/example/widgets"]);
  });

  it("stores demo fork and upstream URLs without treating Medusa as a special case", async () => {
    const { root, github } = await setup({
      defaultBranch: ({ owner, repo }) => (owner === "tsahiduek" && repo === "medusa" ? "develop" : "main"),
    });
    const result = await runScript(
      SCRIPT,
      initArgs({
        name: "medusa",
        forkUrl: "https://github.com/tsahiduek/medusa.git",
        upstreamUrl: "https://github.com/medusajs/medusa",
        displayName: "Medusa Commerce",
      }),
      { root, githubBase: github.base },
    );

    expect(result.code, result.stderr).toBe(0);
    const config = parse(await fs.readFile(path.join(root, "instances", "medusa", "config.yaml"), "utf8"));
    expect(config.target.fork_url).toBe("https://github.com/tsahiduek/medusa");
    expect(config.target.upstream_url).toBe("https://github.com/medusajs/medusa");
    expect(config.target.default_branch).toBe("develop");
    expect(config.project.name).toBe("medusa");
    expect(github.requests.map((request) => request.path)).toEqual(["/repos/tsahiduek/medusa"]);
  });

  it("matches the sample config shape", async () => {
    const { root, github } = await setup();
    const result = await runScript(
      SCRIPT,
      initArgs({
        name: "medusa",
        forkUrl: "https://github.com/tsahiduek/medusa",
        upstreamUrl: "https://github.com/medusajs/medusa",
        displayName: "Medusa Commerce",
      }),
      { root, githubBase: github.base },
    );
    expect(result.code, result.stderr).toBe(0);

    const written = parse(await fs.readFile(path.join(root, "instances", "medusa", "config.yaml"), "utf8"));
    const sample = parse(await fs.readFile(repoPath("tests", "fixtures", "sample-instance-config.yaml"), "utf8"));
    expect(keyTree(written)).toEqual(keyTree(sample));
  });

  it("rejects an invalid project name and missing URLs before creating a folder", async () => {
    const { root, github } = await setup();
    const badName = await runScript(
      SCRIPT,
      ["--name", "Medusa", "--fork-url", "https://github.com/example/widgets", "--upstream-url", "https://github.com/upstream/widgets"],
      { root, githubBase: github.base },
    );
    expect(badName.code).not.toBe(0);
    await expect(fs.access(path.join(root, "instances", "Medusa"))).rejects.toThrow();

    const missing = await runScript(SCRIPT, ["--name", "widgets", "--fork-url", "https://github.com/example/widgets"], {
      root,
      githubBase: github.base,
    });
    expect(missing.code).not.toBe(0);
    expect(missing.stderr).toMatch(/upstream/i);
    await expect(fs.access(path.join(root, "instances", "widgets"))).rejects.toThrow();
    expect(github.requests).toEqual([]);
  });

  it("rejects a non-HTTPS URL and a URL that embeds credentials", async () => {
    const { root, github } = await setup();
    const insecure = await runScript(
      SCRIPT,
      ["--name", "widgets", "--fork-url", "http://github.com/example/widgets", "--upstream-url", "https://github.com/upstream/widgets"],
      { root, githubBase: github.base },
    );
    expect(insecure.code).not.toBe(0);
    expect(insecure.stderr).toMatch(/https/i);

    const credentialed = await runScript(
      SCRIPT,
      [
        "--name",
        "widgets",
        "--fork-url",
        "https://x-access-token:ghp_secret@github.com/example/widgets",
        "--upstream-url",
        "https://github.com/upstream/widgets",
      ],
      { root, githubBase: github.base },
    );
    expect(credentialed.code).not.toBe(0);
    expect(credentialed.stderr).toMatch(/credential/i);
    await expect(fs.access(path.join(root, "instances", "widgets"))).rejects.toThrow();
    expect(github.requests).toEqual([]);
  });

  it("fails when the instance folder already exists and does not overwrite it", async () => {
    const { root, github } = await setup({ defaultBranch: "trunk" });
    const first = await runScript(SCRIPT, initArgs(), { root, githubBase: github.base });
    expect(first.code, first.stderr).toBe(0);
    const before = await fs.readFile(path.join(root, "instances", "widgets", "config.yaml"), "utf8");

    github.requests.length = 0;
    const second = await runScript(SCRIPT, initArgs(), { root, githubBase: github.base });
    expect(second.code).not.toBe(0);
    expect(second.stderr).toMatch(/already exists/i);
    const after = await fs.readFile(path.join(root, "instances", "widgets", "config.yaml"), "utf8");
    expect(after).toBe(before);
    expect(github.requests).toEqual([]);
  });

  it("does not clone either repository and does not write tokens", async () => {
    const { root, github } = await setup();
    const result = await runScript(SCRIPT, [...initArgs(), "--local-path", "/tmp/widgets-checkout"], {
      root,
      githubBase: github.base,
      env: { GITHUB_TOKEN: "ghp_this_must_not_be_written" },
    });
    expect(result.code, result.stderr).toBe(0);

    const instance = path.join(root, "instances", "widgets");
    await expect(fs.access(path.join(instance, ".git"))).rejects.toThrow();
    const files = await walkFiles(instance);
    const body = (await Promise.all(files.map((file) => fs.readFile(file, "utf8")))).join("\n");
    expect(body).not.toContain("ghp_this_must_not_be_written");
    const config = parse(await fs.readFile(path.join(instance, "config.yaml"), "utf8"));
    expect(config.target.local_path).toBe("/tmp/widgets-checkout");
    expect(JSON.stringify(config)).not.toMatch(/token|secret|password/i);
    expect(github.requests.every((request) => request.path.startsWith("/repos/"))).toBe(true);
    expect(await listTaskDirs(root, "widgets")).toEqual([]);
  });

  it("does not create an instance when GitHub cannot provide a default branch", async () => {
    const root = await makeSandbox();
    sandboxes.push(root);
    const github = await startGithub({ statusFor: () => 404 });
    servers.push(github);
    const result = await runScript(SCRIPT, initArgs(), { root, githubBase: github.base });
    expect(result.code).not.toBe(0);
    expect(result.stderr).toMatch(/default branch/i);
    await expect(fs.access(path.join(root, "instances", "widgets"))).rejects.toThrow();
  });
});

function keyTree(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return true;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, keyTree(value[key])]));
}
