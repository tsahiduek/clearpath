import { isOlder } from "./duplicates.js";
import { cites, citesUrl } from "./mentions.js";

const ROUTES = new Set(["needs_info", "already_resolved", "spec", "duplicate"]);
const RISKS = new Set(["low", "medium", "high"]);

export function validateNote(note, context) {
  if (!note || typeof note !== "object" || !ROUTES.has(note.route)) return "Route must be needs_info, already_resolved, spec, or duplicate.";
  if (!text(note.summary)) return "Summary is empty.";
  if (!RISKS.has(note.risk) || !text(note.risk_reason)) return "Risk level must be low, medium, or high and include a reason.";

  const questions = arrayOf(note.open_questions);
  const areas = arrayOf(note.affected_areas);
  const links = arrayOf(note.proposed_pull_request_links);
  const allowedLinks = new Set((context.open_unlinked ?? []).map((pull) => pull.html_url));
  if (links.some((link) => !allowedLinks.has(link))) return "A proposed pull request link is outside open_unlinked.";

  if (note.route === "needs_info" && questions.length === 0) return "needs_info requires a question.";
  if (note.route === "spec" && !text(note.suggested_approach)) return "spec requires a suggested approach.";
  if ((note.route === "spec" || note.route === "already_resolved") && areas.length === 0) {
    return `${note.route} requires an affected area.`;
  }
  if (note.route === "already_resolved") {
    if (links.length > 0) return "already_resolved cannot nominate a pull request.";
    const evidence = typeof note.resolution_evidence === "string" ? note.resolution_evidence : "";
    if (!evidence.trim()) return "already_resolved requires resolution evidence.";
    const openUrls = [...(context.open_linked ?? []), ...(context.open_unlinked ?? [])].map((pull) => pull.html_url);
    if (openUrls.some((url) => citesUrl(evidence, url))) return "already_resolved cannot cite an open pull request.";
    const files = context.files ?? [];
    const landedUrls = (context.landed ?? []).map((item) => item.html_url).filter(Boolean);
    if (!files.some((file) => cites(evidence, file)) && !landedUrls.some((url) => citesUrl(evidence, url))) {
      return "already_resolved must cite a default-branch file or a landed URL.";
    }
  }
  if (note.route === "duplicate") {
    const older = (context.open_issues ?? []).find((issue) => issue.number === Number(note.duplicate_of));
    if (!older || !isOlder(older, context.issue)) return "duplicate_of must be an older issue from the loaded list.";
  }
  const closed = Array.isArray(note.duplicates_closed) ? note.duplicates_closed.map(Number) : [];
  for (const number of closed) {
    const newer = (context.open_issues ?? []).find((issue) => issue.number === number);
    if (!newer || isOlder(newer, context.issue) || newer.number === context.issue.number) {
      return "duplicates_closed must name a newer open issue from the loaded list.";
    }
  }
  return null;
}

export function renderNote(note, context, status, issue) {
  const labels = (issue.labels ?? []).filter((label) => !String(label).startsWith("clearpath:"));
  const linked = (context.open_linked ?? []).map((pull) => pull.html_url);
  const design = status?.draft_pr_url || "none";
  const sections = [
    section("Route", note.route),
    section("Summary", note.summary.trim()),
  ];
  if (note.route === "already_resolved") sections.push(section("Resolution evidence", note.resolution_evidence.trim()));
  if (note.route === "duplicate") sections.push(section("Duplicate of", String(note.duplicate_of)));
  sections.push(
    section("Affected areas", bulletsOrNone(note.affected_areas)),
    section("Risk", `${note.risk}\n\n${note.risk_reason.trim()}`),
    section("Suggested approach", text(note.suggested_approach) ? note.suggested_approach.trim() : "None."),
    section("Open questions", bulletsOrNone(note.open_questions)),
    section("Proposed pull request links", bulletsOrNone(note.proposed_pull_request_links)),
    section(
      "Duplicates closed",
      arrayOf(note.duplicates_closed).length ? arrayOf(note.duplicates_closed).map((item) => `- #${item}`).join("\n") : "None.",
    ),
  );
  return [
    "# Triage",
    "",
    `Issue: ${issue.html_url}`,
    `Title: ${issue.title}`,
    `Labels: ${labels.length ? labels.join(", ") : "none"}`,
    `Design pull request: ${design}`,
    `Open linked pull requests: ${linked.length ? linked.join(", ") : "none"}`,
    "",
    sections.join("\n"),
  ].join("\n");
}

export function commentFor(note, days) {
  if (note.route === "needs_info") {
    const questions = arrayOf(note.open_questions).map((question) => `- ${question}`).join("\n");
    return `${questions}\n\nAdd the label clearpath:ready-for-triage to send this issue back to triage. After ${days} days without that label, ClearPath closes the issue.\n`;
  }
  if (note.route === "already_resolved") {
    return `${note.resolution_evidence.trim()}\n\nClearPath is closing this issue. The task record stays.\n`;
  }
  if (note.route === "duplicate") {
    return `Duplicate of #${note.duplicate_of}. ClearPath is closing this issue. The earlier issue stays open.\n`;
  }
  const links = arrayOf(note.proposed_pull_request_links);
  const nominations = links.length ? links.map((url) => `- ${url}`).join("\n") : "Proposed pull request links: none.";
  return `Design will open one draft spec pull request. This run did not open a pull request.\n\n${nominations}\n\nReply with the pull request numbers to link. This run does not create the link.\n`;
}

export function janitorComment(days) {
  return `## Triage: closed, no answer

This issue had the label clearpath:needs-info for ${days} days.
clearpath:ready-for-triage was not added.
ClearPath is closing it. The task record stays.
`;
}

function section(title, body) {
  return `## ${title}\n\n${body}\n`;
}

function text(value) {
  return typeof value === "string" && value.trim() !== "";
}

function arrayOf(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => (typeof item === "string" ? item.trim() : item)).filter((item) => item !== "" && item != null);
}

function bulletsOrNone(value) {
  const items = arrayOf(value);
  if (!items.length) return "None.";
  return items.map((item) => `- ${item}`).join("\n");
}
