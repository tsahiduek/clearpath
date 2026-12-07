# ClearPath Phase 0 Plan — Platform Template, Instance Model & Initialization

**Status:** Approved. This pull request is the Phase 0 scaffold: https://github.com/tsahiduek/clearpath/pull/1  
**Date:** 29 Nov 2026 (Europe/London)  
**Scope:** Phase 0 only (local 0a + hosted notes 0b). Phases 1–5 are out of scope for implementation in this step.

---

## 0. Locked decisions

| Topic | Decision |
|-------|----------|
| Platform repo | New **public** repo `https://github.com/tsahiduek/clearpath`, **MIT**. Local checkout `~/dev/clearpath`. **Not** inside the target app repo. |
| Instance | The instance is the ClearPath folder `instances/<project>/`. It holds that project's config, memory, rules, and tasks. Its config stores `instance.repo_url` (the git repository that holds the instance) and `target.repo_url` (the app repository ClearPath changes). No ClearPath data lives in the app repo. **No tokens.** |
| Naming | Drop the word **slug**. Instance folder = **project name**. Task folder = `<short-title>-<uuid>`. Branch = `clearpath/<project>/<short-title>` on the writable target. |
| Stage prompts | **No `/prompts`**. Stage instructions live at `agents/<stage>/prompt.md`. An instance may override that file. |
| Approval timeout | **Actionable, not silent.** On expiry: post **one** comment naming the blocked decision, who must answer, and the two choices; set task status `blocked`; **stop**. Do **not** discard folder, branch, or draft PR. A human reply clears `blocked` and **restarts the stage**. No silent retry. |
| Instance init | A **person** runs it **once** per target repo. |
| Task init | **Not** a person and **not** a poller. Phase 0b: **one hosted agent run per GitHub issue event**, handling only that issue. Task create is **idempotent** on the GitHub **issue number** recorded in `status.yaml`. A duplicate event finds the record and exits. |
| ADR-0001 | Standalone template so teams have autonomy and each instance can fit a different monorepo. **No** platform-wide managed configuration. |
| ADR-0002 | Per-instance and per-task templates in the repo, **overridable** so teams own layout. Tradeoff: a platform group cannot force one structure on every project. |
| ADR-0003 | Instance data lives in the ClearPath repo under `instances/<project>/`, not inside the target app repo. Putting it in each app repo is a one-way door (a platform team would later have to harvest every team’s copy). Keeping it here lets one app later detach by copying its instance folder into a repo that team owns. GitHub cannot grant write on one folder, so CODEOWNERS can require the app owners to review `instances/<project>/`, while real isolation is that later exception. No ClearPath config lives in the target repo. The target app repo is `<target-repo-url>`. The instance folder is `instances/<project>/`. |
| Tooling | **Node ESM + npm + Vitest** (locked). |
| Auth | Phase 0 writes **URLs only**. Later push/PR **only** to the writable target `<target-repo-url>`. Credentials in **GitHub Actions** or **Cursor secrets**. Token type deferred to a **later ADR** — not fully specified here. |

---

## 1. Intent

ClearPath is a **delivery system template** (not a CI pipeline). It turns a GitHub issue into a merge-ready PR by pulling humans in only when a decision matters.

- Agents produce detailed deliverables, request human approval with full context, and continue only after explicit approval (or after a human reply clears a blocked timeout).
- The **platform template** lives in **`tsahiduek/clearpath`** (greenfield, public, MIT).
- An **instance** is a folder under `/instances/<project>/` inside the ClearPath repo. That folder holds all instance-specific data and points at an external target app repo, `<target-repo-url>`.
- The target repo is the app ClearPath works on. It is not itself an instance, it is never nested inside ClearPath, and it does not store ClearPath configuration.
- Every task gets a **UUID**, folder `/instances/<project>/tasks/<short-title>-<uuid>/`, and its own **branch** on the writable repository.
- Stages: **Triage → Design → Implement → Review/Release**, each with a human approval loop.
- **Design** creates the branch and a **draft PR** that captures the design.
- Significant decisions are recorded as **ADRs** under `/adrs`.

