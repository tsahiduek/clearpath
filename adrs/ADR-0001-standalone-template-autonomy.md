# ADR-0001: Standalone template; no platform-wide managed configuration

## Status

Accepted

## Context

Teams need autonomy. Different monorepos need different instance shapes. A centrally managed platform configuration would couple every project to one operations model and stop a team from fitting ClearPath to its own repository.

## Decision

1. ClearPath is a standalone template repository (`https://github.com/tsahiduek/clearpath`).
2. Each instance is a folder under `/instances/<project>/` that the team owns.
3. There is no platform-wide managed configuration that every instance must inherit beyond the template defaults copied once at init.
4. An instance stores two repository URLs. `instance.repo_url` is the git repository that holds the instance. `target.repo_url` is the app repository. Agents resolve those as two roots. The app checkout is never nested inside the instance repository.

## Consequences

- Teams control instance layout and overrides. Each instance can fit a different monorepo.
- The template lifecycle stays separate from product repositories.
- A platform group cannot force one structure on every project. ADR-0002 records that tradeoff.
- Operators initialize each instance deliberately. Nothing provisions instances from a central config service.

## Amendment proposed with ADR-0004

Point 2 is the default home, `instances/<project>/` in this repository. ADR-0004, if accepted, lets an instance keep that same folder in a dedicated git repository or in a directory of the target app repository. Point 4 still holds for the template checkout: the target app is not cloned into ClearPath. When the home is the target app, the record is a directory in that app, and the two trees still are not nested.
