# `changelog`

**Reader question** — "What changed between the version I have and the one I'm moving to?"

| Mode | Depth | Shape |
|---|---|---|
| Reference | reference | entry-catalog |

## Must present

| # | Element | At | Done wrong |
|---|---|---|---|
| 1 | The entry envelope: every released version carries a version number and release date | lead | an entry with no date |
| 2 | Compatibility changes, migrations, security fixes, and required actions, ordered before general enhancements within an entry | per entry | a breaking change buried under routine enhancements |
| 3 | Only material user-visible changes, translated from history, not every commit | per entry | a refactor, test change, or dependency bump listed with no behavior change |
| 4 | A link to the owning guide when a change needs procedure depth | per entry | migration steps written out in the changelog itself |

## Keep out

| Not here | Lives in |
|---|---|
| Unreleased or aspirational items | nowhere — wait for the release |
| A merged-but-unshipped change presented as released | nowhere — infer a release from a tag, never from a commit |
| The product-facing framing of a release's impact | `po_release_notes` |
| Migration or versioning procedure | `migration`, `api_versioning` |

## Owns / links

| Owns | Links to | Because |
|---|---|---|
| Released versions, dates, user-visible changes, compatibility notes; the one release history | `po_release_notes` | the product-facing framing of released impact is owned there; it links here per entry |
| A change needing procedure depth | the owning guide (`migration`, `api_versioning`) | linked, never embedded |