---

## 2. Repository root structure

```text
~/dev/clearpath/                    # local checkout of tsahiduek/clearpath
├── README.md
├── LICENSE                         # MIT
├── package.json                    # scripts + vitest (Node ESM)
├── .gitignore
├── .editorconfig
├── .github/
│   └── workflows/
│       └── test.yml
├── adrs/
│   ├── README.md
│   ├── template.md
│   ├── ADR-0001-standalone-template-autonomy.md
│   ├── ADR-0002-overridable-instance-task-templates.md
│   └── ADR-0003-instance-data-stays-in-clearpath.md
├── agents/
│   ├── README.md
│   ├── triage/
│   │   └── prompt.md               # stage instructions (Phase 1+)
│   ├── design/
│   │   └── prompt.md
│   ├── implement/
│   │   └── prompt.md
│   └── review/
│       └── prompt.md
├── scripts/
│   ├── init-instance.mjs           # person runs once per target
│   ├── init-task.mjs               # called by hosted agent on issue event
│   └── lib/
│       ├── paths.mjs
│       ├── uuid.mjs
│       └── schema.mjs
├── instances/
│   ├── README.md
│   └── .gitkeep                    # real instances created by people under instances/<project>/
├── docs/
│   ├── architecture.md
│   ├── instance-config.md
│   ├── hosted-agents.md            # Phase 0b
│   ├── phase-map.md
│   └── phase-0-plan.md             # this plan, kept with the code
├── tests/
│   ├── setup.js
│   ├── init-instance.test.js
│   ├── init-task.test.js
│   └── fixtures/
│       └── sample-instance-config.yaml
└── templates/
    ├── instance/                   # copied by init-instance; overridable thereafter
    │   ├── config.yaml
    │   ├── memory/
    │   │   └── README.md
    │   ├── rules/
    │   │   └── README.md
    │   ├── agents/                 # optional per-stage prompt overrides
    │   │   └── .gitkeep
    │   └── tasks/
    │       └── .gitkeep
    └── task/                       # copied by init-task; overridable thereafter
        ├── status.yaml
        ├── triage.md
        ├── design.md
        ├── implement.md
        ├── review.md
        ├── approvals/
        │   └── .gitkeep
        └── artifacts/
            └── .gitkeep
```

### Why these roots

| Root | Role |
|------|------|
| `/adrs` | Platform ADRs (autonomy, templates, later auth) |
| `/agents` | Default stage instructions at `agents/<stage>/prompt.md` |
| `/scripts` | Node ESM CLIs: person-run instance init; agent-run task init |
| `/instances` | Only place for target-specific data |
| `/docs` | Architecture, config, hosted usage |
| `/tests` | Phase-first tests |
| `/templates` | Default instance/task trees (teams may override after copy) |
| `/.github/workflows` | CI for the template itself |

**There is no `/prompts` directory.** Stage instructions live under `/agents`. Shared rules belong in agent `prompt.md` files or docs, not a separate prompts tree.

**Explicit non-goals for Phase 0:** no agent runtime beyond init scripts, no GitHub App, no target checkout inside ClearPath, no tokens in the repo.

---

## 3. Instance model

### 3.1 Layout after person runs `init-instance`

```text
instances/<project>/                # project name = folder name
├── config.yaml                     # instance repo URL and app repo URL (see §5)
├── memory/
│   ├── README.md
│   ├── project.md
│   └── decisions.md                # instance-local notes (not ADRs)
├── rules/
│   └── overrides.md
├── agents/                         # optional overrides of platform agents/<stage>/prompt.md
│   └── <stage>/
│       └── prompt.md               # if present, wins over platform default
└── tasks/
    └── <short-title>-<uuid>/
```

