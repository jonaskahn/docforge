# {{TITLE}}

_Last reviewed: {{YYYY-MM-DD}}_

{{One sentence: which questions this file answers and for whom. Facts
belong to the sections below; do not preview them here.}}

## Scope and boundaries

{{What belongs in the business-analyst views, and what is owned by an
adjacent section instead. Name the neighbouring sections so a reader who
landed here by mistake can route themselves away. Link any document in this
folder that this file does not merge.}}

## Process flows

{{One subsection per business process: the actor, what triggers it, the steps
in business language, the decision points, the exceptions, and the outcome.
Link the owning technical flow rather than reproducing its call chain.}}

## Business rules

| Rule | Statement | Trigger | Outcome | Exceptions | Enforced in |
|---|---|---|---|---|---|
| {{BR-001}} | {{plain-language statement}} | {{when it applies}} | {{what it produces}} | {{carve-outs}} | {{evidence}} |

{{Each rule stated once here. A process flow that applies a rule links to its
row instead of restating it. Do not list a rule inferred only from a name.}}

## Requirements traceability

| Requirement | Owning rule / flow | Implementation | Test | Status |
|---|---|---|---|---|
| {{requirement, with its evidence}} | {{BR-001 / flow}} | {{evidence}} | {{evidence}} | {{met / partial / unmet}} |

{{Only requirements the repository evidences. Never invent a ticket
identifier to fill a row.}}
