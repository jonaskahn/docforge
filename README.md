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
> **About the contributor list.** Every commit in this repository carries a
> `Co-authored-by:` trailer naming a different GitHub account, from `torvalds`
> to `yyx990803`. None of those people wrote a line of this code. Those
> trailers are part of a deliberate stress test of how GitHub attributes
> co-authorship; see [Why so many contributors?](#-why-so-many-contributors).
> The only real author is [@jonaskahn](https://github.com/jonaskahn).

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

**Short version:** I found what looked like a weird GitHub bug — that I can
make *anyone* show up as a contributor on my repository just by putting their
name in a commit message — so I tested it here, at scale.

**What actually happens.** Git has no concept of a "contributor". GitHub
derives the contributor list from two things: the `Author` field of each
commit, and any `Co-authored-by:` trailers in the commit message. A trailer
looks like this:

```text
Co-authored-by: someone <someone@example.com>
```

Nothing verifies that the named person agreed, was involved, or even exists.
If the email resolves to a GitHub account, GitHub credits that account on the
repository's graphs and commit page. One commit can name dozens of
co-authors.

**The test.** Every non-bot commit in this repo was rewritten to carry one
different co-author trailer, cycling through a list of 256 well-known GitHub
accounts. The result: the contributors graph fills with people who never
touched the project, many of them among the most-followed developers on the
platform.

**Why it works (and where it doesn't).** Attribution is matched on email.
The generic form `username@users.noreply.github.com` only links to a profile
when GitHub accepts it as that user's address; the reliably linking form is
the per-account one, `ID+username@users.noreply.github.com`, where `ID` is a
number GitHub generates for that account. Most of the trailers here use the
generic form, so a good share of them do **not** attach to the real profile —
which is itself half the point of the experiment: attribution is fuzzy.

**What this means for you.**

- A repository's contributor count is **not** proof of authorship.
- Co-author trailers are self-asserted. Treat them as metadata, not evidence.
- If someone can add your name to their commit, they can also imply you
  endorse their code.
- Maintainers can strip trailers with a history rewrite, but that does not
  un-ring the bell for anyone who already saw or cloned it.

**Reproducing it.** On any commit, append the trailer and push:

```sh
git commit --amend -m "$(git log -1 --format=%B)

Co-authored-by: torvalds <torvalds@users.noreply.github.com>"
git push --force-with-lease
```

To revert, rewrite the commits without the trailers and force-push; the
contributor graph catches up on the next refresh. The original history of
this experiment, the old→new commit map, and the full co-author list are kept
in a local backup outside the repository.

**Is this a GitHub bug?** Arguably it is working as designed — Git trailers
are meant to record collaboration that happened off-platform, and GitHub has
no way to verify it. The abusive part is the absence of consent and any
rate-limit or verification on what is, effectively, a public claim about
another person. If it is a bug, it is a design one, and it is not specific to
this repository.

<br/>

---

<div align="center">

Created by [Jonas Kahn](https://github.com/jonaskahn) · MIT ·
[issues](https://github.com/jonaskahn/docforge/issues) ·
[pull requests](https://github.com/jonaskahn/docforge/pulls)

</div>