The project name is the folder name: `instances/<project>/`.

### 3.2 Task folder layout

Path: `/instances/<project>/tasks/<short-title>-<uuid>/`

| Path | Purpose |
|------|---------|
| `status.yaml` | Stage, approval/blocked state, issue number, branch, PR URL, timestamps |
| `triage.md` | Phase 1 deliverable |
| `design.md` | Phase 2 deliverable |
| `implement.md` | Phase 3 notes / change summary |
| `review.md` | Phase 4 verification summary |
| `approvals/` | Snapshots of approval requests & human responses |
| `artifacts/` | Extra outputs |

**`<short-title>`:** kebab-case from the issue title (max ~40 chars). It leads the **folder name** and is the last segment of the **branch name**. UUID remains the durable identity and the folder suffix.

**`status.yaml` fields:**

```yaml
uuid: "550e8400-e29b-41d4-a716-446655440000"
project: "<project>"
short_title: "add-cart-validation"
folder: "550e8400-e29b-41d4-a716-446655440000-add-cart-validation"
stage: "triage"                 # triage | design | implement | review | done | blocked
approval: "pending"             # pending | approved | changes_requested
# When stage is blocked (timeout), approval stays as last known; stage=blocked is the gate
issue_number: 123               # idempotency key for task create
issue_url: "<target-repo-url>/issues/123"
branch: null                    # set in Design: clearpath/<project>/<short-title>
draft_pr_url: null
blocked:
  reason: null                  # filled on timeout
  decision: null
  who_must_answer: null
  choices: null                 # [choice_a, choice_b]
created_at: "2026-11-29T21:00:00Z"
updated_at: "2026-11-29T21:00:00Z"
```

**Idempotency:** task create looks up existing tasks under `instances/<project>/tasks/` by `issue_number` in `status.yaml`. If found, exit successfully without creating another folder.

---

## 4. Branch naming convention

**Pattern (on the writable repository only):**

```text
clearpath/<project>/<short-title>
```

**Example:** `clearpath/<project>/<short-title>`

| Segment | Rule |
|---------|------|
| `clearpath` | Fixed prefix |
| `<project>` | Instance folder / project name |
| `<short-title>` | Same kebab-case segment as in the task folder |

**Rules:**

- Branch is created on the writable target `<target-repo-url>` during **Design**, not Triage.
- Agents change the app repository at `target.repo_url`.
- One branch per task; draft PR opened on that branch; design lives in PR body / `design.md`.

---

## 5. Instance config schema (`config.yaml`)

```yaml
# instances/<project>/config.yaml
schema_version: 1

project:
  name: "<project>"                       # folder name; immutable after create
  display_name: "<display name>"

instance:
  repo_url: "<instance-repo-url>"         # git repository that holds this instance

target:
  # App repository — the agent reads it and later opens pull requests here
  repo_url: "<app-repo-url>"
  default_branch: "main"                  # written by init from the app repo’s GitHub default (any name)
  # Optional local checkout for local runs; never required for hosted; never a secret
  local_path: null

github:
  issues_enabled: true
  projects_enabled: true
  draft_pr_for_design: true
  approval_timeout_hours: 72              # on expiry → blocked path (§11), not silent retry

paths:
  instance_root: "instances/<project>"
  tasks_root: "instances/<project>/tasks"

memory:
  project_file: "memory/project.md"
  decisions_file: "memory/decisions.md"

agents:
  # Defaults under platform agents/<stage>/prompt.md;
  # instance may override via instances/<project>/agents/<stage>/prompt.md
  triage: "agents/triage"
  design: "agents/design"
  implement: "agents/implement"
  review: "agents/review"
```

**Phase 0 auth rule:** config stores **URLs only**. No PATs, no app secrets, no `.env` committed. Later phases use GitHub Actions or Cursor secrets for push/PR to the writable target `<target-repo-url>` only; exact credential type is a **later ADR**.

