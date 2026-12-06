// Sketch. The cloud agent runs this file with a shell. One command, one tool, JSON on stdout.
import { tools } from "./tools.js";

const [name, ...rest] = process.argv.slice(2);
const input = {};
for (let i = 0; i < rest.length; i += 2) input[rest[i].replace(/^--/, "")] = rest[i + 1];

const tool = tools[name];
if (!tool) {
  console.log(JSON.stringify({ status: "error", message: `unknown tool ${name}` }));
  process.exit(1);
}

console.log(JSON.stringify(await tool(input)));
