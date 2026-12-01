"""Animated SVG diagrams: spec validation, deterministic rendering, and the
lint contract (accessibility, safety, motion, resting frame, orthogonality)."""

from __future__ import annotations

import copy
import re
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

import _support  # noqa: F401  (puts the cartridge on sys.path)
from runtime.diagrams.python import lint_svg, render_diagram as rd

NS = "{http://www.w3.org/2000/svg}"

FLOW = {
    "id": "request-path", "type": "flow", "title": "Request path",
    "description": "The gateway authenticates requests; the API reads the cache and enqueues jobs.",
    "motion": ["pulse", "draw", "breathe"],
    "nodes": [
        {"id": "gw", "label": "Gateway", "sub": "nginx"},
        {"id": "api", "label": "Orders API", "focal": True},
        {"id": "cache", "label": "Cache", "kind": "store"},
        {"id": "worker", "label": "Worker", "kind": "async"},
    ],
    "edges": [
        {"from": "gw", "to": "api", "label": "authenticates", "focal": True},
        {"from": "api", "to": "cache", "label": "reads"},
        {"from": "api", "to": "worker", "label": "enqueues", "style": "dashed"},
        {"from": "worker", "to": "api", "label": "reports status"},
    ],
}
SEQ = {
    "id": "refresh", "type": "sequence", "title": "Token refresh",
    "description": "The client retries after the auth service issues a new token.",
    "motion": ["order"],
    "nodes": [{"id": "c", "label": "Client"}, {"id": "a", "label": "Auth"}],
    "edges": [{"from": "c", "to": "a", "label": "refreshes token"},
              {"from": "a", "to": "c", "label": "issues token", "style": "dashed"}],
}
LAYERS = {"id": "stack", "type": "layers", "title": "Layers",
          "description": "Handlers depend on services, which depend on repositories.",
          "motion": ["order"], "items": [{"label": "Handlers"}, {"label": "Services"}, {"label": "Repos"}]}
TIMELINE = {"id": "rel", "type": "timeline", "title": "Release",
            "description": "A change moves from merge to canary to full rollout.",
            "items": [{"label": "Merge"}, {"label": "Canary", "focal": True}, {"label": "Rollout"}]}
JOURNEY = {"id": "onboard", "type": "journey", "title": "Onboarding",
           "description": "Satisfaction drops at verification and recovers at first value.",
           "motion": ["order"],
           "items": [{"label": "Sign up", "score": 4}, {"label": "Verify", "score": 2},
                     {"label": "First value", "score": 5}]}
ALL = [FLOW, dict(FLOW, id="request-td", direction="TD"), SEQ, LAYERS, TIMELINE, JOURNEY,
       dict(FLOW, id="states", type="state"), dict(FLOW, id="ents", type="entity")]


def render_to(tmp: Path, spec: dict) -> Path:
    out = tmp / f"{spec['id']}.svg"
    out.write_text(rd.render(spec), encoding="utf-8")
    return out


class SpecValidation(unittest.TestCase):
    def test_valid_specs_pass(self):
        for spec in ALL:
            with self.subTest(spec["id"]):
                self.assertEqual(rd.validate(spec), [])

    def test_generic_verb_rejected(self):
        s = copy.deepcopy(FLOW)
        s["edges"][1]["label"] = "calls"
        self.assertTrue(any("generic verb" in e for e in rd.validate(s)))

    def test_type_named_description_rejected(self):
        self.assertTrue(any("description" in e for e in rd.validate(dict(FLOW, description="flow diagram"))))

    def test_budget_enforced_per_depth(self):
        s = copy.deepcopy(FLOW)
        s["depth"] = "orientation"
        s["nodes"] += [{"id": f"n{i}", "label": f"N{i}"} for i in range(3)]
        self.assertTrue(any("budget" in e for e in rd.validate(s)))

    def test_too_many_focal(self):
        s = copy.deepcopy(FLOW)
        for n in s["nodes"]:
            n["focal"] = True
        self.assertTrue(any("focal" in e for e in rd.validate(s)))

    def test_dangling_edge(self):
        s = copy.deepcopy(FLOW)
        s["edges"].append({"from": "gw", "to": "ghost", "label": "routes"})
        self.assertTrue(any("reference node ids" in e for e in rd.validate(s)))

    def test_single_element_should_be_prose(self):
        s = dict(LAYERS, items=[{"label": "Only"}])
        self.assertTrue(any("sentence" in e for e in rd.validate(s)))

    def test_render_raises_on_invalid(self):
        with self.assertRaises(rd.SpecError):
            rd.render(dict(FLOW, type="mindmap"))


