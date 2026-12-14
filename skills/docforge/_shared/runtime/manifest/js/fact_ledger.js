"use strict";
/**
 * Build `.docforge/fact-ledger.json`: which selected document hosts each fact.
 *
 * `content/fact-map.md` names one owner and one fallback per fact class. The
 * ledger resolves that map against this project's manifest before writers fan
 * out, so every writer card can say which facts its document states and which
 * it only links to -- and where. It is the fact-ownership counterpart of the
 * architecture ledger: computed once, read by every writer, edited by none.
 *
 * A fact is hosted by its owner when the owner is selected, else by its
 * fallback when that is selected, else by nobody (the fact is not documented
 * at this tier). Every other selected document that would carry the fact -- the
 * map's contested documents, plus the fallback while the owner hosts it --
 * links to the host instead of stating it. Routers own no fact and link no
 * fact: their only content is one sentence and a child table.
 */

const path = require("path");
const queryCatalog = require("../../catalog/js/query_catalog.js");
const { COMPACT_TYPE, INACTIVE_STATUSES, INDEX_TYPES, isRouter } = require("../../common/js/doc_roles.js");

const LEDGER_REL = path.posix.join(".docforge", "fact-ledger.json");
const LEDGER_VERSION = "1.0";
const EVERY_DOCUMENT = "*";

function isRouterType(typeId) {
  try {
    return INDEX_TYPES.has(queryCatalog.loadType(typeId).type);
  } catch (error) {
    return false;
  }
}

// One placement per catalog type a selected document carries. A standalone
// document carries its own type in its own file (`section` is null). A compact
// host carries each folded member as one `##` section of the host file
// (`section` names the member type); a folded index member is the host's own
// routing spine and, like any router, owns no fact.
function placementsOf(manifest, catalogIdFor) {
  const placements = [];
  for (const doc of manifest.documents || []) {
    if (INACTIVE_STATUSES.has(doc.status)) continue;
    if (doc.type === COMPACT_TYPE) {
      for (const member of doc.compact_members || []) {
        const typeId = queryCatalog.memberTypeId(member);
        const section = member !== null && typeof member === "object" ? member.slug : typeId;
        placements.push({
          doc: doc.id,
          type_id: typeId,
          target: { path: doc.path, section },
          router: isRouterType(typeId),
        });
      }
      continue;
    }
    const typeId = catalogIdFor(doc);
    if (typeId === null || typeId === undefined) continue;
    placements.push({
      doc: doc.id,
      type_id: typeId,
      target: { path: doc.path, section: null },
      router: isRouter(doc),
    });
  }
  return placements;
}

// The ledger payload for `manifest`. `catalogIdFor(doc)` maps a manifest
// document to its catalog id (dynamic instances map to their type).
function build(manifest, catalogIdFor) {
  const { rows, errors } = queryCatalog.parseFactMap();
  if (errors.length) throw new Error(errors.join("; "));
  const placements = placementsOf(manifest, catalogIdFor);
  const byType = new Map();
  for (const placement of placements) {
    if (!byType.has(placement.type_id)) byType.set(placement.type_id, []);
    byType.get(placement.type_id).push(placement);
  }
  const targetsOf = (typeId) => (byType.get(typeId) || []).map((placement) => ({ ...placement.target }));

  const documents = {};
  for (const doc of manifest.documents || []) {
    if (INACTIVE_STATUSES.has(doc.status)) continue;
    documents[doc.id] = { path: doc.path, owns: [], links_to: [] };
  }

  const facts = [];
  for (const row of rows) {
    const ownerTargets = targetsOf(row.owner);
    const fallbackTargets = targetsOf(row.fallback);
    let host = null;
    let role = null;
    if (ownerTargets.length) {
      host = row.owner;
      role = "owner";
    } else if (fallbackTargets.length) {
      host = row.fallback;
      role = "fallback";
    }
    const hostTargets = host ? targetsOf(host) : [];
    let referrers = row.contested.length ? [...row.contested] : [EVERY_DOCUMENT];
    if (role === "owner" && !referrers.includes(row.fallback)) referrers.push(row.fallback);
    referrers = referrers.filter((ref) => ref !== host);
    facts.push({
      fact: row.fact,
      owner: { id: row.owner, selected: ownerTargets.length > 0, targets: ownerTargets },
      fallback: { id: row.fallback, selected: fallbackTargets.length > 0, targets: fallbackTargets },
      host,
      host_role: role,
      host_targets: hostTargets,
      linked_from: referrers,
    });
    if (host === null) continue;
    const hostingDocs = [];
    for (const placement of byType.get(host) || []) {
      if (hostingDocs.includes(placement.doc)) continue;
      documents[placement.doc].owns.push({ fact: row.fact, as: role, section: placement.target.section });
      hostingDocs.push(placement.doc);
    }
    for (const placement of placements) {
      if (placement.router || hostingDocs.includes(placement.doc)) continue;
      if (!referrers.includes(EVERY_DOCUMENT) && !referrers.includes(placement.type_id)) continue;
      const links = documents[placement.doc].links_to;
      if (links.some((link) => link.fact === row.fact)) continue;
      links.push({ fact: row.fact, host, targets: hostTargets.map((target) => ({ ...target })) });
    }
  }
  return {
    version: LEDGER_VERSION,
    source: queryCatalog.FACT_MAP_PATH,
    facts,
    documents,
  };
}

function summaryLine(ledger) {
  const facts = ledger.facts;
  const byOwner = facts.filter((fact) => fact.host_role === "owner").length;
  const byFallback = facts.filter((fact) => fact.host_role === "fallback").length;
  const undocumented = facts.filter((fact) => fact.host === null).length;
  return (
    `${facts.length} fact classes: ${byOwner} hosted by their owner, ` +
    `${byFallback} by their fallback, ${undocumented} not documented at this selection`
  );
}

module.exports = { LEDGER_REL, LEDGER_VERSION, EVERY_DOCUMENT, build, summaryLine };
