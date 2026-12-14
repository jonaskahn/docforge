# Glossary / portfolio-glossary writing craft

Covers `glossary` (repository-scoped) and `portfolio_glossary` (cross-repo):
same litmus, different scope.

- Give one term, one precise definition, one link to the document that owns
  deeper explanation. If casual team usage differs from the code's meaning,
  define the code's meaning and note the discrepancy in one clause. Don't
  silently pick one.
- For the portfolio scope: include only terms that mean something across
  multiple member repos, or that would confuse a reader moving between them.
  A term local to one repo belongs in that repo's own glossary, not here. Link
  each portfolio entry to the clearest member-repo definition, not restating
  it.
- Admit a term only when it is ambiguous, domain-specific, or stable project
  vocabulary a reader needs to interpret another document. Link its evidence
  and canonical owner.
- When usage differs across code, teams, or repositories, record scoped
  variants and link each source. Do not manufacture one canonical meaning.
- If no owner exists, state that boundary. Do not expand the glossary into a
  concept document.

## Illustration

- **Form:** an alphabetical table is the whole document.
- **Renders:** nothing beyond the table; a glossary never earns a diagram.
- **Trigger:** never — per
  [`../../references/illustration.md`](../../references/illustration.md).

## Linking craft

Name the owning document by what it owns, not by its filename: "the concept's
full model lives there," never "see `concept.md`." Each contract's
`## Owns / links` table, not this section, says what each glossary entry owns
and why it links, not restates.
