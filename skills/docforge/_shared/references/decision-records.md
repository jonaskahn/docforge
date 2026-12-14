# Decision records

Owns why a decision earns a durable record, where it lives, and its template.
A record captures options considered and rejected, the forcing constraint, and
whether revisiting is safe. Onboarding and diligence both ask *why is it like
this?*

## Where and how

`docs/architecture/decisions/NNNN-kebab-slug.md`, numbered from 0001,
append-only. Name the folder `decisions/`, not `adr/`, which means nothing to
a business reader. The folder README carries the index.

## Template

```markdown
# NNNN. <Decision stated as an outcome, not a question>

- **Status:** proposed | accepted | superseded by [NNNN](NNNN-slug.md) | deprecated
- **Date:** YYYY-MM-DD
- **Deciders:** <roles or names>

## Context and problem statement
What forced a decision. The constraints that were real at the time: deadlines,
team size, existing systems, contractual or regulatory requirements. Written so
it makes sense to someone who joins in two years and knows none of the history.

## Considered options
- Option A
- Option B
- Option C

## Decision
We chose <option>, because <the reasoning that was actually decisive>.

## Consequences
**Positive:** what this buys.
**Negative:** what it costs. Name the real trade-off — a record with no negative
consequences is a marketing document and readers discount the whole file.
**Neutral:** what changes without being better or worse.

## Revisit if
The conditions under which this should be reconsidered: a scale threshold, a
dependency's end of life, a team-size change. This turns a historical artifact
into an operational trigger.
```

Include "Revisit if". Without it, nobody can tell whether an old choice is
load-bearing or merely undisturbed. In larger orgs, split **Consulted**
(two-way input) and **Informed** (told one-way) out from Deciders. Add a
**Confirmation** line naming the lint rule, architecture test, or review gate
that verifies compliance. Add these only when they carry weight beyond
Deciders alone.

An ADR records one decision already made, compactly and immutably. It is not a
forward-looking design doc or RFC. Record the shipped decision, not the
proposal. Once a decision lands, backfill an ADR from its design doc; do not
carry the proposal in the tree.

## What deserves a record

Write one when a choice is **expensive to reverse**, **not obvious from the code**, or **likely to be questioned later**. Typical: a database, framework, or messaging system; a tenancy or authentication model; a deployment topology; a significant dependency; deliberately *not* doing something (not using an ORM, not sharding yet); known technical debt with a stated repayment condition.

Do not write one for choices a linter enforces, choices that took under an hour, or choices self-evident from one file. Noise lowers the folder's value.

## Backfilling

Backfill five to ten load-bearing decisions per repo. Cover the architecture a
reviewer will ask about. Do not attempt completeness.

`harvest_candidates` (see
[`../runtime/documents/README.md`](../runtime/documents/README.md)) runs these
signals mechanically and writes `.docforge/candidates.json`. The user picks from
it at the write-start selection gate. Run it; do not search by hand. Treat its
output as candidates, never as records:

- `git log --diff-filter=A -- <path>` on major directories: when did each subsystem appear? A subsystem present in the repository's first commit came with the import, not from a decision made here.
- Large merge commits and dependency-manifest changes. Each significant dependency added is a decision.
- Reverts. A reverted change is a re-argued decision.
- An ADR, RFC, or design file already in the tree. Migrate its rationale; do not reconstruct it.

Two signals stay human; no tool sees them:

- Surprising or awkward code. The awkwardness almost always encodes a constraint worth recording.
- Ask the longest-tenured engineer which decisions get re-argued most. Those are the highest-value records.

Backfilled records must be honest about provenance. Add a line under the status: `Reconstructed YYYY-MM-DD from commit history and discussion with <person>; the original reasoning may be incomplete.` A reviewer who catches an unmarked retrofit discounts every record in the folder.

## Status discipline

Records are immutable once accepted. When a decision changes, write a new record and set the old one's status to `superseded by [NNNN]`. Do not edit history. The superseded chain is evidence of deliberate revisiting, not drift.

The folder `README.md` holds the index:

| # | Decision | Status | Date |
|---|---|---|---|
| 0001 | Use PostgreSQL as the primary store | accepted | 2024-03-11 |
| 0002 | Single-tenant schema per customer | superseded by 0009 | 2024-05-02 |

Sort the index by number, not by status. Readers arrive with a number from a cross-reference more often than they browse.
