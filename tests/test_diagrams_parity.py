"""Python/Node parity for render_diagram, lint_svg and session_pack.

A session locks one engine, so both must produce byte-identical diagrams,
identical lint findings, and interchangeable session-pack files. Includes a
seeded fuzz over random valid specs to catch rounding/format drift."""

from __future__ import annotations

import json
import random
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from _support import CLI_JS, run
from runtime.diagrams.python import render_diagram as rd
from test_diagrams import ALL, FLOW

NODE = shutil.which("node")
RENDER_JS = """
const r = require(process.argv[1]);
const specs = JSON.parse(require('fs').readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify(specs.map((s) => {
  try { return {svg: r.render(s)}; } catch (e) { return {errors: r.validate(s)}; }
})));
"""
WORDS = ["Gateway", "Orders API", "Cache", "Worker", "Ledger", "Auth", "Queue", "Søren's DB", "Ünïcode <svc>",
         "Billing & Tax", "Reports", "Search"]
VERBS = ["authenticates", "reads", "enqueues", "streams", "invalidates", "persists", "publishes", "reconciles"]


def random_spec(rng: random.Random, i: int) -> dict:
    t = rng.choice(["flow", "state", "container", "data-flow", "entity", "sequence", "layers", "timeline", "journey"])
    base = {"id": f"fz-{i}", "type": t, "title": f"Fuzz {i}", "description": f"Relationships for case {i}.",
            "motion": rng.sample(["pulse", "draw", "breathe", "order"], rng.randint(1, 4)),
            "depth": "deep-dive"}
    if t in {"layers", "timeline", "journey"}:
        n = rng.randint(2, 4 if t == "journey" else 7)
        base["items"] = [{"label": rng.choice(WORDS), "sub": rng.choice([None, "src/x.py", "v2"]),
                          "when": rng.choice([None, "day 1"]), "score": rng.choice([None, 1, 3, 5, 2.0, True]),
                          "focal": i % 3 == k} for k in range(n)]
        return base
    n = rng.randint(2, 5 if t == "sequence" else 8)
    base["direction"] = rng.choice(["LR", "TD"])
    base["nodes"] = [{"id": f"n{k}", "label": rng.choice(WORDS), "sub": rng.choice([None, "redis", "a much longer sublabel"]),
                      "kind": rng.choice(["default", "store", "external", "async", "actor", "boundary"]),
                      "focal": k == 0 and rng.random() < 0.5, "tag": rng.choice([None, "svc"])} for k in range(n)]
    edges = []
    for _ in range(rng.randint(1, 10)):
        a, b = rng.sample(range(n), 2)
        edges.append({"from": f"n{a}", "to": f"n{b}", "label": rng.choice(VERBS),
                      "style": rng.choice(["solid", "dashed"]), "focal": rng.random() < 0.15})
    base["edges"] = edges
    return base


@unittest.skipUnless(NODE, "node is not installed")
class RenderParity(unittest.TestCase):
    def node_render(self, specs: list[dict]) -> list[dict]:
        out = subprocess.run([NODE, "-e", RENDER_JS, str(CLI_JS / "render_diagram.js")],
                             input=json.dumps(specs), capture_output=True, text=True, check=True)
        return json.loads(out.stdout)

    def test_fixture_specs_byte_identical(self):
        for spec, res in zip(ALL, self.node_render(ALL)):
            with self.subTest(spec["id"]):
                self.assertEqual(res.get("svg"), rd.render(spec))

    def test_fuzz_specs_byte_identical(self):
        rng = random.Random(20261201)
        specs = [random_spec(rng, i) for i in range(300)]
        rendered = 0
        for spec, res in zip(specs, self.node_render(specs)):
            errs = rd.validate(spec)
            with self.subTest(spec["id"]):
                if errs:
                    self.assertEqual(res.get("errors"), errs)
                else:
                    rendered += 1
                    self.assertEqual(res.get("svg"), rd.render(spec))
        self.assertGreater(rendered, 150)  # the fuzz must mostly exercise layout, not just validation

    def test_validation_messages_identical(self):
        bad = [dict(FLOW, type="mindmap"), dict(FLOW, description="flow diagram", depth="huge"),
               dict(FLOW, edges=[{"from": "gw", "to": "nope", "label": "calls", "style": "dotted"}]),
               dict(FLOW, motion=["spin"], id="Bad Id!")]
        res = self.node_render(bad)
        for spec, r in zip(bad, res):
            self.assertEqual(r.get("errors"), rd.validate(spec))


