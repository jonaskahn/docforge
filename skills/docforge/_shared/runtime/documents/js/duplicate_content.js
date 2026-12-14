"use strict";
/**
 * Whole-tree `duplicate-content` check: the same fact written in two documents.
 *
 * Every fact has one owner (`content/fact-map.md`); every other document links
 * to it. This check is the deterministic backstop for that rule. It splits each
 * written, non-router document under a docs root into content units --
 * paragraphs, list items, and table rows -- and flags two documents that carry
 * a near-identical unit.
 *
 * - Skipped: headings, fenced code blocks, HTML comments, YAML front matter,
 *   table separator rows, and link-only units (nothing left once links and
 *   URLs are removed). Units that still hold a `{{placeholder}}` are skipped
 *   too: an unfilled scaffold is its own finding.
 * - Normalized: a Markdown link or image becomes its text, then the unit is
 *   lowercased and reduced to its words (letters and digits).
 * - Units under 12 words are ignored: short lines ("See the setup guide.")
 *   repeat legitimately.
 * - Two units in different documents are duplicates when the Jaccard
 *   similarity of their 8-word shingle sets is at least 0.8.
 *
 * Routers (`doc_roles.INDEX_TYPES`) are excluded: their one sentence and child
 * table are not facts. Legacy agent files (`doc_roles.isLegacyAgentPath`)
 * are ignored. One finding is reported per document pair.
 */

const { INDEX_TYPES, isLegacyAgentPath } = require("../../common/js/doc_roles.js");

const SHINGLE_WORDS = 8;
const MIN_WORDS = 12;
// Jaccard >= 4/5, compared as integers so both runtimes agree exactly.
const JACCARD_NUMERATOR = 4;
const JACCARD_DENOMINATOR = 5;
const DOC_ROOTS = new Set(["docs", "docs-portfolio"]);
const WRITTEN = new Set(["generated", "needs_review", "complete"]);
const EXAMPLE_WORDS = 10;

const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/;
const HEADING = /^ {0,3}#{1,6}(?:\s|$)/;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/;
const BLOCKQUOTE = /^\s*(?:>\s?)+/;
const TABLE_SEPARATOR = /^\|?[\s:|-]+\|?$/;
const MD_LINK = /!?\[([^\]]*)\]\([^)]*\)/g;
const URL = /<https?:\/\/[^>]*>|https?:\/\/\S+/g;
const PLACEHOLDER = /\{\{[^}]+\}\}/;
const WORD = /[\p{L}\p{N}]+/gu;

// The part of `line` outside HTML comments, and whether a comment is still
// open at its end.
function visiblePart(line, inComment) {
  const out = [];
  let rest = line;
  while (rest) {
    if (inComment) {
      const end = rest.indexOf("-->");
      if (end < 0) return [out.join(""), true];
      rest = rest.slice(end + 3);
      inComment = false;
      continue;
    }
    const start = rest.indexOf("<!--");
    if (start < 0) {
      out.push(rest);
      break;
    }
    out.push(rest.slice(0, start));
    rest = rest.slice(start + 4);
    inComment = true;
  }
  return [out.join(""), inComment];
}