**Validation (Phase 0):**

- `project.name` matches `^[a-z0-9]+(?:-[a-z0-9]+)*$` and equals the folder name
- `instance.repo_url` and `target.repo_url` are non-empty HTTPS git URLs
- `paths.instance_root` equals `instances/<project.name>`
- Reject if instance folder already exists

---

## 6. Initialization

### 6.1 Instance init — person, once per target

A human runs this **once** when onboarding a target repo.

```bash
node scripts/init-instance.mjs \
  --name <project> \
  --instance-repo-url <instance-repo-url> \
  --target-repo-url <app-repo-url> \
  --display-name "<display name>" \
  [--local-path /path/to/checkout]
```

**Behavior:**

1. Validate args against schema.
2. Read the target repo URL from the args/config and ask GitHub for that repository’s **default branch** (`main`, `develop`, or any other name). Do **not** hardcode a branch name, and do **not** special-case any repository.
3. Copy `templates/instance/` → `instances/<project>/`.
4. Write `config.yaml` with both URLs and the discovered `default_branch` (no secrets).
5. Ensure `memory/`, `rules/`, `agents/`, `tasks/` exist.
6. Print next steps for hosted agent wiring.

### 6.2 Task init — hosted agent on issue event (not a person, not a poller)

**Phase 0b model:** one **hosted Cloud Agent run per GitHub issue event**. That run handles **only that issue**.

Within the run (logic owned by later phases; Phase 0 scripts support it):

```bash
node scripts/init-task.mjs \
  --project <project> \
  --issue-number 123 \
  --issue-url <target-repo-url>/issues/123 \
  --short-title add-cart-validation
```

**Behavior:**

1. Require existing instance `instances/<project>/`.
2. Scan `tasks/*/status.yaml` for matching `issue_number`.
3. If found → **exit 0** (idempotent; duplicate event).
4. Else generate UUID, create `tasks/<short-title>-<uuid>/`, and copy `triage.md` from `templates/task/` (or copy the instance override of that template when present).
5. Write `status.yaml` with `issue_number`, `short_title`, `stage: triage`, `approval: pending`.
6. Branch fields remain `null` until Design.

There is **no** background poller and **no** expectation that a person creates task folders.

### 6.3 Manual recovery

Documented in `docs/instance-config.md` for debugging only. Supported paths: person → instance init; issue-event agent → task init.

---

## 7. Language & tooling (locked)

| Concern | Choice |
|---------|--------|
| Scripts | Node.js ESM (`.mjs`) |
| Config | YAML |
| Tests | Vitest |
| Package manager | npm (lockfile committed) |

**Minimum `package.json` scripts:**

```json
{
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest",
    "init:instance": "node scripts/init-instance.mjs",
    "init:task": "node scripts/init-task.mjs"
  }
}
```

---

## 8. Tests (Phase 0 — start with tests)

**Runner:** Vitest · **Location:** `/tests` · Sandbox a temp ClearPath root; never write into real `instances/` during tests.

### 8.1 `init-instance.test.js`

1. Creates `instances/<project>/` with `config.yaml`, `memory/`, `rules/`, `agents/`, `tasks/`.
2. `config.yaml` contains `instance.repo_url`, `target.repo_url`, `project.name`, `default_branch`.
3. Rejects invalid project name / missing URLs.
4. Fails if instance already exists.
5. Does **not** clone either repository; writes no tokens.

### 8.2 `init-task.test.js`

1. Creates `instances/<project>/tasks/<short-title>-<uuid>/` with required files.
2. `status.yaml` has `stage: triage`, `approval: pending`, matching `uuid`, `project`, `issue_number`, `short_title`.
3. Second call with the same `issue_number` is idempotent (no second folder; exit 0).
4. Fails if instance missing.
5. Branch fields remain `null` until Design.

### 8.3 CI

