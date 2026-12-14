# Illustration

This reference owns visual form selection and illustration constraints. An
illustration compresses evidence; it never replaces the evidence-backed prose.
Every visual must be introduced or followed by prose that explains its point,
important relationships, and any exception a reader must understand.
Accessibility and renderers without visual support require this.

## Choose the smallest useful form

- Use prose when fewer than three elements or steps are involved.
- Use a Markdown table for enumerable facts with stable, repeated fields.
- Use an ASCII `text` fence for directory trees, layered stacks, record
  layouts, and timelines.
- Use an ASCII `text` fence for a short linear flow (at most four steps, no
  branch) when the reader's question is only what happens, in order, and a
  full diagram would add chrome, not information. Promote to Mermaid once a
  branch appears.
- Use a Mermaid `flowchart` for branching choices or relationship maps.
- Use a Mermaid `sequenceDiagram` when order across actors or systems matters.
- Use a Mermaid `journey` when the reader's question is how effort or
  satisfaction changes across an end-to-end process for one actor, not just
  the order of steps.
- Use a Mermaid `stateDiagram-v2` for lifecycle states and transitions.
- Use a Mermaid `erDiagram` for durable data relationships.

Only these forms. Mermaid documents `timeline`, `mindmap`, `sankey`, `treemap`,
and `C4` as experimental ("the syntax and properties can change in future
releases"). `architecture-beta` / `block-beta` still require a `-beta`
keyword. None of them is available here; a diagram that stops rendering on a
dependency bump is worse than the prose it replaced.

Do not turn a list into a diagram merely for decoration. If two forms could
work, choose the one that answers the reader's question with fewer elements.

## How many illustrations a document owes

**Count obligations, not pages.** A document owes one illustration per distinct
reader question it answers, drawn from the closed list its type declares. It
owes nothing for length. A long document does not earn a diagram by being long.
A short one does not lose the two it needs.

This cuts both ways:

- **Too few** is the common failure. A document that answers four questions
  with one picture leaves three unanswered. Splitting is always available and
  is the recommended remedy for density. Complexity goes into *more* diagrams,
  never into a bigger one.
- **Too many** measurably harms. An interesting-but-inessential visual is not
  neutral (seductive-detail effect, coherence principle). A diagram added to
  break up text costs the reader comprehension.

Test every candidate diagram with a question, never a quota: *which reader
question does this answer, that no other view here answers?* If there is no
such question, the diagram is decoration and must not be emitted. If no prose
paragraph could convey the same relationships, the diagram conveys nothing
either. Delete it; do not ship it.

Three practical consequences:

1. **Relevance over completeness.** Draw the important, surprising, risky,
   complex, or volatile parts. Leave out the normal, simple, and standardized.
2. **A representative selection, not a catalogue.** One to three runtime
   scenarios suit a deep-dive document, not one per code path.
3. **Every diagram is a maintenance liability.** An inaccurate diagram is worse
   than no diagram. Prefer the stable parts of a system. Retire a view that no
   longer answers a live question.

## Every illustration carries its own prose

A diagram is never the only carrier of a fact. Introduce or follow each one
with prose **adjacent to it**, not in a separate section. The prose states its
point, the relationships that matter, and any exception the reader must
understand.

This is not optional. Screen readers announce a Mermaid diagram as an
unordered jumble of node labels with no relationships. For those readers the
adjacent prose is the only content. New information must never appear only in
a picture.

Also give every Mermaid diagram an `accTitle:` and an `accDescr:`. They
become the rendered figure's accessible name and description.

## Make every illustration informative

A diagram can be well-formed (right form, budget respected, adjacent
prose present) and still fail to earn its place. Two rules close that
gap.

**Non-redundancy: a diagram beside a table must carry what the table
cannot.** What a table cannot carry is **topology, direction, ordering,
concurrency, and boundary crossing**. A diagram that re-renders the
adjacent table's rows (same entities, same one-to-one facts, no new
relationship) is decoration and must not be emitted. This is the relevance
test above, applied to the case that produces most decorative diagrams.
When a table and a diagram sit side by side, the table owns per-item
attributes and the diagram owns the relationships between items. Neither
substitutes for or restates the other.

**Descriptiveness: the specificity a diagram owes.** Every meaningful
relationship is directional and carries a specific active verb (above).
That requirement covers the whole figure, not only its edges:

- **Nodes** carry their role, and the technology or protocol where
  evidenced, not a bare name (e.g. `{{deployable block}} ·
  {{technology}}`, never just `{{deployable block}}`).
- **Edges** carry a specific active verb **and** the evidenced protocol
  or payload. Generic verbs (`calls`, `uses`, `sends`, `handles`) are
  not descriptive and do not satisfy this rule. State what the call
  does (`validates`, `enqueues`, `streams`, `invalidates`) and the channel
  it crosses on.
- **The non-obvious is what earns the diagram.** Surface boundary
  crossings, asynchrony, fan-out, and failure edges where evidence
  supports them. A diagram showing only the happy linear path restates
  the prose beside it and adds nothing.
