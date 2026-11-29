# Design

Phase 0 placeholder. This file is not a runnable agent.

When the design stage exists it will write `design.md`, create the task branch, and open a draft pull request on the writable repository. The branch name is `clearpath/<project>/<short-title>`. Append the first 8 characters of the task UUID only when that branch already exists. `status.yaml` keeps `branch: null` until this stage runs.

On approval timeout, follow `docs/hosted-agents.md`. Phase 0 does not implement that loop.
