import { parseArgs } from "node:util";
import { initInstance } from "./lib/init-instance.mjs";
import { clearpathRoot } from "./lib/paths.mjs";
import { ClearPathError } from "./lib/schema.mjs";

const help = `Usage: node scripts/init-instance.mjs --name <project> --fork-url <https://github.com/owner/repo> --upstream-url <https://github.com/owner/repo> [--display-name <name>] [--local-path <path>]

A person runs this once per target repository. It does not clone the repository.
`;

try {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      name: { type: "string" },
      "fork-url": { type: "string" },
      "upstream-url": { type: "string" },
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
  if (!values["fork-url"]) throw new ClearPathError("Missing --fork-url.");
  if (!values["upstream-url"]) throw new ClearPathError("Missing --upstream-url.");

  const result = await initInstance({
    name: values.name,
    forkUrl: values["fork-url"],
    upstreamUrl: values["upstream-url"],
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
