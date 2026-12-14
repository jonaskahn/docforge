"""Build `.docforge/fact-ledger.json`: which selected document hosts each fact.

`content/fact-map.md` names one owner and one fallback per fact class. The
ledger resolves that map against this project's manifest before writers fan
out, so every writer card can say which facts its document states and which
it only links to -- and where. It is the fact-ownership counterpart of the
architecture ledger: computed once, read by every writer, edited by none.

A fact is hosted by its owner when the owner is selected, else by its
fallback when that is selected, else by nobody (the fact is not documented
at this tier). Every other selected document that would carry the fact -- the
map's contested documents, plus the fallback while the owner hosts it --
links to the host instead of stating it. Routers own no fact and link no
fact: their only content is one sentence and a child table.
"""

from __future__ import annotations

from pathlib import Path, PurePosixPath

from runtime.catalog.python import query_catalog
from runtime.common.python.doc_roles import COMPACT_TYPE, INACTIVE_STATUSES, INDEX_TYPES, is_router

LEDGER_REL = Path(".docforge/fact-ledger.json")
LEDGER_VERSION = "1.0"
EVERY_DOCUMENT = "*"


def _is_router_type(type_id: str) -> bool:
    try:
        return query_catalog.load_type(type_id).get("type") in INDEX_TYPES
    except ValueError:
        return False


def _placements(manifest: dict, catalog_id_for) -> list[dict]:
    """One placement per catalog type a selected document carries.

    A standalone document carries its own type in its own file (`section` is
    null). A compact host carries each folded member as one `##` section of
    the host file (`section` names the member type); a folded index member is
    the host's own routing spine and, like any router, owns no fact."""
    placements = []
    for doc in manifest.get("documents", []):
        if doc.get("status") in INACTIVE_STATUSES:
            continue
        if doc.get("type") == COMPACT_TYPE:
            for member in doc.get("compact_members") or []:
                type_id = query_catalog.member_type_id(member)
                section = member.get("slug") if isinstance(member, dict) else type_id
                placements.append({
                    "doc": doc["id"],
                    "type_id": type_id,
                    "target": {"path": doc["path"], "section": section},
                    "router": _is_router_type(type_id),
                })
            continue
        type_id = catalog_id_for(doc)
        if type_id is None:
            continue
        placements.append({
            "doc": doc["id"],
            "type_id": type_id,
            "target": {"path": doc["path"], "section": None},
            "router": is_router(doc),
        })
    return placements


def build(manifest: dict, catalog_id_for) -> dict:
    """The ledger payload for `manifest`. `catalog_id_for(doc)` maps a manifest
    document to its catalog id (dynamic instances map to their type)."""
    rows, errors = query_catalog.parse_fact_map()
    if errors:
        raise ValueError("; ".join(errors))
    placements = _placements(manifest, catalog_id_for)
    by_type: dict[str, list[dict]] = {}
    for placement in placements:
        by_type.setdefault(placement["type_id"], []).append(placement)

    def targets_of(type_id: str) -> list[dict]:
        return [dict(placement["target"]) for placement in by_type.get(type_id, [])]

    documents: dict[str, dict] = {}
    for doc in manifest.get("documents", []):
        if doc.get("status") in INACTIVE_STATUSES:
            continue
        documents[doc["id"]] = {"path": doc["path"], "owns": [], "links_to": []}

    facts = []
    for row in rows:
        owner_targets = targets_of(row["owner"])
        fallback_targets = targets_of(row["fallback"])
        if owner_targets:
            host, role = row["owner"], "owner"
        elif fallback_targets:
            host, role = row["fallback"], "fallback"
        else:
            host, role = None, None
        host_targets = targets_of(host) if host else []
        if row["contested"]:
            referrers = list(row["contested"])
        else:
            referrers = [EVERY_DOCUMENT]
        if role == "owner" and row["fallback"] not in referrers:
            referrers.append(row["fallback"])
        referrers = [ref for ref in referrers if ref != host]
        facts.append({
            "fact": row["fact"],
            "owner": {"id": row["owner"], "selected": bool(owner_targets), "targets": owner_targets},
            "fallback": {"id": row["fallback"], "selected": bool(fallback_targets), "targets": fallback_targets},
            "host": host,
            "host_role": role,
            "host_targets": host_targets,
            "linked_from": referrers,
        })
        if host is None:
            continue
        hosting_docs = []
        for placement in by_type.get(host, []):
            entry = documents[placement["doc"]]
            if placement["doc"] not in hosting_docs:
                entry["owns"].append({"fact": row["fact"], "as": role, "section": placement["target"]["section"]})
                hosting_docs.append(placement["doc"])
        for placement in placements:
            if placement["router"] or placement["doc"] in hosting_docs:
                continue
            if EVERY_DOCUMENT not in referrers and placement["type_id"] not in referrers:
                continue
            links = documents[placement["doc"]]["links_to"]
            if any(link["fact"] == row["fact"] for link in links):
                continue
            links.append({"fact": row["fact"], "host": host, "targets": [dict(t) for t in host_targets]})

    return {
        "version": LEDGER_VERSION,
        "source": query_catalog.FACT_MAP_PATH,
        "facts": facts,
        "documents": documents,
    }


def summary_line(ledger: dict) -> str:
    facts = ledger["facts"]
    by_owner = sum(1 for fact in facts if fact["host_role"] == "owner")
    by_fallback = sum(1 for fact in facts if fact["host_role"] == "fallback")
    undocumented = sum(1 for fact in facts if fact["host"] is None)
    return (
        f"{len(facts)} fact classes: {by_owner} hosted by their owner, "
        f"{by_fallback} by their fallback, {undocumented} not documented at this selection"
    )
