import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll } from "vitest";

// Safety net: if a test forgets CLEARPATH_ROOT, init must not write the real instances/ tree.
const guardRoot = await fs.mkdtemp(path.join(os.tmpdir(), "clearpath-guard-"));
process.env.CLEARPATH_ROOT = guardRoot;

afterAll(async () => {
  await fs.rm(guardRoot, { recursive: true, force: true });
});
