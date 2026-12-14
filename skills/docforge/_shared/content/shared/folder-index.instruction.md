# Folder-index writing craft

Covers `folder-index`, `docs-index`, `ba-index`, `po-index`, `portfolio-index`,
and `portfolio-decisions-index`: one shared content contract reused by every
group's top-level or subfolder router. A section README is the reader's
**top-down entry point**, and it is thin: one sentence, one table. It never
carries a fact a child document owns. It lists each child exactly once.

## Top-down shape

This is the router instance of the ordering rule owned by
[`../../references/progressive-disclosure.md`](../../references/progressive-disclosure.md);
that file defers to this one for routers and section READMEs.

A router has two parts and nothing else:

1. one introductory sentence — what this section holds and who reads it; a
   nested index also links its parent index in this sentence;
2. one table of children — every child document, each on one row with one
   line naming the reader question that child answers.

There is no at-a-glance or mental-model section, no "Start here" reading
path, no scope section, and no related-sections list. Each would restate a
child's content or list the same children twice. The table is the route; the
children own everything else.

List only children that exist, are selected for this run, and are
materialized. Each row names the reader question, not the child's title
restated, not a summary of its contents. Order children the way a reader
would navigate them (most-orienting first), not alphabetically. Never link a
document that wasn't selected or hasn't been written yet. A promised future
document breaks trust in every other link on the page. When the manifest
changes which children are selected, regenerate the index in the same pass.

A router never restates commands, flow steps, rules, configuration, ADR
rationale, or failure analysis. It never navigates readers into source files;
the detailed documents own implementation depth.

An entry is valid only when its child is selected, materialized, and its
relative link resolves from this index. A nested index links exactly one
parent index. Use a child link only when that child is part of this run. Do
not turn a missing child into a disabled link, a future-work note, or a prose
substitute.

**In compact layout, a folded child has no file of its own.** Its subject is a
`##` section inside the merged file at the group's `compact_target`, so link
`<merged file>#<section anchor>` — never the standard path, which compact never
materialized. From `docs/README.md` that means `product.md#overview`, not
`product/overview.md`. The manifest entry's `compact_members` lists exactly
which children were folded and into what. Linking the unmaterialized path is a
broken link and fails `scaffold_docs --audit`.

A folded child may be a dynamic instance, not a catalog document: a flow,
decision, concept, or runbook. Its `compact_members` entry carries the slug and
title that name its section, so the anchor is `flows.md#<slug>`. Children that
did not fold — a group's overflow past `COMPACT_SECTION_CAP`, and the fixed
tooling paths — keep their own paths and are linked normally.

If a group's child table grows past one screen, the group needs sub-grouping
(a nested index). Do not compress purposes into fragments.

## Empty state

When no detailed child is evidenced, replace the table with one honest
sentence saying so and when content will appear. Never emit a placeholder row
that names a document that does not exist.

This applies only to a section whose children were genuinely not selected in
this run — **not** to a collection folder whose children are dynamic. A
decisions, concepts, runbooks, contracts, migrations, or epics index is not
selected at all until one of its records is seeded. The tree then never
carries a folder whose only content is an index explaining its own emptiness.
If you are writing that page, the manifest is wrong: harvest the records or
drop the index. Do not write an apology for a folder that should not exist.

## Illustration

- **Form:** one sentence and one child table — nothing else.
- **Renders:** the child table; a router never earns a diagram of its own.
- **Trigger:** never — per
  [`../../references/illustration.md`](../../references/illustration.md),
  router documents use prose and links exclusively.

## Linking craft

Every row names the child's reader question, never its title restated. Write
each row as "who wants to know X → this document," not "see `foo.md`." A path
is never the visible link text. The contract's `## Owns / links` table, not
this section, says what each child owns and why this document only links to
it.