@unittest.skipUnless(NODE, "node is not installed")
class LintParity(unittest.TestCase):
    def test_findings_identical(self):
        tmp = Path(tempfile.mkdtemp())
        variants = {"clean": lambda s: s,
                    "script": lambda s: s.replace("<desc ", "<script>1</script><desc ", 1),
                    "norole": lambda s: s.replace(' role="img"', "", 1),
                    "nomotion": lambda s: s.replace('class="motion"', 'class="x"', 1),
                    "noreduce": lambda s: s.replace("prefers-reduced-motion: reduce", "min-width: 1px"),
                    "animated-node": lambda s: s.replace("</style>", "#request-path .node{animation:x 1s}</style>"),
                    "external": lambda s: s.replace('href="#', 'href="https://x.example/#', 1),
                    "entity": lambda s: s.replace("Request path", "Request &amp; path &#x2192;", 1)}
        base = rd.render(FLOW)
        for name, fn in variants.items():
            f = tmp / f"{name}.svg"
            f.write_text(fn(base), encoding="utf-8")
            py = json.loads(run("py", "lint_svg", str(f), "--json").stdout)
            js = json.loads(run("node", "lint_svg", str(f), "--json").stdout)
            with self.subTest(name):
                self.assertEqual(py, js)

    def test_parse_errors_agree_on_rule(self):
        tmp = Path(tempfile.mkdtemp())
        for name, body in {"truncated": "<svg", "mismatch": "<svg xmlns='http://www.w3.org/2000/svg'><g></svg>",
                           "entity": "<svg xmlns='http://www.w3.org/2000/svg'>&nbsp;</svg>",
                           "junk": "<svg xmlns='http://www.w3.org/2000/svg'/><x/>"}.items():
            f = tmp / f"{name}.svg"
            f.write_text(body, encoding="utf-8")
            py = json.loads(run("py", "lint_svg", str(f), "--json").stdout)["files"][str(f)]
            js = json.loads(run("node", "lint_svg", str(f), "--json").stdout)["files"][str(f)]
            with self.subTest(name):
                self.assertEqual([x["rule"] for x in py], [x["rule"] for x in js])
                self.assertEqual([x["rule"] for x in py], ["parse"])


@unittest.skipUnless(NODE, "node is not installed")
class SessionPackParity(unittest.TestCase):
    CTX = {"graph": {"provider": "codegraph"}, "tier": "standard", "audience": ["humans"], "layout": "standard",
           "glossary": {"Ä": "ünïcode", "z": [1, 2, {"b": 1, "a": 2}]}}
    CARD = {"id": "arch", "path": "docs/arch.md", "reader_question": "How is it built?", "owned_topics": ["arch"],
            "evidence_query": "graph:arch", "acceptance": ["lint"], "depends_on": []}

    def flow(self, runtime: str) -> tuple[Path, dict]:
        repo = Path(tempfile.mkdtemp())
        (repo / "ctx.json").write_text(json.dumps(self.CTX), encoding="utf-8")
        (repo / "card.json").write_text(json.dumps(self.CARD), encoding="utf-8")
        outs = {}
        for key, args in {"init": ["init", "--from", str(repo / "ctx.json")],
                          "card": ["card", "put", "--id", "arch", "--from", str(repo / "card.json")],
                          "waves": ["waves"], "status": ["status"],
                          "key": ["cache", "key", "--path", "src\\a.py", "--symbol", "f", "--blob", "abc"]}.items():
            p = run(runtime, "session_pack", *args, "--repo", str(repo))
            self.assertEqual(p.returncode, 0, p.stderr)
            outs[key] = json.loads(p.stdout)
        return repo, outs

    def test_outputs_and_files_identical(self):
        repo_py, py = self.flow("py")
        repo_js, js = self.flow("node")
        self.assertEqual(py, js)
        for rel in ("context.json", "cards/arch.json"):
            with self.subTest(rel):
                self.assertEqual((repo_py / ".docforge/session" / rel).read_bytes(),
                                 (repo_js / ".docforge/session" / rel).read_bytes())

    def test_cross_engine_resume(self):
        """A worker on one engine can resume state written by the other."""
        repo, _ = self.flow("py")
        (repo / "docs").mkdir()
        (repo / "docs/arch.md").write_text("# Arch\n", encoding="utf-8")
        (repo / "res.json").write_text(json.dumps({"id": "arch", "status": "generated", "artifact": "docs/arch.md",
                                                   "summary": "done"}), encoding="utf-8")
        self.assertEqual(run("node", "session_pack", "result", "put", "--id", "arch", "--from", str(repo / "res.json"),
                             "--repo", str(repo)).returncode, 0)
        py = json.loads(run("py", "session_pack", "resume", "--id", "arch", "--repo", str(repo)).stdout)
        self.assertTrue(py["skip"])

    def test_errors_identical(self):
        repo = Path(tempfile.mkdtemp())
        (repo / "c.json").write_text(json.dumps(dict(self.CARD, path="../outside.md")), encoding="utf-8")
        (repo / "ctx.json").write_text(json.dumps(self.CTX), encoding="utf-8")
        run("py", "session_pack", "init", "--from", str(repo / "ctx.json"), "--repo", str(repo))
        py = run("py", "session_pack", "card", "put", "--id", "arch", "--from", str(repo / "c.json"), "--repo", str(repo))
        js = run("node", "session_pack", "card", "put", "--id", "arch", "--from", str(repo / "c.json"), "--repo", str(repo))
        self.assertEqual((py.returncode, py.stderr), (js.returncode, js.stderr))
        self.assertEqual(py.returncode, 1)


if __name__ == "__main__":
    unittest.main()
