# {{Topic}} — {{audience: for a Business Analyst | for an engineer | for a Product Owner}}

_Last reviewed: {{YYYY-MM-DD}}_

> Depth for one reader. The plain overview and every critical notice live in
> [README.md](README.md); this file adds detail, it does not repeat the overview.

{{Write only what this reader needs and no other file already owns. Describe logic and
behaviour in prose. Reference files/modules by path; never paste code, never link a line
number, never hang a claim on an internal symbol a refactor would rename.}}

<!--
Shape by audience — keep the one that applies, delete the rest:

business-analyst.md
  ### Rules applied here
  - [{{rule name}}]({{relative path to business-rules.md}}#{{rule-slug}})
    — applied at {{the step of this topic that applies it}}
  The rule catalog (`ba_business_rules`, or its fact-ledger fallback) owns each
  rule's statement, exceptions, and enforcement; this file names where the rule
  bites and links, never restating it.

engineering.md
  ## Mechanism        how it actually works, step by behaviour
  ## Data model       what is stored/passed, described — not schema pasted from code
  ## Invariants       what is deliberately absent or always true, and why
  ## Failure modes    what breaks, how it degrades, what recovers it
  ## Trade-offs       what was optimised for, what was given up

product-owner.md
  ## Value            what outcome this delivers, for whom
  ## Metrics          the KPI it moves and the target → link success-metrics.md
  ## Release framing  how it reaches users; link roadmap/release-notes, don't restate dates
-->
