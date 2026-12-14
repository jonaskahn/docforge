<div align="center">
  <img src="logo.png" alt="Docforge" width="140" />

  <h1>DOCFORGE</h1>

  [![Version](https://img.shields.io/badge/version-2.28.0-E0301E?style=flat-square)](.claude-plugin/plugin.json)
  [![Agent Skill](https://img.shields.io/badge/format-Agent_Skill-141414?style=flat-square)](https://agentskills.io)
  [![MIT License](https://img.shields.io/badge/license-MIT-141414?style=flat-square)](LICENSE)
</div>

An Agent Skill that writes business documentation
grounded in the actual source: code graphs, manifests, git history. Every
claim carries provenance. Every document is audited before it counts.

```text
PRECHECK → ANALYZE → PLAN → WRITE → AUDIT → TRACK
```

Docforge writes documentation for human readers only. Agent files
(`AGENTS.md`, `CLAUDE.md`, shims) are left alone: never written, tracked or
changed.

### Install

```sh
npx skills add jonaskahn/docforge       # this project
npx skills add jonaskahn/docforge -g -y # every project
```

Claude Code marketplace:

```text
/plugin marketplace add jonaskahn/docforge
/plugin install docforge@docforge
```

### Use

Plain language works: *"Document this repository"*, *"Check which docs have
drifted"*. Or call a skill:

| Command | Does |
|---|---|
| `/docforge` | Intake asks scope in two short turns, summarizes, and waits for your confirm before writing anything |
| `/docforge-revise [all \| <area> \| flow]` | Re-grounds what drifted. Bare run only syncs manifest metadata |
| `/docforge-dashboard [export \| status \| stop]` | Serves the docs as a local Fumadocs site |

Common flags: `--plan-only` (metadata only, no document bodies),
`--auto-accept`, `--no-dashboard` (`/docforge` and `/docforge-revise` only),
`--help`. Full list in
[`flags.md`](skills/docforge/_shared/flags.md).

<p align="center">
  <img src="assests/demo-01.png" alt="Docforge dashboard, dark mode" width="380" />
  <img src="assests/demo-02.png" alt="Docforge dashboard, light mode" width="380" />
</p>

### Requirements

`git` · Python 3.10+ **or** Node.js 22+ / Bun / Deno · Node.js 22+ and `npm`
for the dashboard.

More: [workflows](skills/docforge/_shared/workflows/README.md) ·
[document contracts](skills/docforge/_shared/content/README.md) ·
[provenance](skills/docforge/_shared/references/provenance-tracking.md)

> [!NOTE]
> The contributor list is fake on purpose: a test of GitHub's
> `Co-authored-by:` attribution. The only real author is
> [@jonaskahn](https://github.com/jonaskahn).

---

<div align="center">

[Jonas Kahn](https://github.com/jonaskahn) · MIT ·
[issues](https://github.com/jonaskahn/docforge/issues)

</div>
