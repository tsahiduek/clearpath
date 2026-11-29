# Agents

Stage instructions live here, one directory per stage:

```text
agents/<stage>/prompt.md
```

Stages: `triage`, `design`, `implement`, `review`.

There is no `/prompts` directory. An instance may replace a stage by adding `instances/<project>/agents/<stage>/prompt.md`. That file wins. Otherwise the agent reads the platform file in this tree.

Phase 0 ships the files as placeholders. The approval timeout is specified in `docs/hosted-agents.md` and is not executed by these placeholders.
