#!/usr/bin/env node
/**
 * Nightcrew plan check (F328). Run by hand — it sits beside the step runner in the core plugin's scripts
 * folder — and registered as a PostToolUse(Write|Edit) hook with `--hook`.
 *
 *   plan-check.js --plan {path} [--repo {tree}] [--no-run]
 *   plan-check.js --hook        (stdin: the PostToolUse event)
 *   plan-check.js --help
 *
 * HOOK MODE acts only on a write of a `delivery/plan.md` under `docs/specs/` (a nested issue's too)
 * and checks the plan's own worktree. `--no-run` suppresses reruns in C only. Findings and tag inventory
 * come back as PostToolUse additionalContext, ending with the line that asks for a full plan check before review.
 * The hook always exits 0. SYNCHRONOUS: only a synchronous hook's output reaches the model.
 *
 * The plan header's Purpose line needs a goal, a usability condition and one delimited missing field.
 * A step's `Files:` fields, light and full format alike, are what a build brief takes its files from. Reported:
 * no field, a field that is not `none` and gives no path, files named only in words beside real paths, and a
 * name with no folder that is not at the repository root. A step marked as check A skips it is left out.
 * Three checks over the same step blocks:
 *   A — a backticked span in an `Accept:` that is a raw test command, or asks for the complete run;
 *       a step whose heading marks it `Owner: close` or `Owner: operator` is skipped.
 *   B — a backticked repo-relative path that does not exist, is not git-ignored, and that no step at
 *       or before this one lists under `Files:`.
 *   C — a search in an `Accept:` (`grep`, `rg`, `git grep`) with no `(plan time: N)` result after it;
 *       unless `--no-run`, a search in a safe form is re-run and its value compared.
 * Repository check D inventories removal tags and reports a failed search or a missing cleanup declaration
 * for a tag naming this plan's feature. Inventory alone has no effect on findings or exit status.
 * Check E uses the first backticked path in `**Feature Spec:**`, resolving a generated part to its parent.
 * It applies to a spec or epic under the repository's `docs/specs/`. A header naming any path inside `sdd/`
 * and a feature whose folder holds `sdd/` are exempt. What check E cannot read counts against the plan.
 * It reports unreadable rulings, current product or business entries with no valid `Spec:` outcome,
 * missing kinds, and decided product or business rows whose why lacks a `see plan P{n}` reference to
 * such an entry. Its `E — ` findings count with the rest and feed the build-entry holds.
 * It reports and never refuses, and it never writes a file. The comparison is a plan-time tool: a step
 * already built moves its counts by design.
 *
 * Every program it starts is looked up on PATH by absolute path, passing over the current folder, the
 * repository and any relative PATH entry, each compared as a real path once links and prefixes are
 * resolved, and the repository is found from the real start folder: a `git` or `rg` planted in a
 * checked-out tree never runs. A search's path operand is judged where it really leads.
 *
 * Exit codes are the contract: 0 — no finding; 1 — findings; 2 — it could not run, and it printed
 * `plan-check: cannot run — {why}`.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { readEntries, dotSegments, holdsText, KINDS } = require('./lib/decision-records');
const { parsePointer } = require('./lib/parts');

const USAGE = [
  'Usage:',
  '  plan-check.js --plan {path} [--repo {tree}] [--no-run]',
  '      findings, notes, removal-tag inventory, then one summary line',
  '  plan-check.js --help',
].join('\n');

const SEARCH_TIMEOUT_MS = 10000;
const PLAN_BUDGET_MS = 60000;
const GIT_TIMEOUT_MS = 5000;
const HOOK_GIT_BUDGET_MS = 8000;
const HOOK_ROOT_BUDGET_MS = 2500;
const HOOK_TAG_RESERVE_MS = 3000;

class CannotRun extends Error {}

function fail(why) {
  throw new CannotRun(why);
}

const within = (dir, top) => {
  const rel = path.relative(top, dir);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

// Containment holds only between real paths: a `\\?\` prefix, a junction, a symlink or a short name
// would otherwise reach the repository under another spelling. An entry that cannot be resolved is
// passed over.
function canonical(p) {
  try { return fs.realpathSync.native(p); } catch { return null; }
}

const realPath = (p) => canonical(p) || path.resolve(p);

// The nearest folder at or above `dir` holding `.git`: before git has named the root, a subfolder's
// repository must still be passed over. The walk starts from the real folder, since the spelled
// parents of a link lead away from the repository it points into.
function treeAbove(dir) {
  const start = realPath(dir);
  for (let d = start; ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.git'))) return d;
    if (path.dirname(d) === d) return start;
  }
}

const unquote = (s) => (s.length >= 2 && s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1) : s);

// Windows starts only an .exe or .com without a shell.
function findProgram(name, repo) {
  const names = process.platform === 'win32' ? [`${name}.exe`, `${name}.com`] : [name];
  const cwd = realPath(process.cwd());
  const top = repo ? treeAbove(repo) : null;
  const passOver = (dir) => path.relative(cwd, dir) === '' || (top && within(dir, top));
  for (const entry of (process.env.PATH || '').split(path.delimiter)) {
    const dir = unquote(entry);
    if (!dir || !path.isAbsolute(dir)) continue;
    const full = canonical(dir);
    if (!full || passOver(full)) continue;
    for (const n of names) {
      const file = path.join(full, n);
      const real = canonical(file);
      if (!real || passOver(path.dirname(real)) || (top && within(real, top))) continue;
      try {
        if (!fs.statSync(file).isFile()) continue;
        fs.accessSync(file, fs.constants.X_OK);
        return file;
      } catch { /* the next candidate */ }
    }
  }
  return null;
}

