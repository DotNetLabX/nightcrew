#!/usr/bin/env node
/**
 * Nightcrew PreToolUse owner-ask gate (SYNCHRONOUS — can block).
 *
 * The decidable half of the owner-question contract (`rules/on-demand/research-before-asking.md`
 * § The owner-question contract), enforced where the ask is composed instead of discovered a
 * round-trip later (ADR-100 Decision Rule 5: a decidable format contract never ships prose-only;
 * ADR-108 applies it to this contract, revised by ADR-109, by ADR-114, by ADR-120 and again by
 * ADR-177). The question sentence is the whole first line and the only question mark, and at most
 * one more line follows it: the paragraph, which ends with a sentence end. The paragraph takes one
 * of two forms, by kind of question. An ordinary decision takes the RELAXED FORM: up to three
 * sentences, the first saying why the question is asked. A catalogued question takes the
 * STANDARD-QUESTION VARIANT: the routine line `{catalogue name}, routine: {this run's facts}` is
 * the paragraph, with at most one more sentence. Below the text sit two to four options that
 * answer it — the recommended one first, its label ending `(Recommended)`, its description ending
 * in the confidence clause; a multi-select may recommend several, leading together, each with its
 * own clause — each description one sentence.
 *
 * THE CHECK SET IS NOT THIS FILE'S TO EXTEND. The contract names thirteen checks and declares the
 * set exhaustive; CHECK_NAMES and CHECK_ORDER are that list, in the letter order its refusals use.
 * The state refusals below act before the shape checks and name no check.
 *
 * POSTURE, mirroring prohibition-gate.js's scope check: deny in the FOREGROUND with a reason that names
 * every failed check at once, with the text that failed where the gate knows it, so one rewrite fixes
 * all, and then points to where the rules live; for a background subagent,
 * by retained policy, log one `.claude/audit/violations.log` line and exit 0 (ADR-13).
 *
 * OWNER AWAY: while the session carries an owner-away mark (read through lib/read-owner-away.js;
 * register-owner-away.js sets it when a persona writes `on` to a file named `.owner-away`, and
 * removes it on `off`), every FOREGROUND ask is denied with AWAY_REASON — write `off` and ask if the
 * owner is back, otherwise list the point and continue. No rewrite of the ask passes it. A spawned
 * agent is untouched by its session's mark.
 *
 * A GEAR ANSWERS ITS FOUR QUESTIONS: a FOREGROUND routine ask of a catalogue entry a gear answers
 * (`plan type`, `review mode`, `reader pair`, `build lane` — the entries lib/gears-shipped.json names)
 * is denied with GEAR_REASON while the session's active gear context gives that row a value other
 * than `asked`, the reason naming the gear and the value. No active context, `off`, or a row reading
 * `ask me` lets the ask through; so does a learner or solo session, whatever context survives from a
 * paused feature. Any failure reading the state allows the call.
 *
 * AUTO ROUTINE QUESTIONS: after the away and gear refusals, with question style and auto on, a
 * FOREGROUND routine ask of a known entry is refused unless its catalogue mark is `asked` or
 * `conditional`. The reason names the answers to take and sends any remaining questions to a
 * separate box. A companion needs an owner question in its box. An unreadable catalogue
 * skips this refusal. A spawned agent goes to the shape checks.
 *
 * THE QUESTION-STYLE SWITCH: the thirteen checks run only when the owner's `nightcrew/profile.json` in
 * their Claude Code config folder sets top-level `nightcrewQuestionStyle` to the JSON `true`. Any other
 * value, or no file, key or readable JSON, means Claude Code's own question style: the checks are
 * skipped, foreground and background alike, and nothing is logged. The owner-away and gear refusals
 * run before the switch is read, as does the refusal of the catalogue's Codex consent question
 * when the profile already has an answer or is unreadable.
 *
 * REACH: the session's persona, one of the eight KNOWN_ROLES. A persona-less session and a
 * non-Nightcrew helper spawn (`Explore`, `general-purpose`) are untouched — allowed, unlogged — so the
 * plugin never polices an ordinary session's questions in a consuming repo. The owner-away refusal
 * and the Codex consent refusal reach any persona, including sessions with none.
 *
 * FAIL OPEN on every uncertainty — bad JSON, a missing or empty `tool_input.questions`, a missing
 * session, an unresolvable persona registry, an unreadable catalogue, an unreadable word list — so
 * the gate can never wedge a run. Fail-open is PER CHECK, not per question. The owner-away mark
 * fails open the same way — absent, empty, unreadable or another session's, it changes nothing —
 * but a session that IS marked is refused even with no questions to read.
 *
 * WHAT IT CANNOT SEE: only the payload, and only a request — never an answer. So the explain re-ask
 * (a free-text answer asking what a routine question means) is prose-only by construction, as are
 * the composing rules the contract names as not-checked: the why sentence and a routine ask's lack
 * of one, admission, the paragraph's wording, the reply test and an option label's concreteness, the
 * confidence clause's own line, one decision per question, and which form a catalogued question is
 * asked in.
 *
 * LATENCY: the first disk touch is one `stat` of the session's owner-away mark, made ahead of
 * `needsInspection` because the refusal must cover a call that filter would wave through.
 * `needsInspection` itself stays a pure decision, and nothing else touches disk ahead of it.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { resolveRole, KNOWN_ROLES } = require('./lib/resolve-role');
const { isSpawned } = require('./lib/is-spawned');
const { readSessionPersona } = require('./lib/read-session-persona');
const { readOwnerAway } = require('./lib/read-owner-away');
const { testSeam } = require('./lib/codex-entry');
const { readQuestionSwitches, readAutoRoutineQuestions } = require('./lib/question-switches');
const { readCatalogue, readAutoCatalogue, normalizeName } = require('./lib/standard-questions');
const { readAskWords, readProjectAllowance, matchListed } = require('./lib/ask-words');
const gears = require('./lib/gears');
const { resolveDeclaredTree } = require('./lib/worktree-target');
const { readCodexQuestion, matchingQuestions, validCodexQuestion } = require('./save-codex-answer');
const { readCodexConsent } = require('./lib/codex-consent');
const { profileFile } = require('./lib/model-presets');
const { commandPrefix } = require('./lib/plugin-names');

const TOOL = 'AskUserQuestion';

// ── the shape ────────────────────────────────────────────────────────────────
// A SENTENCE TERMINATOR ends a sentence; a full stop inside a line does not. The lookahead is what
// separates them: a terminator is followed by the end of its line, or by whitespace and then the
// start of a new sentence (a capital, a digit, an opening quote). So `3.5` and `e.g. the` stay
// whole — neither has whitespace after the stop, or has a lower-case letter after it — while a
// line-ending `…100 rows.` splits exactly where a reader would split it.
// A closing quote after the stop still ends the line, so a sentence closing on a quoted clause
// ("the copy is dirty.") is one sentence, not a line missing its terminator.
const TERMINATOR_RE = /[.!?…](?=["'”’]*[ \t]*(?:\r?\n|$)|\s+["'“‘A-Z0-9])/g;
const ENDS_SENTENCE_RE = /[.!?…]["'”’]*$/;

// A LABEL OPENER is one or two alphabetic words, a colon and a space, at a line start — the shape
// every retired marker and field label had (`Choose: `, `Problem: `, `Cost: `). The words must
// be alphabetic with nothing between them but one space, which is exactly why a routine line is not
// one: the comma in `{name}, routine: ` is not a letter.
const LABEL_OPENER_RE = /^[A-Za-z]+(?: [A-Za-z]+)?: /;

// A bullet is a dash, star, plus, bullet char, or `1.` / `1)` opening a line with content after it.
// An en/em dash is deliberately NOT a marker: prose in this estate routinely opens a wrapped line
// with one, and counting those would deny a well-formed ask.
const BULLET_RE = /^\s*(?:[-*+•]|\d+[.)])\s+\S/;

// Emphasis, precision-first. `**` anywhere is a refusal (the contract names it). A single-asterisk
// or underscore PAIR counts only where both delimiters hug non-space on the inside, so two file
// globs on one line (`*.test.mjs … *.spec.mjs`) are not a pair — the second `*` follows a space.
// The underscore arm additionally requires word boundaries, so `snake_case_name` is not emphasis.
const EMPHASIS_RE =
  /\*\*|\*(?=\S)[^*\n]*?(?<=\S)\*|(?<![A-Za-z0-9])_(?=\S)[^_\n]*?(?<=\S)_(?![A-Za-z0-9])/;

const BRACKET_RE = /[()[\]{}]/;

// The confidence CLAUSE, end-anchored on the description it closes. The label's case and inner
// spacing are free (F106's relaxed posture: only a wrong ANSWER earns a refusal, a spelling mismatch
// is normalised), but the clause after the dash is required — a bare value states nothing about why.
// Em dash, en dash or hyphen. End-anchoring on the label, not on a substring search, is what keeps
// the description's own em dash from being read as the clause's.
const CONFIDENCE_RE = /Confidence:\s*(?:high|medium|low)\s*[—–-]\s*\S[^\n]*$/i;
const CONFIDENCE_ANYWHERE_RE = /Confidence:/i;

// The label the recommended option carries, in the shipped spelling and at the label's end. Check
// (i) admits this one literal bracket pair inside an option and nothing else, so accepting a variant
// here would only move the refusal to the bracket check with a less useful reason.
const RECOMMENDED_RE = /\(Recommended\)\s*$/;

// The routine line: a catalogued name, the routine marker, then this run's own facts.
const ROUTINE_LINE_RE = /^(.+?), routine: \S/;
// The plural is the same word: `matchListed` folds a trailing `s` for every listed entry, and a ban
// that caught "routine" but not "routines" would differ from the word checks beside it.
const ROUTINE_WORD_RE = /(?<![A-Za-z0-9])routines?(?![A-Za-z0-9])/i;

// The tool's own schema caps the array at 4, so 3 is the binding bound.
const MAX_QUESTIONS = 3;

// ── retained from F106, unchanged ────────────────────────────────────────────
// The id set is PRECISION-FIRST: a shipped gate's false alarm is the costly side, so only three
// families are flagged. Two independent bounds keep each narrow, and they are NOT the same bound:
// the word anchors on both ends (`F1000` does not match), and the prefix-length bound of 2–4
// letters, which is what actually exempts `PREFIX-12` and every 5+ letter prefix (`SPIKE-3`,
// `STORY-4`, `COVID-19`) — extending the allow-list below will never reach those.
// Deliberately NOT flagged: Q\d+, W\d+, P\d+, G\d+, D\d+ (Q4 is a quarter, 5G a network, W3C a body),
// nor a bare B\d+ — a bug slug needs its name part (B12 is a vitamin or a paper size).
const PREFIXED_ID_RE = /\b([A-Z]{2,4})-\d+\b/g;   // FR-19, CL-150, ADR-100, BUG-15
const SLUG_ID_RE = /\b(?:F\d{2,3}(?:-[A-Z][A-Za-z]+)?|B\d{1,4}-[A-Z][A-Za-z]+)\b/g;   // F42, F42-SomeFeature, B15-DoubleEmail [owner-ask-gate BR-24]
const LEDGER_ID_RE = /\bR-\d{4}-\d{2}-\d{2}-[A-Z]\d+\b/g; // R-2026-09-08-A1

// Well-known technical prefixes carved out of the first family — one place, extendable, and the
// place to add to when a real-world token turns out to read as an id (a version, a bus, a standard,
// a timezone, an instruction set).
const WELL_KNOWN_PREFIXES = new Set([
  'UTF', 'ISO', 'SHA', 'RFC', 'IEEE', 'HTTP', 'TLS', 'GPT', 'IPV',
  'MD', 'AES', 'RSA', 'CVE', 'PR', 'SQL', 'CSV',
  'USB', 'ARM', 'UTC', 'GMT', 'SOC', 'AVX', 'DDR', 'NIST', 'ES', 'EN', 'ANSI', 'IPV6',
]);

// A backtick span is the decidable proxy for "not bare". It does NOT discharge the one-phrase gloss
// obligation — that half stays prose, and the contract says so.
//
// A span is bounded to ONE LINE and closed by a tick run of its own width. Both bounds are
// load-bearing and were measured: an unterminated tick on one line used to re-pair with the opening
// tick of a real span further down, which swallowed a genuinely bare id (a false negative) AND
// re-exposed a correctly quoted one (a false positive) from a single stray character; and the
// double-tick idiom (``ADR-100``) used to match as two empty spans, leaving the id exposed. What
// remains, and is not decidable: a stray tick can still shift the pairing WITHIN its own line.
const BACKTICK_SPAN_RE = /(`+)[^`\n]*\1/g;

// ── the check set: the contract's (a)–(m), exhaustive ────────────────────────
// Each key is one named check. CHECK_NAMES is the SHORT tag (the audit log's `rule` field, which
// the team lead greps); a check may carry per-call DETAIL, which rides the deny reason only.
const CHECK_NAMES = {
  lineCount: 'line count',
  lines: 'line set',
  recommended: '(Recommended) label',
  confidence: 'confidence clause',
  id: 'internal id',
  word: 'vocabulary word',
  pointer: 'pointer phrase',
  emphasis: 'markdown emphasis',
  bracket: 'bracket',
  cap: 'three questions per call',
  header: 'header',
  routine: 'routine line',
  description: 'option description',
};
const CHECK_ORDER = [
  'lineCount', 'lines', 'recommended', 'confidence', 'id', 'word', 'pointer', 'emphasis',
  'bracket', 'cap', 'header', 'routine', 'description',
];

// A pointer, never a recital of every rule: a recital after the failed checks reads as the cause of
// the refusal, and the rewrite lands on what passed.
const REWORD_TAIL =
  'fix only what is named and ask again; the rules are in research-before-asking § The owner-question ' +
  'contract, the word lists in skills/questions-format/references/ask-words.md and the catalogue in ' +
  'skills/questions-format/references/standard-questions.md.';

// The slug confirmation entry exists to show the proposed name, so on its routine ask the slug-shaped
// names its routine line carries are not read as ids — on that question only, and never in the header.
const SLUG_CONFIRMATION = 'slug confirmation';
const PROPOSED_NAME_RE = /\b(?:[FB]\d{1,4}|[A-Z]{2,10}-\d+)(?:-[A-Za-z][A-Za-z0-9]*)+\b/g;

// A refusal on the SESSION'S STATE, not on a question's shape: no rewrite of the ask can pass it, so
// it names no check and takes no REWORD_TAIL. The order of its two instructions is the contract —
// clear-and-ask first, because a mark left set after the owner came back is the case the session can
// fix itself.
const AWAY_REASON =
  'the owner is away for this run, so no question is asked. If the run was declared in the owner\'s ' +
  'words and the owner has written since without declaring it again, the run has ended: write `off` to ' +
  '`.owner-away` with the Write tool in the session scratchpad, or at `.claude/.owner-away` in the working ' +
  'folder if the session has no scratchpad. Read the file first if it already exists. Then ask again. ' +
  'Otherwise put the point on the list and continue independent work. ' +
  'A stop rule the owner named or one of the three choices that wait for the owner holds its part. ' +
  'For other points take the answer the open-point table gives ' +
  '(agents-workflow.md § Owner-away runs).';

const GEAR_ROWS = new Map(gears.ROWS.filter((r) => r.catalogue).map((r) => [normalizeName(r.catalogue), r.row]));
const GEAR_EXEMPT_ROLES = new Set(['learner', 'solo']);

// A refusal on the session's state, like AWAY_REASON: no rewrite of the ask passes it.
const GEAR_REASON = (hits) =>
  `this feature runs under a gear, which answers ${hits.length === 1 ? 'this question' : 'these questions'}, ` +
  `so ${hits.length === 1 ? 'it is' : 'they are'} not asked: ` +
  hits.map((h) => `${h.name} — ${h.value} (the ${h.gear} gear)`).join('; ') +
  '. Take that value, name it and the gear in the record, and continue (agents-workflow.md § Gears).';

/** The gear refusal's reason for this call, or null. Never throws. */
function gearRefusal(data, root, role) {
  if (GEAR_EXEMPT_ROLES.has(role)) return null;
  try {
    const session = data.session_id;
    const tree = resolveDeclaredTree(root, session);
    const hits = [];
    for (const q of data.tool_input.questions) {
      const second = typeof (q && q.question) === 'string' ? q.question.split(/\r?\n/)[1] : undefined;
      const routine = ROUTINE_LINE_RE.exec(second === undefined ? '' : second);
      const row = routine ? GEAR_ROWS.get(normalizeName(routine[1])) : undefined;
      if (row === undefined) continue;
      const v = gears.valueOf({ setting: row, root, tree, session, env: process.env });
      if (v.gear && v.value !== 'asked') hits.push({ name: normalizeName(routine[1]), gear: v.gear, value: v.value });
    }
    return hits.length ? GEAR_REASON(hits) : null;
  } catch {
    return null;
  }
}

