'use strict';
/**
 * The routine-questions catalogue, read for the ask gate's name check and auto refusal.
 *
 * The catalogue is a skill reference — `skills/questions-format/references/standard-questions.md` —
 * because the always-on kernel has no room for another auto-listed rule file, and a document a skill
 * owns is the estate's existing shape for this. The `### {name}` headings supply routine names.
 * Each entry can also carry an `**Under auto:**` instruction within its block.
 *
 * FAIL OPEN: a missing, unreadable or entry-less file yields `null`, and the caller skips the check
 * rather than failing it. Auto also needs at least one entry with an auto instruction.
 */
const fs = require('fs');
const path = require('path');

// hooks/scripts/lib -> hooks/scripts -> hooks -> nightcrew
const CATALOGUE_PATH = path.join(
  __dirname, '..', '..', '..', 'skills', 'questions-format', 'references', 'standard-questions.md'
);

const H3_RE = /^### (.+)$/;
const SECTION_RE = /^#{1,2}(?:\s|$)/;
const UNDER_AUTO_RE = /^\*\*Under auto:\*\*[ \t]+(\S.*)$/i;
const ASKABLE_RE = /^(?:asked|conditional)(?=\s|\p{P}|$)/iu;

/** Lower-cased, whitespace-collapsed — the one normalisation both sides of the check use. */
function normalizeName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * The catalogue's names as a Set, or null when the file cannot be read or holds no entry.
 * `file` is injectable so the fail-open arm can be proven against a path that does not exist.
 */
function readCatalogue(file = CATALOGUE_PATH) {
  const entries = readEntries(file);
  return entries ? new Set(entries.keys()) : null;
}

/** Routine names and auto instructions, or null when none of the entries carries an instruction. */
function readAutoCatalogue(file = CATALOGUE_PATH) {
  const entries = readEntries(file);
  return entries && [...entries.values()].some(entry => entry.instruction) ? entries : null;
}

function readEntries(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const entries = new Map();
  let entry;
  for (const line of text.split(/\r?\n/)) {
    const heading = H3_RE.exec(line);
    if (heading) {
      entry = { askable: false, instruction: '' };
      entries.set(normalizeName(heading[1]), entry);
    } else if (SECTION_RE.test(line)) {
      entry = undefined;
    } else if (entry) {
      const mark = UNDER_AUTO_RE.exec(line);
      if (mark) {
        entry.instruction = mark[1].trim();
        entry.askable = ASKABLE_RE.test(entry.instruction);
      }
    }
  }
  return entries.size > 0 ? entries : null;
}

module.exports = { readCatalogue, readAutoCatalogue, normalizeName, CATALOGUE_PATH };
