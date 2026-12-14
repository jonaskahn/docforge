# Engineering writing craft

Writing craft for `engineering` group documents. Routes:

- `conventions` → [Conventions](#conventions-writing-craft)
- `data_quality` → [Data-quality](#data-quality-writing-craft)
- `library_publishing` → [Publishing](#publishing-writing-craft)
- `release_guide` → [Release-guide](#release-guide-writing-craft)
- `setup_guide` → [Setup-guide](#setup-guide-writing-craft)
- `web_styling` → [Styling](#styling-writing-craft)
- `testing_guide` → [Testing-guide](#testing-guide-writing-craft)

## Voice and linking craft

[`voice.md`](../../references/voice.md) owns voice for this group: imperative
and runnable; every step has an observable result. Name what a linked document
owns before the link ("the project's release procedure is owned there," never
"see `release-guide`"). Each contract's `## Owns / links` table, not this
section, says what each side of a link owns and why it is linked, not
restated.

## Conventions writing craft

For every review convention, name the evidenced required reviewer or check,
its applicable artifact or path, and the documented exception route. Cite a
durable rule or representative source. Distinguish a mandatory gate from a
team habit.

State each convention as evidence, not advice. Cite the lint rule, the CI
check, or the repeated codebase pattern that enforces or demonstrates it: "we
use dependency injection" needs the constructor pattern shown, not asserted.
Drop any convention the repository doesn't evidence. Generic style advice
("write clean code") has no place here, however true.

Group by dimension — code structure, error handling, testing, review. Within
each, order by how often a contributor collides with it, not by adoption date.
State the consequence of not following the convention (a failing lint rule, a
rejected review) where one exists. A convention with a real enforcement
consequence reads as a rule; one without reads as a suggestion.

## Illustration

- **Form:** prose per convention with one code fence each; a Markdown table
  only if comparing many conventions side by side.
- **Renders:** each convention's evidence and its enforcement consequence.
- **Trigger:** the comparison table only when many conventions are compared
  side by side — no diagrams, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Data-quality writing craft

For each governed dataset, identify producer, transformation boundary, linked
data contract, schema owner, and recovery or runbook handoff. Ground checks in
their implementation. Use a bounded ER diagram only for evidenced durable
relationships, never inferred lineage or cardinality.

Organize by quality dimension — accuracy, completeness, timeliness, validity,
uniqueness, consistency. For each, state what is checked and where the check
runs (ingestion, transformation, or a scheduled audit). Distinguish a check
that blocks bad data from one that only observes and alerts.

State what happens when a check fails: reject, quarantine, alert-only, or
auto-correct. Where only a sample or a subset evidences a quality guarantee,
say so plainly. Do not let a scoped guarantee read as universal.

## Illustration

- **Form:** a Markdown table mapping dimension to check and enforcement
  point.
- **Renders:** per dimension — what is checked, where the check runs, what
  happens on failure.
- **Trigger:** the table by default; a bounded Mermaid `erDiagram` only for
  evidenced durable relationships, never inferred lineage or cardinality —
  per the body prose above and
  [`../../references/illustration.md`](../../references/illustration.md).

## Publishing writing craft

Before publishing, name artifact identity, version-tag consistency, required
build/test/approval gates, and the non-secret credential mechanism from
manifests, CI, and history. State the evidenced bad-release branch
(unpublish/yank, deprecate, or patch). Link the catalog-selected changelog.

Write one verified path, in this order: artifact, version source (where the
version number comes from — a file, a tag, a generator), build and sign,
registry or channel, verify, rollback or deprecate. Follow each step with its
observable success signal, as `setup-guide` does.

Give deprecation and rollback the same rigor as the happy path. Never include
a secret value (registry token, signing key); name the mechanism, never the
value. Keep changelog content out: this document is the mechanics of
publishing, not the record of what was published.

## Illustration

- **Form:** ordered command blocks, each followed by its observable success
  signal.
- **Renders:** artifact → version source → build and sign → registry or
  channel → verify → rollback or deprecate.
- **Trigger:** never — ordered commands and verification, not prose
  explanation, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Release-guide writing craft

For every release gate and rollback decision, state the evidenced check or
approval, responsible role, release-health signal, and escalation trigger.
Link to the catalog-selected changelog path: it owns released-change history;
this guide owns the procedure.

Write one verified path, in this order: prerequisites, version bump (state the
scheme — SemVer or equivalent — and what triggers major versus minor versus
patch), build, verification, publication, rollback. Follow each command with
its observable success signal, as `setup-guide` does.

Give rollback equal weight to publication, not an afterthought paragraph. Keep
changelog content out: this document is the procedure to release; `changelog`
is the record of what was released.

## Illustration

- **Form:** ordered command blocks, each followed by its observable success
  signal.
- **Renders:** prerequisites → version bump → build → verification →
  publication → rollback.
- **Trigger:** never — ordered commands and verification, not prose
  explanation, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Setup-guide writing craft

Ground every prerequisite, version, command, and success signal in manifests,
CI, or local verification. Record unavailable external access as a typed
unknown with its grantor. Link configuration semantics and technology
inventory to their reference owners; do not recreate them here.

This is a how-to, not a tutorial (Diataxis distinction): the reader already
wants to run the thing, not learn why it works. Write a single verified path
from prerequisites to a running instance — one path, not a menu of
alternatives.

Use second person and the imperative, present tense, one command per step:
"Run `X`," not "You could run `X`" or "Running `X` will...". Follow each
command immediately with the observable success signal: the exact output or
state a reader checks before moving on, not a paragraph of explanation.
Introduce configuration immediately before it is needed, not as a wall of
settings up front. Put common recovery steps beside the failure they fix,
keyed by the symptom the reader sees, not by cause. Finish with the smallest
useful verification and a short "what next."

## Illustration

- **Form:** prose and command blocks by default; an ASCII `text` fence
  timeline only when sequencing is otherwise ambiguous.
- **Renders:** the single verified path from prerequisites to a running
  instance.
- **Trigger:** the ASCII timeline only when sequencing cannot be read from
  the steps, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Styling writing craft

State styling-specific component responsibilities and token-composition
boundaries. Link general hierarchy to `ui-components`. Include an
evidence-backed browser or feature fallback. Link the authoritative support
policy, accessibility, and performance claims to their owners.

State the token system (spacing, color, typography scale) as data — name and
value — not prose description. State how theming works (CSS variables, a theme
provider, build-time generation) and the degradation behavior when a token is
missing. Keep this distinct from `ui-components`: that document owns
composition; this one owns the token/theme system components consume.

## Illustration

- **Form:** a Markdown table for the token system; prose for the theming
  mechanism.
- **Renders:** tokens as data — name and value — and how theming works.
- **Trigger:** never — the token table plus theming prose, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Testing-guide writing craft

For each test layer, identify fixture source, setup/reset/cleanup, synthetic
or sensitive-data status, and owner of each shared dependency. Derive commands
and CI-only differences from manifests and CI. Give each an observable pass
condition. Keep unsupported environments as explicit limitations.

Organize by test layer — unit, integration, end-to-end — as a rough test
pyramid: fast and narrow at the top of the document, slow and broad at the
bottom. Give each layer its own run command, what it covers, what it does not
cover, and its isolation model (does it hit a real database, a container, a
mock).

Close with failure diagnosis: what a flaky-looking failure in each layer
usually means, and the first thing to check. Apply the how-to discipline
(Diataxis) to "my tests are red," not generic testing philosophy.

## Illustration

- **Form:** prose and command blocks per layer; a Markdown table only for
  the layer-comparison overview.
- **Renders:** each layer's run command, coverage, isolation model, and
  failure diagnosis.
- **Trigger:** the overview table only — no diagrams, per
  [`../../references/illustration.md`](../../references/illustration.md).
