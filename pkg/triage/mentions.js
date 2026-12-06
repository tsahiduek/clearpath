const CLOSING = "(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)";

export function mentionsIssue(text, issueNumber, issueUrl) {
  if (!text) return false;
  if (issueUrl && citesUrl(text, issueUrl)) return true;
  if (new RegExp(`#${issueNumber}\\b`).test(text)) return true;
  return new RegExp(`${CLOSING}\\s+#?${issueNumber}\\b`, "i").test(text);
}

/**
 * True when a checkout path appears as its own token.
 * src/a.js is not src/a.json, and src/cart is not src/cart.js.
 */
export function cites(text, needle) {
  return appears(text, needle, continuesPath);
}

/**
 * True when a GitHub issue or pull request URL appears.
 * A trailing slash, /files, /commits, or .diff is still that URL.
 * A longer number is not: issues/1 is not issues/10.
 */
export function citesUrl(text, url) {
  return appears(text, url, extendsUrlSegment);
}

function appears(text, needle, continues) {
  if (!text || !needle) return false;
  let from = 0;
  while (from < text.length) {
    const index = text.indexOf(needle, from);
    if (index < 0) return false;
    if (!continues(text, index + needle.length)) return true;
    from = index + needle.length;
  }
  return false;
}

function continuesPath(text, at) {
  const char = text[at];
  if (char === undefined) return false;
  if (/[A-Za-z0-9/_\-]/.test(char)) return true;
  return char === "." && /[A-Za-z0-9]/.test(text[at + 1] || "");
}

function extendsUrlSegment(text, at) {
  const char = text[at];
  if (char === undefined) return false;
  return /[A-Za-z0-9_\-]/.test(char);
}

export function mentionsAnyIssue(text) {
  if (!text) return false;
  if (/#\d+\b/.test(text)) return true;
  if (new RegExp(`${CLOSING}\\s+(?:https?:\\/\\/\\S+|\\d+)`, "i").test(text)) return true;
  return false;
}
