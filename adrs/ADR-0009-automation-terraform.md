# ADR-0009: Cursor automations are Terraform in this repository

## Status

Accepted

## Context

The triage package runs on a machine and inside a Cursor automation (the Grok automation). The automation is a cloud agent: a prompt, a trigger, and a repository checkout. Cursor does not read that configuration from a file in the git checkout. The dashboard can edit it, and so can the Terraform provider `cursor/cursor`, resource `cursor_platform_workflow`.

The package cannot be uploaded as a library. The automation gets `pkg/triage` by checking out the commit that contains it.

## Decision

Two texts exist, and they are not copies of each other.

| Text | Where it lives | When a run sees a change |
|------|----------------|--------------------------|
| Runner | `terraform/automations/triage/runner.md.tftpl`, filled with the instance name and stored as the automation `prompt` string | The next `terraform apply` |
| Agent prompt | `agents/triage/prompt.md` in this repository | The next run that checks out the configured branch |
| Agent package | `pkg/triage/` in this repository | The same checkout |

`cursor_platform_workflow.prompt` is a string Cursor keeps. Terraform builds it with `templatefile("${path.module}/runner.md.tftpl", { project = var.project })` at apply time, so the stored text contains that instance's folder name. There is no field that makes Cursor re-read a repo path on every run. The runner is therefore a few lines, and it names the repo path. A sketch is in `docs/examples/triage-minimal/`. The runner says:

1. Run `node pkg/triage/cli.js issue_picker` for this project.
2. When the JSON status is `none`, stop.
3. Otherwise read `agents/triage/prompt.md` from this checkout and follow it. That prompt calls the tools in ADR-0010.

The agent prompt is not pasted into Terraform. A change to `agents/triage/prompt.md` or to `pkg/triage/` is live on the next run after it is on the branch the automation checks out. A change to the cron, the repository, or the runner text needs an apply.

The files:

```text
terraform/automations/triage/
  versions.tf
  main.tf
  variables.tf
  runner.md.tftpl
  example.tfvars
```

One `cursor_platform_workflow` is one instance. Apply the module once per instance, with that instance's tfvars. Two instances are two applies and two automations. The module source is shared. They use the same runner and the same ClearPath checkout. Each automation's runner passes that instance's folder name to `issue_picker`. The folder name is `--project`. The app repository and the optional GitHub Project URL are read from that folder's `config.yaml`. They are not arguments on the automation.

`git_branch` defaults to `main`. A merge to `main` is the release for every instance that tracks `main`, whichever agent changed. An instance opts out by setting `git_branch` to a pin. The pin is a whole checkout, not one agent. This phase does not publish an npm package. The checkout is the package.

`GH_TOKEN` is a secret on that automation's cloud environment. It must be able to read and write issues on the instance's `target.repo_url`. When `github.projects_enabled` is true, it must also be able to read the GitHub Project at `github.project_url`. Cursor's connection that clones ClearPath is a different credential.

`CURSOR_TOKEN` is an environment variable at apply time. It is not in the tfvars and it is not committed. Terraform state is not committed. The state backend is chosen by the person who applies.

The automation code is a base at the ClearPath root: `pkg/triage/`, `agents/triage/prompt.md`, and `terraform/automations/triage/`. An instance does not receive a copy of those directories. It stores `config.yaml` and `automation.tfvars`. When `instances/<project>/agents/triage/prompt.md` exists, a run follows that file instead of the base prompt. The checkout is this ClearPath repository, because that is where the base and the instance folder both are. The target app is the repository named in the instance config.

A cron tick starts a cloud agent even when no issue is eligible. That run calls `issue_picker`, gets `none`, and stops. It does not follow `agents/triage/prompt.md`.

## Consequences

- The agent has one prompt file. The runner only points at it.
- Merging the agent to the configured branch updates the next run without an apply.
- Each instance is applied by the people who own it. Nothing in this repository applies itself.
- The dashboard can still edit a workflow. The next apply puts back the runner and the branch.
- An automation on `main` runs whatever `main` contains, including a bad merge. A pinned `git_branch` is how that instance stays on an older checkout.
- Adding an instance does not add a schedule. The schedule exists after apply, and the run can see the app only when that automation's `GH_TOKEN` can.