// The result, or `{ failed }` when git could not be started or ran past its time limit.
function git(root, args, { input, until = Infinity } = {}) {
  const program = findProgram('git', root);
  if (!program) return { failed: 'git is not on PATH outside the repository' };
  const left = until - Date.now();
  if (left <= 0) return { failed: 'git timed out' };
  const res = spawnSync(program, args, {
    cwd: root, encoding: 'utf8', input, shell: false, windowsHide: true,
    env: { ...process.env, LC_ALL: 'C' },
    timeout: Math.min(GIT_TIMEOUT_MS, left), maxBuffer: 64 * 1024 * 1024,
  });
  if (res.error?.code === 'ETIMEDOUT') return { stdout: res.stdout, failed: 'git timed out' };
  if (res.error || res.signal) return { stdout: res.stdout, failed: `git cannot run (${res.error?.code || res.signal})` };
  return res;
}

// ---- the step reader ----

const STEP_HEADING = /^#{2,4}\s+Step\s+(\d+[a-z]?)\b(.*)$/i;
const HEADING = /^#{1,6}\s/;
const FENCE = /^[ \t]*(`{3,}|~{3,})(.*)$/;
const MARKDOWN_ITEM = /^( {0,3})(?:[-+*]|(\d{1,9})([.)]))(?: {1,4}(?=\S)|[ \t])/;
const FIELD_AT_LINE = /^(\s*)(?:[-*]\s+)?(?:\*\*)?(Files|Accept):(?:\*\*)?\s*/;
const FIELD_AFTER_DOT = /^\s*(?:\*\*)?(Files|Accept):(?:\*\*)?\s*/;
const LIST_ITEM = /^(\s*)[-*]\s/;
const OWNER_SKIP = /\bOwner:\s*(?:close|operator)\b/i;

// Each `Step N` heading opens a block that runs to the next heading. A fenced sample is neither a
// heading nor read at all: a quoted template's `Accept:` line is no instruction. A fence closes only
// on a bare fence of its own character, at least as long.
function stepBlocks(text) {
  const blocks = [];
  let current = null;
  let fence = null;
  for (const line of text.split(/\r?\n/)) {
    const f = FENCE.exec(fence ? line : line.replace(MARKDOWN_ITEM, ''));
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) fence = null;
      continue;
    }
    if (f && (f[1][0] === '~' || !f[2].includes('`'))) {
      fence = f[1];
      current?.cleanupLines.push('');
      continue;
    }
    const m = STEP_HEADING.exec(line);
    if (m) {
      current = { id: m[1].toLowerCase(), heading: m[2], lines: [], cleanupLines: [] };
      blocks.push(current);
    } else if (HEADING.test(line)) {
      current = null;
    } else if (current) {
      current.lines.push(line);
      current.cleanupLines.push(line);
    }
  }
  return blocks;
}

// A field runs to the next field, the next ` · `, the next list item at its own indent or shallower,
// a blank line or the block's end. The list right below a bare `Files:` line belongs to it, its items at
// the field's own indent too, as the build brief reads it (`planSteps` in lib/seat-brief.js).
function fieldsOf(lines) {
  const fields = [];
  let current = null;
  const close = () => {
    if (current) fields.push({ name: current.name, text: current.parts.join('\n') });
    current = null;
  };
  for (const line of lines) {
    if (!line.trim()) { close(); continue; }
    const item = LIST_ITEM.exec(line);
    if (current?.bare && item?.[1].length === current.indent) current.indent -= 1;
    if (current) current.bare = false;
    if (current && item && item[1].length <= current.indent) close();
    dotSegments(line).forEach((seg, i) => {
      if (i > 0) close();
      const m = (i === 0 ? FIELD_AT_LINE : FIELD_AFTER_DOT).exec(seg);
      if (m) {
        close();
        const indent = i === 0 ? m[1].length : Infinity;
        const name = m[i === 0 ? 2 : 1];
        const value = seg.slice(m[0].length);
        current = { name, indent, parts: [value], bare: name === 'Files' && i === 0 && !item && !value.trim() };
      } else if (current && i === 0) {
        current.parts.push(seg);
      }
    });
  }
  close();
  return fields;
}

