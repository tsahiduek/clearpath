const CLOSING = "(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)";

export function mentionsIssue(text, issueNumber, issueUrl) {
  if (!text) return false;
  if (issueUrl && text.includes(issueUrl)) return true;
  if (new RegExp(`#${issueNumber}\\b`).test(text)) return true;
  const pattern = new RegExp(`${CLOSING}\\s+(?:#?${issueNumber}\\b|${escapeRegExp(issueUrl || "")})`, "i");
  return issueUrl ? pattern.test(text) : new RegExp(`${CLOSING}\\s+#?${issueNumber}\\b`, "i").test(text);
}

export function mentionsAnyIssue(text) {
  if (!text) return false;
  if (/#\d+\b/.test(text)) return true;
  if (new RegExp(`${CLOSING}\\s+(?:https?:\\/\\/\\S+|\\d+)`, "i").test(text)) return true;
  return false;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
