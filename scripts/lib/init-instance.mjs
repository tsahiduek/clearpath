import fs from "node:fs/promises";
import path from "node:path";
import { stringify } from "yaml";
import { fetchDefaultBranch } from "./github.mjs";
import { clearpathRoot, instanceDir, pathExists } from "./paths.mjs";
import { ClearPathError, assertProjectName, buildInstanceConfig, parseGitHubRepoUrl } from "./schema.mjs";

/**
 * Person runs this once per target repository.
 * Copies templates/instance, then writes config.yaml with URLs and that repo's GitHub default branch.
 */
export async function initInstance({
  name,
  instanceRepoUrl,
  targetRepoUrl,
  displayName,
  localPath,
  root = clearpathRoot(),
  env = process.env,
  fetchImpl,
} = {}) {
  assertProjectName(name);
  const instanceRepo = parseGitHubRepoUrl(instanceRepoUrl);
  const targetRepo = parseGitHubRepoUrl(targetRepoUrl);
  const destination = instanceDir(root, name);
  if (await pathExists(destination)) {
    throw new ClearPathError(`Instance folder already exists: instances/${name}`);
  }

  const template = path.join(root, "templates", "instance");
  if (!(await pathExists(template))) {
    throw new ClearPathError(`Missing instance template at ${template}`);
  }

  const defaultBranch = await fetchDefaultBranch(targetRepo.url, { fetchImpl, env });
  const config = buildInstanceConfig({
    name,
    displayName,
    instanceRepoUrl: instanceRepo.url,
    targetRepoUrl: targetRepo.url,
    defaultBranch,
    localPath,
  });

  await fs.cp(template, destination, { recursive: true });
  await Promise.all(
    ["memory", "rules", "agents", "tasks"].map((dir) => fs.mkdir(path.join(destination, dir), { recursive: true })),
  );
  const configYaml = `# Repository URLs only. Default branch is read from GitHub for the app repository.\n${stringify(config, { lineWidth: 0 })}`;
  await fs.writeFile(path.join(destination, "config.yaml"), configYaml, "utf8");

  const message = [
    `Created instance instances/${name}`,
    `Instance repository: ${config.instance.repo_url}`,
    `App repository: ${config.target.repo_url}`,
    `Default branch: ${config.target.default_branch} (GitHub default branch of the app repository)`,
    "",
    "Next:",
    `- Review instances/${name}/config.yaml. It stores repository URLs only.`,
    `- Optional stage overrides: instances/${name}/agents/<stage>/prompt.md`,
    `- Each GitHub issue event calls init-task for this project. See docs/hosted-agents.md.`,
  ].join("\n");

  return { message, config, instancePath: destination };
}