class Rendering(unittest.TestCase):
    def test_deterministic(self):
        for spec in ALL:
            with self.subTest(spec["id"]):
                self.assertEqual(rd.render(spec), rd.render(copy.deepcopy(spec)))

    def test_well_formed_and_accessible(self):
        for spec in ALL:
            with self.subTest(spec["id"]):
                root = ET.fromstring(rd.render(spec))
                self.assertEqual(root.get("role"), "img")
                self.assertEqual(list(root)[0].tag, NS + "title")
                self.assertEqual(root.find(NS + "title").get("id"), f"{spec['id']}-title")

    def test_no_script_no_css_variables_no_external(self):
        for spec in ALL:
            svg = rd.render(spec)
            with self.subTest(spec["id"]):
                self.assertNotIn("<script", svg)
                self.assertNotIn("var(--", svg)  # concrete colors: rsvg/Inkscape/PDF agree with browsers
                self.assertIsNone(re.search(r'href="(?!#)', svg))

    def test_dark_mode_and_reduced_motion_present(self):
        svg = rd.render(FLOW)
        self.assertIn("prefers-color-scheme: dark", svg)
        self.assertIn("prefers-reduced-motion: reduce", svg)

    def test_motion_is_overlay_only(self):
        root = ET.fromstring(rd.render(FLOW))
        motion = [g for g in root.iter(NS + "g") if g.get("class") == "motion"]
        self.assertEqual(len(motion), 1)
        anims = {el for el in root.iter() if el.tag in {NS + "animateMotion", NS + "set"}}
        inside = set(motion[0].iter())
        self.assertTrue(anims and anims <= inside)

    def test_tokens_hidden_until_animation_starts(self):
        # static renderers (no SMIL) must not show a stray token at the origin
        root = ET.fromstring(rd.render(FLOW))
        for c in root.iter(NS + "circle"):
            if "token" in (c.get("class") or ""):
                self.assertEqual(c.get("visibility"), "hidden")

    def test_moving_items_capped(self):
        many = copy.deepcopy(FLOW)
        for e in many["edges"]:
            e.pop("focal", None)
        svg = rd.render(many)
        self.assertLessEqual(svg.count("<animateMotion"), rd.MAX_MOVING)

    def test_every_semantic_edge_and_node_present(self):
        root = ET.fromstring(rd.render(FLOW))
        self.assertEqual(len([e for e in root.iter() if e.get("data-node")]), len(FLOW["nodes"]))
        self.assertEqual(len([e for e in root.iter() if e.get("data-edge")]), len(FLOW["edges"]))

    def test_grid_aligned_canvas(self):
        for spec in ALL:
            root = ET.fromstring(rd.render(spec))
            _, _, w, h = (int(v) for v in root.get("viewBox").split())
            self.assertEqual((w % 4, h % 4), (0, 0), spec["id"])


class Lint(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())

    def mutate(self, find: str, repl: str) -> list[dict]:
        p = render_to(self.tmp, FLOW)
        text = p.read_text(encoding="utf-8")
        self.assertIn(find, text)
        p.write_text(text.replace(find, repl, 1), encoding="utf-8")
        return lint_svg.lint(p)

    def rules(self, findings: list[dict]) -> set[str]:
        return {f["rule"] for f in findings}

    def test_rendered_output_is_clean(self):
        for spec in ALL:
            with self.subTest(spec["id"]):
                self.assertEqual(lint_svg.lint(render_to(self.tmp, spec)), [])

    def test_script_rejected(self):
        self.assertIn("safety", self.rules(self.mutate("<desc ", "<script>1</script><desc ")))

    def test_event_handler_rejected(self):
        self.assertIn("safety", self.rules(self.mutate('role="img"', 'role="img" onload="x()"')))

    def test_external_href_rejected(self):
        self.assertIn("safety", self.rules(self.mutate('href="#', 'href="https://evil.example/#')))

    def test_missing_role_rejected(self):
        self.assertIn("a11y", self.rules(self.mutate(' role="img"', "")))

    def test_title_must_be_first(self):
        p = render_to(self.tmp, FLOW)
        t = p.read_text(encoding="utf-8")
        title = re.search(r"<title[^>]*>.*?</title>\n", t).group(0)
        t = t.replace(title, "", 1).replace("</desc>\n", "</desc>\n" + title, 1)
        p.write_text(t, encoding="utf-8")
        self.assertIn("a11y", self.rules(lint_svg.lint(p)))

    def test_reduced_motion_required(self):
        self.assertIn("motion", self.rules(self.mutate("prefers-reduced-motion: reduce", "min-width: 1px")))

    def test_motion_layer_required(self):
        self.assertIn("motion", self.rules(self.mutate('class="motion"', 'class="decor"')))

    def test_animating_semantic_content_rejected(self):
        self.assertIn("resting-frame",
                      self.rules(self.mutate("</style>", "#request-path .node{animation:x 1s}</style>")))

    def test_diagonal_edge_rejected(self):
        p = render_to(self.tmp, FLOW)
        t = re.sub(r'(class="edge[^"]*" d=")M([\d.]+),([\d.]+)', r"\1M\2,\3 L999,999 M\2,\3",
                   p.read_text(encoding="utf-8"), count=1)
        p.write_text(t, encoding="utf-8")
        self.assertIn("orthogonal", self.rules(lint_svg.lint(p)))

    def test_budget_rejected_at_depth(self):
        big = copy.deepcopy(FLOW)
        big["id"] = "big"
        big["nodes"] += [{"id": "db", "label": "DB", "kind": "store"}, {"id": "q", "label": "Queue"}]
        big["edges"] += [{"from": "cache", "to": "db", "label": "loads"}, {"from": "worker", "to": "q", "label": "acks"}]
        self.assertIn("budget", self.rules(lint_svg.lint(render_to(self.tmp, big), depth="orientation")))

    def test_malformed_xml(self):
        p = self.tmp / "bad.svg"
        p.write_text("<svg", encoding="utf-8")
        self.assertEqual(self.rules(lint_svg.lint(p)), {"parse"})


if __name__ == "__main__":
    unittest.main()
