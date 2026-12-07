import fs from "node:fs/promises";
import path from "node:path";
import { parse } from "yaml";
import { afterEach, describe, expect, it } from "vitest";
import { listTaskDirs, makeSandbox, removeSandbox, runScript, startGithub } from "./helpers.js";

describe("init-task", () => {
  /** @type {string[]} */
  const sandboxes = [];
  /** @type {{ close: () => Promise<void> }[]} */
  const servers = [];

  afterEach(async () => {
    while (servers.length) await servers.pop().close();
    while (sandboxes.length) await removeSandbox(sandboxes.pop());
  });

  async function instanceRoot() {
    const root = await makeSandbox();
    sandboxes.push(root);
    const github = await startGithub({ defaultBranch: "main" });
    servers.push(github);
    const created = await runScript(
      "init-instance.mjs",
      [
        "--name",
        "acme",
        "--instance-repo-url",
        "https://github.com/example/clearpath",
        "--target-repo-url",
        "https://github.com/example/acme",
        "--display-name",
        "Acme Catalog",
      ],
      { root, githubBase: github.base },
    );
    expect(created.code, created.stderr).toBe(0);
    return root;
  }

  function taskArgs(overrides = {}) {
    return [
      "--project",
      overrides.project ?? "acme",
      "--issue-number",
      String(overrides.issueNumber ?? 123),
      "--issue-url",
      overrides.issueUrl ?? "https://github.com/example/acme/issues/123",
      "--short-title",
      overrides.shortTitle ?? "add-cart-validation",
    ];
  }

  it("creates a task folder with triage status and null branch fields", async () => {
    const root = await instanceRoot();
    const result = await runScript("init-task.mjs", taskArgs(), { root });
    expect(result.code, result.stderr).toBe(0);

    const dirs = await listTaskDirs(root, "acme");
    expect(dirs).toHaveLength(1);
    expect(dirs[0]).toMatch(/^add-cart-validation-[0-9a-f-]{36}$/);

    const taskDir = path.join(root, "instances", "acme", "tasks", dirs[0]);
    for (const rel of ["status.yaml", "triage.md"]) {
      await fs.access(path.join(taskDir, rel));
    }
    for (const rel of ["design.md", "implement.md", "review.md", "approvals/.gitkeep", "artifacts/.gitkeep"]) {
      await expect(fs.access(path.join(taskDir, rel))).rejects.toThrow();
    }

    const status = parse(await fs.readFile(path.join(taskDir, "status.yaml"), "utf8"));
    expect(status.stage).toBe("triage");
    expect(status.approval).toBe("pending");
    expect(status.route).toBeNull();
    expect(status.claim_id).toBeNull();
    expect(status.uuid).toBe(dirs[0].slice(-36));
    expect(status.project).toBe("acme");
    expect(status.issue_number).toBe(123);
    expect(status.short_title).toBe("add-cart-validation");
    expect(status.folder).toBe(dirs[0]);
    expect(status.issue_url).toBe("https://github.com/example/acme/issues/123");
    expect(status.branch).toBeNull();
    expect(status.draft_pr_url).toBeNull();
    expect(status.blocked.reason).toBeNull();
    expect(status.blocked.decision).toBeNull();
    expect(status.blocked.who_must_answer).toBeNull();
    expect(status.blocked.choices).toBeNull();
    expect(status.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(status.updated_at).toBe(status.created_at);
  });

  it("is idempotent on issue number and exits 0 without a second folder", async () => {
    const root = await instanceRoot();
    const first = await runScript("init-task.mjs", taskArgs(), { root });
    expect(first.code, first.stderr).toBe(0);
    const [original] = await listTaskDirs(root, "acme");
    const before = await fs.readFile(path.join(root, "instances", "acme", "tasks", original, "status.yaml"), "utf8");

    const second = await runScript(
      "init-task.mjs",
      taskArgs({ shortTitle: "a-different-title", issueUrl: "https://github.com/example/acme/issues/123" }),
      { root },
    );
    expect(second.code, second.stderr).toBe(0);
    expect(await listTaskDirs(root, "acme")).toEqual([original]);
    const after = await fs.readFile(path.join(root, "instances", "acme", "tasks", original, "status.yaml"), "utf8");
    expect(after).toBe(before);
    expect(second.stdout).toMatch(/exist/i);
  });

  it("creates a separate folder for a different issue number", async () => {
    const root = await instanceRoot();
    expect((await runScript("init-task.mjs", taskArgs({ issueNumber: 1, shortTitle: "first-issue" }), { root })).code).toBe(0);
    expect((await runScript("init-task.mjs", taskArgs({ issueNumber: 2, issueUrl: "https://github.com/example/acme/issues/2", shortTitle: "second-issue" }), { root })).code).toBe(0);
    const dirs = await listTaskDirs(root, "acme");
    expect(dirs).toHaveLength(2);
    expect(dirs.some((name) => name.startsWith("first-issue-"))).toBe(true);
    expect(dirs.some((name) => name.startsWith("second-issue-"))).toBe(true);
  });

  it("fails when the instance does not exist", async () => {
    const root = await makeSandbox();
    sandboxes.push(root);
    const result = await runScript("init-task.mjs", taskArgs(), { root });
    expect(result.code).not.toBe(0);
    expect(result.stderr).toMatch(/instance/i);
    expect(await listTaskDirs(root, "acme")).toEqual([]);
  });

  it("rejects a short title that is not kebab-case within 40 characters", async () => {
    const root = await instanceRoot();
    const result = await runScript("init-task.mjs", taskArgs({ shortTitle: "Add Cart Validation" }), { root });
    expect(result.code).not.toBe(0);
    expect(await listTaskDirs(root, "acme")).toEqual([]);
  });

  it("copies an instance task template override when one is present", async () => {
    const root = await instanceRoot();
    const override = path.join(root, "instances", "acme", "templates", "task");
    await fs.mkdir(path.join(override, "approvals"), { recursive: true });
    await fs.mkdir(path.join(override, "artifacts"), { recursive: true });
    await fs.writeFile(path.join(override, "approvals", ".gitkeep"), "");
    await fs.writeFile(path.join(override, "artifacts", ".gitkeep"), "");
    await fs.writeFile(path.join(override, "from-instance-override.md"), "override\n");
    for (const name of ["triage.md", "design.md", "implement.md", "review.md"]) {
      await fs.writeFile(path.join(override, name), `# override ${name}\n`);
    }

    const result = await runScript("init-task.mjs", taskArgs(), { root });
    expect(result.code, result.stderr).toBe(0);
    const [folder] = await listTaskDirs(root, "acme");
    const marker = await fs.readFile(path.join(root, "instances", "acme", "tasks", folder, "from-instance-override.md"), "utf8");
    expect(marker).toBe("override\n");
    const triage = await fs.readFile(path.join(root, "instances", "acme", "tasks", folder, "triage.md"), "utf8");
    expect(triage).toMatch(/override/);
  });
});
