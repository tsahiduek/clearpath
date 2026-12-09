import { ClearPathError } from "../../scripts/lib/schema.mjs";

const STRING_FIELDS = ["problem", "constraints", "proposed_change"];
const LIST_FIELDS = ["areas", "tests"];

export function validateSpec(spec) {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    throw new ClearPathError("Spec is missing problem.");
  }
  for (const field of STRING_FIELDS) {
    if (typeof spec[field] !== "string" || spec[field].trim() === "") {
      throw new ClearPathError(`Spec is missing ${field}.`);
    }
  }
  for (const field of LIST_FIELDS) {
    if (!Array.isArray(spec[field]) || spec[field].length === 0 || spec[field].some((item) => typeof item !== "string" || item.trim() === "")) {
      throw new ClearPathError(`Spec is missing ${field}.`);
    }
  }
  if (!Array.isArray(spec.risks) || spec.risks.some((item) => typeof item !== "string" || item.trim() === "")) {
    throw new ClearPathError("Spec is missing risks.");
  }
  return {
    problem: spec.problem.trim(),
    constraints: spec.constraints.trim(),
    proposed_change: spec.proposed_change.trim(),
    areas: spec.areas.map((item) => item.trim()),
    tests: spec.tests.map((item) => item.trim()),
    risks: spec.risks.map((item) => item.trim()),
  };
}

export function renderDesign({ issueUrl, triagePath, uuid, spec }) {
  const risks = spec.risks.length ? bullets(spec.risks) : "None.";
  return [
    "# Design",
    "",
    `Issue: ${issueUrl}`,
    `Triage: ${triagePath}`,
    `Task: ${uuid}`,
    "",
    "## Problem",
    "",
    spec.problem,
    "",
    "## Constraints",
    "",
    spec.constraints,
    "",
    "## Proposed change",
    "",
    spec.proposed_change,
    "",
    "## Areas to touch",
    "",
    bullets(spec.areas),
    "",
    "## Test plan",
    "",
    bullets(spec.tests),
    "",
    "## Remaining risks",
    "",
    risks,
    "",
  ].join("\n");
}

function bullets(items) {
  return items.map((item) => `- ${item}`).join("\n");
}
