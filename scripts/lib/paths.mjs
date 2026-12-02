import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const STAGES = ["triage", "design", "implement", "review"];

export function clearpathRoot(env = process.env) {
  if (typeof env.CLEARPATH_ROOT === "string" && env.CLEARPATH_ROOT.trim() !== "") {
    return path.resolve(env.CLEARPATH_ROOT);
  }
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
}

export function instanceDir(root, project) {
  return path.join(root, "instances", project);
}

export function tasksDir(root, project) {
  return path.join(instanceDir(root, project), "tasks");
}

export async function pathExists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

export function stageNames() {
  return [...STAGES];
}

/**
 * Instance file wins when present: instances/<project>/agents/<stage>/prompt.md
 * Otherwise the platform file agents/<stage>/prompt.md.
 */
export async function resolveStagePrompt(root, project, stage) {
  if (!STAGES.includes(stage)) {
    throw new Error(`Unknown stage "${stage}". Expected one of: ${STAGES.join(", ")}`);
  }
  const override = path.join(root, "instances", project, "agents", stage, "prompt.md");
  if (await pathExists(override)) return override;
  return path.join(root, "agents", stage, "prompt.md");
}
