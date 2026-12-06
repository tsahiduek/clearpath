import { parseArgs } from "node:util";
import { initInstance } from "./lib/init-instance.mjs";
import { clearpathRoot } from "./lib/paths.mjs";
import { ClearPathError } from "./lib/schema.mjs";

const help = `Usage: node scripts/init-instance.mjs --name <project> --instance-repo-url <https://github.com/owner/repo> --target-repo-url <https://github.com/owner/repo> [--display-name <name>] [--local-path <path>]

A person runs this once per app repository. It does not clone either repository.
`;

try {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      name: { type: "string" },
      "instance-repo-url": { type: "string" },
      "target-repo-url": { type: "string" },
      "display-name": { type: "string" },
      "local-path": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
    strict: true,
  });
  if (values.help) {
    process.stdout.write(help);
    process.exit(0);
  }
  if (!values.name) throw new ClearPathError("Missing --name.");
  if (!values["instance-repo-url"]) throw new ClearPathError("Missing --instance-repo-url.");
  if (!values["target-repo-url"]) throw new ClearPathError("Missing --target-repo-url.");

  const result = await initInstance({
    name: values.name,
    instanceRepoUrl: values["instance-repo-url"],
    targetRepoUrl: values["target-repo-url"],
    displayName: values["display-name"],
    localPath: values["local-path"],
    root: clearpathRoot(),
  });
  process.stdout.write(`${result.message}\n`);
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`${message}\n`);
  process.exit(err && err.exitCode ? err.exitCode : 1);
}
