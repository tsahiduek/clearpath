# ADR-0003: Instance data stays in the ClearPath repo

## Status

Accepted. [ADR-0004](ADR-0004-task-folder-is-the-record.md) supersedes the location rule below. The default home stays this repository. An instance may later keep the same folder in a dedicated repository or in the app repository.

## Context

Putting ClearPath instance data inside each target app repository is a one-way door. A platform team that later wanted the data in one place would have to harvest every team's copy. Keeping it in ClearPath leaves a way out: one app can detach later by copying its instance folder into a repository that team owns.

## Decision

ClearPath instance data lives in the ClearPath repository under `instances/<project>/`. It does not live inside the target app repository.

No ClearPath config lives in the target repo. The target app repo is `<target-repo-url>`. The instance folder is `instances/<project>/`.

## Consequences

- One app can later detach by copying `instances/<project>/` into a repository that team owns.
- GitHub cannot grant write access on a single folder. CODEOWNERS can require the app owners to review `instances/<project>/`. Real isolation is that later exception, not a per-folder permission.
- The target repository holds no ClearPath configuration. It stays an external app at `<target-repo-url>`.
