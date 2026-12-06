import fs from "node:fs/promises";
import path from "node:path";

export async function listCheckoutFiles(root, localPath) {
  if (!localPath) return [];
  const checkout = path.resolve(root, localPath);
  const files = [];
  async function visit(current) {
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === ".git") continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await visit(full);
      else if (entry.isFile()) files.push(path.relative(checkout, full).split(path.sep).join("/"));
    }
  }
  await visit(checkout);
  return files.sort();
}
