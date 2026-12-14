"""Whole-tree `duplicate-content` check: the same fact written in two documents.

Every fact has one owner (`content/fact-map.md`); every other document links
to it. This check is the deterministic backstop for that rule. It splits each
written, non-router document under a docs root into content units --
paragraphs, list items, and table rows -- and flags two documents that carry a
near-identical unit.

- Skipped: headings, fenced code blocks, HTML comments, YAML front matter,
  table separator rows, and link-only units (nothing left once links and
  URLs are removed). Units that still hold a `{{placeholder}}` are skipped too:
  an unfilled scaffold is its own finding.
- Normalized: a Markdown link or image becomes its text, then the unit is
  lowercased and reduced to its words (letters and digits).
- Units under 12 words are ignored: short lines ("See the setup guide.")
  repeat legitimately.
- Two units in different documents are duplicates when the Jaccard similarity
  of their 8-word shingle sets is at least 0.8.

Routers (`doc_roles.INDEX_TYPES`) are excluded: their one sentence and child
table are not facts. Legacy agent files (`doc_roles.is_legacy_agent_path`)
are ignored. One finding is reported per document pair.
"""

from __future__ import annotations

import re
from pathlib import PurePosixPath

from runtime.common.python.doc_roles import INDEX_TYPES, is_legacy_agent_path

SHINGLE_WORDS = 8
MIN_WORDS = 12
# Jaccard >= 4/5, compared as integers so both runtimes agree exactly.
JACCARD_NUMERATOR, JACCARD_DENOMINATOR = 4, 5
DOC_ROOTS = ("docs", "docs-portfolio")
WRITTEN = {"generated", "needs_review", "complete"}
EXAMPLE_WORDS = 10

FENCE_OPEN = re.compile(r"^ {0,3}(`{3,}|~{3,})")
HEADING = re.compile(r"^ {0,3}#{1,6}(?:\s|$)")
LIST_ITEM = re.compile(r"^\s*(?:[-*+]|\d+[.)])\s+")
BLOCKQUOTE = re.compile(r"^\s*(?:>\s?)+")
TABLE_SEPARATOR = re.compile(r"^\|?[\s:|-]+\|?$")
MD_LINK = re.compile(r"!?\[([^\]]*)\]\([^)]*\)")
URL = re.compile(r"<https?://[^>]*>|https?://\S+")
PLACEHOLDER = re.compile(r"\{\{[^}]+\}\}")
WORD = re.compile(r"[^\W_]+")


def _visible(line: str, in_comment: bool) -> tuple[str, bool]:
    """The part of `line` outside HTML comments, and whether a comment is
    still open at its end."""
    out = []
    rest = line
    while rest:
        if in_comment:
            end = rest.find("-->")
            if end < 0:
                return "".join(out), True
            rest = rest[end + 3:]
            in_comment = False
            continue
        start = rest.find("<!--")
        if start < 0:
            out.append(rest)
            break
        out.append(rest[:start])
        rest = rest[start + 4:]
        in_comment = True
    return "".join(out), in_comment


def raw_units(text: str) -> list[str]:
    """Paragraphs, list items, and table rows of `text`, in reading order."""
    lines = text.replace("\r\n", "\n").split("\n")
    start = 0
    if lines and lines[0].strip() == "---":
        for index in range(1, len(lines)):
            if lines[index].strip() == "---":
                start = index + 1
                break
    units: list[str] = []
    current: list[str] = []
    kind = None
    fence = None
    in_comment = False

    def flush() -> None:
        nonlocal current, kind
        if current:
            units.append(" ".join(current))
        current, kind = [], None

    for line in lines[start:]:
        if fence is not None:
            match = FENCE_OPEN.match(line)
            if match and match.group(1)[0] == fence[0] and len(match.group(1)) >= len(fence) and not line.strip()[len(match.group(1)):].strip():
                fence = None
            continue
        if not in_comment:
            match = FENCE_OPEN.match(line)
            if match:
                flush()
                fence = match.group(1)
                continue
        visible, in_comment = _visible(line, in_comment)
        stripped = visible.strip()
        if not stripped:
            flush()
            continue
        if HEADING.match(visible):
            flush()
            continue
        if stripped.startswith("|"):
            flush()
            if TABLE_SEPARATOR.match(stripped):
                continue
            cells = [cell.strip() for cell in stripped.strip("|").split("|")]
            units.append(" ".join(cell for cell in cells if cell))
            continue
        item = LIST_ITEM.match(visible)
        if item:
            flush()
            current, kind = [visible[item.end():].strip()], "list"
            continue
        if kind == "list" and visible[:1].isspace():
            current.append(stripped)
            continue
        if kind == "list":
            flush()
        quoted = BLOCKQUOTE.sub("", stripped).strip()
        if quoted:
            current.append(quoted)
            kind = "paragraph"
    flush()
    return units


def unit_words(unit: str) -> list[str] | None:
    """The normalized words of one unit, or None when the unit is skipped."""
    if PLACEHOLDER.search(unit):
        return None
    without_links = URL.sub(" ", MD_LINK.sub(" ", unit))
    if not WORD.findall(without_links):
        return None
    words = WORD.findall(URL.sub(" ", MD_LINK.sub(r"\1", unit)).lower())
    if len(words) < MIN_WORDS:
        return None
    return words


def shingles(words: list[str]) -> set[str]:
    return {" ".join(words[index:index + SHINGLE_WORDS]) for index in range(len(words) - SHINGLE_WORDS + 1)}


def comparable(doc: dict) -> bool:
    if doc.get("type") in INDEX_TYPES or doc.get("status") not in WRITTEN:
        return False
    if is_legacy_agent_path(doc["path"]):
        return False
    parts = PurePosixPath(doc["path"]).parts
    return bool(parts) and parts[0] in DOC_ROOTS


def duplicate_content_defects(docs: list[dict], texts: dict[str, str]) -> list[str]:
    paths = sorted({doc["path"] for doc in docs if comparable(doc) and doc["path"] in texts})
    units: list[tuple[str, list[str], set[str]]] = []
    for path in paths:
        for unit in raw_units(texts[path]):
            words = unit_words(unit)
            if words is not None:
                units.append((path, words, shingles(words)))
    index: dict[str, list[int]] = {}
    for number, (_, _, unit_shingles) in enumerate(units):
        for shingle in sorted(unit_shingles):
            index.setdefault(shingle, []).append(number)
    pairs: dict[tuple[str, str], dict] = {}
    for number, (path, words, unit_shingles) in enumerate(units):
        shared: dict[int, int] = {}
        for shingle in unit_shingles:
            for other in index[shingle]:
                if other > number and units[other][0] != path:
                    shared[other] = shared.get(other, 0) + 1
        for other in sorted(shared):
            common = shared[other]
            union = len(unit_shingles) + len(units[other][2]) - common
            if JACCARD_DENOMINATOR * common < JACCARD_NUMERATOR * union:
                continue
            key = (path, units[other][0])
            if key not in pairs:
                pairs[key] = {"count": 0, "example": " ".join(words[:EXAMPLE_WORDS])}
            pairs[key]["count"] += 1
    return [
        f'{left} <-> {right}: {entry["count"]} near-identical passage(s), e.g. "{entry["example"]} ..."'
        for (left, right), entry in sorted(pairs.items())
    ]