function autoRefusal(questions, catalogue) {
  const hits = new Map();
  let hasOwnerQuestions = false;
  let hasResearchCompanion = false;
  for (const q of questions) {
    const second = typeof q?.question === 'string' ? q.question.split(/\r?\n/)[1] : undefined;
    const routine = ROUTINE_LINE_RE.exec(second ?? '');
    const name = routine ? normalizeName(routine[1]) : null;
    const entry = catalogue.get(name);
    if (name === 'research companion' && entry?.askable) {
      hasResearchCompanion = true;
    } else if (!entry || entry.askable) {
      hasOwnerQuestions = true;
    } else {
      hits.set(name, entry.instruction || 'Take the recommended option.');
    }
  }
  if (!hits.size) {
    return hasResearchCompanion && !hasOwnerQuestions
      ? 'auto routine questions are on. Drop the companion and answer without it.'
      : null;
  }

  const answers = [...hits].map(([name, instruction]) => `${name} — ${instruction}`).join(' ');
  return `auto routine questions are on. ${answers} ` +
    'List each answer on its own line in the reply where work next stops.' +
    (hasResearchCompanion ? ' Drop any companion for a question answered by auto.' : '') +
    (hasOwnerQuestions ? ' Ask the remaining owner questions in a separate box.' : '');
}

