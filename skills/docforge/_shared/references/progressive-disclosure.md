# Progressive disclosure

This reference owns **ordering**: the sequence in which a document reveals
detail. [`depth-and-audience.md`](depth-and-audience.md) owns how much detail a
document carries. This file owns what comes first. A document with the right
facts at the right depth still fails its reader if the answer comes last.

## The levels

Every document uses these four altitudes. This file does not fix the travel
order; the shape does (see Scope and
[`document-shapes.md`](document-shapes.md)). The meaning of each altitude is
fixed for every document, regardless of shape. The levels are not headings.
Each type's template owns its section names, and its shape owns their order.
A level is the altitude a section is written at.

| Level | Carries | The reader who stops here |
|---|---|---|
| **L0 — Answer** | What this is, what it produces, and what a reader can now rely on. One governing statement, before any mechanism. | Can decide whether this is the document they need, and can state the outcome correctly. |
| **L1 — Shape** | The whole subject in one pass, complete but shallow: the ordered steps, the container map, the register of parts. Every item named; no item explained. | Can describe the whole thing end to end and knows every part exists. What they learned is incomplete, never wrong. |
| **L2 — Detail** | Per-item depth: branch conditions, failure handling, component contracts, invariants, observability. | Has lost detail on the items below where they stopped, never a corrected understanding of the ones above. |
| **L3 — Boundary** | Where this document stops: what it deliberately does not cover, who owns the rest, and the rationale links. | Knows which document answers what they still want. |

## The rules

1. **Answer first.** The governing fact (the outcome, the guarantee, the
   capability the system owns) appears at L0, never only at the bottom. A
   reader must not have to reach the last section to learn what the subject
   produces.
2. **Complete before deep.** Name every item at L1 before explaining any item at
   L2. Never explain the first item fully and then introduce the second.
3. **Never mix levels.** An L1 section must not sprout L2 detail for one
   favoured item. If a step needs a paragraph, put it at L2 under its own
   sub-heading. This is the prose form of the zoom-consistency rule
   [`illustration.md`](illustration.md) applies to diagrams: detail that does
   not belong at this altitude goes to the next one.
4. **Order by consequence.** Within L2, order items by how often they occur or
   by blast radius, most consequential first. Not by code order, not
   alphabetically.
5. **State everything once.** The guarantee appears at L0 and is not
   repeated at L3 or anywhere else in the document. A reader who stops at L0
   is correct because the answer came first, not because it returns at the
   end. L3 carries only the boundary: what this document does not cover and
   which document owns the rest. Across documents,
   [`document-composition.md`](document-composition.md) and the ownership
   table in [`../content/fact-map.md`](../content/fact-map.md) govern single
   ownership.

## The stop test

At every level boundary, ask: *a reader who stops reading here — is what they
now believe true, and is it enough to act on at this altitude?* If stopping
after L1 leaves a wrong impression, not a partial one, the ordering is broken.
Something at L2 corrects L1 instead of extending it. Move the correction
higher.

The independent audit applies this acceptance test; see
[`document-audit.md`](document-audit.md).

## Scope

Every document uses these altitudes. The ladder is not a section list. It
is what a piece of content *is*: a governing answer, the whole subject in one
shallow pass, per-item depth, or the boundary. Each shape in
[`document-shapes.md`](document-shapes.md) declares how it instantiates
them: what its L1 pass consists of, which levels it carries, and the travel
order. A contract's `Must present` table assigns every element an altitude in
its `At` column. That column uses this vocabulary and no other.

`answer-first` travels the levels in file order, L0 to L3. The five rules
above apply to it literally. Other shapes reorder or thin the same four
altitudes; they do not escape them:

- `lookup` carries an L0 read-rule (the key, the ordering that serves it,
  any precedence that changes an answer) and an L2 body with no true L1
  pass. The table's own columns are the L1. This split catches a row that is
  wrong without the read-rule.
- `diagnostic-path` puts harm reduction at L0, before the reader understands
  the cause. Its L1 is a branch map, not an ordered list.
- `router` owns no L2 fact at all. Its ladder is one introductory sentence
  (L0) and one table of children, one line each (L1).
  [`../content/shared/folder-index.instruction.md`](../content/shared/folder-index.instruction.md)
  `## Top-down shape` governs routers; this file defers to it.
- `fixed-frame` is exempt outright. An external standard fixes the section
  order. Reordering to put a governing claim first would break conformance.

Every other shape (`ordered-narrative`, `executable-procedure`,
`entry-catalog`, `coverage-matrix`, `merged-section-spine`) travels the same
four altitudes in file order. `document-shapes.md` states what each one's L1
pass consists of.

## What this file does not decide

It sets no word counts and no section lengths. Level discipline is the lever;
length is not. Growing a section does not improve a document; only putting
the right altitude in it does.
[`depth-and-audience.md`](depth-and-audience.md)'s "promote rather than pad"
still holds. It does not decide which shape a document uses, or how that
shape orders these altitudes. [`document-shapes.md`](document-shapes.md)
does.
