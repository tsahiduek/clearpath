# Architecture decision records

Platform decisions live in this directory. Number a record when the decision is made (`ADR-NNNN-kebab-title.md`), using `template.md`. Do not reserve numbers for later phases.

Instance-local notes go in `instances/<project>/memory/decisions.md`. Those notes are not ADRs and do not change a platform decision.

| Record | Status |
|--------|--------|
| [ADR-0001](ADR-0001-standalone-template-autonomy.md) | Accepted |
| [ADR-0002](ADR-0002-overridable-instance-task-templates.md) | Accepted |
| [ADR-0003](ADR-0003-instance-data-stays-in-clearpath.md) | Accepted. Location rule superseded by ADR-0004 |
| [ADR-0004](ADR-0004-task-folder-is-the-record.md) | Accepted |
| [ADR-0005](ADR-0005-triage-eligibility.md) | Accepted |
| [ADR-0006](ADR-0006-orphan-pull-request-links.md) | Accepted |
| [ADR-0007](ADR-0007-parallel-triage-claims.md) | Accepted |
| [ADR-0008](ADR-0008-duplicate-issues.md) | Accepted |
| [ADR-0009](ADR-0009-automation-terraform.md) | Accepted |
| [ADR-0010](ADR-0010-triage-tools.md) | Accepted |
| [ADR-0011](ADR-0011-design-spec-schema.md) | Proposed with the Phase 2 plan |
| [ADR-0012](ADR-0012-draft-pull-request-review-surface.md) | Proposed with the Phase 2 plan |
| [ADR-0013](ADR-0013-design-tools.md) | Proposed with the Phase 2 plan |

Credential type for push and pull request is a later ADR. Phase 2 does not choose it. The design client uses the same `GH_TOKEN` or `GITHUB_TOKEN` as triage until that record exists.