/**
 * Does this call need inspecting at all? Pure and exported; in `main` only the owner-away mark's
 * `stat` comes ahead of it.
 * An empty or absent `questions` array is the fail-open case. The tool-name arm is defensive rather
 * than load-bearing — the matcher in `hooks.json` means the process does not start for another
 * tool — so it is the arm that still holds if that matcher is ever widened.
 */
function needsInspection(data) {
  if (!data || String(data.tool_name || '') !== TOOL) return false;
  const questions = ((data.tool_input || {}).questions);
  return Array.isArray(questions) && questions.length > 0;
}

/** Every bare internal id in one owner-visible string, backtick spans removed first. */
function bareIds(text) {
  if (typeof text !== 'string' || text === '') return [];
  // Replaced with a SPACE, never '' — joining the sides would fabricate an id out of two halves
  // that were never one (`AD` + `R-100`).
  const clean = text.replace(BACKTICK_SPAN_RE, ' ');
  const hits = [];
  for (const re of [PREFIXED_ID_RE, SLUG_ID_RE, LEDGER_ID_RE]) re.lastIndex = 0; // a caller's .test() would otherwise skip a match
  for (const m of clean.matchAll(PREFIXED_ID_RE)) if (!WELL_KNOWN_PREFIXES.has(m[1])) hits.push(m[0]);
  for (const m of clean.matchAll(SLUG_ID_RE)) hits.push(m[0]);
  for (const m of clean.matchAll(LEDGER_ID_RE)) hits.push(m[0]);
  return hits;
}

