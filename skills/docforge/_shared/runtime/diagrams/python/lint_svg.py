#!/usr/bin/env python3
"""Lint a Docforge diagram SVG against the illustration contract.

Checks (one finding per rule, each with a fix):
  parse         standalone well-formed XML with the SVG namespace
  a11y          role="img", aria-labelledby -> <title> (first child) + <desc>
  safety        no <script>, on* handlers, <foreignObject>, external href/url()
  motion        a motion layer exists, is aria-hidden, and a
                prefers-reduced-motion block disables it
  resting-frame no animation hides semantic content (nodes, edges, labels)
  orthogonal    every connector segment is horizontal or vertical
  budget        semantic node count within the declared depth budget
  focal         at most 2 focal elements
  size          file at most 64 KiB

Usage:
    lint_svg.py <file.svg> [--depth working] [--json]
Exit code 0 when clean, 1 when any finding is reported.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

NS = "http://www.w3.org/2000/svg"
XLINK = "http://www.w3.org/1999/xlink"
BUDGET = {"orientation": 5, "working": 8, "deep-dive": 12, "reference": 12, "router": 12}
MAX_FOCAL = 2
MAX_BYTES = 64 * 1024
SEMANTIC_CLASSES = ("node", "edge", "name", "sub", "elabel", "life")

_CMD = re.compile(r"([MLHVQCSTAZmlhvqcstaz])([^MLHVQCSTAZmlhvqcstaz]*)")
_NUM = re.compile(r"-?\d*\.?\d+(?:e-?\d+)?")


def _tag(el: ET.Element) -> str:
    return el.tag.split("}", 1)[-1]


def _classes(el: ET.Element) -> set[str]:
    return set((el.get("class") or "").split())


def _segments(d: str) -> list[tuple[tuple[float, float], tuple[float, float]]]:
    """Straight segments of an absolute M/L/H/V/Q path; Q corners are skipped (elbows)."""
    segs, cur, start = [], (0.0, 0.0), (0.0, 0.0)
    for cmd, args in _CMD.findall(d):
        nums = [float(n) for n in _NUM.findall(args)]
        if cmd == "M":
            cur = start = (nums[0], nums[1])
            for i in range(2, len(nums) - 1, 2):
                nxt = (nums[i], nums[i + 1]); segs.append((cur, nxt)); cur = nxt
        elif cmd == "L":
            for i in range(0, len(nums) - 1, 2):
                nxt = (nums[i], nums[i + 1]); segs.append((cur, nxt)); cur = nxt
        elif cmd == "H":
            for x in nums:
                nxt = (x, cur[1]); segs.append((cur, nxt)); cur = nxt
        elif cmd == "V":
            for y in nums:
                nxt = (cur[0], y); segs.append((cur, nxt)); cur = nxt
        elif cmd == "Q":
            cur = (nums[-2], nums[-1])
        elif cmd in "Zz":
            segs.append((cur, start)); cur = start
        else:  # curves and relative commands are not part of the contract
            segs.append(((float("nan"), 0.0), (0.0, float("nan"))))
    return segs


def lint(path: Path, depth: str = "working") -> list[dict]:
    findings: list[dict] = []

    def add(rule: str, msg: str, fix: str) -> None:
        findings.append({"rule": rule, "message": msg, "fix": fix})

    raw = path.read_bytes()
    if len(raw) > MAX_BYTES:
        add("size", f"{len(raw)} bytes exceeds {MAX_BYTES}", "split the view or drop decorative layers")
    text = raw.decode("utf-8", errors="replace")
    try:
        root = ET.fromstring(raw)
    except ET.ParseError as exc:
        add("parse", f"not well-formed XML: {exc}", "re-render from the spec")
        return findings
    if root.tag != f"{{{NS}}}svg":
        add("parse", "root element is not <svg> in the SVG namespace", 'add xmlns="http://www.w3.org/2000/svg"')
        return findings

    # a11y
    sid = root.get("id") or ""
    if root.get("role") != "img":
        add("a11y", '<svg> lacks role="img"', 'set role="img" on the root')
    children = [c for c in root if isinstance(c.tag, str)]
    if not children or _tag(children[0]) != "title":
        add("a11y", "<title> is not the first child of <svg>", "move <title> before <style>/<defs>")
    title = root.find(f"{{{NS}}}title")
    desc = root.find(f"{{{NS}}}desc")
    labelled = (root.get("aria-labelledby") or "").split()
    for el, name in ((title, "title"), (desc, "desc")):
        if el is None or not (el.text or "").strip():
            add("a11y", f"<{name}> missing or empty", f"fill <{name}> with the figure's {name}")
        elif el.get("id") not in labelled:
            add("a11y", f"aria-labelledby does not reference <{name}>", f"add the {name} id to aria-labelledby")
        elif el.get("id") in {"title", "desc"} or (sid and not el.get("id", "").startswith(sid + "-")):
            add("a11y", f"<{name}> id is not prefixed with the diagram id", f"use id='{sid}-{name}'")
    if desc is not None and (desc.text or "").strip().lower().endswith(" diagram"):
        add("a11y", "<desc> names the diagram type, not its relationships", "describe what connects to what")

    # safety
    for el in root.iter():
        t = _tag(el)
        if t in {"script", "foreignObject", "iframe", "embed", "object", "image"}:
            add("safety", f"forbidden element <{t}>", "remove it; diagrams are pure vector")
        for k, v in el.attrib.items():
            key = k.split("}", 1)[-1]
            if key.lower().startswith("on"):
                add("safety", f"event handler attribute {key} on <{t}>", "remove it")
            if key == "href" and not v.startswith("#"):
                add("safety", f"external reference {v!r} on <{t}>", "use same-document #id references only")
    if re.search(r"url\(\s*['\"]?(?!#)", text):
        add("safety", "external url() in styles", "use same-document url(#id) only")
    if re.search(r"@import|@font-face", text):
        add("safety", "@import/@font-face in styles", "use the system font stacks only")

    # motion
    motion = [el for el in root.iter() if "motion" in _classes(el)]
    if not motion:
        add("motion", "no motion layer (class='motion')", "add at least one of pulse|draw|breathe|order")
    else:
        for el in motion:
            if el.get("aria-hidden") != "true":
                add("motion", "motion layer is not aria-hidden", 'set aria-hidden="true" on the motion group')
    if not re.search(r"@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)", text):
        add("motion", "no prefers-reduced-motion: reduce block", "add the reduced-motion block that hides .motion")

    # resting frame: semantic elements must never be animated
    styles = "".join((el.text or "") for el in root.iter(f"{{{NS}}}style"))
    for cls in SEMANTIC_CLASSES:
        if re.search(rf"\.{cls}\b[^{{}}]*\{{[^}}]*animation", styles):
            add("resting-frame", f"semantic class .{cls} is animated", "animate a decorative overlay instead")
    for el in root.iter():
        if _tag(el) in {"animate", "animateMotion", "animateTransform", "set"}:
            parent_hidden = any(el in list(m.iter()) for m in motion)
            if not parent_hidden:
                add("resting-frame", f"<{_tag(el)}> outside the motion layer", "move it into the .motion group")

    # orthogonal connectors
    for el in root.iter(f"{{{NS}}}path"):
        if "edge" not in _classes(el):
            continue
        for (ax, ay), (bx, by) in _segments(el.get("d", "")):
            if ax != ax or by != by or (abs(ax - bx) > 0.5 and abs(ay - by) > 0.5):
                add("orthogonal", f"diagonal or curved segment on edge {el.get('data-edge', el.get('id'))}",
                    "route with horizontal/vertical segments and rounded elbows")
                break

    # budget + focal
    nodes = [el for el in root.iter() if el.get("data-node")]
    kind = root.get("data-docforge-diagram", "")
    limit = BUDGET.get(depth, 8)
    if kind not in {"sequence", "layers", "timeline", "journey"} and len(nodes) > limit:
        add("budget", f"{len(nodes)} nodes exceeds the {depth} budget of {limit}", "split into linked views")
    focal = [el for el in root.iter() if {"focal"} <= _classes(el) and ({"node"} & _classes(el))]
    if len(focal) > MAX_FOCAL:
        add("focal", f"{len(focal)} focal nodes (max {MAX_FOCAL})", "keep the accent for the 1-2 nodes the reader must notice")
    return findings


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("files", nargs="+")
    ap.add_argument("--depth", default="working", choices=sorted(BUDGET))
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args(argv)
    report = {f: lint(Path(f), a.depth) for f in a.files}
    bad = any(report.values())
    if a.json:
        print(json.dumps({"ok": not bad, "files": report}, indent=2, ensure_ascii=False))
    else:
        for f, fs in report.items():
            for x in fs:
                print(f"{f}: [{x['rule']}] {x['message']} -> {x['fix']}")
        if not bad:
            print(f"ok: {len(a.files)} file(s) clean")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
