# Portfolio diligence

Portfolio is the cross-repository tier: full Diligence for member repositories
plus the `docs-portfolio/` layer. [`docs-tree.md`](docs-tree.md) owns paths
and the portfolio tree. This file owns collection procedure and
cross-repository writing specifics.

## Collection procedure

Before building Portfolio, discover the collection mechanically:

```sh
python3 runtime/cli/python/discover_child_repos.py --root <parent-repository>
node runtime/cli/js/discover_child_repos.js --root <parent-repository>
# bun  runtime/cli/js/discover_child_repos.js --root <parent-repository>
# deno run -A runtime/cli/js/discover_child_repos.js --root <parent-repository>
```

The result: the parent, declared submodules, and detected nested
repositories not declared as submodules. Each is tagged with its own tier
(`spine`, `diligence`, `portfolio`, or none), read from its own manifest. A
detected member always needs an explicit inclusion decision. Do not assume
it is in or out of scope.

For every included repository:

1. Read its tier from its own `.docforge/manifest.json` (best-effort
   `project.tier` — the same read `discover_child_repos` performs) and the
   selected baseline documents.
2. Run staleness checks for an existing baseline.
3. Build a missing Spine or Diligence baseline before representing the member
   as reviewed.
4. Record previous state, work performed, evidence, and remaining gaps in
   `docs-portfolio/repo-inventory.md`.

Prioritize undeclared detected members, customer-facing surfaces, and
high-risk dependencies. Never silently backfill a blind spot. The inventory
shows that it was found and how it was resolved.

## Layout

**A Portfolio root is always `standard`.** Compact covers Spine and Diligence
only (see [`docs-tree.md`](docs-tree.md) "Compact layout"). Folding the
collection layer into one file erases the per-member separation this tier
exists for. `init` and `reconcile` reject an explicit `--layout compact`
here. They force a *detected* compact layout to `standard` as
`decided_by: "tier-constraint"`.

Member repositories are documented at Spine or Diligence, each with its own
manifest and its own layout. A member may be compact while the collection
root is standard. Docforge never propagates a layout across a repository
boundary.

## Readiness gate

Once inclusion is settled, check every included member's tier before
building anything under `docs-portfolio/`:

- If every included member is already at Diligence or Portfolio, the
  collection qualifies. State that plainly and proceed.
- If any included member is below Diligence (Spine-only, or not generated
  at all), do not build the Portfolio layer yet. Name the lagging member(s)
  by path. Direct the user to bring each to Diligence with its own separate,
  ordinary docforge run first: one repository at a time, never a
  combined pass. Then re-run discovery. This mirrors the per-document,
  no-bulk-dump cadence inside a single repository.

## Cross-repository artifacts

Actual cross-repository decisions are dynamic documents under
`docs-portfolio/decisions/`. Cross-repository epics are dynamic documents
under `docs-portfolio/epics/`, added manually the same way
(`manage_manifest.{py,js} add --type epic`) when a reviewer names an
initiative and the repos it spans. Automatic inference across siblings is
deferred.

- `README.md` is the platform one-pager and routes to every portfolio artifact.
- `repo-inventory.md` records every mechanically discovered member,
  membership evidence, baseline status, and review disposition.
- `system-context.md` shows the platform boundary, deployable members,
  shared dependencies (with coupling type and mapping/heuristic resolution),
  protocols, and important cross-repository flows. Optional identity mapping
  lives at `.metadata/portfolio/repo-identity.json` (see schema in the skill
  metadata). Without it, edges resolve heuristically or are omitted. A
  cross-repo flow row is always two single-repo-grounded claims, joined by
  that same mapping/heuristic boundary match. Each side is its own flow
  document, grounded by that repo's own locked graph provider. Docforge
  never builds or requires a graph spanning repositories. The
  [`graph-sources.md`](graph/graph-sources.md) rule against synthesizing a
  combined "master graph" applies here too.
- `security-posture.md` summarizes cross-cutting identity, secrets,
  encryption, network, dependency, logging, incident, and disclosure
  controls, linking to member evidence.
- `operations.md` owns platform environments, operational coupling, shared
  signals, recovery order, and external owner/SLO tokens.
- `diligence-index.md` maps review questions to evidence and records gaps
  and confidence.
- `glossary.md` owns terms shared across repositories.

Under time pressure, sequence orientation/inventory, system context,
dependencies/security, limitations, member architecture, then decisions. Do
not overstate intended architecture or hide known gaps. Record evidence,
uncertainty, and remediation separately.
