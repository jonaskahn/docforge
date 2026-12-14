---
name: docforge
description: Writes new repository documentation from source-code evidence — catalog-driven, provenance-tracked, and independently audited.
---

If the arguments contain `--help` (or the user asks what this command does),
print the `/docforge` section of
`${CLAUDE_PLUGIN_ROOT}/skills/docforge/_shared/help.md` — purpose and every
parameter with its meaning — and stop. Do not load the skill or run a workflow.

Otherwise, load and follow the Docforge skill at
`${CLAUDE_PLUGIN_ROOT}/skills/docforge/SKILL.md`. Follow its "Load order" section;
it owns which files under `${CLAUDE_PLUGIN_ROOT}/skills/docforge/_shared/` load, and when.
Treat this slash command as `/docforge`.
