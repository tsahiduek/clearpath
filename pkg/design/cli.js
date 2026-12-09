import { parseArgs } from "node:util";
import { clearpathRoot } from "../../scripts/lib/paths.mjs";
import { ClearPathError } from "../../scripts/lib/schema.mjs";
import { tools } from "./tools.js";

const help = `Usage: node pkg/design/cli.js <tool> --project <project> [--issue-number <n>] [--note <file>] [--post]

Tools: request_triage_approval, next_design, gate_design, load_design_context, publish_design, read_design_review, block_design, resume_design, mark_fast_track
`;

try {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      project: { type: "string" },
      "issue-number": { type: "string" },
      note: { type: "string" },
      post: { type: "boolean", default: false },
      help: { type: "boolean", short: "h" },
    },
    strict: true,
  });
  if (values.help || positionals.length === 0) {
    process.stdout.write(help);
    process.exit(values.help ? 0 : 1);
  }
  const name = positionals[0];
  const tool = tools[name];
  if (!tool) throw new ClearPathError(`Unknown tool ${name}.`);
  if (!values.project) throw new ClearPathError("Missing --project.");
  const result = await tool.run({
    project: values.project,
    issueNumber: values["issue-number"],
    notePath: values.note,
    post: values.post,
    root: clearpathRoot(),
    env: process.env,
  });
  process.stdout.write(`${JSON.stringify(result)}\n`);
  process.exit(0);
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`${message}\n`);
  process.stdout.write(`${JSON.stringify({ status: "error", message })}\n`);
  process.exit(err && err.exitCode ? err.exitCode : 1);
}
