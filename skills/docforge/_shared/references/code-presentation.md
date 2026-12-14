# Code presentation

Fenced blocks hold material readers run, copy, inspect as a contract, or read
as a diagram. **Never** a container for explanatory prose, source citations, or
lists of implementation locations.

## Policy

- `contract-only` permits diagrams, literal output, schemas, configuration,
  and commands the document contract requires.
- `task-focused` also permits the smallest verified example that completes or
  verifies the reader's task.
- **Never** paste repository implementation as proof of a claim. Ground the
  claim in provenance; explain the behavior in prose.
- Introduce every fence with a sentence. Use a language tag. Keep expected
  output in a separate `text docforge-role=output` fence.
- A document contract may require a command, payload, or diagram even when the
  audience default is `contract-only`.

## Fence roles

Let the language set the role: `bash`/`sh` for commands, `mermaid` for
diagrams, a concrete source or configuration language for a consumer-facing
example. Use `docforge-role=` only when the language is ambiguous:

| Role | Use for |
|---|---|
| `command` | executable shell or PowerShell steps |
| `code` | consumer-facing implementation examples |
| `config` | settings required for an action |
| `output` | captured or expected command output |
| `diagram` | Mermaid diagrams |
| `structure` | trees, timelines, and record layouts |
| `markup` | literal Markdown examples |

The linter flags prose-like content in a `command`, `code`, `diagram`, or
`structure` fence as a defect when it is clearly not literal output or markup.