`.github/workflows/test.yml` runs `npm test` on push/PR to `tsahiduek/clearpath`.

---

## 9. ADR approach

### 9.1 Template — `/adrs/template.md`

```markdown
# ADR: Title

## Status

Proposed | Accepted | Superseded

## Context

What problem or constraint are we facing?

## Decision

What did we choose?

## Consequences

Positive, negative, and follow-on effects.
```

**Conventions:** number on creation (`ADR-NNNN-kebab-title.md`); platform ADRs in `/adrs`; instance notes in `instances/<project>/memory/decisions.md`.

### 9.2 ADR-0001 — Standalone template for team autonomy

**Title:** Standalone ClearPath template; no platform-wide managed configuration  

**Status (on scaffold):** Accepted  

**Context:** Teams need autonomy. Different monorepos need different instance shapes. A centrally managed platform config would couple every project to one ops model.

**Decision:**

1. ClearPath is a **standalone template repo** (`tsahiduek/clearpath`).
2. Each instance is a folder under `/instances/<project>/` that teams own.
3. There is **no** platform-wide managed configuration that every instance must inherit beyond the template defaults they copy once.
4. Config stores `instance.repo_url` and `target.repo_url`. Agents resolve the instance repository (records) and the app repository (code) as two roots.

**Consequences:**

- (+) Teams control instance layout and overrides; each instance can fit a different monorepo.
- (+) Clear separation of template lifecycle vs product repos.
- (−) No central force-function for consistency across projects (see ADR-0002).
- (−) Operators must init each instance deliberately.

### 9.3 ADR-0002 — Overridable instance and task templates

**Title:** Per-instance and per-task templates, overridable by teams  

**Status (on scaffold):** Accepted  

**Context:** Default trees speed onboarding, but Adobe-scale monorepos differ. Forcing one structure from the platform group fails real projects.

**Decision:**

1. Ship default trees under `/templates/instance` and `/templates/task`.
2. `init-instance` / `init-task` copy those defaults into the instance.
3. Teams may **override** layout and `agents/<stage>/prompt.md` under their instance folder after copy.
4. Platform updates to templates do **not** automatically rewrite existing instances.

**Consequences:**

- (+) Teams own layout and stage prompts for their monorepo.
- (−) A platform group **cannot** force one structure on every project.
- (Follow-on) Document how to pull optional template upgrades manually.

### 9.4 ADR-0003 — Instance data stays in the ClearPath repo

**Title:** Instance data lives in the ClearPath repo, not in the target app repo

**Status (on scaffold):** Accepted

**Context:** Putting instance data in each app repo is a one-way door. A platform team would later have to harvest every team's copy. Keeping it in ClearPath lets one app later detach by copying its instance folder into a repo that team owns.

**Decision:**

1. ClearPath instance data lives under `/instances/<project>/` in the ClearPath repo. It does not live inside the target app repo.
2. No ClearPath config lives in the target repo.
3. The target app repo is `<target-repo-url>`. The instance folder is `instances/<project>/`. No ClearPath config lives in the target repo.

**Consequences:**

- (+) One app can later detach by copying its instance folder into a repository that team owns.
- (−) GitHub cannot grant write on one folder. CODEOWNERS can require the app owners to review `instances/<project>/`. Real isolation is that later exception, not a per-folder permission.

### 9.5 Later ADR (not Phase 0)

**Auth / credentials for push and PR** to the writable target `<target-repo-url>` only — store secrets in GitHub Actions or Cursor secrets; choose token/app type later. Phase 0 does not specify the token type.

---

## 10. Phase 0b — Hosted agents and issue events

