# ADR-0001: Standalone template; no platform-wide managed configuration

## Status

Accepted

## Context

Teams need autonomy. Different monorepos need different instance shapes. A centrally managed platform configuration would couple every project to one operations model and stop a team from fitting ClearPath to its own repository.

## Decision

1. ClearPath is a standalone template repository (`https://github.com/tsahiduek/clearpath`).
2. Each instance is a folder under `/instances/<project>/` that the team owns.
3. There is no platform-wide managed configuration that every instance must inherit beyond the template defaults copied once at init.
4. Targets are external repositories. Instance config stores URLs for the writable repository and the upstream repository. Agents resolve ClearPath (artifacts) and the writable repository (code) as two roots. The target checkout is never nested inside ClearPath.

## Consequences

- Teams control instance layout and overrides. Each instance can fit a different monorepo.
- The template lifecycle stays separate from product repositories.
- A platform group cannot force one structure on every project. ADR-0002 records that tradeoff.
- Operators initialize each instance deliberately. Nothing provisions instances from a central config service.