// `text` is the span as shown; `raw` keeps its spacing for a run, a line wrap read as one space.
function spans(text) {
  return [...text.matchAll(/(?<!`)`([^`]+)`(?!`)/g)].map((m) => ({
    text: m[1].replace(/\s+/g, ' ').trim(),
    raw: m[1].replace(/\r?\n\s*/g, ' ').trim(),
    start: m.index,
    end: m.index + m[0].length,
  }));
}

const normalise = (p) => p.replace(/\\/g, '/').replace(/^\.\//, '');

function filesListed(fields, exact = false) {
  const out = [];
  for (const f of fields.filter((x) => x.name === 'Files')) {
    const ticked = spans(f.text).map((s) => exact ? s.raw : s.text);
    const list = ticked.length ? ticked : f.text.split(/[,;]/).map((s) => s.trim());
    for (const p of list) if (p && (exact || !/\s/.test(p))) out.push(normalise(p));
  }
  return out;
}

function parsePlan(text) {
  return stepBlocks(text).map((b) => {
    const fields = fieldsOf(b.lines);
    return {
      id: b.id,
      skipA: OWNER_SKIP.test(b.heading),
      body: b.lines.join('\n'),
      cleanupLines: b.cleanupLines,
      accepts: fields.filter((f) => f.name === 'Accept').map((f) => f.text),
      fileFields: fields.filter((f) => f.name === 'Files').map((f) => f.text.trim()),
      files: filesListed(fields),
      cleanupFiles: filesListed(fields, true),
    };
  });
}

// ---- the Files fields ----

const NO_FILES = /^none\b/i;
const SPAN_MARK = /\u0001(\d+)\u0001/g;
// A plural, or a singular that ends its phrase: "the pinning tests named", "one new test file for the
// parser", not "the same test seam".
const FILES_IN_WORDS = /\b(?:(?:file|test|script|fixture|command|record|doc|document|folder|block|pin)s|copies|(?:file|test|script|fixture|command|record|doc|document|folder|block|pin|copy)(?=$|\s+(?:for|of|in|under)\b))\b/i;
const NO_FOLDER = /^[^\\/\s:?*{}[\]<>]*\.[^\\/\s:?*{}[\]<>]+$/;

// A field's entries, each with its code spans, a comment left out: text in brackets, and what follows a
// dash up to the next entry that holds a span.
function fileEntries(field) {
  const list = spans(field);
  let marked = '';
  let at = 0;
  list.forEach((s, i) => {
    marked += `${field.slice(at, s.start)}\u0001${i}\u0001`;
    at = s.end;
  });
  marked += field.slice(at);
  for (let before = null; before !== marked;) {
    before = marked;
    marked = marked.replace(/\([^()]*\)/g, ' ');
  }
  return marked.split(/^\s*[-*]\s/m).flatMap((bullet) => {
    let comment = false;
    return bullet.split(/[,;]|\.(?=\s|$)/).flatMap((part) => {
      const [text, ...rest] = part.split(/\s[—–]\s/);
      const spansIn = [...text.matchAll(SPAN_MARK)].map((m) => list[Number(m[1])].text);
      const skip = comment && !spansIn.length;
      comment = rest.length > 0 || skip;
      const words = text.replace(/\s+/g, ' ').trim();
      return skip || !words ? [] : [{ words, spans: spansIn }];
    });
  });
}

// What a build brief cannot read from the step's `Files:` fields, or reads at the repo root by default.
function checkFiles(step, repo) {
  if (step.skipA) return [];
  if (!step.fileFields.length) {
    return [`step ${step.id}: no Files: field, so a build brief has no file for it — list each file it creates or modifies, or write Files: none`];
  }
  const fields = step.fileFields.filter((text) => !NO_FILES.test(text));
  if (!fields.length) return [];
  const { planScope } = require('./lib/seat-brief');
  if (!planScope([{ files: fields.map((text) => ({ lines: [text] })) }], repo).paths.length) {
    return [`step ${step.id}: Files: gives no path a build brief can read — write each file as a path in backticks (one with a space or a * is not read), or Files: none`];
  }
  return fields.flatMap(fileEntries).flatMap((entry) => {
    if (entry.spans.length) {
      return entry.spans.filter((name) => NO_FOLDER.test(name) && !fs.existsSync(path.join(repo, name)))
        .map((name) => `step ${step.id}: Files: ${name} has no folder, so a build brief puts it at the repo root, where no such file is — write its full path, or ./${name} for a new root file`);
    }
    return FILES_IN_WORDS.test(entry.words)
      ? [`step ${step.id}: Files: "${entry.words}" has no path — if it means a file of this step, add the path; if not, nothing to do`] : [];
  });
}

// ---- check A ----

// Loaded on first use: the hook runs on every Write and Edit, and most are not a plan.
function checkA(step) {
  if (step.skipA) return [];
  const { isRawTestCommand } = require('./test-entry-gate');
  const out = [];
  for (const field of step.accepts) {
    for (const s of spans(field)) {
      if (isRawTestCommand(s.text)) out.push(`step ${step.id}: raw test command in Accept: ${s.text} — name the test file; the step run takes it`);
      else if (/--profile\s+complete\b/.test(s.text)) out.push(`step ${step.id}: complete run in Accept: ${s.text} — asks for the complete run, which the developer seat cannot make`);
    }
  }
  return out;
}

// ---- check B ----

const LINE_RANGE = '\\d+(?:[-–]\\d+)?';
const LINE_CITE = new RegExp(`(?::${LINE_RANGE}(?:,${LINE_RANGE})*|#L\\d+(?:-L?\\d+)?)$`);

function pathCandidate(token) {
  if (!token.includes('/') || /[\s{<*]/.test(token)) return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(token) || /^(?:[a-zA-Z]:|[/\\~])/.test(token)) return null;
  const p = path.posix.normalize(normalise(token.replace(LINE_CITE, '')));
  if (p.startsWith('../') || p === '..' || p.endsWith('/')) return null;
  return /\.[^/.]+$/.test(p.split('/').pop()) ? p : null;
}

const parentOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');

// The ignored paths as `{ set }`, or `{ why }` when git could not answer: a failed answer is never
// read as "nothing ignored".
function ignoredSet(repo, candidates, until) {
  if (!candidates.length) return { set: new Set() };
  const res = git(repo, ['check-ignore', '--stdin', '-z'], { input: `${candidates.join('\0')}\0`, until });
  if (res.failed) return { why: res.failed };
  if (res.status !== 0 && res.status !== 1) return { why: `git check-ignore failed (exit ${res.status})` };
  return { set: new Set((res.stdout || '').split('\0').map(normalise).filter(Boolean)) };
}

// A `Files:` entry ending in `/` lists the whole folder.
const lists = (step, p) => step.files.some((f) => f === p || (f.endsWith('/') && p.startsWith(f)));

function checkB(steps, repo, until) {
  const perStep = steps.map((s) => [...new Set(spans(s.body).map((x) => pathCandidate(x.text)).filter(Boolean))]);
  const missing = [...new Set(perStep.flat())].filter((p) => !fs.existsSync(path.join(repo, ...p.split('/'))));
  const out = steps.map(() => []);
  const ignored = ignoredSet(repo, missing, until);
  if (ignored.why) return { out, cannot: `check B: cannot run — ${ignored.why}; check the new paths by hand` };
  const folders = new Set(steps.flatMap((s) => s.files.map(parentOf)));
  steps.forEach((step, i) => {
    for (const p of perStep[i]) {
      if (!missing.includes(p) || ignored.set.has(p)) continue;
      if (steps.slice(0, i + 1).some((s) => lists(s, p))) continue;
      const later = steps.slice(i + 1).find((s) => lists(s, p));
      if (later) out[i].push(`step ${step.id}: ${p} is created only in step ${later.id}`);
      else if (folders.has(parentOf(p))) out[i].push(`step ${step.id}: no step creates ${p}`);
    }
  });
  return { out, cannot: null };
}

// ---- check C ----

const SEARCH = /^(?:grep|rg|git grep)\s/;
const GIT_SEARCH = /^git\s(?:\S+\s)*grep\s/;
const PLAN_TIME = /\(plan time:\s*(\d+|none)\s*\)/i;

const FLAGS = {
  grep: {
    short: new Set('cnlLrRiIEFPwxeHhvoqsABC'),
    shortValued: new Set('eABC'),
    long: new Set(['--count', '--include', '--exclude', '--exclude-dir']),
    longValued: new Set(['--include', '--exclude', '--exclude-dir']),
  },
  rg: {
    short: new Set('cnlisSFPwxeHvoUgtABC'),
    shortValued: new Set('egtABC'),
    long: new Set(['--count', '--glob', '--type', '--multiline', '--fixed-strings']),
    longValued: new Set(['--glob', '--type']),
  },
};
FLAGS['git grep'] = { ...FLAGS.grep, long: new Set([...FLAGS.grep.long, '--untracked']) };

// Words as a POSIX shell splits them; `unsafe` names an operator outside quotes, or an expansion the
// shell would make outside quotes or inside double quotes.
function shellWords(s) {
  const words = [];
  let word = null;
  const expansion = (i) => s[i] === '$' && /[({A-Za-z_]/.test(s[i + 1] || '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'") {
      const j = s.indexOf("'", i + 1);
      if (j === -1) return { unsafe: 'unclosed quote' };
      word = (word || '') + s.slice(i + 1, j);
      i = j;
    } else if (c === '"') {
      let j = i + 1;
      let buf = '';
      for (; j < s.length && s[j] !== '"'; j++) {
        if (s[j] === '\\' && j + 1 < s.length && '$`"\\'.includes(s[j + 1])) { buf += s[j + 1]; j++; } else if (expansion(j)) return { unsafe: `$${s[j + 1]}` };
        else buf += s[j];
      }
      if (j >= s.length) return { unsafe: 'unclosed quote' };
      word = (word || '') + buf;
      i = j;
    } else if (c === '\\') {
      word = (word || '') + (s[i + 1] || '');
      i += 1;
    } else if (/\s/.test(c)) {
      if (word !== null) words.push(word);
      word = null;
    } else if ('|;&<>`'.includes(c)) {
      return { unsafe: c };
    } else if (expansion(i)) {
      return { unsafe: `$${s[i + 1]}` };
    } else {
      word = (word || '') + c;
    }
  }
  if (word !== null) words.push(word);
  return { words };
}

// The program, its arguments and its path operands — or `why` it is not a safe form.
function safeForm(span) {
  const parsed = shellWords(span);
  if (parsed.unsafe) return { why: `not a safe form (${parsed.unsafe})` };
  const words = parsed.words;
  let kind;
  let rest;
  if (words[0] === 'grep' || words[0] === 'rg') [kind, rest] = [words[0], words.slice(1)];
  else if (words[0] === 'git' && words[1] === 'grep') [kind, rest] = ['git grep', words.slice(2)];
  else if (words[0] === 'git') return { why: 'git option before grep' };
  else return { why: 'not a safe form' };
  const flags = FLAGS[kind];
  const operands = [];
  let pattern = false;
  let ended = false;
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (ended || a === '-' || !a.startsWith('-')) { operands.push({ word: a, afterEnd: ended }); continue; }
    if (a === '--') { ended = true; continue; }
    if (a.startsWith('--')) {
      const name = a.includes('=') ? a.slice(0, a.indexOf('=')) : a;
      if (!flags.long.has(name)) return { why: `unrecognised flag ${name}` };
      if (flags.longValued.has(name) && !a.includes('=')) i += 1;
      continue;
    }
    for (let k = 1; k < a.length; k++) {
      const letter = a[k];
      if (!flags.short.has(letter)) return { why: `unrecognised flag -${letter}` };
      if (flags.shortValued.has(letter)) {
        if (letter === 'e') pattern = true;
        if (k === a.length - 1) i += 1;
        break;
      }
    }
  }
  const paths = operands.slice(pattern ? 0 : 1)
    .filter((o) => kind !== 'git grep' || o.afterEnd || /[./]/.test(o.word))
    .map((o) => o.word)
    .filter((w) => w !== '-');
  if (paths.some((w) => /[*?[]/.test(w))) return { why: 'wildcard operand' };
  const [program, args] = kind === 'git grep' ? ['git', ['grep', ...rest]]
    : kind === 'rg' ? ['rg', ['--no-config', ...rest]] : [kind, rest];
  return { program, args, paths };
}

const MISSING_FILE = /No such file|cannot find the (?:file|path)|not in the working tree|does not exist/i;

function valueOf(stdout) {
  const t = String(stdout || '').trim();
  if (/^\d+$/.test(t)) return Number(t);
  return t.split(/\r?\n/).filter((l) => l.trim()).length;
}

function searchEnv() {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.toUpperCase() === 'RIPGREP_CONFIG_PATH') delete env[k];
  return env;
}

function runSearch(form, repo, budget) {
  const left = budget.until - Date.now();
  if (left <= 0) return { why: 'past the time budget' };
  const program = findProgram(form.program, repo);
  if (!program) return { why: `${form.program} is not on PATH outside the repository` };
  const res = spawnSync(program, form.args, {
    cwd: repo, env: searchEnv(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: false, windowsHide: true,
    timeout: Math.min(SEARCH_TIMEOUT_MS, left), maxBuffer: 64 * 1024 * 1024,
  });
  if (res.error && res.error.code !== 'ETIMEDOUT') return { why: `${form.program} cannot run (${res.error.code})` };
  if (res.error || res.signal) return { why: 'past the time limit' };
  const stderr = (res.stderr || '').split(/\r?\n/).find((l) => l.trim()) || '';
  if (res.status >= 2) return MISSING_FILE.test(stderr) ? { why: `a file does not exist (${stderr.trim()})` } : { fails: stderr.trim() };
  return { value: valueOf(res.stdout) };
}

// A path operand that exists is judged where it really leads: a link inside the repo may point out.
const insideRepo = (repo, p) => {
  const full = path.resolve(repo, p);
  const found = canonical(full);
  return found ? within(found, realPath(repo)) : within(full, repo);
};

function checkC(step, repo, opts, budget, tally) {
  const findings = [];
  const notes = [];
  for (const field of step.accepts) {
    const list = spans(field);
    list.forEach((s, i) => {
      if (!SEARCH.test(s.text) && !GIT_SEARCH.test(s.text)) return;
      const tail = field.slice(s.end, i + 1 < list.length ? list[i + 1].start : field.length);
      const note = PLAN_TIME.exec(tail);
      if (!note) {
        findings.push(`step ${step.id}: search has no plan-time result: ${s.text}`);
        return;
      }
      if (opts.noRun) { tally.notRun += 1; return; }
      const said = note[1].toLowerCase();
      const expected = said === 'none' ? 0 : Number(said);
      const form = safeForm(s.raw);
      const outside = form.paths && form.paths.find((p) => !insideRepo(repo, p));
      const absent = form.paths && form.paths.find((p) => !fs.existsSync(path.resolve(repo, p)));
      const result = form.why ? form
        : outside ? { why: `${outside} is outside the repo` }
          : absent ? { why: `${absent} does not exist` } : runSearch(form, repo, budget);
      if (result.why) {
        tally.notRun += 1;
        notes.push(`step ${step.id}: not run — ${result.why}; check by hand: ${s.text}`);
        return;
      }
      tally.run += 1;
      if (result.fails !== undefined) findings.push(`step ${step.id}: the search fails: ${result.fails}: ${s.text}`);
      else if (result.value !== expected) findings.push(`step ${step.id}: plan time says ${said}, now ${result.value}: ${s.text}`);
    });
  }
  return { findings, notes };
}

// ---- check D ----

const TAG_LABEL = 'Being removed:';
const TAG_SEARCH = `^[[:blank:]]*((>|[-+*][[:blank:]]+|[0-9]+[.)][[:blank:]]+)[[:blank:]]*)*${TAG_LABEL}`;
const TAG_FIELDS = /^(.+?) — why: (.+?) — removal: (.+)$/;
const TAG_PLACEHOLDER = /^\{[^{}]+\}$/;
const DELETE_TAG = /^ {0,3}Delete the tag for (.+)$/i;
const INCOMPLETE_TAG_SCAN = /^(?:error|fatal):|^warning: .*\b(?:skipp(?:ed|ing)|(?:cannot|unable to) read|could not open directory)\b/im;
const withoutTrailingPunctuation = (text) => text.replace(/[.,;:!?]+$/, '');

function cleanupParts(lines) {
  const parts = new Set();
  let paragraph = [];
  let paragraphItem = null;
  const finish = () => {
    // A code span can cross source lines within a paragraph or list item.
    const part = paragraph.length === 1 && DELETE_TAG.exec(paragraph[0].trimEnd())?.[1];
    if (part) parts.add(part.toLowerCase());
    paragraph = [];
    paragraphItem = null;
  };
  for (const line of lines) {
    let item = MARKDOWN_ITEM.exec(line);
    // An ordered marker other than 1 continues the paragraph unless it starts a sibling item.
    if (item?.[2] && Number(item[2]) !== 1 && paragraph.length &&
        (item[1] !== paragraphItem?.[1] || item[3] !== paragraphItem?.[3])) item = null;
    const lightFields = !item && FIELD_AT_LINE.test(line) && dotSegments(line).length > 1;
    if (!line.trim() || item || lightFields) finish();
    if (item) paragraphItem = item;
    if (line.trim() && !lightFields) paragraph.push(item ? line.slice(item[0].length) : line);
  }
  finish();
  return parts;
}

function checkD(steps, repo, plan, until) {
  const search = (scope) => git(repo, [
    '-c', 'submodule.recurse=false', 'grep', ...scope, '--full-name', '--no-color', '--no-heading', '--no-column',
    '-n', '-z', '-I', '-E', '-e', TAG_SEARCH, '--', '.',
    // Keep the wildcard separate for the platform-contract lint's comment stripper.
    ':(exclude)docs/specs/' + '**',
  ], { until });
  // The untracked pass also reads tracked paths but can omit those covered by ignore rules.
  const scans = [search([]), search(['--untracked', '--exclude-standard'])];
  const inventory = [];
  const findings = [];
  if (scans.some((res) => res.failed || (res.status !== 0 && res.status !== 1) || INCOMPLETE_TAG_SCAN.test(res.stderr || ''))) {
    findings.push('D — tag search did not finish');
  }

  const planPath = plan && path.resolve(plan).replace(/\\/g, '/');
  const slug = planPath && PLAN_PATH.test(planPath) ? path.posix.basename(path.posix.dirname(path.posix.dirname(planPath))) : '';
  const cleanup = steps.map((step) => ({ files: step.cleanupFiles, parts: cleanupParts(step.cleanupLines) }));
  const seen = new Set();
  const namesByFile = new Map();
  const removals = [];
  const matches = scans.flatMap((res) => [...(res.stdout || '').matchAll(/([^\0]+)\0(\d+)\0([^\n]*)\n/g)]);
  for (const [record, file, number, line] of matches) {
    if (seen.has(record)) continue;
    seen.add(record);
    const tag = line.slice(line.indexOf(TAG_LABEL)).replace(/\r$/, '');
    const fields = TAG_FIELDS.exec(tag.slice(TAG_LABEL.length).trim())?.slice(1).map((field) => field.trim());
    if (fields?.every((field) => TAG_PLACEHOLDER.test(field))) continue;
    inventory.push(`D — part being removed: ${file}:${number} — ${tag}`);
    if (!fields) continue;
    const [part, , removal] = fields;
    if (!namesByFile.has(file)) namesByFile.set(file, new Set());
    namesByFile.get(file).add(part.toLowerCase());
    const id = withoutTrailingPunctuation(removal.split(/\s+/, 1)[0]);
    if (!id) continue;
    if (slug === id || slug.startsWith(`${id}-`)) removals.push({ file, part });
  }
  for (const { file, part } of removals) {
    const names = namesByFile.get(file);
    const partName = part.toLowerCase();
    const stem = withoutTrailingPunctuation(partName).trimEnd();
    const matchesStem = (name) => withoutTrailingPunctuation(name).trimEnd() === stem;
    const uniqueStem = [...names].filter(matchesStem).length === 1;
    const declared = cleanup.some(({ files, parts }) => files.includes(file) && (
      parts.has(partName) || (uniqueStem && [...parts].some((name) => !names.has(name) && matchesStem(name)))
    ));
    if (declared) continue;
    findings.push(`D — this feature removes it: ${file} — ${part} — no step deletes the tag`);
  }
  return { findings, inventory };
}

// ---- check E ----

const FEATURE_SPEC = /^\*\*Feature Spec:\*\*[ \t]*(.*)$/m;
const SPEC_PATH = /^docs\/specs\/(?:[^/]+\/)+[^/]*(?:spec|epic)\.md$/i;
const IN_SDD = /(?:^|\/)sdd\//i;
const LEVEL_HEADING = /^(#{1,6})[ \t]+(.*?)[ \t]*$/;
const DECISION_HEADING = /^(Decisions(?: and why)?)(?:[ \t]+\([^()]+\))?$/;
const VALID_SPEC = /^(?:written as (?:spec|epic) D\d+|already in the spec\s+—\s+(?![-—–]+$)[^{}\s][^{}]*)$/i;
const SEE_PLAN = /see plan P(\d+)[\s.;)]*$/i;
const SPEC_KINDS = new Set(['product', 'business']);
const clean = (v) => (v || '').replace(/`/g, '').trim();
const bare = (v) => clean(v).replace(/\*|__/g, '').trim();
const firstWord = (v) => (/^[a-z][a-z-]*/.exec(bare(v).toLowerCase()) || [''])[0];

function hasSdd(folder) {
  try { return fs.statSync(path.join(folder, 'sdd')).isDirectory(); } catch { return false; }
}

function eligibleSpec(target, repo) {
  const full = repo ? path.resolve(repo, target) : path.posix.normalize(target);
  const eligible = (file) => {
    const relative = repo ? normalise(path.relative(repo, file)) : file;
    return SPEC_PATH.test(relative) && !IN_SDD.test(relative);
  };
  if (!eligible(full)) return null;
  const resolved = repo ? realPath(full) : full;
  return eligible(resolved) ? resolved : null;
}

function specGoverned(header, planPath, repo) {
  const m = FEATURE_SPEC.exec(header);
  if (!m || /^none\b/i.test(m[1].trim())) return false;
  const paths = spans(m[1]).map(({ raw }) => normalise(raw)).filter((value) => value.includes('/') || /\.md$/i.test(value));
  if (!paths.length || paths.some((value) => IN_SDD.test(path.posix.normalize(value)))) return false;
  const full = eligibleSpec(paths[0], repo);
  if (!full) return false;
  if (planPath) {
    const delivery = path.dirname(path.resolve(planPath));
    if (path.basename(delivery) === 'delivery' && hasSdd(path.dirname(delivery))) return false;
  }
  if (repo) {
    let pointer = null;
    try { pointer = parsePointer(fs.readFileSync(full, 'utf8')); } catch { /* The plan may name a future definition. */ }
    if (pointer) {
      const parent = eligibleSpec(normalise(pointer.list), repo);
      if (!parent || hasSdd(path.dirname(path.dirname(parent)))) return false;
    }
  }
  return true;
}

// Decision sections allow a parenthetical qualifier. Fenced samples are left out.
function sectionLines(text) {
  const out = new Map();
  let name = null;
  let fence = null;
  for (const line of text.split(/\r?\n/)) {
    const f = FENCE.exec(fence ? line : line.replace(MARKDOWN_ITEM, ''));
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) fence = null;
      continue;
    }
    if (f && (f[1][0] === '~' || !f[2].includes('`'))) {
      fence = f[1];
      continue;
    }
    const h = LEVEL_HEADING.exec(line);
    if (h && h[1].length <= 2) {
      name = h[1].length === 2 ? DECISION_HEADING.exec(h[2])?.[1] : null;
      if (name && !out.has(name)) out.set(name, []);
    } else if (name) {
      out.get(name).push(line);
    }
  }
  return out;
}

// A `|` inside a code span or escaped as `\|` splits no cell.
function tableCells(line) {
  const body = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = [];
  let cell = '';
  let code = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '\\' && body[i + 1] === '|') { cell += '|'; i += 1; continue; }
    if (c === '`') code = !code;
    if (c === '|' && !code) { cells.push(cell.trim()); cell = ''; continue; }
    cell += c;
  }
  cells.push(cell.trim());
  return cells;
}

// A column the table lacks reads null: a plan written before the kind or status column.
function decisionRows(lines) {
  const rows = [];
  let head = null;
  for (const line of lines) {
    if (!line.trim().startsWith('|')) { head = null; continue; }
    const cells = tableCells(line);
    if (!head) { head = cells.map((c) => firstWord(c)); continue; }
    if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
    const at = (name) => {
      const i = head.indexOf(name);
      return i === -1 ? null : (cells[i] ?? '');
    };
    rows.push({ decision: (at('decision') ?? cells[0]).replace(/\s+/g, ' '), kind: at('kind'), why: at('why') ?? cells.join(' '), status: at('status') });
  }
  return rows;
}

function checkE(text, planPath, repo) {
  const [header] = text.split(/^#{2,6}[ \t]/m, 1);
  if (!specGoverned(header, planPath, repo)) return [];
  const sections = sectionLines(text);
  const rulings = sections.get('Decisions and why') || [];
  const entries = new Map();
  for (const { id, fields } of readEntries(rulings, 'P', { wholeValues: true })) {
    if (!entries.has(id)) entries.set(id, fields);
  }
  const out = [];
  if (!entries.size && holdsText(rulings.join('\n').replace(/<!--[\s\S]*?-->/g, '').split('\n'))) {
    out.push('E — Decisions and why: entries not readable — number them as P entries');
  }
  for (const [id, fields] of entries) {
    if (firstWord(fields.state) === 'replaced') continue;
    const kind = firstWord(fields.kind);
    if (!KINDS.includes(kind)) out.push(`E — ${id}: kind missing`);
    else if (SPEC_KINDS.has(kind) && !VALID_SPEC.test(clean(fields.spec))) out.push(`E — ${id}: spec outcome owed`);
  }
  for (const row of decisionRows(sections.get('Decisions') || [])) {
    const kind = firstWord(row.kind);
    if (!KINDS.includes(kind)) {
      out.push(`E — Decisions row "${row.decision}": kind missing`);
      continue;
    }
    if (!SPEC_KINDS.has(kind) || bare(row.status).toLowerCase() === 'deferred') continue;
    const named = SEE_PLAN.exec(clean(row.why))?.[1];
    if (named && SPEC_KINDS.has(firstWord(entries.get(`P${named}`)?.kind))) continue;
    out.push(`E — Decisions row "${row.decision}": product decision with no plan entry`);
  }
  return out;
}

// ---- the plan ----

function checkPlan(text, repo, opts = {}) {
  const steps = parsePlan(text);
  const until = opts.until ?? Infinity;
  const b = checkB(steps, repo, until - HOOK_TAG_RESERVE_MS);
  const d = checkD(steps, repo, opts.plan, until);
  const budget = { until: Date.now() + PLAN_BUDGET_MS };
  const tally = { run: 0, notRun: 0 };
  const findings = [];
  const notes = [];
  steps.forEach((step, i) => {
    const c = checkC(step, repo, opts, budget, tally);
    findings.push(...checkFiles(step, repo), ...checkA(step), ...b.out[i], ...c.findings);
    notes.push(...c.notes);
  });
  findings.push(...d.findings, ...checkE(text, opts.plan, repo));
  const [header] = text.split(/^#{2,6}[ \t]/m, 1);
  const purpose = header.match(/^\*\*Purpose:\*\*[ \t]*(\S[^\r\n]*)/m)?.[1];
  if (!purpose) findings.push('no purpose line');
  else {
    const marker = /[ \t]*—[ \t]+usable when:[ \t]*/i.exec(purpose);
    const goal = marker ? purpose.slice(0, marker.index) : purpose;
    const conditions = marker ? purpose.slice(marker.index + marker[0].length) : '';
    const missingFields = [...conditions.matchAll(/;[ \t]*missing:[ \t]*([^;—]*)/gi)];
    const [missingField] = missingFields;
    const missing = missingField?.[1].trim();
    if (!goal.trim() || /^(?:\{|missing:)/i.test(goal)) findings.push('purpose line needs a measurable goal');
    if (!conditions.slice(0, missingField?.index).trim()) findings.push('purpose line needs a usable when: condition');
    if (missingFields.length !== 1 || !missing || missing.startsWith('{')) {
      findings.push('purpose line needs one missing: field with none or named missing parts');
    }
  }
  return { findings, notes, inventory: d.inventory, hasSteps: steps.length > 0,
    cannot: b.cannot ? [b.cannot] : [], run: tally.run, notRun: tally.notRun };
}

function summaryLine(result) {
  return `plan-check: ${result.findings.length} findings, ${result.run} searches run, ${result.notRun} not run`
    + ' — searches compare with plan-time results; run before the build';
}

// The worktree root or null outside a tree. Hook mode can use a .git marker to report a failed scan.
function gitRoot(dir, until, allowMarkedRoot = false) {
  const res = git(realPath(dir), ['rev-parse', '--show-toplevel'], { until });
  if (res.status === 0 && res.stdout.trim()) return realPath(res.stdout.trim());
  if (allowMarkedRoot) {
    const markedRoot = treeAbove(dir);
    if (fs.existsSync(path.join(markedRoot, '.git'))) return markedRoot;
  }
  if (res.failed) fail(res.failed);
  return null;
}

function parseArgs(argv) {
  const opts = { noRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--no-run') { opts.noRun = true; continue; }
    const eq = a.indexOf('=');
    const name = a.startsWith('--') && eq !== -1 ? a.slice(0, eq) : a;
    if (name !== '--plan' && name !== '--repo') fail(`unknown argument ${a}`);
    const value = eq !== -1 && a.startsWith('--') ? a.slice(eq + 1) : argv[++i];
    if (!value || value.startsWith('--')) fail(`${name} was given with no value`);
    opts[name.slice(2)] = value;
  }
  if (!opts.plan) fail('--plan is required');
  return opts;
}

function cli(argv) {
  const say = (line) => process.stdout.write(`${line}\n`);
  if (argv[0] === '--help' || argv[0] === '-h') {
    say(USAGE);
    return 0;
  }
  try {
    const opts = parseArgs(argv);
    let text;
    try { text = fs.readFileSync(opts.plan, 'utf8'); } catch (err) { fail(`cannot read the plan ${opts.plan} (${err.code || 'unreadable'})`); }
    const repo = opts.repo ? realPath(opts.repo) : gitRoot(path.dirname(path.resolve(opts.plan)));
    if (!repo) fail(`${path.dirname(opts.plan)} is not inside a git work tree; pass --repo`);
    const result = checkPlan(text, repo, opts);
    for (const line of [...result.findings, ...result.notes, ...result.cannot, ...result.inventory]) say(line);
    if (!result.hasSteps) fail(`no step found in ${opts.plan}`);
    say(summaryLine(result));
    return result.findings.length ? 1 : 0;
  } catch (err) {
    const why = err instanceof CannotRun ? err.message : `unexpected error: ${String(err && err.message || err).split(/\r?\n/)[0]}`;
    say(`plan-check: cannot run — ${why}`);
    return 2;
  }
}

// ---- the hook mode ----

const PLAN_PATH = /(?:^|\/)docs\/specs\/(?:[^/]+\/)+delivery\/plan\.md$/;

// Keep time for startup and output outside the shared git deadline.
function hookContext(evt) {
  const started = Date.now();
  const ti = (evt && evt.tool_input) || {};
  if (typeof ti.file_path !== 'string' || !ti.file_path) return '';
  const file = path.resolve(evt.cwd || process.cwd(), ti.file_path).replace(/\\/g, '/');
  if (!PLAN_PATH.test(file)) return '';
  const root = gitRoot(path.dirname(file), started + HOOK_ROOT_BUDGET_MS, true);
  if (!root) return '';
  const result = checkPlan(fs.readFileSync(file, 'utf8'), root, { noRun: true, plan: file, until: started + HOOK_GIT_BUDGET_MS });
  const lines = [...result.findings, ...result.cannot, ...result.inventory];
  if (!lines.length) return '';
  lines.push(`Run plan-check.js --plan ${file} before the review: it also re-runs the search checks.`);
  return lines.join('\n');
}

function hook() {
  let raw = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (c) => (raw += c));
  process.stdin.on('end', () => {
    try {
      const context = hookContext(JSON.parse(raw || '{}'));
      if (context) {
        process.stdout.write(JSON.stringify({
          hookSpecificOutput: {
            hookEventName: 'PostToolUse',
            additionalContext: context,
          },
        }));
      }
    } catch { /* a plan write is never refused and never answered with an error */ }
  });
}

module.exports = { checkPlan, checkE, gitRoot, findProgram, realPath };

if (require.main === module) {
  if (process.argv[2] === '--hook') hook();
  else process.exitCode = cli(process.argv.slice(2));
}