/** The names a slug confirmation's routine line proposes; none for any other ask. */
function proposedNames(routineName, routineLine) {
  if (routineName === null || normalizeName(routineName) !== SLUG_CONFIRMATION) return [];
  return [...new Set(routineLine.slice(`${routineName}, routine: `.length).match(PROPOSED_NAME_RE) || [])];
}

/** The text with each whole proposed name replaced by a space, so no id is fabricated across it. */
function withoutNames(text, names) {
  if (typeof text !== 'string' || names.length === 0) return text;
  return names.reduce((s, name) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return s.replace(new RegExp(`(?<![A-Za-z0-9-])${escaped}(?![A-Za-z0-9-])`, 'g'), () => ' ');
  }, text);
}

const idDetail = (ids) => (ids.length === 1
  ? `— the name ${ids[0]} looks like an internal id`
  : `— the names ${ids.slice(0, -1).join(', ')} and ${ids[ids.length - 1]} look like internal ids`);

/** Blank is whitespace-only — never a `||` default, which swallows '' and reads a blank as content. */
const isBlank = (line) => String(line).trim() === '';

/** How many sentences a string closes. The count, not the split — nothing downstream needs the parts. */
function terminators(text) {
  TERMINATOR_RE.lastIndex = 0;
  return (String(text).match(TERMINATOR_RE) || []).length;
}

