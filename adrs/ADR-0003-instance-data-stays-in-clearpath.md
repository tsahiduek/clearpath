# ADR-0003: Instance data stays in the ClearPath repo

## Status

Accepted

## Context

Putting ClearPath instance data inside each target app repository is a one-way door. A platform team that later wanted the data in one place would have to harvest every team's copy. Keeping it in ClearPath leaves a way out: one app can detach later by copying its instance folder into a repository that team owns.

## Decision

ClearPath instance data lives in the ClearPath repository under `instances/<project>/`. It does not live inside the target app repository.

No ClearPath config lives in the target repo. The demo target remains `https://github.com/tsahiduek/medusa`. The demo instance folder is `instances/medusa/`.

## Consequences

- One app can later detach by copying `instances/<project>/` into a repository that team owns.
- GitHub cannot grant write access on a single folder. CODEOWNERS can require the app owners to review `instances/<project>/`. Real isolation is that later exception, not a per-folder permission.
- The target repository holds no ClearPath configuration. `instances/medusa/` is the demo instance inside this repo. `https://github.com/tsahiduek/medusa` is only the external app that folder points at.
