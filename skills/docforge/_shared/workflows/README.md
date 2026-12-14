# Workflows

Procedures, split by invocation type. Each entrypoint's `SKILL.md`
"Load order" section owns load order
([`../../SKILL.md`](../../SKILL.md#load-order)). Its control files
start at [`../rules.md`](../rules.md).

## Load this when

Canonical workflow ownership: [`../ownership.md`](../ownership.md).

- Bare `/docforge` — no task, flags, tier, or typed document request →
  [intake.md](intake.md): discovery gate, brief, **two-turn scope
  questions**, confirmation gate, graph provider choice.
- A task with tier/profiles/flags already given, or continuing after intake
  confirmation → [planning.md](planning.md): inspection, tier/profile
  selection, dynamic discovery, architecture analysis phase and pack gate,
  manifest init, dry-run tree, plan checkpoint.
- Materializing the next document in `write_order`, or continuing an
  incomplete run → [writing.md](writing.md): execution card, evidence,
  scaffolding, provenance, status transitions, independent audit.
- `/docforge-revise` (`all` | `<area>` | `flow`), or update/refresh of a
  named document → [revision.md](revision.md):
  single-document update/refresh, the revise side of the flow pipeline,
  retirement, template conformance.
- Migration, the whole-tree gate, run completion, or a dashboard exemption
  → [validation.md](validation.md). Staleness verdicts →
  [`../references/provenance-tracking.md`](../references/provenance-tracking.md).
- The local dashboard (`dashboard.{py,js} start` / `status` / `stop`; see
  [`../runtime/dashboard/README.md`](../runtime/dashboard/README.md)) →
  [dashboard.md](dashboard.md): metadata reconcile, signatures,
  build-if-changed, serve, open.
- A script's exact flags, invocation form, or exit codes →
  [tools.md](tools.md).

Every flag of every entrypoint is defined in [`../flags.md`](../flags.md).
There is no `--resume` or `--status` skill flag — see
[`../flags.md`](../flags.md).

## Boundaries

Procedure only. `../references/` owns policy a procedure depends on.
[`../ownership.md`](../ownership.md) owns canonical file ownership. Link from
here, never restate.
