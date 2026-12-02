# ClearPath

ClearPath is a delivery-system template. It turns a GitHub issue into a merge-ready pull request and pulls a person in only when a decision matters. It is not a CI pipeline.

The template lives here (`https://github.com/tsahiduek/clearpath`, MIT). A target product repository stays outside this repo. Each instance is a folder under `instances/<project>/` that points at that external repository.

Local checkout this template expects: `~/dev/clearpath`.

## Demo instance

Optional. The instance is the folder `instances/medusa/` inside this repo. Nothing in that folder is committed yet.

The Medusa URLs are only the external app repository that folder points at. They are not the instance.

| Role | URL |
|------|-----|
| Writable repository | https://github.com/tsahiduek/medusa |
| Upstream (reference only) | https://github.com/medusajs/medusa |

Those URLs are the demo target, not a special case in the code. Init asks GitHub for the default branch of whatever writable repository you pass.

## Layout

```text
adrs/         ADR-0001 autonomy, ADR-0002 overridable templates, ADR-0003 instance data stays here
agents/       stage instructions at agents/<stage>/prompt.md
scripts/      init-instance.mjs, init-task.mjs
instances/    target-specific data, created by a person
templates/    copied at init; teams may override after copy
docs/         architecture, instance config, hosted agents, phase map, phase 0 plan
```

There is no `/prompts` directory.

## Use

```bash
npm install

npm run init:instance -- \
  --name medusa \
  --fork-url https://github.com/tsahiduek/medusa \
  --upstream-url https://github.com/medusajs/medusa \
  --display-name "Medusa Commerce"

npm run init:task -- \
  --project medusa \
  --issue-number 123 \
  --issue-url https://github.com/tsahiduek/medusa/issues/123 \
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

Docs: [architecture](docs/architecture.md), [instance config](docs/instance-config.md), [hosted agents](docs/hosted-agents.md), [phase map](docs/phase-map.md), [phase 0 plan](docs/phase-0-plan.md).

## License

[MIT](LICENSE)