/** The shipped lists with a consuming project's own allowance removed, or null when unreadable. */
function usableLists(lists) {
  if (!lists || !Array.isArray(lists.words) || !Array.isArray(lists.pointers)) return null;
  const allow = new Set((Array.isArray(lists.allow) ? lists.allow : []).map(canonicalWord));
  // Only the vocabulary carries an allowance: pointing at a fact instead of carrying it is never a
  // project's own plain English, so the pointer set has no per-project removal (spec rules 9, 10).
  return { words: lists.words.filter((w) => !allow.has(canonicalWord(w))), pointers: lists.pointers };
}

/** The allowance and the list are compared on one spelling — `fast-lane` covers `fast lane`. */
const canonicalWord = (w) => String(w || '').trim().toLowerCase().split(/[\s-]+/).filter(Boolean).join(' ');

/** The shipped lists, read from disk with no project allowance — the default when none is passed. */
function shippedLists() {
  const shipped = readAskWords();
  return shipped ? { words: shipped.vocabulary, pointers: shipped.pointers, allow: [] } : null;
}

/**
 * The failed checks for one question, as `{key, text}` rows.
 *
 * FAIL OPEN PER CHECK, not per question: a check whose field is absent or not the shape this gate
 * can read is SKIPPED, never failed. The payload shape is pinned but not live-verified, so a field
 * that turns out to be named something else must cost nothing — the alternative is every ask in
 * every consuming repo denied on a check that was never evaluated.
 */
