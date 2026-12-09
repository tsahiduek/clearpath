const WRITE_ACCESS = new Set(["admin", "maintain", "write"]);

export function firstLine(body) {
  return String(body ?? "").replace(/^\uFEFF/, "").trim().split(/\r?\n/, 1)[0].trim();
}

export function isOwnComment(body) {
  const text = String(body ?? "").trim();
  const line = firstLine(text);
  return (
    text.startsWith("## Triage approval") ||
    text.startsWith("## Design approval") ||
    text.startsWith("## Design: approval timed out") ||
    line.startsWith("Design opened a draft pull request:")
  );
}

export function decisionKind(body) {
  const line = firstLine(body).toLowerCase();
  if (line === "approve") return "approve";
  if (line === "revise") return "revise";
  return null;
}

export function commentRevision(body) {
  const rest = String(body ?? "")
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .join("\n")
    .trim();
  return rest || "(no text)";
}

export function reviewRevision(body) {
  const text = String(body ?? "").trim();
  return text || "(no text)";
}

export function atOrAfter(stamp, updatedAt) {
  if (!updatedAt) return true;
  const when = Date.parse(stamp);
  const floor = Date.parse(updatedAt);
  if (Number.isNaN(when) || Number.isNaN(floor)) return false;
  return when >= floor;
}

export function hasWriteAccess(permission) {
  return WRITE_ACCESS.has(permission);
}

export async function authorCanWrite(github, login) {
  if (!login) return false;
  const permission = await github.permission(login);
  return hasWriteAccess(permission);
}

function rank(kind) {
  if (kind === "revise") return 0;
  if (kind === "approve") return 1;
  return 2;
}

export function pickDecision(events) {
  const ranked = [...events].sort((left, right) => {
    const delta = Date.parse(right.at) - Date.parse(left.at);
    if (delta !== 0) return delta;
    return rank(left.kind) - rank(right.kind);
  });
  return ranked[0] ?? null;
}

export async function issueDecisionEvents(github, issueNumber, updatedAt) {
  const comments = await github.listComments(issueNumber);
  const events = [];
  for (const comment of comments) {
    if (isOwnComment(comment.body)) continue;
    if (!atOrAfter(comment.created_at, updatedAt)) continue;
    const login = comment.user?.login ?? "";
    if (!(await authorCanWrite(github, login))) continue;
    const kind = decisionKind(comment.body);
    if (!kind) {
      events.push({ kind: "other", at: comment.created_at, text: "" });
      continue;
    }
    events.push({
      kind,
      at: comment.created_at,
      text: kind === "revise" ? commentRevision(comment.body) : "",
    });
  }
  return events;
}

export async function reviewDecisionEvents(github, pull, updatedAt) {
  const [comments, reviews] = await Promise.all([
    github.listComments(pull),
    github.listReviews(pull),
  ]);
  const events = [];
  for (const comment of comments) {
    if (isOwnComment(comment.body)) continue;
    if (!atOrAfter(comment.created_at, updatedAt)) continue;
    const login = comment.user?.login ?? "";
    if (!(await authorCanWrite(github, login))) continue;
    const kind = decisionKind(comment.body);
    if (!kind) {
      events.push({ kind: "other", at: comment.created_at, text: "" });
      continue;
    }
    events.push({
      kind,
      at: comment.created_at,
      text: kind === "revise" ? commentRevision(comment.body) : "",
    });
  }
  for (const review of reviews) {
    if (!atOrAfter(review.submitted_at, updatedAt)) continue;
    const login = review.user?.login ?? "";
    if (!(await authorCanWrite(github, login))) continue;
    const state = String(review.state ?? "").toUpperCase();
    if (state === "APPROVED") {
      events.push({ kind: "approve", at: review.submitted_at, text: "" });
      continue;
    }
    if (state === "CHANGES_REQUESTED") {
      events.push({ kind: "revise", at: review.submitted_at, text: reviewRevision(review.body) });
      continue;
    }
    if (isOwnComment(review.body)) continue;
    const kind = decisionKind(review.body);
    if (!kind) {
      events.push({ kind: "other", at: review.submitted_at, text: "" });
      continue;
    }
    events.push({
      kind,
      at: review.submitted_at,
      text: kind === "revise" ? commentRevision(review.body) : "",
    });
  }
  return events;
}
