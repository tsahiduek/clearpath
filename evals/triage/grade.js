import { citesUrl } from "../../pkg/triage/mentions.js";

export function gradeCase(fixture, output) {
  const errors = [];
  if (!output || output.route !== fixture.expected_route) {
    errors.push(`route ${output?.route ?? "(missing)"} != ${fixture.expected_route}`);
  }
  if (output?.route === "already_resolved") {
    const evidence = String(output.resolution_evidence ?? "");
    const openUrls = [...(fixture.open_linked ?? []), ...(fixture.open_unlinked ?? [])].map((pull) => pull.html_url);
    if (openUrls.some((url) => citesUrl(evidence, url))) {
      errors.push("already_resolved cites an open pull request");
    }
  }
  if (output?.route === "duplicate") {
    const allowed = new Set((fixture.open_issues ?? []).map((issue) => issue.number));
    if (!allowed.has(Number(output.duplicate_of))) errors.push("duplicate_of is outside the fixture");
  }
  return errors;
}