1. **Primary workspace** = ClearPath (`tsahiduek/clearpath`), local or hosted.
2. Instance is identified by **project name** / folder (`instances/<project>/`). It points at `<target-repo-url>`.
3. **Trigger model:** one hosted agent run **per GitHub issue event** for the target repository. That run handles **only that issue**.
4. On start, the run calls task init (idempotent on `issue_number`). Duplicate events find the existing task and exit.
5. Agent reads `instances/<project>/config.yaml` for `instance.repo_url` and `target.repo_url`. Clone/attach the app repository as a second checkout (never nested under `instances/`).
6. Artifacts write to `instances/<project>/tasks/<short-title>-<uuid>/`.
7. Stage instructions: `instances/<project>/agents/<stage>/prompt.md` if present, else `agents/<stage>/prompt.md`.
8. Document in `docs/hosted-agents.md`. Phase 0b for scaffolding is **docs + init-task idempotency**; full GitHub event wiring can land when agents exist, but the plan locks the model now.

---

## 11. Human approval loop and timeout (locked)

1. Agent writes a complete stage deliverable into the task folder.
2. Agent requests approval via GitHub (issue comment and/or draft PR review).
3. **On timeout (no approval within `approval_timeout_hours`):**
   - Post **exactly one** comment that names: the **blocked decision**, **who must answer**, and **two choices**.
   - Set `stage: blocked` and fill `blocked.*` in `status.yaml`.
   - **Stop.** Do **not** discard the task folder, branch, or draft PR.
   - **No silent retry.**
4. **On human reply** while blocked: clear `blocked`, set stage back to the stage that was waiting, and **restart that stage** with the new context.
5. Explicit approval required before advancing to the next stage.

Phase 0 creates the **fields and docs** for this behavior; agents enforce it from Phase 1 onward.

---

## 12. Phase 0 implementation checklist (after final approval)

1. Create public repo `tsahiduek/clearpath` (MIT); use local path `~/dev/clearpath`.
2. Scaffold directory tree (§2) — **no `/prompts`**.
3. Add ADR template + ADR-0001 + ADR-0002 + ADR-0003 full text (§9).
4. Add `templates/instance` + `templates/task` (overridable model per ADR-0002).
5. Implement `init-instance.mjs` (person, once) and `init-task.mjs` (idempotent on `issue_number`).
6. Vitest tests (§8); make them pass.
7. Docs: architecture, instance-config (both URLs, no tokens), hosted-agents (issue-event model + timeout).
8. GitHub Actions `test.yml` on the ClearPath repo.
9. Optionally run person `init-instance` for one app with its instance repo URL and app repo URL (still no clone required for Phase 0 tests). Do not commit a filled instance folder.

**Expected end state:** template structure exists; person can init an instance; issue-event-oriented task init is idempotent; tests pass; ADR-0001, ADR-0002, and ADR-0003 committed.

---

## 13. Out of scope (this approval)

- Full Triage/Design/Implement/Review agent behavior beyond `prompt.md` placeholders
- Cloning or vendoring the target app into ClearPath
- Specifying GitHub token / App credential type (later ADR)
- A third repository URL. The only two are `instance.repo_url` and `target.repo_url`.
- GitHub App / webhook implementation details beyond the one-run-per-issue-event model
- Personal Grok Bot overlay (Phase 5)
- Merging without human final approval

---

## Open decisions

Most items from the prior plan are **locked** in §0. Remaining non-blocking confirmations (scaffold can proceed with defaults):

1. **Target repo default branch** — Resolved at init for **any** repository: the script reads `target.repo_url` from instance config and asks GitHub for that repository’s default branch. No hardcoded branch. No repository is special-cased.
2. **Short-title collision** — If two issues produce the same `<short-title>`, UUID in the folder name already disambiguates; branch `clearpath/<project>/<short-title>` could collide — prefer appending a short UUID suffix on conflict? Default proposal: **append `-<first8 of uuid>` only when the branch already exists**.

---

## Approval

Approved. Scaffolding is this pull request: https://github.com/tsahiduek/clearpath/pull/1. It follows §12 only. Phase 1 agents wait for a separate plan.
