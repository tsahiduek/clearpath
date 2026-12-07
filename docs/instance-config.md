# Instance config

A person runs instance init **once** per target repository. Task folders are not created by that person and not by a poller. A hosted run creates a task when a GitHub issue event arrives. See `hosted-agents.md`.

## Target URL

An instance has two repository URLs. `instance.repo_url` is the git repository that holds this instance (config, tasks, prompts). `target.repo_url` is the app repository the agent reads and later changes. Do not commit credentials in the instance folder.

Init asks GitHub for the default branch of `target.repo_url`. Any `https://github.com/<owner>/<repo>` works the same way.

```bash
npm run init:instance -- \
  --name <project> \
  --instance-repo-url <instance-repo-url> \
  --target-repo-url <app-repo-url> \
  --display-name "<display name>"
```

`--local-path` is optional. It records a checkout path for local runs. It is not a credential and hosted runs do not need it. Init does not clone either URL.

## What gets written

`config.yaml` matches this shape (`tests/fixtures/sample-instance-config.yaml` is the same key tree):

```yaml
schema_version: 1
project:
  name: <project>
  display_name: <display name>
instance:
  repo_url: <instance-repo-url>
target:
  repo_url: <app-repo-url>
  default_branch: main   # whatever GitHub reports for the app repository
  local_path: null
github:
  issues_enabled: true
  projects_enabled: true
  project_url: null
  draft_pr_for_design: true
  approval_timeout_hours: 72
  needs_info_close_days: 5
record:
  kind: git
  home: central
paths:
  instance_root: instances/<project>
  tasks_root: instances/<project>/tasks
memory:
  project_file: memory/project.md
  decisions_file: memory/decisions.md
agents:
  triage: agents/triage
  design: agents/design
  implement: agents/implement
  review: agents/review
```

`default_branch` is the GitHub default branch of `target.repo_url` (`main`, `develop`, or any other name). That URL is the app repository. `instance.repo_url` is where the instance files live.

`github.approval_timeout_hours` is recorded so later stages can block with context. Phase 0 does not run the timer. The blocked path is specified in `hosted-agents.md`.

Agent paths in config are the platform locations. Resolution at runtime is:

1. `instances/<project>/agents/<stage>/prompt.md` if that file exists
2. otherwise `agents/<stage>/prompt.md`

## Validation

Init rejects the command when:

- `project.name` does not match `^[a-z0-9]+(?:-[a-z0-9]+)*$` (the folder name is this value)
- either repository URL is missing, not HTTPS, not a `github.com/<owner>/<repo>` URL, or contains embedded credentials
- `instances/<project>/` already exists (init will not overwrite it)
- GitHub does not return a default branch for the writable repository

`paths.instance_root` is always `instances/<project.name>`.

No personal access token, GitHub App secret, or `.env` file is written. If `GITHUB_TOKEN` or `GH_TOKEN` is already in the environment, init sends it only on the default-branch request so a private repository can answer. The value stays in the environment.

## Task init

Requires an existing instance.

```bash
npm run init:task -- \
  --project <project> \
  --issue-number 123 \
  --issue-url <target-repo-url>/issues/123 \
  --short-title add-cart-validation
```

`--short-title` is kebab-case, at most 40 characters. The caller derives it from the issue title.

Behavior:

1. Scan `instances/<project>/tasks/*/status.yaml` for `issue_number`.
2. If found, print the existing folder and exit 0. The folder is not modified.
3. Otherwise copy `triage.md` from `/templates/task` to `tasks/<short-title>-<uuid>/` and write `status.yaml`. `design.md`, `implement.md`, and `review.md` are added by those stages. When `instances/<project>/templates/task/` exists, copy that directory instead, including every file in it.
4. Write `status.yaml` with `stage: triage`, `approval: pending`, `route: null`, `claim_id: null`, and `branch: null`.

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
