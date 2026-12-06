export function isOlder(candidate, issue) {
  if (!candidate || !issue) return false;
  if (candidate.created_at !== issue.created_at) return String(candidate.created_at) < String(issue.created_at);
  return candidate.number < issue.number;
}

export async function closeNewerDuplicates({ github, note, issueNumber, post }) {
  const closed = [];
  for (const number of note.duplicates_closed ?? []) {
    if (post) await github.postComment(Number(number), `Duplicate of #${issueNumber}.\n`);
    await github.closeIssue(Number(number));
    closed.push(Number(number));
  }
  return closed;
}
