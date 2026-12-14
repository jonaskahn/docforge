# Contract-system / economic-invariants writing craft

Covers `contract_system` and `economic_invariants`, profile-gated to
repositories with on-chain contracts. Use the trust-boundary and invariant
framing of manual smart-contract audits (Trail of Bits, ConsenSys Diligence
style): map the system boundary and trust assumptions before individual
mechanisms, then state what must always hold.

- For contract-system: name every contract, its storage layout at reader level
  (not a field-by-field dump), which authorities can call its privileged
  functions, which network(s) it is deployed to, and its upgrade boundary —
  immutable, proxy-upgradeable, or governance-gated — stated plainly.
- For economic-invariants: state each invariant as a fact that must always
  hold ("total minted never exceeds total collateral locked"). Then state the
  enforcing mechanism and what would have to fail for it to break.
- Never render an unsupported audit verdict ("this contract is safe"). State
  evidence and accepted residual risk instead, as `threat-model` does. Never
  include a private key or a fabricated address — placeholders only.
- Keep the paired views distinct: `contract_system` owns the contract,
  network, storage, authority, and upgrade inventory; `economic_invariants`
  owns each invariant, enforcement mechanism, break condition, and evidence
  status. Link inventory rows to invariant identifiers, not restating them.
  Link accepted risks to the threat model.
- Network, authority, upgrade, and governance claims require deployment or
  governance evidence. Absent evidence is an explicit unknown, never a safety
  conclusion.

## Illustration

- **Form:** tables and prose; a Mermaid `erDiagram` or `flowchart` only for
  contract-to-contract call relationships that prose cannot carry cleanly.
- **Renders:** the call relationships among contracts — otherwise the
  inventory tables and invariant statements.
- **Trigger:** only when contract-to-contract call relationships cannot be
  read as prose, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Linking craft

`contract_system` voice follows `architecture`'s row in
[`voice.md`](../../references/voice.md); `economic_invariants` voice follows
`security`'s row. Link an inventory row to its invariant identifier by name
("enforced by `INV-03`"), never a bare "see economic-invariants." Each
contract's `## Owns / links` table, not this section, says what each side of a
link owns.