function checkQuestion(q, catalogue, lists) {
  const failed = [];
  if (!q || typeof q !== 'object') return failed;
  const add = (key, detail) =>
    failed.push({ key, text: detail ? `${CHECK_NAMES[key]} ${detail}` : CHECK_NAMES[key] });

  const options = Array.isArray(q.options) ? q.options : null;
  const readable = (options || []).filter((o) => o && typeof o === 'object' && typeof o.label === 'string');
  // A PARTIALLY readable array is as unreadable as a wholly unreadable one: with one element this
  // gate cannot parse, `(Recommended)` may be sitting on the element it cannot see, and refusing
  // then reports a check that was never evaluated. All or nothing, like the array's own type.
  const optionsLegible = options !== null && readable.length > 0 && readable.length === options.length;
  // Same rule one level down, for the field (d) reads: where NO option carries a string
  // `description`, that field is not the shape this gate reads and (d) is skipped, never failed.
  const described = readable.some((o) => typeof o.description === 'string');
  const words = usableLists(lists);

  const text = typeof q.question === 'string' ? q.question : null;
  let lines = [];
  let routineName = null;
  if (text !== null) {
    lines = text.split(/\r?\n/);
    while (lines.length > 0 && isBlank(lines[lines.length - 1])) lines.pop(); // a trailing newline is not a stray line
    const routine = ROUTINE_LINE_RE.exec(lines[1] === undefined ? '' : lines[1]);
    routineName = routine ? routine[1] : null;
    // The form is the one the writer declared: a routine line sets the routine limit whatever (l)
    // concludes about its name, so an unknown name is refused once, by (l), and never also measured
    // against the other form's limit.
    const sentenceCap = routineName !== null ? 2 : 3;

    // (a) the line count: two lines at most, one question mark, and it is the whole first line. The
    // first-line fault is named beside a line-count fault, so an old-order ask learns both at once.
    const marks = (text.match(/\?/g) || []).length;
    const first = lines.length > 0 ? lines[0].replace(/\s+$/, '') : '';
    if (lines.length > 2) add('lineCount', `— ${lines.length} lines where the limit is 2`);
    if (marks !== 1) add('lineCount', `— ${marks} question marks`);
    else if (!first.endsWith('?') || terminators(first) !== 1) {
      add('lineCount', '— the question sentence is not the whole first line');
    }

    // (b) the line set: the question and the paragraph, each ending with a sentence end
    for (const [n, l] of lines.entries()) {
      if (isBlank(l)) { add('lines', `— line ${n + 1} is blank`); continue; }
      const trimmed = l.replace(/\s+$/, '');
      // The two faults are told apart because the rewrite differs: too many terminators means cut a
      // sentence, none at the end means finish the sentence. One reason has to say which.
      const count = terminators(trimmed);
      if (n > 0 && count > sentenceCap) {
        add('lines', `— line ${n + 1} carries ${count} sentences where the limit is ${sentenceCap}`);
      }
      if (!ENDS_SENTENCE_RE.test(trimmed)) add('lines', `— line ${n + 1} does not end with a sentence end`);
      if (BULLET_RE.test(l)) add('lines', `— line ${n + 1} opens with a bullet`);
      if (LABEL_OPENER_RE.test(l)) add('lines', `— line ${n + 1} opens with a label`);
    }

    // (h) no markdown emphasis, (i) no bracket — the question text only
    const emphasis = lines.map((l) => EMPHASIS_RE.exec(l)).find(Boolean);
    if (emphasis) add('emphasis', `— "${emphasis[0]}"`);
    const brackets = [...new Set(lines.join('\n').match(new RegExp(BRACKET_RE.source, 'g')) || [])];
    if (brackets.length > 0) add('bracket', `in the question text — ${brackets.map((b) => `"${b}"`).join(' ')}`);

    // (l) a routine line names a catalogued entry
    if (routineName !== null && catalogue && typeof catalogue.has === 'function'
      && !catalogue.has(normalizeName(routineName))) {
      add('routine', `"${normalizeName(routineName)}"`);
    }
  }

  // (c) EVERY question, not the call: an unlabelled second question is a question with no
  // recommendation — and the labelled one is the FIRST option, so the owner reads it first.
  //
  // Fail open per check: an array holding no option this gate can READ — plain strings, or an empty
  // array — is skipped, exactly as `options` under another name is. Only the array's TYPE was
  // checked before, so a payload whose options were strings failed a check never really evaluated.
  // (d) the clause belongs to a recommended option's description, so a clause in the header or the question
  // text is wrong whatever the options look like — this half needs no readable option to decide.
  const boxElsewhere = [q.header, text];
  if (optionsLegible) {
    const flagged = options.filter((o) => RECOMMENDED_RE.test(String((o && o.label) || '')));
    // A multi-select may recommend several options — its picks — when they lead, together. A
    // single-choice question, or a multi-select with none flagged, keeps exactly one, first.
    let recommended;
    if (q.multiSelect === true && flagged.length > 0) {
      if (!flagged.every((o, i) => options[i] === o)) {
        add('recommended', flagged.length === 1 ? '— it is not listed first' : '— they are not listed first together');
      }
      recommended = flagged;
    } else {
      if (flagged.length !== 1) add('recommended', `(${flagged.length} of 1)`);
      else if (flagged[0] !== options[0]) add('recommended', '— it is not listed first');
      // Checks (d) and (i) still need one option to read even when (c) just failed, so an ask that is
      // already wrong on the label gets its remaining reasons in the same refusal.
      recommended = [flagged.length === 1 ? flagged[0] : options[0]];
    }

    // (d) the confidence clause closes each recommended option's description, and sits nowhere else
    if (described) {
      for (const r of recommended) {
        const clause = typeof r.description === 'string' ? r.description : '';
        if (!CONFIDENCE_RE.test(clause.replace(/\s+$/, ''))) add('confidence');
      }

      // (m) the description's one sentence. Only a recommended description is cut, and at the
      // clause's LABEL rather than at a well-formed clause, so a malformed clause stays (d)'s refusal
      // alone. An unterminated remainder is a sentence: the catalogue's consequences carry no stop.
      for (const [n, o] of readable.entries()) {
        if (typeof o.description !== 'string') continue;
        let body = o.description;
        if (recommended.includes(o)) {
          const at = body.search(/Confidence:(?![\s\S]*Confidence:)/i);
          if (at >= 0) body = body.slice(0, at);
        }
        body = body.trim();
        const count = terminators(body) + (body !== '' && !ENDS_SENTENCE_RE.test(body) ? 1 : 0);
        if (count > 1) add('description', `— option ${n + 1} carries ${count} sentences where the limit is 1`);
      }
    }
    for (const o of readable) {
      boxElsewhere.push(o.label);
      if (!recommended.includes(o)) boxElsewhere.push(o.description);
    }

    // (i) inside an option, the one admitted bracket pair is the `(Recommended)` label
    for (const o of readable) {
      const label = o.label.replace(RECOMMENDED_RE, '');
      const description = typeof o.description === 'string' ? o.description : '';
      if (BRACKET_RE.test(label) || BRACKET_RE.test(description)) add('bracket', 'in an option');
    }
  }
  if (boxElsewhere.some((s) => typeof s === 'string' && CONFIDENCE_ANYWHERE_RE.test(s))) {
    add('confidence', '— it appears outside the recommended option\'s description');
  }

  // (e) Every surface the owner reads, the header included — it is owner-visible, so it is in.
  const proposed = proposedNames(routineName, lines[1]);
  const surfaces = [withoutNames(text, proposed), q.header];
  for (const o of readable) surfaces.push(withoutNames(o.label, proposed), withoutNames(o.description, proposed));
  const ids = [...new Set(surfaces.flatMap((s) => bareIds(s)))];
  if (ids.length > 0) add('id', idDetail(ids));

  // (f) and (g) the words. The catalogue name on a routine line is the one admitted listed word, so
  // that prefix is stripped from line 2 before the vocabulary scan — and only from it.
  if (words) {
    const scanned = lines.slice();
    if (routineName !== null) scanned[1] = scanned[1].slice(`${routineName}, routine: `.length);
    const wordSurfaces = [...scanned, q.header];
    for (const o of readable) wordSurfaces.push(o.label, o.description);
    const hit = firstHit(wordSurfaces, words.words);
    if (hit) add('word', `"${hit}"`);

    const pointerSurfaces = [...lines, q.header];
    for (const o of readable) pointerSurfaces.push(o.label, o.description);
    const phrase = firstHit(pointerSurfaces, words.pointers);
    if (phrase) add('pointer', `"${phrase}"`);
  }

  // (k) the header carries the decision in a few words — never an id, never the word that a routine
  // line is signalled by, which as a header would claim the whole ask is routine.
  if (typeof q.header === 'string') {
    const header = q.header.trim();
    if (bareIds(header).length > 0) add('header', '— it is an internal id');
    if (header.toLowerCase() === 'routine') add('header', '— it is the word routine');
  }

  // (l) `routine` marks a routine line and nothing else in the ask — including the rest of that
  // line, so only the `{name}, routine: ` prefix is exempt, never the run facts after it.
  const routineSurfaces = lines.slice();
  if (routineName !== null) {
    routineSurfaces[1] = routineSurfaces[1].slice(`${routineName}, routine: `.length);
  }
  for (const o of readable) routineSurfaces.push(o.label, o.description);
  if (routineSurfaces.some((s) => typeof s === 'string' && ROUTINE_WORD_RE.test(s))) {
    add('routine', '— the word routine appears outside a routine line');
  }

  return failed;
}

