# ADR-0002: Overridable instance and task templates

## Status

Accepted

## Context

Default trees make the first instance and the first task predictable. Real monorepos still differ. A platform group that forces one structure on every project will not survive contact with those repositories. Teams have to own layout, including the stage instructions for their agents.

## Decision

1. Ship default trees under `/templates/instance` and `/templates/task`.
2. `init-instance` and `init-task` copy those defaults into the instance.
3. Teams may override layout, and may override `agents/<stage>/prompt.md`, under their instance folder after copy. When `instances/<project>/templates/task/` exists, `init-task` copies that tree instead of `/templates/task`.
4. Platform updates to `/templates` do not rewrite existing instances or existing task folders.

## Consequences

- Teams own layout and stage prompts for their monorepo.
- A platform group cannot force one structure on every project.
- Adopting a later template change is manual. Compare `/templates` with the instance and copy the pieces the team wants. See `docs/instance-config.md`.
