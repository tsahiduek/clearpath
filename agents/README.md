# Agents

Stage instructions live here, one directory per stage:

```text
agents/<stage>/prompt.md
```

Stages: `triage`, `design`, `implement`, `review`.

There is no `/prompts` directory. An instance may replace a stage by adding `instances/<project>/agents/<stage>/prompt.md`. That file wins. Otherwise the agent reads the platform file in this tree.

`agents/triage/prompt.md` is the Phase 1 model step. `agents/design/prompt.md` stays the Phase 0 placeholder until the Phase 2 plan in `docs/phase-2-plan.md` is accepted and implemented. `implement` and `review` are still placeholders. The approval timeout is specified in `docs/hosted-agents.md`.