/** The first entry of `listed` found on any of these surfaces, in surface order then list order. */
function firstHit(surfaces, listed) {
  for (const s of surfaces) {
    const hit = matchListed(typeof s === 'string' ? s : '', listed);
    if (hit) return hit;
  }
  return null;
}

/**
 * The whole call's verdict, or null when it passes. Every failed check is reported together with
 * the FIRST failing question's header, so the author rewrites once rather than per round-trip.
 *
 * `checks` is the short tag (the audit log's `rule`); `detail` is the same set with per-call
 * specifics (the line that failed, the listed word, the unknown catalogue name) and rides the reason.
 */
function evaluate(questions, catalogue, lists, consentQuestion) {
  const cat = catalogue === undefined ? readCatalogue() : catalogue;
  const words = lists === undefined ? shippedLists() : lists;
  const rows = questions.map((q) => ({
    header: String((q && q.header) || ''),
    failed: consentQuestion && q === consentQuestion ? [] : checkQuestion(q, cat, words),
  }));
  const all = rows.flatMap((r) => r.failed);
  if (questions.length > MAX_QUESTIONS) all.push({ key: 'cap', text: CHECK_NAMES.cap });
  if (all.length === 0) return null;

  const ordered = all.slice().sort((a, b) => CHECK_ORDER.indexOf(a.key) - CHECK_ORDER.indexOf(b.key));
  const join = (pick) => {
    const seen = new Set();
    return ordered.map(pick).filter((s) => (seen.has(s) ? false : seen.add(s))).join(', ');
  };
  const first = rows.find((r) => r.failed.length > 0);
  return {
    header: first ? first.header : String((questions[0] && questions[0].header) || ''),
    checks: join((f) => CHECK_NAMES[f.key]),
    detail: join((f) => f.text),
  };
}