// Paragraphs, list items, and table rows of `text`, in reading order.
function rawUnits(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let start = 0;
  if (lines.length && lines[0].trim() === "---") {
    for (let index = 1; index < lines.length; index++) {
      if (lines[index].trim() === "---") {
        start = index + 1;
        break;
      }
    }
  }
  const units = [];
  let current = [];
  let kind = null;
  let fence = null;
  let inComment = false;
  const flush = () => {
    if (current.length) units.push(current.join(" "));
    current = [];
    kind = null;
  };
  for (const line of lines.slice(start)) {
    if (fence !== null) {
      const match = FENCE_OPEN.exec(line);
      if (match && match[1][0] === fence[0] && match[1].length >= fence.length && !line.trim().slice(match[1].length).trim()) {
        fence = null;
      }
      continue;
    }
    if (!inComment) {
      const match = FENCE_OPEN.exec(line);
      if (match) {
        flush();
        fence = match[1];
        continue;
      }
    }
    let visible;
    [visible, inComment] = visiblePart(line, inComment);
    const stripped = visible.trim();
    if (!stripped) {
      flush();
      continue;
    }
    if (HEADING.test(visible)) {
      flush();
      continue;
    }
    if (stripped.startsWith("|")) {
      flush();
      if (TABLE_SEPARATOR.test(stripped)) continue;
      const cells = stripped.replace(/^\|+|\|+$/g, "").split("|").map((cell) => cell.trim());
      units.push(cells.filter((cell) => cell).join(" "));
      continue;
    }
    const item = LIST_ITEM.exec(visible);
    if (item) {
      flush();
      current = [visible.slice(item[0].length).trim()];
      kind = "list";
      continue;
    }
    if (kind === "list" && /^\s/.test(visible)) {
      current.push(stripped);
      continue;
    }
    if (kind === "list") flush();
    const quoted = stripped.replace(BLOCKQUOTE, "").trim();
    if (quoted) {
      current.push(quoted);
      kind = "paragraph";
    }
  }
  flush();
  return units;
}

function words(text) {
  return text.match(WORD) || [];
}

// The normalized words of one unit, or null when the unit is skipped.
function unitWords(unit) {
  if (PLACEHOLDER.test(unit)) return null;
  const withoutLinks = unit.replace(MD_LINK, " ").replace(URL, " ");
  if (!words(withoutLinks).length) return null;
  const result = words(unit.replace(MD_LINK, "$1").replace(URL, " ").toLowerCase());
  return result.length < MIN_WORDS ? null : result;
}

function shingles(unitWordList) {
  const out = new Set();
  for (let index = 0; index + SHINGLE_WORDS <= unitWordList.length; index++) {
    out.add(unitWordList.slice(index, index + SHINGLE_WORDS).join(" "));
  }
  return out;
}

function comparable(doc) {
  if (INDEX_TYPES.has(doc.type) || !WRITTEN.has(doc.status)) return false;
  if (isLegacyAgentPath(doc.path)) return false;
  const first = String(doc.path).split("/")[0];
  return DOC_ROOTS.has(first);
}

function compareStrings(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function duplicateContentDefects(docs, texts) {
  const paths = [...new Set(docs.filter((doc) => comparable(doc) && texts.has(doc.path)).map((doc) => doc.path))]
    .sort(compareStrings);
  const units = [];
  for (const docPath of paths) {
    for (const unit of rawUnits(texts.get(docPath))) {
      const unitWordList = unitWords(unit);
      if (unitWordList !== null) units.push([docPath, unitWordList, shingles(unitWordList)]);
    }
  }
  const index = new Map();
  units.forEach(([, , unitShingles], number) => {
    for (const shingle of [...unitShingles].sort(compareStrings)) {
      if (!index.has(shingle)) index.set(shingle, []);
      index.get(shingle).push(number);
    }
  });
  const pairs = new Map();
  units.forEach(([docPath, unitWordList, unitShingles], number) => {
    const shared = new Map();
    for (const shingle of unitShingles) {
      for (const other of index.get(shingle)) {
        if (other > number && units[other][0] !== docPath) shared.set(other, (shared.get(other) || 0) + 1);
      }
    }
    for (const other of [...shared.keys()].sort((a, b) => a - b)) {
      const common = shared.get(other);
      const union = unitShingles.size + units[other][2].size - common;
      if (JACCARD_DENOMINATOR * common < JACCARD_NUMERATOR * union) continue;
      const key = `${docPath}\u0000${units[other][0]}`;
      if (!pairs.has(key)) pairs.set(key, { count: 0, example: unitWordList.slice(0, EXAMPLE_WORDS).join(" ") });
      pairs.get(key).count += 1;
    }
  });
  return [...pairs.keys()].sort(compareStrings).map((key) => {
    const [left, right] = key.split("\u0000");
    const entry = pairs.get(key);
    return `${left} <-> ${right}: ${entry.count} near-identical passage(s), e.g. "${entry.example} ..."`;
  });
}

module.exports = {
  SHINGLE_WORDS,
  MIN_WORDS,
  rawUnits,
  unitWords,
  shingles,
  duplicateContentDefects,
};
