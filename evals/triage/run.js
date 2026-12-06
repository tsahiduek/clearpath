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

export class ModelNoteError extends Error {}

// The harness prompt quotes {"status":"lost"} and the fixture is JSON, so a reply can contain more than one object. The note is the object that carries route.
export function parseModelNote(text) {
  const source = String(text ?? "");
  const objects = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{") {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === "}" && depth > 0) {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        objects.push(source.slice(start, i + 1));
        start = -1;
      }
    }
  }
  const parsed = [];
  for (const raw of objects) {
    try {
      const value = JSON.parse(raw);
      if (value && typeof value === "object" && !Array.isArray(value)) parsed.push(value);
    } catch {
      // A brace span can still be invalid JSON. Keep looking.
    }
  }
  const note = [...parsed].reverse().find((value) => "route" in value);
  if (note) return note;
  if (parsed.length) return parsed[parsed.length - 1];
  throw new ModelNoteError("The model reply did not contain a JSON object.");
}

export async function runCases(complete) {
  const prompt = await readTriagePrompt();
  const names = (await fs.readdir(casesDir)).filter((name) => name.endsWith(".json")).sort();
  const failures = [];
  for (const name of names) {
    const fixture = JSON.parse(await fs.readFile(path.join(casesDir, name), "utf8"));
    const { expected_route: _expected, name: _name, ...visible } = fixture;
    let output;
    try {
      output = await complete(JSON.stringify(visible, null, 2), prompt);
    } catch (err) {
      if (err instanceof ModelNoteError) {
        failures.push({ name, errors: [err.message], output: null });
        continue;
      }
      throw err;
    }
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
  return parseModelNote(text);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await runCases(modelComplete);
  if (result.failures.length) {
    process.stderr.write(`${JSON.stringify(result.failures, null, 2)}\n`);
    process.exit(1);
  }
  process.stdout.write(`eval:triage passed ${result.cases} cases\n`);
}
