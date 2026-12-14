# Deep-dive frame

A shared completeness frame for every architecture explanation document. It is
not a heading checklist. Never add a fixed section merely to pad a document.
Every architecture explanation should answer each question below about the
subject it owns. Where an answer is material to the reader's decision, it
becomes content. Where a question is inapplicable, omit it. State
expected-but-unevidenced concerns as explicit evidence gaps; never drop them
silently and never pad them.

## The frame questions

- **What decision does this document support?** — the L0 claim: which
  decision, review, diagnosis, or risk judgment the reader comes to make.
- **What boundary does it own?** — where the subject's responsibility starts
  and ends, including explicit non-responsibilities.
- **What enters and leaves?** — inputs, outputs, public contracts, and
  adjacent systems.
- **What state changes?** — state, data, transaction, and consistency
  behavior when the subject holds any.
- **Which invariants must hold?** — what is always enforced, or deliberately
  absent, stated as absence-based facts.
- **How does the normal path execute?** — the significant runtime path with
  a successful outcome.
- **What fails, where is it contained, and how does recovery proceed?** —
  failure containment, retry, rollback, degradation, and escalation
  boundaries.
- **What can operators observe?** — observability signals and operational
  handoff.
- **What quality or change pressure shaped it?** — only when supported by
  requirements, limits, benchmarks, tests, or extension points.
- **Which facts remain unknown?** — explicit evidence gaps, never invented
  facts.
- **Which neighboring document owns excluded detail?** — route to the
  document that owns the detail this document leaves out.

## Applying the frame

Specialized architecture documents keep their own contracts and templates:
AI integration, persistence, data flow, state, lifecycle, networking,
triggers/jobs, model lifecycle, platform integration. Each applies this frame
where relevant to its subject. The completeness questions replace word-count
discipline. A document is deep enough when every material question is answered
from evidence. It is short enough when no inapplicable section was added to
look complete. Detail comes from semantic completeness (boundaries, mechanisms,
failures, invariants, runtime scenarios, quality drivers), never from a minimum
length.
