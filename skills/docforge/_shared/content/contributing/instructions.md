# Contributing writing craft

Writing craft for `contributing` group documents. Routes:

- `contributing_root` → [Contributing-router](#contributing-router-writing-craft)
- `ownership` → [Ownership](#ownership-writing-craft)

## Voice and linking craft

[`voice.md`](../../references/voice.md) owns voice for this group: welcoming
imperative; assume competence, not context. Name what a linked document owns
before the link ("workspace preparation is owned there," never "see
`setup_guide`"). Each contract's `## Owns / links` table, not this section,
says what each side of a link owns and why it is linked, not restated.

## Contributing-router writing craft

Open with the smallest verified contribution journey: prepare the workspace,
make a focused change, run required checks, and submit through the
repository's actual review path. Distinguish required gates from helpful local
checks. Call out where a contributor needs an owner or maintainer decision.
Link each step to its owner: setup, test, convention, security, and ownership
documents hold the detailed rules.

Do not copy commands or policies from those guides. Do not invent a branch,
commit, or review convention. Do not imply access is available when it is
external.

## Illustration

- **Form:** a short ordered path in prose.
- **Renders:** the journey — prepare workspace, make the change, run required
  checks, submit through the actual review path.
- **Trigger:** never — a short ordered path, not a process diagram, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Ownership writing craft

Use current CODEOWNERS or team declarations as primary evidence. Use history
only for rationale or chronology when metadata is absent, never as proof that
frequent authorship is ownership. For every row, keep an evidence link, or
state the area is unowned or undetermined with its escalation route.

Write one row per owned area: the area (a directory, a service, a domain — not
"everything"), the responsibility boundary (review authority, on-call, or
both), and the escalation token (a team name or channel, never an individual's
name that will go stale). An area with no stated boundary reads as "owns
everything here," which is rarely true.

Order by how often a contributor needs the owner: areas outside contributors
touch most come first. Never invent an owner the repository doesn't evidence
(a CODEOWNERS file, a team declaration). A plainly stated unowned area beats a
guessed owner.

## Illustration

- **Form:** a Markdown table.
- **Renders:** one row per owned area — area, responsibility boundary,
  escalation token — the table is the whole document.
- **Trigger:** never — the table is the whole document, per
  [`../../references/illustration.md`](../../references/illustration.md).
