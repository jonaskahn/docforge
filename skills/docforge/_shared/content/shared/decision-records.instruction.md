# Decision-record writing craft

[`../../references/decision-records.md`](../../references/decision-records.md)
owns which decisions earn a record and how to recover them from a repository
that never wrote any, including the five-to-ten backfill ceiling and the exact
git signals. Candidates reach this document through `harvest_candidates` and
the write-start selection gate, never by invention.

- Each record follows Nygard's ADR shape — title, status, context, decision,
  consequences — which the scaffold already carries. The craft is in the
  title and consequences.
- State the title as the decided outcome, not the topic ("Use Postgres for
  session storage," not "Database choice").
- Write context as past-tense constraints that forced the decision. Write the
  decision as present-tense commitments.
- Make alternatives parallel, one line each, so the tradeoff is visible
  without re-reading.
- Separate positive, negative, and follow-up consequences. Name the real cost,
  not only the benefit.
- Preserve superseded records; do not edit them. Link both directions the
  moment a decision changes: the new record names what it supersedes, the old
  record names what superseded it.
- The index has no fixed shape of its own. Group entries by topic area
  (architecture, process, tooling), not one flat chronological list. Within a
  group, order newest first with status (`accepted` / `superseded by NNNN` /
  `deprecated`) shown inline, so a reader never opens a superseded record by
  mistake.
- Ground every record in a direct decision source, or label it
  `Reconstructed` with the history or discussion used, its date, and what may
  be incomplete. Do not promote a later commit's implementation into
  contemporaneous rationale.
- The index is routing metadata only: number, outcome title, status, date,
  and link; group by topic and order newest first within that group.
- A portfolio decision links the member ADRs that establish it. It must not
  rewrite their local rationale as a new shared fact.

## Illustration

- **Form:** prose, with a table for parallel alternatives and their
  consequences.
- **Renders:** each alternative as a row with its tradeoff, when more than
  one alternative was seriously considered.
- **Trigger:** the table only when two or more alternatives need comparing
  side by side — per
  [`../../references/illustration.md`](../../references/illustration.md).

## Linking craft

Name the shaped document by what it owns, not by its filename: "the resulting
routing contract lives in `arch_high_level`," never "see `arch_high_level`."
When a record supersedes another, state the relationship in both directions
in the same sentence shape ("supersedes NNNN" / "superseded by NNNN"). A
reader then lands on the current record however they arrived. The contract's
`## Owns / links` table, not this section, says what each side of that link
owns and why it is linked, not restated.