- **`accTitle` / `accDescr` are specific.** The description names the
  actual relationships the diagram shows, not the diagram's type. For a
  screen-reader user (see "Every illustration carries its own prose"
  above) it is the *only* content. `accDescr: sequence diagram` fails
  that reader as surely as an empty one.

## Complexity budgets

The depth vocabulary is defined in
[`depth-and-audience.md`](depth-and-audience.md): Orientation, Working depth,
Deep dive, Reference, and Router. Catalog machine values include `orientation`,
`working`, `deep-dive`, `reference`, and `router`. `working` is a valid
`target_depth` and carries the eight-element Working depth budget. Apply the
Working depth budget to content about ordered behavior, important rules,
inputs/outputs, and common failures.

The budget bounds a single illustration. **There is no cap on how many
illustrations a document may carry.** Every illustration must earn its place
under "Choose the smallest useful form" above. Only that relevance test limits
the count. A document needing six diagrams for six distinct reader questions
should carry six.

| Depth | Bound per illustration |
|---|---|
| Orientation (`orientation`) | At most 5 meaningful elements |
| Working depth | At most 8 meaningful elements |
| Deep dive (`deep-dive`) | At most 12 meaningful elements |
| Reference (`reference`) | At most 12 meaningful elements |
| Router (`router`) | At most 12 meaningful elements |

Reference documents normally use tables. Use a relationship illustration
when lookup fields cannot express the relationship clearly. Router documents
normally use prose and links; their reader wants a destination, not a
picture. Both are form preferences, not quotas.

The catalog **declares** the views a document type owes, and the type's
writing-craft instruction restates them. `dominant_form` names the primary
form. `illustration_views` lists every view the type owes, each with the
reader question it answers. A written document must carry a diagram of each
declared view's form. The mechanical gate reports `illustration-coverage` when
one is missing, on a fresh run and on revise alike. It checks the *form*, so
an ASCII layout tree does not satisfy a declared `sequenceDiagram`.

A view may carry its own `depth`, which bounds that view alone. A high-level
container diagram is budgeted at working depth even though its document is
orientation depth. A real system's container view does not fit in five
elements, and dropping it is worse than sizing it correctly.

This file owns which forms exist, when each fits, and the budgets. The
declaration only names the views, never overrides them.

Split any illustration that exceeds its bound into linked views with one stated
question each. **Splitting is always available.** The resulting views are
additional illustrations; that is the intended outcome, not a violation.
Before splitting, check whether the content is enumerable, independent,
stable-field data: a roster of named items with repeated attributes and no
real sequence or branching. That shape belongs in a table, not a flow or
relationship diagram.

A sequence diagram also has at most 5 participants; a state diagram at most 8
named states; an ER diagram at most 8 entities; a journey diagram at most 4
sections.

## Mermaid constraints

- Use identifiers without spaces, such as `PaymentService`.
- Quote labels containing punctuation, spaces, or placeholder braces.
- Do not use the reserved identifiers `end`, `graph`, or `subgraph`, including
  as differently cased stand-alone IDs.
- Do not use `style`, `classDef`, colors, themes, or `click` directives.
- Keep direction and zoom consistent. Prefer `LR` for peer relationships and
  `TD` for ordered branching.
- Keep labels short and explain detail in the surrounding prose.
- Every meaningful relationship is directional and carries a specific active
  verb; include a protocol or channel when evidence establishes one.
- Prefer a second complementary form answering a different reader question to
  enlarging a diagram. Never use deprecated `stateDiagram` syntax.

Use stable semantic IDs even when the visible label is reader-facing:

```mermaid
flowchart LR
  Caller["{{Calling system}}"] --> Service["{{Owned service}}"]
  Service --> Store["{{Durable store}}"]
```

The prose around this scaffold must say what crosses each boundary and why the
relationship matters.

## ASCII constraints

Use a fenced `text` block, align content with spaces, and keep every line at or
below 100 characters. Use only these structural glyphs:

- trees: `│`, `├`, `└`, `─`;
- boxes and layered stacks: `┌`, `┐`, `└`, `┘`, `─`, `│`, `├`, `┤`, `┬`, `┴`;
- timelines and arrows: `─`, `│`, `├`, `└`, `>`.

Do not mix Unicode and ASCII substitutes for the same connector. Check the
rendered alignment in a monospace font. Labels may use ordinary text.
Connectors must come from the fixed set above.

```text
{{repository}}/
├── {{source directory}}/    {{one-line responsibility}}
└── {{test directory}}/      {{one-line responsibility}}
```

Follow the fence with a sentence explaining what the grouping reveals. Do not
assume indentation alone communicates ownership or runtime boundaries.

```text
{{trigger event}}
├─ {{condition A}} ──> {{step}} ──> {{outcome A}}
└─ {{condition B}} ──> {{step}} ──> {{outcome B}}
```

Follow the fence with a sentence stating that a single trigger fans out to
these outcomes and nothing branches further. A second-level branch, or a step
that must name its actor, signals promotion to a Mermaid flowchart or
sequenceDiagram.
