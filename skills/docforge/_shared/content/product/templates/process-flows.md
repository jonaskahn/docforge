# Process flows

_Last reviewed: {{YYYY-MM-DD}}_

Each business process the system runs, framed in business vocabulary and linked to the flow document that owns its steps. Source it from repository evidence; decisions link to `business-rules.md` rather than restating the condition.


### Flow: {{business name, e.g. "Order approval"}}

**Actor and trigger:** {{who starts it and what starts it}} — steps: [{{flow title}}](../../flows/{{flow-slug}}.md)

{{What the process achieves, in business vocabulary, in one or two sentences.
Do not list the flow's steps; the linked flow document owns them.}}

**Decisions a stakeholder recognises:** {{the business condition at each
decision}} — rule: [{{rule name}}](./business-rules.md#{{rule-slug}})

**Outcomes:** {{success and each unsuccessful outcome, with what is rejected,
deferred, or escalated}}

<!-- Repeat per flow. One `sections` entry per flow, id matching its heading anchor. -->
