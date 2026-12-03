<div align="center">
  <img src="logo.png" alt="Docforge" width="140" />

  <h1>DOCFORGE</h1>

  <p><code>[ insert repository :: generate documentation :: no invented lore ]</code></p>

  [![Version](https://img.shields.io/badge/version-2.28.0-10b981?style=flat-square)](.claude-plugin/plugin.json)
  [![Agent Skill](https://img.shields.io/badge/format-Agent_Skill-10b981?style=flat-square)](https://agentskills.io)
  [![MIT License](https://img.shields.io/badge/license-MIT-10b981?style=flat-square)](LICENSE)
</div>

<br/>

> [!WARNING]
> **The contributor list is fake, on purpose.** Every commit carries a
> `Co-authored-by:` trailer naming a different GitHub account — none of them
> wrote this code. It is a test of GitHub's attribution; see
> [Why so many contributors?](#-why-so-many-contributors). The only real
> author is [@jonaskahn](https://github.com/jonaskahn).

An Agent Skill that writes documentation grounded in the actual source — code
graphs, manifests, git history. Every claim carries provenance; every
document is audited before it counts.

```text
PRECHECK → ANALYZE → PLAN → WRITE → AUDIT → TRACK
```

<br/>

### ▸ install

```sh
npx skills add jonaskahn/docforge       # this project
npx skills add jonaskahn/docforge -g -y # every project
```

Claude Code native marketplace:

```text
/plugin marketplace add jonaskahn/docforge
/plugin install docforge@docforge
```

Either path installs [`skills/docforge`](skills/docforge/SKILL.md) — the
required core. `docforge-revise` and `docforge-dashboard` below are thin
entrypoints on top of it.

<br/>

### ▸ skills

Plain language works — *"Document this repository from scratch"*,
*"Check which docs have drifted"*. Or call a skill directly:

**`/docforge`** — fresh start. Intake asks scope in two short turns (goal,
layout, and target readers — Human, AI coding agents, or Both — then tier,
profiles, and audience), summarizes, and waits for your confirm before
writing anything.

Architecture documentation is planned as an evidence-specific document pack:
a scale-aware discovery phase selects subsystem deep dives under
`docs/architecture/subsystems/`, confirmed once at a mandatory
architecture-pack gate. External web research is explicit-authorized only via
`--research official-primary | official-only | off`, and every external
source is tracked in provenance 2.2 and reported `EXTERNAL_UNCHECKED` — never
as Git-hash freshness.

Agent-context output covers `AGENTS.md` / `CLAUDE.md` /
`.claude/settings.json`, per-layer scoped rules under `.agents/rules/`,
vendor shims for Codex / Cursor / Copilot / Windsurf / Aider / Gemini
(opt-in via `--vendor <id>`), and topic views under `docs/agents/`.

| | |
|---|---|
| `/docforge` | intake → plan → write |
| `/docforge --plan-only` | plan / dry-run only, no document bodies written |

**`/docforge-revise`** — keep it current. Re-grounds what drifted; a bare
run only syncs manifest metadata, no questions asked.

| | |
|---|---|
| `/docforge-revise` | sync manifest only |
| `/docforge-revise all` | full-tree structural refresh |
| `/docforge-revise <area>` | scoped refresh, e.g. `architecture`, `reference`, `agents` |
| `/docforge-revise flow` | flow harvest → organize → derive → write |
| `/docforge-revise flow --plan-only` | flow analysis only, no body writes |

**`/docforge-dashboard`** — liquid docs. Serves the written tree as a local
Fumadocs site.

| | |
|---|---|
| `/docforge-dashboard` | reconcile → rebuild if changed → serve → open |
| `/docforge-dashboard --plan-only` | preflight + route plan, no build |
| `/docforge-dashboard export` | static export to `<dashboard>/out/` |
| `/docforge-dashboard status` | read-only: signatures, server state, doc count |
| `/docforge-dashboard stop` | stop the detached dev server |

**flags**, any skill — `--plan-only` dry-run · `--auto-accept` skip routine
pauses · `--no-dashboard` skip the auto dashboard step · `--help` full
reference in [`help.md`](skills/docforge/_shared/help.md).

<br/>

### ▸ demo

<p align="center">
  <img src="assests/demo-01.png" alt="Docforge dashboard preview (dark mode)" width="380" />
  <img src="assests/demo-02.png" alt="Docforge dashboard preview (light mode)" width="380" />
</p>

<br/>

### ▸ requirements

a compatible AI coding agent · `git` · Python 3.10+ **or** Node.js 22+ / Bun
/ Deno · Node.js 22+ and `npm` for the dashboard only

Details: [workflows](skills/docforge/_shared/workflows/README.md) ·
[document contracts](skills/docforge/_shared/content/README.md) ·
[provenance model](skills/docforge/_shared/references/provenance-tracking.md)

<br/>

### ▸ why so many contributors?

**I found what looked like a GitHub bug: you can make anyone a contributor
just by naming them in a commit message.** So I tested it here.

Git has no "contributor" concept. GitHub builds the list from each commit's
author plus any `Co-authored-by:` trailers:

```text
Co-authored-by: someone <someone@example.com>
```

Nothing verifies consent, involvement, or that the person exists. If the
email matches a GitHub account, that account gets credited. One commit can
name dozens.

**The test:** every non-bot commit here was rewritten to name one different
well-known account — 205 commits, 256 names.

**Why some names don't show:** attribution is email-based. The generic
`user@users.noreply.github.com` often doesn't link; only the per-account
`ID+user@users.noreply.github.com` reliably does. Attribution is fuzzy.

**Takeaway:** a contributor count is not proof of authorship, and
`Co-authored-by` is self-asserted metadata, not evidence. Anyone can put your
name on their commit — and imply you endorse it.

To reproduce: append the trailer and `git push --force-with-lease`. To undo:
rewrite without it and force-push.

<br/>

---

<div align="center">

Created by [Jonas Kahn](https://github.com/jonaskahn) · MIT ·
[issues](https://github.com/jonaskahn/docforge/issues) ·
[pull requests](https://github.com/jonaskahn/docforge/pulls)

</div>
