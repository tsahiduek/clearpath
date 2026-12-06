import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fileURLToPath } from "node:url";
import { gradeCase } from "./grade.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const casesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "cases");
const promptPath = path.join(repoRoot, "agents", "triage", "prompt.md");

export async function readTriagePrompt() {
  return fs.readFile(promptPath, "utf8");
}

export async function runCases(complete) {
  const prompt = await readTriagePrompt();
  const names = (await fs.readdir(casesDir)).filter((name) => name.endsWith(".json")).sort();
  const failures = [];
  for (const name of names) {
    const fixture = JSON.parse(await fs.readFile(path.join(casesDir, name), "utf8"));
    const { expected_route: _expected, name: _name, ...visible } = fixture;
    const output = await complete(JSON.stringify(visible, null, 2), prompt);
    const errors = gradeCase(fixture, output);
    if (errors.length) failures.push({ name, errors, output });
  }
  return { cases: names.length, failures };
}

async function modelComplete(fixtureText, prompt) {
  const key = process.env.CLEARPATH_EVAL_API_KEY;
  if (!key) {
    throw new Error(
      "CLEARPATH_EVAL_API_KEY is not set. npm run eval:triage calls a model and is not part of npm test.",
    );
  }
  const url = process.env.CLEARPATH_EVAL_API_URL || "https://api.openai.com/v1/chat/completions";
  const model = process.env.CLEARPATH_EVAL_MODEL || "gpt-4o-mini";
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        { role: "system", content: prompt },
        { role: "user", content: fixtureText },
      ],
    }),
  });
  if (!response.ok) throw new Error(`Eval model request failed (HTTP ${response.status}).`);
  const body = await response.json();
  const text = body.choices?.[0]?.message?.content ?? "";
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  return JSON.parse(json);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await runCases(modelComplete);
  if (result.failures.length) {
    process.stderr.write(`${JSON.stringify(result.failures, null, 2)}\n`);
    process.exit(1);
  }
  process.stdout.write(`eval:triage passed ${result.cases} cases\n`);
}
