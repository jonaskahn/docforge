#!/usr/bin/env python3
"""Session pack: shared on-disk state for parallel Docforge agents.

Layout under <repo>/.docforge/session/:
  context.json          frozen session context, written once by the orchestrator
  cards/<doc-id>.json   execution card per document (the worker's whole brief)
  results/<doc-id>.json result contract returned by the worker
  evidence/<key>.json   evidence cache keyed by path + symbol + blob hash

A worker's spawn prompt needs only:
  "Read .docforge/session/context.json and cards/<id>.json, then do the task."

Concurrency model: the orchestrator alone writes context.json and cards;
each worker writes only its own results/<id>.json and evidence entries.
Every write is atomic (temp file + rename), so parallel workers never
corrupt each other's files. The manifest is never touched here.

Commands:
  init     --repo R --from context.json [--force]
  context  --repo R
  card     put|get --repo R --id ID [--from card.json]
  result   put|get --repo R --id ID [--from result.json]
  resume   --repo R --id ID          -> {"skip": bool, "reason": ...}
  cache    key|get|put --repo R --path P [--symbol S] --blob B [--from data.json]
  waves    --repo R                  -> parallel waves from cards' depends_on
  status   --repo R
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import tempfile
from pathlib import Path

SCHEMA = "docforge-session/1"
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
CONTEXT_REQUIRED = ("graph", "tier", "audience", "layout")
CARD_REQUIRED = ("id", "path", "reader_question", "owned_topics", "evidence_query", "acceptance")
RESULT_REQUIRED = ("id", "status", "artifact", "summary")
RESULT_STATUS = {"generated", "blocked", "failed"}


class PackError(ValueError):
    pass


# ---------------------------------------------------------------- io helpers

def _root(repo: str | Path) -> Path:
    return Path(repo).resolve() / ".docforge" / "session"


def _canon(obj) -> bytes:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def digest(obj) -> str:
    return hashlib.sha256(_canon(obj)).hexdigest()[:16]


def _atomic_write(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tmp-", suffix=".json")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(obj, fh, indent=2, sort_keys=True, ensure_ascii=False)
            fh.write("\n")
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


def _read(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except json.JSONDecodeError as exc:
        raise PackError(f"{path}: invalid JSON ({exc})") from exc


def _check_id(doc_id: str) -> str:
    if not isinstance(doc_id, str) or not ID_RE.fullmatch(doc_id):
        raise PackError(f"invalid id {doc_id!r}: use [A-Za-z0-9._-], max 128 chars")
    return doc_id


def _json_files(d: Path) -> list[Path]:
    """Committed entries only: skip in-flight atomic-write temp files (dot-prefixed)."""
    return sorted(p for p in d.glob("*.json") if not p.name.startswith(".")) if d.is_dir() else []


def _missing(obj: dict, keys) -> list[str]:
    return [k for k in keys if obj.get(k) in (None, "", [], {})]


# ---------------------------------------------------------------- context

def init(repo, ctx: dict, force: bool = False) -> dict:
    if not isinstance(ctx, dict):
        raise PackError("context must be a JSON object")
    miss = _missing(ctx, CONTEXT_REQUIRED)
    if miss:
        raise PackError(f"context missing required keys: {miss}")
    path = _root(repo) / "context.json"
    if path.exists() and not force:
        raise PackError("context.json already frozen; pass --force only after a re-plan")
    body = {k: v for k, v in ctx.items() if k not in {"schema", "context_hash", "frozen"}}
    pack = {"schema": SCHEMA, "frozen": True, "context_hash": digest(body), **body}
    _atomic_write(path, pack)
    return pack


def context(repo) -> dict:
    ctx = _read(_root(repo) / "context.json")
    if ctx is None:
        raise PackError("no session context; the orchestrator runs `init` after the plan gate")
    body = {k: v for k, v in ctx.items() if k not in {"schema", "context_hash", "frozen"}}
    if ctx.get("context_hash") != digest(body):
        raise PackError("context.json was modified after freezing; re-run init --force from the plan")
    return ctx


# ---------------------------------------------------------------- cards / results

def card_put(repo, card: dict) -> dict:
    ctx = context(repo)
    _check_id(card.get("id", ""))
    miss = _missing(card, CARD_REQUIRED)
    if miss:
        raise PackError(f"card {card.get('id')} missing required keys: {miss}")
    rel = card["path"]
    if not isinstance(rel, str) or rel.startswith(("/", "\\")) or re.match(r"^[A-Za-z]:", rel) \
            or ".." in re.split(r"[\\/]", rel):
        raise PackError(f"card path {rel!r} must be repository-relative and stay inside the repository")
    deps = card.get("depends_on", [])
    if not isinstance(deps, list) or any(not isinstance(d, str) for d in deps):
        raise PackError("depends_on must be a list of document ids")
    body = {k: v for k, v in card.items() if k not in {"card_hash", "context_hash"}}
    out = {**body, "context_hash": ctx["context_hash"], "card_hash": digest(body)}
    _atomic_write(_root(repo) / "cards" / f"{card['id']}.json", out)
    return out


def card_get(repo, doc_id: str) -> dict:
    card = _read(_root(repo) / "cards" / f"{_check_id(doc_id)}.json")
    if card is None:
        raise PackError(f"no card for {doc_id}")
    return card


def result_put(repo, result: dict) -> dict:
    doc_id = _check_id(result.get("id", ""))
    card = card_get(repo, doc_id)
    miss = _missing(result, RESULT_REQUIRED)
    if miss:
        raise PackError(f"result {doc_id} missing required keys: {miss}")
    if result["status"] not in RESULT_STATUS:
        raise PackError(f"status must be one of {sorted(RESULT_STATUS)}")
    if result["artifact"] != card["path"]:
        raise PackError(f"artifact {result['artifact']!r} is not this card's target {card['path']!r}")
    lines = str(result["summary"]).strip().splitlines()
    if len(lines) > 5:
        raise PackError("summary must be 5 lines or fewer; put detail in claims/gaps")
    out = {**result, "context_hash": card["context_hash"], "card_hash": card["card_hash"]}
    _atomic_write(_root(repo) / "results" / f"{doc_id}.json", out)
    return out


def result_get(repo, doc_id: str) -> dict | None:
    return _read(_root(repo) / "results" / f"{_check_id(doc_id)}.json")


def resume(repo, doc_id: str) -> dict:
    """Decide whether a (new or restarted) worker can skip this document."""
    ctx = context(repo)
    card = card_get(repo, doc_id)
    res = result_get(repo, doc_id)
    if res is None:
        return {"skip": False, "reason": "no result yet"}
    if res.get("status") != "generated":
        return {"skip": False, "reason": f"previous status {res.get('status')}"}
    if res.get("context_hash") != ctx["context_hash"]:
        return {"skip": False, "reason": "session context changed since the result"}
    if res.get("card_hash") != card["card_hash"]:
        return {"skip": False, "reason": "card changed since the result"}
    if not (Path(repo).resolve() / card["path"]).is_file():
        return {"skip": False, "reason": "artifact file missing on disk"}
    return {"skip": True, "reason": "result is current", "result": res}


# ---------------------------------------------------------------- evidence cache

def cache_key(path: str, symbol: str | None, blob: str) -> str:
    if not path or not blob:
        raise PackError("cache key needs --path and --blob (the git blob hash of the file)")
    return digest({"path": path.replace("\\", "/"), "symbol": symbol or "", "blob": blob})


def cache_get(repo, path, symbol, blob):
    return _read(_root(repo) / "evidence" / f"{cache_key(path, symbol, blob)}.json")


def cache_put(repo, path, symbol, blob, data) -> str:
    key = cache_key(path, symbol, blob)
    _atomic_write(_root(repo) / "evidence" / f"{key}.json",
                  {"path": path, "symbol": symbol or "", "blob": blob, "data": data})
    return key


# ---------------------------------------------------------------- scheduling

def waves(repo) -> list[list[str]]:
    """Topological layers of cards: every id in a wave can be written in parallel."""
    cdir = _root(repo) / "cards"
    cards = {p.stem: _read(p) for p in _json_files(cdir)}
    deps = {i: [d for d in (c.get("depends_on") or [])] for i, c in cards.items()}
    unknown = sorted({d for ds in deps.values() for d in ds if d not in cards})
    if unknown:
        raise PackError(f"depends_on references unknown cards: {unknown}")
    targets: dict[str, str] = {}
    for i, c in cards.items():
        if c["path"] in targets:
            raise PackError(f"cards {targets[c['path']]} and {i} share target {c['path']}; one writer per file")
        targets[c["path"]] = i
    done: set[str] = set()
    out: list[list[str]] = []
    while len(done) < len(cards):
        ready = sorted(i for i in cards if i not in done and all(d in done for d in deps[i]))
        if not ready:
            raise PackError(f"dependency cycle among {sorted(set(cards) - done)}")
        out.append(ready)
        done.update(ready)
    return out


def status(repo) -> dict:
    root = _root(repo)
    cards = [p.stem for p in _json_files(root / "cards")]
    state = {"pending": [], "current": [], "stale": [], "blocked": []}
    for i in cards:
        r = resume(repo, i)
        if r["skip"]:
            state["current"].append(i)
        elif r["reason"] == "no result yet":
            state["pending"].append(i)
        elif r["reason"].startswith("previous status"):
            state["blocked"].append(i)
        else:
            state["stale"].append(i)
    ev = root / "evidence"
    return {"cards": len(cards), **state, "evidence_entries": len(_json_files(ev))}


# ---------------------------------------------------------------- cli

def _load(path: str):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)

    def common(p, need_id=False, need_from=False):
        p.add_argument("--repo", required=True)
        if need_id:
            p.add_argument("--id", required=True)
        p.add_argument("--from", dest="src", required=need_from)
        return p

    p = common(sub.add_parser("init"), need_from=True); p.add_argument("--force", action="store_true")
    common(sub.add_parser("context"))
    for name in ("card", "result"):
        p = common(sub.add_parser(name), need_id=True); p.add_argument("action", choices=["put", "get"])
    common(sub.add_parser("resume"), need_id=True)
    p = common(sub.add_parser("cache")); p.add_argument("action", choices=["key", "get", "put"])
    p.add_argument("--path", required=True); p.add_argument("--symbol"); p.add_argument("--blob", required=True)
    common(sub.add_parser("waves"))
    common(sub.add_parser("status"))
    a = ap.parse_args(argv)

    try:
        if a.cmd == "init":
            out = init(a.repo, _load(a.src), a.force)
        elif a.cmd == "context":
            out = context(a.repo)
        elif a.cmd in {"card", "result"}:
            if a.action == "put":
                if not a.src:
                    raise PackError("put needs --from <file.json>")
                obj = _load(a.src)
                if obj.get("id") != a.id:
                    raise PackError(f"--id {a.id} does not match the file's id {obj.get('id')!r}")
                out = card_put(a.repo, obj) if a.cmd == "card" else result_put(a.repo, obj)
            else:
                out = card_get(a.repo, a.id) if a.cmd == "card" else result_get(a.repo, a.id)
        elif a.cmd == "resume":
            out = resume(a.repo, a.id)
        elif a.cmd == "cache":
            if a.action == "key":
                out = {"key": cache_key(a.path, a.symbol, a.blob)}
            elif a.action == "get":
                hit = cache_get(a.repo, a.path, a.symbol, a.blob)
                out = {"hit": hit is not None, "entry": hit}
            else:
                if not a.src:
                    raise PackError("cache put needs --from <data.json>")
                out = {"key": cache_put(a.repo, a.path, a.symbol, a.blob, _load(a.src))}
        elif a.cmd == "waves":
            w = waves(a.repo)
            out = {"waves": w, "max_parallel": max((len(x) for x in w), default=0)}
        else:
            out = status(a.repo)
    except PackError as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 1
    print(json.dumps(out, indent=2, sort_keys=True, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
