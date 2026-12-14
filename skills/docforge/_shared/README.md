# Docforge shared cartridge

Not a skill. Hosts must not register this folder as an Agent Skill (no
`SKILL.md` frontmatter). It lives under `skills/docforge/_shared/` so Agent
Skills install (`npx skills add`) copies it with the `docforge` skill.
That installer skips a top-level `skills/_shared/` sibling, which also
collides with unrelated hub `_shared/` folders. `/docforge`,
`/docforge-revise`, and `/docforge-dashboard` all load from here (the latter
two thin entrypoints resolve `../docforge/_shared/`).

## Load order

Each entrypoint's `SKILL.md` "Load order" section owns which cartridge files
load, and when ([`../SKILL.md`](../SKILL.md#load-order)).
Which file owns which rule: [`ownership.md`](ownership.md).

## Cartridge layout

Every workflow runs its canonical procedure inline from this cartridge, so
plugin and Agent Skills installs follow the same path.

| Path | Owns |
|---|---|
| [`workflows/`](workflows/README.md) | Step-by-step procedure by invocation (incl. [`workflows/dashboard.md`](workflows/dashboard.md)) |
| [`references/`](references/README.md) | Owned policy prose |
| [`content/`](content/README.md) | Contracts, instructions, templates |
| [`runtime/cli/`](runtime/cli/README.md) | Public Python/Node launchers |
| [`runtime/`](runtime/README.md) | Implementation behind launchers (incl. [`runtime/dashboard/`](runtime/dashboard/README.md) — the dashboard build/serve runtime and its Fumadocs template) |
| [`.metadata/`](.metadata/) | Catalog, schemas, profiles |
| [`help.md`](help.md) | Canonical `--help` reference per entrypoint (purpose + every parameter) |

Tools run with this directory as the cartridge root. Lock one session engine;
see [`rules.md`](rules.md) and [`workflows/tools.md`](workflows/tools.md).

### Linking contract

Every entrypoint anchors this cartridge to the cartridge root at load time,
never to the session working directory:

- Skill content (`skills/*/SKILL.md`) links relatively: `./_shared/…` for
  `docforge`, `../docforge/_shared/…` for the thin entrypoints. The layout is
  identical in every install mode (plugin root or any skill directory), so
  the relative links resolve everywhere.
- Those relative links resolve against the directory the entrypoint was
  loaded from. There is exactly one candidate and the cartridge is never
  searched for across the filesystem. `rules.md`'s always-loaded
  path-anchoring rule makes every `./`/`../` reference inside cartridge files
  resolve against that root. A checkout of Docforge itself in the working
  repo is used only when the user asks for the working copy, after
  confirming the absolute path.
- All entrypoints carry the fallback: if the cartridge cannot be located, ask
  the user for the absolute cartridge root before following any cartridge
  link. `tests/test_structure.py` enforces the contract (no
  agent-specific placeholders in `skills/*/SKILL.md`, relative links resolve,
  and no CWD-relative cartridge links appear in `skills/*/SKILL.md`).

Entry skills: [`../SKILL.md`](../SKILL.md),
[`../../docforge-revise/SKILL.md`](../../docforge-revise/SKILL.md),
[`../../docforge-dashboard/SKILL.md`](../../docforge-dashboard/SKILL.md).
