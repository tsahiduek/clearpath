const CLOSING = "(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)";

export function mentionsIssue(text, issueNumber, issueUrl) {
  if (!text) return false;
  if (issueUrl && cites(text, issueUrl)) return true;
  if (new RegExp(`#${issueNumber}\\b`).test(text)) return true;
  return new RegExp(`${CLOSING}\\s+#?${issueNumber}\\b`, "i").test(text);
}

/**
 * True when needle appears without a longer token continuing it.
 * Issue 1's URL is not a mention of issue 10, and src/a.js is not src/a.json.
 */
export function cites(text, needle) {
  if (!text || !needle) return false;
  let from = 0;
  while (from < text.length) {
    const index = text.indexOf(needle, from);
    if (index < 0) return false;
    if (!continuesToken(text, index + needle.length)) return true;
    from = index + needle.length;
  }
  return false;
}

function continuesToken(text, at) {
  const char = text[at];
  if (char === undefined) return false;
  if (/[A-Za-z0-9/_\-]/.test(char)) return true;
  return char === "." && /[A-Za-z0-9]/.test(text[at + 1] || "");
}

export function mentionsAnyIssue(text) {
  if (!text) return false;
  if (/#\d+\b/.test(text)) return true;
  if (new RegExp(`${CLOSING}\\s+(?:https?:\\/\\/\\S+|\\d+)`, "i").test(text)) return true;
  return false;
}
