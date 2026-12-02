import { parseArgs } from "node:util";
import { initTask } from "./lib/init-task.mjs";
import { clearpathRoot } from "./lib/paths.mjs";
import { ClearPathError } from "./lib/schema.mjs";

const help = `Usage: node scripts/init-task.mjs --project <project> --issue-number <n> --issue-url <https://...> --short-title <kebab-title>

Called by one hosted agent run for one GitHub issue event. Idempotent on issue number.
`;

try {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      project: { type: "string" },
      "issue-number": { type: "string" },
      "issue-url": { type: "string" },
      "short-title": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
    strict: true,
  });
  if (values.help) {
    process.stdout.write(help);
    process.exit(0);
  }
  if (!values.project) throw new ClearPathError("Missing --project.");
  if (!values["issue-number"]) throw new ClearPathError("Missing --issue-number.");
  if (!values["issue-url"]) throw new ClearPathError("Missing --issue-url.");
  if (!values["short-title"]) throw new ClearPathError("Missing --short-title.");

  const result = await initTask({
    project: values.project,
    issueNumber: values["issue-number"],
    issueUrl: values["issue-url"],
    shortTitle: values["short-title"],
    root: clearpathRoot(),
  });
  process.stdout.write(`${result.message}\n`);
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`${message}\n`);
  process.exit(err && err.exitCode ? err.exitCode : 1);
}
