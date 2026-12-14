---
name: docforge-revise
description: Refreshes documentation Docforge already wrote — the whole tree, one area, or flows; a bare run only syncs manifest metadata.
---

If the arguments contain `--help` (or the user asks what this command does),
print the `/docforge-revise` section of
`${CLAUDE_PLUGIN_ROOT}/skills/docforge/_shared/help.md` — purpose and every
parameter with its meaning — and stop. Do not load the skill or run a workflow.

Otherwise, load and follow the Docforge revise skill at
`${CLAUDE_PLUGIN_ROOT}/skills/docforge-revise/SKILL.md`. Follow its "Load order" section;
it owns which files under `${CLAUDE_PLUGIN_ROOT}/skills/docforge/_shared/` load, and when.
Treat this slash command as `/docforge-revise`.
