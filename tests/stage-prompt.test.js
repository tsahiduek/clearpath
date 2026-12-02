import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveStagePrompt } from "../scripts/lib/paths.mjs";
import { repoPath } from "./helpers.js";

describe("stage prompt resolution", () => {
  /** @type {string[]} */
  const dirs = [];

  afterEach(async () => {
    while (dirs.length) await fs.rm(dirs.pop(), { recursive: true, force: true });
  });

  it("uses agents/<stage>/prompt.md unless the instance has its own file", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "clearpath-prompts-"));
    dirs.push(root);
    await fs.mkdir(path.join(root, "agents", "design"), { recursive: true });
    const platform = path.join(root, "agents", "design", "prompt.md");
    await fs.writeFile(platform, "platform\n");

    await expect(resolveStagePrompt(root, "widgets", "design")).resolves.toBe(platform);

    const override = path.join(root, "instances", "widgets", "agents", "design", "prompt.md");
    await fs.mkdir(path.dirname(override), { recursive: true });
    await fs.writeFile(override, "instance\n");
    await expect(resolveStagePrompt(root, "widgets", "design")).resolves.toBe(override);
  });

  it("does not use a top-level prompts directory", async () => {
    await expect(fs.access(repoPath("prompts"))).rejects.toThrow();
    await fs.access(repoPath("agents", "triage", "prompt.md"));
    await fs.access(repoPath("agents", "design", "prompt.md"));
    await fs.access(repoPath("agents", "implement", "prompt.md"));
    await fs.access(repoPath("agents", "review", "prompt.md"));
  });
});
