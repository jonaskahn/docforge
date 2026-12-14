"""Cross-file link and flag integrity for the cartridge's Markdown.

Two checks keep the "one owner per rule, everyone else links" discipline
honest:

1. Every relative Markdown link resolves to a file, every ``#anchor`` matches
   a heading's GitHub slug in its target, and every section name quoted right
   after a link (``[`x.md`](x.md) "Section"``) names a real heading there.
2. Every ``--flag`` named anywhere is defined in ``flags.md``, unless it is a
   shipped runtime script's own CLI option or one of the few third-party tool
   options in ``THIRD_PARTY_OPTIONS``. Flag tables are stricter: any row that
   opens with a flag must name a ``flags.md`` flag.

Scanned: ``README.md``, ``commands/*.md``, and every ``.md`` under
``skills/``, except generated-output scaffolds (``templates/`` folders,
``*.template.md``, the dashboard's Fumadocs ``template/``), ``node_modules``,
and ``CHANGELOG.md``. Template links resolve against a generated docs tree,
not the cartridge, so they cannot be checked here.
"""

from __future__ import annotations

import collections
import re
import unittest
from pathlib import Path

from _support import ROOT

SHARED_ROOT = ROOT / "skills" / "docforge" / "_shared"
FLAGS_MD = SHARED_ROOT / "flags.md"

# Options of third-party commands quoted in runtime examples — not Docforge
# skill flags and not options of a shipped launcher, so neither flags.md nor
# an argparse parser can define them. Keep this list small: every entry needs
# its reason.
THIRD_PARTY_OPTIONS = {
    "--prefix",  # npm --prefix <dashboard dir> (workflows/dashboard.md)
    "--diff-filter",  # git log --diff-filter (decision-records, documents README)
    "--include",  # grep --include example (host-neutrality.md)
    "--direction",  # GitNexus CLI (graph-source-gitnexus.md)
    "--flag",  # generic placeholder in tools.md ("`--flag` <value>")
}

FLAG_TOKEN = re.compile(r"(?<![\w-])--[a-z][a-z0-9-]*")
LINK = re.compile(r"(?<!!)\[(?:[^\[\]]|\[[^\]]*\])*\]\(([^)\s]+)\)")
QUOTED_SECTIONS = re.compile(
    r'[ \t]*\n?[ \t]*"([^"\n]+(?:\n[^"\n]+)?)"'
    r'((?:[ \t\n]*(?:and|,)[ \t\n]*"[^"\n]+(?:\n[^"\n]+)?")*)'
)
HEADING = re.compile(r"^#{1,6}[ \t]+(.*?)[ \t]*#*[ \t]*$", re.M)
FLAG_TABLE_ROW = re.compile(r"^\|\s*`(--[a-z][a-z0-9-]*)", re.M)


def scanned_files() -> list[Path]:
    files = []
    for path in (ROOT / "skills").rglob("*.md"):
        parts = set(path.parts)
        if parts & {"node_modules", "templates", "template"}:
            continue
        if path.name.endswith(".template.md") or path.name == "CHANGELOG.md":
            continue
        files.append(path)
    files.append(ROOT / "README.md")
    files.extend(sorted((ROOT / "commands").glob("*.md")))
    return files


def blank_fences(text: str) -> str:
    """Blank fenced code blocks, keeping every offset and line number."""
    out, fence = [], None
    for line in text.split("\n"):
        marker = re.match(r"^\s*(`{3,}|~{3,})", line)
        if fence:
            if marker and marker.group(1)[0] == fence[0] and len(marker.group(1)) >= len(fence):
                fence = None
            out.append(" " * len(line))
            continue
        if marker:
            fence = marker.group(1)
            out.append(" " * len(line))
            continue
        out.append(line)
    return "\n".join(out)


def blank_inline_code(text: str) -> str:
    """Blank inline code spans (a link written inside one is an example)."""
    chars, i, n = list(text), 0, len(text)
    while i < n:
        if text[i] != "`":
            i += 1
            continue
        j = i
        while j < n and text[j] == "`":
            j += 1
        run, k = j - i, j
        while True:
            k = text.find("`" * run, k)
            if k < 0:
                break
            if (k + run < n and text[k + run] == "`") or text[k - 1] == "`":
                while k < n and text[k] == "`":
                    k += 1
                continue
            break
        if k < 0 or re.search(r"\n\s*\n", text[j:k]):
            i = j
            continue
        for x in range(i, k + run):
            if chars[x] != "\n":
                chars[x] = " "
        i = k + run
    return "".join(chars)


