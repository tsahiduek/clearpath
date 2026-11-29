# Instance config

A person runs instance init **once** per target repository. Task folders are not created by that person and not by a poller. A hosted run creates a task when a GitHub issue event arrives. See `hosted-agents.md`.

## Demo URLs

The demo instance is optional. Do not commit `instances/medusa/` with credentials in it. The URLs, when you choose to init that demo, are:

| Role | URL |
|------|-----|
| Writable (`target.fork_url`) | https://github.com/tsahiduek/medusa |
| Upstream (`target.upstream_url`) | https://github.com/medusajs/medusa |

Init does not special-case those repositories. It parses the writable URL and asks GitHub for that repository's default branch. Any `https://github.com/<owner>/<repo>` works the same way. Fork or not is irrelevant. The upstream URL is stored and is not queried.

```bash
npm run init:instance -- \
  --name medusa \
  --fork-url https://github.com/tsahiduek/medusa \
  --upstream-url https://github.com/medusajs/medusa \
  --display-name "Medusa Commerce"
```

`--local-path` is optional. It records a checkout path for local runs. It is not a credential and hosted runs do not need it. Init does not clone either URL.

## What gets written

`config.yaml` matches this shape (`tests/fixtures/sample-instance-config.yaml` is the same key tree):

```yaml
schema_version: 1
project:
  name: medusa
  display_name: Medusa Commerce
target:
  fork_url: https://github.com/tsahiduek/medusa
  upstream_url: https://github.com/medusajs/medusa
  default_branch: main   # whatever GitHub reports for fork_url
  local_path: null
github:
  issues_enabled: true
  projects_enabled: true
  draft_pr_for_design: true
  approval_timeout_hours: 72
paths:
  instance_root: instances/medusa
  tasks_root: instances/medusa/tasks
memory:
  project_file: memory/project.md
  decisions_file: memory/decisions.md
agents:
  triage: agents/triage
  design: agents/design
  implement: agents/implement
  review: agents/review
```

`default_branch` is the GitHub default branch of `target.fork_url` (`main`, `develop`, or any other name). The field name `fork_url` is the writable repository. Pass a repository there even when GitHub does not consider it a fork.

`github.approval_timeout_hours` is recorded so later stages can block with context. Phase 0 does not run the timer. The blocked path is specified in `hosted-agents.md`.

Agent paths in config are the platform locations. Resolution at runtime is:

1. `instances/<project>/agents/<stage>/prompt.md` if that file exists
2. otherwise `agents/<stage>/prompt.md`

## Validation

Init rejects the command when:

- `project.name` does not match `^[a-z0-9]+(?:-[a-z0-9]+)*$` (the folder name is this value)
- either URL is missing, not HTTPS, not a `github.com/<owner>/<repo>` URL, or contains embedded credentials
- `instances/<project>/` already exists (init will not overwrite it)
- GitHub does not return a default branch for the writable repository

`paths.instance_root` is always `instances/<project.name>`.

No personal access token, GitHub App secret, or `.env` file is written. If `GITHUB_TOKEN` or `GH_TOKEN` is already in the environment, init sends it only on the default-branch request so a private repository can answer. The value stays in the environment.

## Task init

Requires an existing instance.

```bash
npm run init:task -- \
  --project medusa \
  --issue-number 123 \
  --issue-url https://github.com/tsahiduek/medusa/issues/123 \
  --short-title add-cart-validation
```

`--short-title` is kebab-case, at most 40 characters. The caller derives it from the issue title.

Behavior:

1. Scan `instances/<project>/tasks/*/status.yaml` for `issue_number`.
2. If found, print the existing folder and exit 0. The folder is not modified.
3. Otherwise copy `/templates/task`, or `instances/<project>/templates/task/` when that directory exists, to `tasks/<uuid>-<short-title>/`.
4. Write `status.yaml` with `stage: triage`, `approval: pending`, and `branch: null`.

Branch names, when Design creates them later:

```text
clearpath/<project>/<short-title>
```

Append `-<first 8 characters of the uuid>` only when that branch already exists.

## Manual recovery

These commands are for debugging. The supported paths are still: a person runs instance init once; an issue-event run calls task init.

- Missing instance: run `init:instance`. Do not hand-build `config.yaml` unless you are repairing a broken folder, and do not put credentials in it.
- Duplicate issue event: run `init:task` again with the same issue number. It exits 0 and leaves the folder.
- Wrong short title on a task that already exists: edit is a human decision. Task init will not create a second folder for the same issue number.
- Template drift: `/templates` updates do not rewrite an instance. Diff `templates/instance` against `instances/<project>` and copy only the files the team wants. Existing task folders stay as they were created.

## Root override

Tests set `CLEARPATH_ROOT` to a temporary directory. Unset, the scripts use the repository that contains `scripts/`. `CLEARPATH_GITHUB_API_BASE` overrides the GitHub API origin for tests. Neither variable is configuration for an instance.
