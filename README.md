# ClearPath

ClearPath is a delivery-system template. It turns a GitHub issue into a merge-ready pull request and pulls a person in only when a decision matters. It is not a CI pipeline.

The template lives here (`https://github.com/tsahiduek/clearpath`, MIT). A target product repository stays outside this repo. Each instance is a folder under `instances/<project>/` that points at that external repository.

The full system, phases 0 through 5, is in the [system plan](docs/system-plan.md). Phase 0 is done on main.

Local checkout this template expects: `~/dev/clearpath`.

## Instance

The instance is the folder `instances/<project>/` inside this repo. It points at an external target app repo, `<target-repo-url>`. ClearPath does not ship a built-in target, and nothing under `instances/` is committed until a person inits one.

For example, a Medusa app would use `instances/medusa/` and `https://github.com/tsahiduek/medusa`.

Init asks GitHub for the default branch of whatever writable repository you pass. Any GitHub repository works the same way.

## Layout

```text
adrs/         ADR-0001 autonomy, ADR-0002 overridable templates, ADR-0003 instance data stays here
agents/       stage instructions at agents/<stage>/prompt.md
scripts/      init-instance.mjs, init-task.mjs
instances/    target-specific data, created by a person
templates/    copied at init; teams may override after copy
docs/         system plan, architecture, instance config, hosted agents, phase map, phase 0 plan
```

There is no `/prompts` directory.

## Use

```bash
npm install

npm run init:instance -- \
  --name <project> \
  --instance-repo-url https://github.com/tsahiduek/clearpath \
  --target-repo-url <app-repo-url> \
  --display-name "<display name>"

npm run init:task -- \
  --project <project> \
  --issue-number 123 \
  --issue-url <target-repo-url>/issues/123 \
  --short-title add-cart-validation
```

A person runs instance init once. Task init is for one hosted run per GitHub issue event. Running it again for the same issue number exits 0 and does not create a second folder.

Config stores URLs only. Do not commit tokens.

Branches, created later on the writable repository during Design: `clearpath/<project>/<short-title>`. If that branch already exists, append the first 8 characters of the task UUID.

## Tests

```bash
npm test
```

Node.js 20 or newer. Tests use a temporary root and a stand-in for the GitHub API. They do not write `instances/` in this checkout and they do not clone a target.

## Decisions

- [ADR-0001](adrs/ADR-0001-standalone-template-autonomy.md) — standalone template, no platform-wide managed configuration
- [ADR-0002](adrs/ADR-0002-overridable-instance-task-templates.md) — teams can override instance and task templates
- [ADR-0003](adrs/ADR-0003-instance-data-stays-in-clearpath.md) — instance data lives in this repo under `instances/<project>/`, not in the target app repo

Docs: [system plan](docs/system-plan.md), [architecture](docs/architecture.md), [instance config](docs/instance-config.md), [hosted agents](docs/hosted-agents.md), [phase map](docs/phase-map.md), [phase 0 plan](docs/phase-0-plan.md), [phase 1 plan](docs/phase-1-plan.md), [phase 1b implementation](docs/phase-1b-implementation.md), [phase 2 plan](docs/phase-2-plan.md) (proposed), [phase 2b implementation](docs/phase-2b-implementation.md).

## License

[MIT](LICENSE)
