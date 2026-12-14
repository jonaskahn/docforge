# `engineering_compact`

**Reader question** — "How is this repository built, tested, and released?"

| Mode | Depth | Shape |
|---|---|---|
| Explanation | orientation | merged-section-spine |

## What this file merges

| Member | At |
|---|---|
| `engineering_index` | spine |
| `setup_guide` | spine |
| `testing_guide` | spine |
| `conventions` | diligence (`conventions_source`) |
| `release_guide` | diligence |
| `data_quality` | spine + data-pipeline |
| `library_publishing` | spine + library-sdk |
| `web_styling` | spine + website, web-app |

## Must present

| # | Element | At | Done wrong |
|---|---|---|---|
| 1 | One intro sentence: which questions this file answers and for whom | lead | generic style advice with no repository evidence; a fact a member section owns, previewed here |
| 2 | Scope and boundaries, linking every unmerged document in this folder | `## Scope and boundaries` | a link to an unmaterialized path |
| 3 | Setup instructions, verified end to end | `## Setup` | a step with no checkable outcome |
| 4 | Testing instructions | `## Testing` | a test command that was never run |
| 5 | At Diligence: evidenced conventions, when a conventions source exists | `## Conventions` | a convention invented with no source |
| 6 | At Diligence: the release procedure | `## Release` | a release step the member contract keeps out |

## Keep out

| Not here | Lives in |
|---|---|
| Commands or rules a member contract keeps out | that member's own document |
| Generic style advice with no repository evidence | nowhere — omit, not invent |
| Direct source-file navigation | provenance |

## Owns / links

| Owns | Links to | Because |
|---|---|---|
| Section introduction, scope, and every selected member's content | every unmerged document in `docs/engineering/` | the fold covers only tier- and profile-selected members; the rest keep their own paths |
| Nothing a folded member owns beyond hosting it | `engineering.md#<section anchor>` | a folded member has no own file; its contract's links resolve inside this file |
