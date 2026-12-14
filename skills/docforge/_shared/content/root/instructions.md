# Root writing craft

Writing craft for `root` group documents. Routes:

- `changelog` → [Changelog](#changelog-writing-craft)
- `root_readme` → [Root README](#root-readme-writing-craft)

## Voice and linking craft

[`voice.md`](../../references/voice.md) owns voice for this group: plain,
outcome-first; a non-specialist finishes the first paragraph. Name what a
linked document owns before linking it ("the reader-question routing for every
audience is `docs/README.md`'s job"), never a bare "see `foo.md`." Each
contract's `## Owns / links` table, not this section, says what each link owns
and why it is linked, not restated.

## Changelog writing craft

Build entries from released tags and history. Translate only material changes
into what a user, integrator, or operator observes. Keep a version and release
date on every released entry. Put compatibility changes, migrations, security
fixes, and required actions before general enhancements. Link to the owning
guide when a change needs procedure depth.

Do not infer a release from a commit, treat merged work as shipped, or add
aspirational items to `Unreleased`. Exclude refactors, test changes, and
dependency churn unless they change behavior, compatibility, security, or a
supported operational contract.

## Illustration

- **Form:** prose — no illustration; keep release categories scannable.
- **Renders:** the categorized entries — version, release date, material
  user-visible change.
- **Trigger:** never — a chronological lookup document; no illustration.

## Root README writing craft

The root README is a pitch and a pointer. Write one actionable sentence: what
this repository delivers and who it is for. Then link once to `docs/README.md`,
which routes every reader question to its owning document. Capabilities,
non-goals, the quick start, setup, and architecture each have an owner in the
fact map ([`../fact-map.md`](../fact-map.md)). The README restates none of them
and carries no command block and no routing table.

Every status, owner, and link must be evidenced. Omit unknown operational
metadata; never present a placeholder as fact. Keep the licence line only when
a licence file exists.

## Illustration

- **Form:** prose — one pitch sentence and one link.
- **Renders:** nothing beyond the pitch and the link.
- **Trigger:** never — per
  [`../../references/illustration.md`](../../references/illustration.md),
  a pointer document carries no illustration.
