# ADR-0004: The task record is a git folder, and the instance chooses which repo holds it

## Status

Accepted. This supersedes the location rule in ADR-0003.

## Context

ClearPath works a GitHub issue on the target app. The work produces a triage note, later a design note, the branch name, the pull request URL, and the route the agent chose. Those facts need a record that a later run can read.

Two choices are easy to mix together:

1. What the record is made of.
2. Which repository stores it.

ADR-0003 answered both at once: the files live in this ClearPath repository, under `instances/<project>/`, and they do not live in the target app. ADR-0001 point 2 names that same path as the instance. The reason was autonomy and an exit: a team can copy its folder out later, and a platform group does not run a config service.

That exit is one home. A team may instead want the record in a repository of its own, or next to the app it changes (the Medusa example: the record lives in the Medusa repo). ADR-0003 forbids the second of those.

## Alternatives for what the record is made of

| Record | What a run reads and writes | What you gain | What you give up |
|--------|-----------------------------|---------------|------------------|
| A folder of files in git | `status.yaml`, `triage.md`, and the later notes | Diffs, review, and tests that read files. No extra product to run. The same files move with the instance. | History grows with every issue. Two commits can conflict. A crash can leave the folder uncommitted. Issue text copied into a note stays in git history. Lookup is a scan of files. |
| A tracker item (Jira, Monday, Linear, or a similar system) | Fields and comments on a ticket | People already live in that tracker. Queries, assignees, and boards exist. The app repo stays free of agent notes. | Every run depends on that product's API, its uptime, and its auth. Tests need a stand-in. The note is no longer a file you can diff in the same pull request as the code that writes it. A second tracker beside GitHub issues splits the work item in two. |
| GitHub issue comments and labels only | The issue itself | One place to look. No second store. | Labels are a small vocabulary. A long note has no stable file, no schema check, and no history except the comment thread. Design and implementation notes get buried. |

Phase 1 keeps the git folder. A tracker adapter is real work and a second source of truth, and this phase does not need it. The config names the kind so a later instance can switch without inventing a new layout:

```yaml
record:
  kind: git    # Phase 1 accepts git only. jira and monday are reserved names. Any other value is an error.
  home: central
```

`kind: jira` or `kind: monday` is a valid setting to write down and an error to run. The files above stay the shape of the record. A later adapter would map those same fields onto a ticket. Phase 1 does not build that adapter.

## Alternatives for where the git folder lives

The folder is the same in every home. `init-task` still creates it once per issue number. A second call finds it and does not create another.

| Home | Where the folder is | When a team would pick it |
|------|---------------------|---------------------------|
| `central` (default) | `instances/<project>/` in the ClearPath repository | Several apps share one ClearPath checkout. This is the Phase 0 layout, and the only home Phase 1 writes. |
| `dedicated` | A git repository that holds this instance and no app code | The team wants its own history and its own permissions, separate from both the template and the app. |
| `target` | A directory in the app repository. For Medusa, that is a directory in `https://github.com/tsahiduek/medusa`, for example `clearpath/`. | The people who review the app should review the notes in the same repository. |

`home: dedicated` means `instance.repo_url` is that dedicated repository. `home: target` means `instance.repo_url` and `target.repo_url` are the same repository, and the instance files live in a directory inside it. Phase 1 accepts `home: central` only. The other two values are an error with a message that names the home. They are part of the decision so the path is not hardcoded as the only legal place.

When `home` is `target`, the app checkout is still not cloned into the ClearPath template. ADR-0001's rule that the target checkout is never nested inside ClearPath stays. The record and the app code share a repository and stay in different directories.

ADR-0002's overrides are relative to the instance home. On the default home that is still `instances/<project>/`.

## Decision

1. The record of a task is a folder of files in git. Phase 1 does not write the record to Jira, Monday, or any other tracker.
2. One GitHub issue has one folder: `<instance-home>/tasks/<short-title>-<uuid>/`. `<short-title>` is the issue title in kebab-case, at most 40 characters, and it leads the name so a directory listing shows the task. `<uuid>` is the durable id and the suffix, so two issues with the same title stay distinct. Task create copies `triage.md` from the platform template and writes `status.yaml`. `design.md`, `implement.md`, and `review.md` are created by those stages, not as empty files at create time. An instance template override is copied whole.
3. The default instance home is `instances/<project>/` in the ClearPath repository.
4. An instance may later set `record.home` to `dedicated` or `target`. Phase 1 stores the field and runs only `central`.
5. Accepting this ADR supersedes ADR-0003's rule that instance data cannot live in the target app repository. The default remains the ClearPath repository. The target app is allowed when that instance sets `home: target`.

The files in the folder:

| File | What it records |
|------|-----------------|
| `status.yaml` | Issue number, route, stage, branch name, pull request URL, timestamps |
| `triage.md` | The triage note |
| `design.md` | The design note, written by a later phase |
| `implement.md` | The implementation note, written by a later phase |
| `review.md` | The review note, written by a later phase |
| `approvals/` | Copies of comments ClearPath posted or acted on |
| `artifacts/` | Scratch for one run. Not the record |

The branch and the pull requests stay on the writable repository. The folder stores their names and URLs.

## Consequences

In favor of git, for now:

- The note is a file a person can open, diff, and review.
- Tests create a folder in a temporary directory and read it back.
- There is no tracker account to provision.
- The same folder can move to a dedicated repo or into the app repo without changing its shape.

Against git:

- Every update wants a commit. History grows with every issue.
- Two runs that commit at the same time can conflict.
- A crashed run can leave the folder edited and uncommitted.
- Text copied from an issue stays in git history.
- Finding a task means scanning `status.yaml` files.
- The run needs permission to write whichever repo `record.home` names.

Against leaving the home flexible:

- A `target` home puts agent notes in the app's history. That is the one-way door ADR-0003 described: collecting those folders later means visiting every app repo.
- A `dedicated` home is a third repository to grant, clone, and back up.
- Phase 1 code that assumed `clearpathRoot()` was also the instance root has to read `paths.instance_root` from config once the other homes are implemented. Phase 1 keeps the default, so that split is not built yet.

Follow-on:

- Phase 1 writes `triage.md` and `status.yaml` under the central home.
- Design, later, writes `design.md` in the same folder and fills `branch` and `draft_pr_url` there. The spec pull request and the implementation pull request do not get folders of their own.