function main(input) {
  let data;
  try { data = JSON.parse(input || '{}'); } catch { return allow(); }
  if (!data || typeof data !== 'object') return allow();

  const root = process.env.CLAUDE_PROJECT_DIR || data.cwd || process.cwd();
  const background = isSpawned(data);

  // Ahead of `needsInspection` and of the role: a marked session is refused with no persona
  // registered and with no questions to read.
  if (String(data.tool_name || '') === TOOL && !background && readOwnerAway(data.session_id, root)) {
    return deny(AWAY_REASON);
  }
  if (!needsInspection(data)) return allow();

  const codexQuestion = readCodexQuestion();
  const matching = codexQuestion ? matchingQuestions(data.tool_input.questions, codexQuestion) : [];
  if (matching.length) {
    const change = `The person using this profile can type /${commandPrefix}codex on or /${commandPrefix}codex off to change the answer.`;
    if (background) return deny(`Only the main session may ask the Codex question. ${change}`);
    const state = readCodexConsent();
    if (state === 'yes') return deny(`Codex is already allowed for this profile. ${change}`);
    if (state === 'no') return deny(`Codex is already turned off for this profile. ${change}`);
    if (state === 'unreadable') return deny(`The Codex answer could not be read from ${profileFile(process.env)}. ${change}`);
    if (matching.length !== 1 || !validCodexQuestion(matching[0], codexQuestion)) {
      return deny(`Use this exact question and disclosure: ${codexQuestion.sentence}\n${codexQuestion.thisRun || codexQuestion.disclosure}\nOffer the two single-choice labels "${codexQuestion.yes}" and "${codexQuestion.no}".`);
    }
  }

  const role = resolveRole(data.agent_type || readSessionPersona(data.session_id, root) || 'main');
  if (!KNOWN_ROLES.has(role)) return allow();

  if (!background) {
    const geared = gearRefusal(data, root, role);
    if (geared) return deny(geared);
  }

  if (!readQuestionSwitches().nightcrewQuestionStyle) return allow();

  const questions = data.tool_input.questions;
  const catalogueFile = testSeam('NIGHTCREW_QUESTION_CATALOGUE_FILE');
  const auto = !background && readAutoRoutineQuestions(root).enabled;
  const autoCatalogue = auto ? readAutoCatalogue(catalogueFile) : null;
  if (autoCatalogue) {
    const reason = autoRefusal(questions, autoCatalogue);
    if (reason) return deny(reason);
  }
  const catalogue = autoCatalogue ?? readCatalogue(catalogueFile);

  const shipped = readAskWords();
  const lists = shipped
    ? { words: shipped.vocabulary, pointers: shipped.pointers, allow: readProjectAllowance(root) }
    : null;
  const verdict = evaluate(questions, catalogue, lists, matching[0]);
  if (!verdict) return allow();

  const reason = `${verdict.header ? `${verdict.header}: ` : ''}${verdict.detail} — ${REWORD_TAIL}`;

  if (background) {
    // `rule` stays the SHORT tag the log's four writers and the team lead's triage share; `reason`
    // is the sibling key carrying exactly what the foreground refusal would have said, so the
    // record and the refusal are the same text. `systemMessage` interpolates `rule`, never
    // `reason` — a spawned run must not pay the tail in context.
    const rule = `owner-ask: ${verdict.checks}`;
    logViolation(root, { agent: role, tool: TOOL, path: verdict.header, rule, reason });
    process.stdout.write(JSON.stringify({
      systemMessage: `Nightcrew owner-ask gate: ${role} ${TOOL} -> ${verdict.header} (${rule}). Logged to .claude/audit/violations.log.`,
    }));
    return process.exit(0);
  }
  return deny(reason);
}

// Same record shape as the log's existing writers (boundary-detector.js, read-tracker.js,
// prohibition-gate.js): the team lead greps this file, so a fourth writer inventing its own key
// names would fragment the triage.
function logViolation(root, row) {
  try {
    const dir = path.join(root, '.claude', 'audit');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(
      path.join(dir, 'violations.log'),
      JSON.stringify({ ts: new Date().toISOString(), ...row }) + '\n'
    );
  } catch { /* observation must never wedge the call */ }
}

function deny(reason) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: `Nightcrew owner-ask gate blocked: ${reason}`,
    },
  }));
  process.exit(0);
}

function allow() { process.exit(0); }

module.exports = {
  needsInspection, bareIds, checkQuestion, evaluate,
  PREFIXED_ID_RE, SLUG_ID_RE, LEDGER_ID_RE, WELL_KNOWN_PREFIXES,
  CHECK_NAMES, CHECK_ORDER, REWORD_TAIL, AWAY_REASON, GEAR_REASON,
};

if (require.main === module) {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => (input += d));
  process.stdin.on('end', () => main(input));
}
