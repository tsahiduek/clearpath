export function gradeCase(fixture, output) {
  const errors = [];
  const spec = output && typeof output === "object" ? output : null;
  for (const field of ["problem", "constraints", "proposed_change"]) {
    if (!spec || typeof spec[field] !== "string" || spec[field].trim() === "") errors.push(`${field} is empty`);
  }
  for (const field of ["areas", "tests"]) {
    if (!spec || !Array.isArray(spec[field]) || spec[field].length === 0) errors.push(`${field} is empty`);
  }
  const area = String(fixture.area ?? "");
  const mentioned = Array.isArray(spec?.areas) && spec.areas.some((item) => String(item).toLowerCase().includes(area.toLowerCase()));
  if (area && !mentioned) errors.push(`areas do not mention ${area}`);
  return errors;
}
