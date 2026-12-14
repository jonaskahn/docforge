# Host neutrality

This file owns neutral vocabulary and forge-confinement. Generated prose must
not name a specific forge platform (GitHub, GitLab, Gitea, Forgejo, Bitbucket,
Azure Repos, SourceHut, or a self-hosted remote). Repos migrate, split, or get
acquired onto a different platform. Do not avoid forge features. **Confine
forge-specific knowledge to a small number of declared locations** so
migration is a bounded task.

## Vocabulary

Use the neutral term in all generated prose:

| Do not write | Write |
|---|---|
| GitHub issue, GitLab issue | the issue tracker |
| pull request, merge request | change request (or "pull/merge request" when both audiences read it) |
| GitHub Actions, GitLab CI, Jenkins | the CI pipeline |
| `.github/workflows/ci.yml` | the CI configuration (name the file only in `contributing/`) |
| GitHub Releases | the release process — see `docs/engineering/release.md` |
| CODEOWNERS | ownership — see `docs/contributing/ownership.md` |
| GitHub Security Advisory | the private disclosure channel |
| GitHub Discussions | the discussion forum |
| repo Wiki | `docs/` (do not split documentation across a wiki at all) |

The commands `git`, `git log`, `git blame`, `git tag`, and semantic version tags are safe: they are Git, not a forge.

## The confinement rule

Exactly four places may contain forge-specific detail. Everywhere else stays neutral.

**1. `docs/contributing/README.md`** — one clearly marked section:

```markdown
## Platform specifics
> This project is currently hosted on <platform>. This section is the only
> place in the documentation that depends on that; everything else is neutral.

- Issue tracker: <url>
- Change requests: <workflow, required approvals, merge strategy>
- CI: <where pipeline definitions live, how to read a failed run>
- Ownership rules: mirrored from `ownership.md` into <platform's native file>
```

**2. Forge-native configuration files at their required paths** — `.github/`, `.gitlab/`, `.gitea/`, `.forgejo/`, `Jenkinsfile`, `azure-pipelines.yml`. These are code, not documentation. They must live where the platform expects them. They should be *generated from* or *point at* the canonical Markdown in `docs/contributing/templates/`, not be the original.

**3. A single ownership file at the platform's required path** — derived from `docs/contributing/ownership.md`. That file stays the human-readable source of truth for *why* each area has its owner.

**4. `project.repository` in `.docforge/manifest.json`** — the web base, forge flavor, and permalink template every source link is built from. A reader who must open a file needs a working link, and a repository-relative link 404s in a generated static site. One declared host value keeps migration bounded: re-declare it and re-run; never hand-edit links across every document. Nothing else in the tree may name a forge or hardcode a host. Generated prose around a link still uses neutral vocabulary.

## Portable content choices

**Diagrams.** Mermaid illustrations follow [`illustration.md`](illustration.md) for complexity budgets, rendering, and fallback rules. Always precede a diagram with one or two sentences stating what it shows.

**Links between documents.** Relative paths (`../architecture/high-level.md`) work on the forge, in most editors, and in generated static sites. A hand-written absolute URL to the current host breaks on migration and on forks. Keep documentation links relative. Link generated documentation for related topics.

**Links into source.** A repository-relative link into source is *not* portable like a document link. It 404s in the rendered site; only `.md` targets resolve there. A source link is an absolute permalink built from the declared base in confinement location 4 and pinned to a commit. It is generated mechanically, never hand-written. Claim evidence still stays in provenance, and a private symbol is still never linked. [`evidence-presentation.md`](evidence-presentation.md) owns the form, and when a mention earns a link at all.

**Callouts.** Blockquote-based callouts are the only universally portable form:

```markdown
> **Warning:** this operation is not idempotent; a retry duplicates rows.
```

Platform-specific alert syntaxes (`> [!WARNING]`, `:::danger`, `{% hint %}`) render as literal noise on hosts that do not support them. Use them only if the project has committed to one platform and says so in the contributing docs.

**Anchors.** Heading-derived anchors differ subtly between renderers. For links that must not break, add an explicit anchor (`<a id="stable-name"></a>`) above the heading.

**Badges.** Status badges are host- and vendor-coupled. Keep them to the root `README.md`; after a migration, only one file needs fixing.

## Auditing for leakage

Before presenting, grep the generated documentation for forge names and platform-specific syntax. The scaffold script does this under `--audit`. By hand:

```bash
grep -rniE 'github|gitlab|bitbucket|gitea|forgejo|pull request|merge request' docs/ \
  --include='*.md' | grep -v 'docs/contributing/'
```

Every hit outside `docs/contributing/` is either a rewrite or a deliberate exception. Justify each exception in the response to the user.