def github_slug(heading: str) -> str:
    slug = heading.strip().lower()
    slug = re.sub(r"[^\w\- ]", "", slug)
    return slug.replace(" ", "-")


_HEADINGS: dict[Path, set[str]] = {}


def heading_slugs(path: Path) -> set[str]:
    if path not in _HEADINGS:
        seen: collections.Counter[str] = collections.Counter()
        slugs = set()
        for match in HEADING.finditer(blank_fences(path.read_text(encoding="utf-8"))):
            base = github_slug(match.group(1))
            count = seen[base]
            seen[base] += 1
            slugs.add(base if count == 0 else f"{base}-{count}")
        _HEADINGS[path] = slugs
    return _HEADINGS[path]


def runtime_script_options() -> set[str]:
    """Options the shipped Python launchers declare via argparse."""
    options: set[str] = set()
    for path in (SHARED_ROOT / "runtime").rglob("*.py"):
        source = path.read_text(encoding="utf-8")
        for call in re.finditer(r"add_argument\(([^)]*)\)", source):
            options.update(re.findall(r"['\"](--[a-z][a-z0-9-]*)['\"]", call.group(1)))
    return options


class LinkIntegrityTests(unittest.TestCase):
    maxDiff = None

    def test_relative_links_anchors_and_quoted_sections_resolve(self) -> None:
        problems = []
        for path in scanned_files():
            raw = path.read_text(encoding="utf-8")
            text = blank_inline_code(blank_fences(raw))
            for match in LINK.finditer(text):
                target = match.group(1)
                # External links, and placeholder targets in examples.
                if re.match(r"^[a-z]+:", target) or any(c in target for c in "{}<>$…"):
                    continue
                file_part, _, anchor = target.partition("#")
                dest = (path.parent / file_part).resolve() if file_part else path
                where = f"{path.relative_to(ROOT)}:{text[: match.start()].count(chr(10)) + 1}"
                if not dest.exists():
                    problems.append(f"{where}: {target} does not exist")
                    continue
                if not dest.is_file() or dest.suffix != ".md":
                    continue
                if anchor and anchor not in heading_slugs(dest):
                    problems.append(f"{where}: no heading for #{anchor} in {target}")
                quoted = QUOTED_SECTIONS.match(raw, match.end())
                if quoted and not anchor:
                    names = [quoted.group(1)] + re.findall(r'"([^"]+)"', quoted.group(2) or "")
                    for name in names:
                        if github_slug(" ".join(name.split())) not in heading_slugs(dest):
                            problems.append(f'{where}: no section "{" ".join(name.split())}" in {target}')
        self.assertEqual([], problems, "\n".join(problems))


class FlagIntegrityTests(unittest.TestCase):
    maxDiff = None

    def test_every_named_flag_is_defined_in_flags_md(self) -> None:
        defined = set(FLAG_TOKEN.findall(FLAGS_MD.read_text(encoding="utf-8")))
        allowed = defined | runtime_script_options() | THIRD_PARTY_OPTIONS
        problems = []
        for path in scanned_files():
            text = path.read_text(encoding="utf-8")
            # Mermaid ER edges such as `||--o{` are not flags.
            scan = re.sub(r"```mermaid.*?```", "", text, flags=re.S)
            for token in sorted(set(FLAG_TOKEN.findall(scan)) - allowed):
                problems.append(f"{path.relative_to(ROOT)}: {token} is not defined in flags.md")
            # A table row that opens with a flag is a flag definition: only
            # flags.md may own one, so its flag must be a flags.md flag.
            for token in FLAG_TABLE_ROW.findall(text):
                if token not in defined:
                    problems.append(
                        f"{path.relative_to(ROOT)}: flag table row for {token}, which flags.md does not define"
                    )
        self.assertEqual([], problems, "\n".join(problems))

    def test_third_party_allowlist_stays_in_use(self) -> None:
        """An allowlist entry no file needs any more is a stale exemption."""
        corpus = "\n".join(p.read_text(encoding="utf-8") for p in scanned_files())
        for option in THIRD_PARTY_OPTIONS:
            self.assertRegex(corpus, rf"(?<![\w-]){re.escape(option)}(?![\w-])", option)


if __name__ == "__main__":
    unittest.main()
