"""Session pack: frozen context, on-disk cards/results, resume without rework,
evidence cache, and parallel waves."""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import threading
import unittest
from pathlib import Path

import _support
from runtime.session.python import session_pack as sp

CTX = {"graph": {"provider": "codegraph", "flow": None}, "tier": "standard", "audience": ["humans"],
       "layout": "standard", "voice": "plain, exact", "glossary": {"API": "Orders API"}}


def card(doc_id: str, path: str, deps=()) -> dict:
    return {"id": doc_id, "path": path, "reader_question": f"What is {doc_id}?",
            "owned_topics": [doc_id], "evidence_query": f"graph:{doc_id}", "acceptance": ["lint", "audit"],
            "depends_on": list(deps)}


def result(doc_id: str, path: str, status: str = "generated") -> dict:
    return {"id": doc_id, "status": status, "artifact": path, "summary": "wrote it"}


class SessionPack(unittest.TestCase):
    def setUp(self):
        self.repo = Path(tempfile.mkdtemp())
        sp.init(self.repo, CTX)

    def write_artifact(self, rel: str) -> None:
        p = self.repo / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text("# doc\n", encoding="utf-8")

    def test_context_is_frozen(self):
        with self.assertRaises(sp.PackError):
            sp.init(self.repo, CTX)
        self.assertEqual(sp.context(self.repo)["tier"], "standard")

    def test_tampered_context_detected(self):
        p = self.repo / ".docforge/session/context.json"
        data = json.loads(p.read_text())
        data["tier"] = "minimal"
        p.write_text(json.dumps(data))
        with self.assertRaises(sp.PackError):
            sp.context(self.repo)

    def test_context_requires_core_keys(self):
        with self.assertRaises(sp.PackError):
            sp.init(Path(tempfile.mkdtemp()), {"tier": "standard"})

    def test_card_validation_and_id_safety(self):
        with self.assertRaises(sp.PackError):
            sp.card_put(self.repo, {"id": "x", "path": "docs/x.md"})
        with self.assertRaises(sp.PackError):
            sp.card_put(self.repo, card("../escape", "docs/x.md"))

    def test_result_must_target_card_and_stay_short(self):
        sp.card_put(self.repo, card("a", "docs/a.md"))
        with self.assertRaises(sp.PackError):
            sp.result_put(self.repo, result("a", "docs/other.md"))
        with self.assertRaises(sp.PackError):
            sp.result_put(self.repo, dict(result("a", "docs/a.md"), summary="1\n2\n3\n4\n5\n6"))

    def test_resume_skips_only_current_results(self):
        sp.card_put(self.repo, card("a", "docs/a.md"))
        self.assertFalse(sp.resume(self.repo, "a")["skip"])
        sp.result_put(self.repo, result("a", "docs/a.md"))
        self.assertEqual(sp.resume(self.repo, "a")["reason"], "artifact file missing on disk")
        self.write_artifact("docs/a.md")
        self.assertTrue(sp.resume(self.repo, "a")["skip"])
        # card changes -> the old result is stale, the worker must redo it
        sp.card_put(self.repo, dict(card("a", "docs/a.md"), owned_topics=["a", "b"]))
        self.assertEqual(sp.resume(self.repo, "a")["reason"], "card changed since the result")

    def test_resume_invalidated_by_replan(self):
        sp.card_put(self.repo, card("a", "docs/a.md"))
        sp.result_put(self.repo, result("a", "docs/a.md"))
        self.write_artifact("docs/a.md")
        sp.init(self.repo, dict(CTX, tier="deep"), force=True)
        self.assertFalse(sp.resume(self.repo, "a")["skip"])

    def test_blocked_result_is_not_skipped(self):
        sp.card_put(self.repo, card("a", "docs/a.md"))
        sp.result_put(self.repo, result("a", "docs/a.md", status="blocked"))
        self.assertIn("a", sp.status(self.repo)["blocked"])

    def test_evidence_cache_keyed_by_blob(self):
        self.assertIsNone(sp.cache_get(self.repo, "src/api.py", "create_order", "abc"))
        sp.cache_put(self.repo, "src/api.py", "create_order", "abc", {"lines": [10, 40]})
        self.assertEqual(sp.cache_get(self.repo, "src/api.py", "create_order", "abc")["data"]["lines"], [10, 40])
        self.assertIsNone(sp.cache_get(self.repo, "src/api.py", "create_order", "def"))  # file changed

    def test_waves_are_maximal_parallel_layers(self):
        sp.card_put(self.repo, card("readme", "docs/README.md", deps=["arch", "flows"]))
        sp.card_put(self.repo, card("arch", "docs/arch.md"))
        sp.card_put(self.repo, card("flows", "docs/flows.md"))
        sp.card_put(self.repo, card("ops", "docs/ops.md"))
        self.assertEqual(sp.waves(self.repo), [["arch", "flows", "ops"], ["readme"]])

    def test_waves_reject_cycles_unknown_deps_and_shared_targets(self):
        sp.card_put(self.repo, card("a", "docs/a.md", deps=["b"]))
        sp.card_put(self.repo, card("b", "docs/b.md", deps=["a"]))
        with self.assertRaises(sp.PackError):
            sp.waves(self.repo)
        repo2 = Path(tempfile.mkdtemp()); sp.init(repo2, CTX)
        sp.card_put(repo2, card("a", "docs/same.md")); sp.card_put(repo2, card("b", "docs/same.md"))
        with self.assertRaises(sp.PackError):
            sp.waves(repo2)
        repo3 = Path(tempfile.mkdtemp()); sp.init(repo3, CTX)
        sp.card_put(repo3, card("a", "docs/a.md", deps=["ghost"]))
        with self.assertRaises(sp.PackError):
            sp.waves(repo3)

    def test_parallel_workers_write_results_safely(self):
        ids = [f"d{i}" for i in range(16)]
        for i in ids:
            sp.card_put(self.repo, card(i, f"docs/{i}.md"))
            self.write_artifact(f"docs/{i}.md")
        threads = [threading.Thread(target=sp.result_put, args=(self.repo, result(i, f"docs/{i}.md"))) for i in ids]
        for t in threads: t.start()
        for t in threads: t.join()
        st = sp.status(self.repo)
        self.assertEqual(sorted(st["current"]), sorted(ids))
        self.assertEqual(list((self.repo / ".docforge/session/results").glob(".tmp-*")), [])

    def test_cli_round_trip(self):
        cli = _support.CLI_PY / "session_pack.py"
        f = self.repo / "card.json"
        f.write_text(json.dumps(card("cli-doc", "docs/cli.md")))
        run = lambda *a: subprocess.run([sys.executable, str(cli), *a, "--repo", str(self.repo)],
                                        capture_output=True, text=True)
        self.assertEqual(run("card", "put", "--id", "cli-doc", "--from", str(f)).returncode, 0)
        out = run("waves")
        self.assertEqual(json.loads(out.stdout)["waves"], [["cli-doc"]])
        bad = run("card", "put", "--id", "other", "--from", str(f))
        self.assertEqual(bad.returncode, 1)


if __name__ == "__main__":
    unittest.main()
