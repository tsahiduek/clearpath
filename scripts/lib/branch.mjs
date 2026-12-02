const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Branch on the writable repository: clearpath/<project>/<short-title>
 * If that name is already taken, append the first 8 characters of the task UUID.
 * Phase 0 records the rule. Design creates the branch later; task init leaves status.branch null.
 */
export function taskBranchName({ project, shortTitle, uuid, existingBranches = [] }) {
  if (typeof uuid !== "string" || !UUID.test(uuid)) {
    throw new Error(`uuid must be a canonical UUID. Received: ${uuid}`);
  }
  const base = `clearpath/${project}/${shortTitle}`;
  if (!existingBranches.includes(base)) return base;
  const suffixed = `${base}-${uuid.slice(0, 8).toLowerCase()}`;
  if (existingBranches.includes(suffixed)) {
    throw new Error(
      `Branch ${base} already exists, and ${suffixed} is taken too. Choose a different short title.`,
    );
  }
  return suffixed;
}
