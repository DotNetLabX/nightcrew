#!/usr/bin/env node
/**
 * Nightcrew handoff-latency tracker. Async, observe-only — never blocks, never changes any behaviour.
 *
 * Why this exists (F81): the pipeline's wall-clock cost is not all model time. Between a subagent
 * handing back and the coordinator resuming or spawning the next one there is dead time, and nobody
 * could say how much of a run it was — the number had never been measured, only argued about.
 * This hook records the two endpoints so the gap can be quantified.
 *
 * It deliberately does NOT split that gap into "waiting for the human" versus "the machine was
 * busy". Reading the cause is the owner's; a script that guessed would be inventing the very number
 * this instrumentation exists to establish.
 *
 * Records, appended one JSON line each to .claude/audit/handoff.jsonl:
 *   - SubagentStop                 -> { ts, event:"handback",   agent_id, agent_type, token, session[, step | range_end] }
 *   - PostToolUse(SendMessage)     -> { ts, event:"resume",     target, token, session }
 *   - PostToolUse(Agent)           -> { ts, event:"spawn",      target, token, session }
 *   - Stop                         -> { ts, event:"turn-end",   prompt_id, session }
 *   - UserPromptSubmit             -> { ts, event:"user-resume", prompt_id, session }
 * Every record also carries `plugin_version`, read from this plugin's own plugin.json (omitted when
 * unreadable); lib/handoff-log.js builds and writes the rows: a reader takes each spawn's plugin version from here — a subagent's by
 * agent_id, a main session's by session — since no transcript line carries one.
 *
 * The last two bracket the OTHER half of the same dead time: `Stop` fires when the main session
 * hands control back to a human, `UserPromptSubmit` when that human's next prompt lands — the gap
 * between them is the part of the wall clock this file could not previously attribute to anyone.
 * Neither carries `tool_name`, same as a genuine SubagentStop handback, so they are dispatched on
 * `hook_event_name` BEFORE the tool-less branch below — otherwise both would misrecord as handbacks
 * with no agent to attribute the gap to.
 *
 * The optional `step` (F175, ADR-122): a developer hands back after every step with
 * `Step {n} done for …`; on such a mid-slice checkpoint (lib/step-checkpoint.js, the same matcher
 * the verify gate uses) the handback carries `step: "{n}"`, so a step's time and tokens join
 * exactly — its resume-to-handback window against the platform transcript — instead of being
 * inferred from hand-back order. The role test goes through the shared resolver, since this
 * hook's own recorded `agent_type` keeps a named spawn's role-prefixed name (`dev-s1`) as it is. Any
 * other role, "ready for Step 1", "range complete" or an unrecognised message: no `step` key (a
 * developer's range end carries `range_end` instead, below). `--report` ignores the field.
 *
 * The optional `range_end`: the developer's hand-back that ends its range ("range complete" or "ready for
 * Step 1", the matcher's range-end test) carries the range's last step id as `range_end`, read from the
 * developer's state file below before this hand-back rewrites it, so the range's last step gets a window
 * too. Never beside `step`; absent with no state file, no range, a fix phase or any other role. `--report`
 * ignores it. A hand-back whose own line opens with `Step {n} done for` is a step checkpoint and carries none,
 * whatever range-end phrase it quotes elsewhere; only that line itself naming a range end makes it one.
 *
 * One state file per developer (F176), .claude/audit/dev-steps/{agentId}.json —
 * `{ name, range: {from, to} | null, phase: "analyze" | "review-fixes" | "fixes" | null, step | null,
 * total?, cycle?, phaseDone?, slug?, ts }` — kept for a renderer of the agents list, which cannot afford to
 * scan this log every few seconds (none ships with this plugin), and read by test-entry-gate.js for the
 * developer's work unit and feature:
 *   - an unnamed developer spawn (the Agent result carries `agentId`) writes it: the name is the
 *     description's first word, `phase: "analyze"` when the prompt opens with `Analyze`,
 *     `phase: "review-fixes"` with `cycle: "N/M"` when it carries `Fix round for … Cycle N/M`, and the
 *     range comes from the prompt (`Your slice: a–b` beats `Your steps: a–b`; `Build {slug}, steps
 *     a–b`; `Implement. Steps: a–b`; en dash or hyphen); `total` is the plan's highest step
 *     number, every step counted — read from the `Plan:` path the prompt names, else the slug folder's `delivery/plan.md`, one to three levels under docs/specs (under its `Tree:` when named), and
 *     left out when no plan is found; a resume keeps it; `slug` is the feature the prompt opens with
 *     (`Analyze`, `Fix round for`, `Build {slug}, steps`), else the folder its `Plan:` path names under
 *     docs/specs, and a resume that names one replaces it;
 *   - a SendMessage to an id that has a file replaces the range when the message carries one,
 *     `Implement. Steps:` clears the phase, a fix-round line sets `review-fixes`, and any other
 *     resume of a developer whose range is finished sets `fixes`; every resume clears `phaseDone`;
 *   - a developer hand-back sets `step` — the checkpoint's id, or the range's last on the range's
 *     last hand-back — and clears the phase; a hand-back recording neither (the analysis) keeps it;
 *     a hand-back in a fix phase keeps the phase and sets `phaseDone`.
 * Written to a temp file and renamed; an id outside lib/safe-id.js's pattern gets no file; files
 * a day old are pruned on each write; every error is swallowed and the log records are unchanged.
 * A named spawn has no agent id at spawn, so it gets no file.
 *
 * One type file per started subagent, .claude/audit/agent-types/{agentId}.json — `{ type, ts }`,
 * the platform's own `agent_type` from SubagentStart, named or unnamed. It is such a renderer's only
 * role source: the agents-list payload carries `local_agent` for every task, and its `label` is
 * live activity text. Same safe-id, temp-and-rename and day-old pruning as the developer files;
 * SubagentStart writes no handoff record.
 *
 * A SubagentStop event with no `agent_type` is skipped, not recorded as `"unknown"`: the platform
 * fires an internal event of that shape roughly every 30 s while a real subagent is still running,
 * and its `agent_id` matches no running agent — it is not a handback. A genuine handback always
 * carries a non-empty `agent_type`.
 *
 * `--report` prints, per agent, each handback -> next-resume latency in ms plus the per-round
 * total, and separately, per session, each turn-end -> next-user-resume gap (the human-wait
 * section) plus the per-session total. A later turn-end of the same session and the same non-empty prompt id
 * supersedes an earlier one no resume closed: dropped, neither counted nor left open, so the wait runs from the
 * last stop of the prompt. Rows marked `engine: "codex"` — a Codex seat job's start and end, written by the job
 * helper (lib/seat-records.js) — pair with no Claude agent: a last section lists each seat job, start to end. A refused stop (whose turn-end is still written) is one source; a notification wake-up
 * turn, which carries its owner prompt's id, is the other.
 *
 * THREE PLATFORM ASSUMPTIONS, ALL UNVERIFIED — the live probe is operator-owed:
 *   1. That PostToolUse fires for `SendMessage` at all. If it does not, the resume leg is silent and
 *      every gap reads `open`; the handback leg still records, so the failure is partial.
 *   2. That the resume target arrives as `tool_input.to` (`recipient` is accepted as a fallback).
 *   3. That the `SubagentStop` hooks in one entry run without the earlier ones blocking them. This
 *      hook is `hooks[1]` behind `verify-gate.js`, which has a 180 s timeout and runs the repo's
 *      verify set. `ts` is stamped when THIS process starts, so if the runner awaits `hooks[0]`
 *      first, every handback is stamped late and every measured gap is shortened by the verify
 *      gate's runtime — a silent, variable bias in exactly the number being measured. Prefer a stop
 *      time from the payload over `Date.now()` if the probe finds one.
 *
 * Fail silent on any error, exit 0 on every path (mirrors read-tracker / skill-tracker).
 */
'use strict';
const fs = require('fs');
const path = require('path');

// The rows themselves are built and written by lib/handoff-log.js, which another script recording a hand-back
// no hook saw calls too.
const { handbackRow, targetRow, appendHandoff: appendRecord } = require('./lib/handoff-log');

// The near and far ends of a gap are named DIFFERENTLY by the platform, and pairing has to bridge
// that or it silently never fires: a handback carries the instance `agent_id` (`agent_01AB…`), a
// spawn carries a role TYPE (`nc:developer`), and a SendMessage carries what the coordinator
// addressed — an agent id, or a named spawn's NAME (`dev-fix-c2`). An id-only match would leave every spawn-started round open forever.
// So a closer matches a handback when its target equals that handback's agent_id, OR — failing that
// — when both reduce to the same role. The reduction is the shared resolve-role lib, which already
// peels a namespace and a role-prefixed spawn name (`nc:developer`, `developer-2`, `dev-fix-c2`
// all -> developer); re-deriving it here would be a second copy free to drift from the detector's.
const { resolveRole } = require('./lib/resolve-role');
const { stepCheckpoint, isRangeEnd, handbackText } = require('./lib/step-checkpoint');
const { isSafeId } = require('./lib/safe-id');
const { readRoundToken } = require('./lib/round-token');
const { specFolder } = require('./lib/parts');

const DAY_MS = 24 * 60 * 60 * 1000;
const STEP_ID = '(\\d+[a-z]?)';
const SPAN = `${STEP_ID}\\s*[-–]\\s*${STEP_ID}`;
// First match wins, so a slice line beats a steps line in the same prompt.
const RANGE_FORMS = [
  new RegExp(`\\bYour slice:\\s*${SPAN}`),
  new RegExp(`\\bImplement\\.\\s*Steps:\\s*${SPAN}`),
  new RegExp(`\\bBuild\\s+\\S+,\\s*steps\\s+${SPAN}`),
  new RegExp(`\\bYour steps:\\s*${SPAN}`),
];

// The team lead's fix-round dispatch: `Fix round for {slug}. Cycle {N}/3.`
const FIX_ROUND = /\bFix round for\b[^\n]*?\bCycle\s+(\d+)\s*\/\s*(\d+)/;

function parseRange(text) {
  const s = String(text || '');
  for (const re of RANGE_FORMS) {
    const m = re.exec(s);
    if (m) return { from: m[1], to: m[2] };
  }
  return null;
}

function devStepsDir(root) {
  return path.join(root, '.claude', 'audit', 'dev-steps');
}

function agentTypesDir(root) {
  return path.join(root, '.claude', 'audit', 'agent-types');
}

function writeDevState(root, id, state) {
  writeStateFile(devStepsDir(root), id, state);
}

function writeStateFile(dir, id, state) {
  if (!isSafeId(id)) return;
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${id}.json`);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ ...state, ts: new Date().toISOString() }));
  fs.renameSync(tmp, file);
  pruneDevStates(dir);
}

// A file whose `ts` is a day old is dropped (mtime when `ts` is unreadable, and for a temp file a
// killed writer left behind); a developer idle that long falls back to the plain role row when resumed.
function pruneDevStates(dir) {
  const cutoff = Date.now() - DAY_MS;
  for (const f of fs.readdirSync(dir)) {
    const tmp = f.endsWith('.tmp');
    if (!tmp && !f.endsWith('.json')) continue;
    const file = path.join(dir, f);
    try {
      let at = NaN;
      if (!tmp) {
        try { at = Date.parse(JSON.parse(fs.readFileSync(file, 'utf8')).ts); } catch { /* unreadable */ }
      }
      if (!Number.isFinite(at)) at = fs.statSync(file).mtimeMs;
      if (at < cutoff) fs.unlinkSync(file);
    } catch { /* another session removed it first */ }
  }
}

function readDevState(root, id) {
  if (!isSafeId(id)) return null;
  try {
    const s = JSON.parse(fs.readFileSync(path.join(devStepsDir(root), `${id}.json`), 'utf8'));
    return s && typeof s === 'object' ? s : null;
  } catch { return null; }
}

function fixRound(text) {
  const m = FIX_ROUND.exec(String(text || ''));
  return m ? `${m[1]}/${m[2]}` : '';
}

function onDevResume(root, id, message) {
  const state = readDevState(root, id);
  if (!state) return;
  const text = typeof message === 'string' ? message : JSON.stringify(message || '');
  const range = parseRange(text);
  const cycle = fixRound(text);
  const pastEnd = !range && state.range && state.step && state.step === state.range.to;
  let phase = state.phase;
  if (cycle) phase = 'review-fixes';
  else if (/\bImplement\.\s*Steps:/.test(text)) phase = null;
  else if (!phase && pastEnd) phase = 'fixes';
  const slug = dispatchSlug(text);
  writeDevState(root, id, {
    ...state, range: range || state.range, phase, cycle: cycle || state.cycle || null, phaseDone: false, ...(slug ? { slug } : {}),
  });
}

// The phase clears only when a step or the range end is recorded: a Phase-1 hand-back
// ("All clear", questions) records neither, so the row keeps reading "analyze done". A fix-phase
// hand-back keeps its phase and marks it done until the next resume.
function onDevHandback(root, id, step, message) {
  const state = readDevState(root, id);
  if (!state) return;
  if (state.phase === 'review-fixes' || state.phase === 'fixes') {
    writeDevState(root, id, { ...state, phaseDone: true });
    return;
  }
  const reached = step || (isRangeEnd(message) && state.range ? state.range.to : '');
  if (!reached) return;
  writeDevState(root, id, { ...state, step: reached, phase: null });
}

// The hand-back's own step line: a line opening with `Step {n} done for`, after any `For {role}:`.
const OWN_STEP_LINE = /^[^\S\n]*(?:\*\*)?(?:For [^:\n]{1,40}:[^\S\n]*)?Step \d+[a-z]? done for\b(.*)$/m;

// The last step of a build range, for the hand-back that ends it; read before that hand-back rewrites the state.
// A step checkpoint is never one, whatever range-end phrase it quotes below its own line.
function rangeEndOf(root, id, message) {
  try {
    if (!isRangeEnd(message)) return '';
    const own = OWN_STEP_LINE.exec(message);
    if (own && !isRangeEnd(own[1])) return '';
    const state = readDevState(root, id);
    if (!state || !state.range || !state.range.to || state.phase === 'review-fixes' || state.phase === 'fixes') return '';
    return String(state.range.to);
  } catch { return ''; }
}

function parseResponse(resp) {
  if (typeof resp === 'string') {
    try { return JSON.parse(resp) || {}; } catch { return {}; }
  }
  return resp && typeof resp === 'object' ? resp : {};
}

// The feature a dispatch opens with: `Analyze {slug}`, `Fix round for {slug}`, `Build {slug}, steps`.
function openingSlug(text) {
  const s = String(text || '');
  const m = /^\s*(?:Analyze|Fix round for)\s+([A-Za-z0-9][\w.-]*?)\.?(?:\s|$)/.exec(s) || /\bBuild\s+([A-Za-z0-9][\w.-]*),\s*steps\b/.exec(s);
  return m ? m[1] : '';
}

// The feature a dispatch names: its opening, else the folder its `Plan:` path names under docs/specs — the
// innermost, for a story's plan under its epic.
function dispatchSlug(text) {
  const plan = /\bPlan:\s*`?[^\s`]*?docs[/\\]specs[/\\](?:[^\s`/\\]+[/\\])*?([^\s`/\\]+)[/\\]delivery[/\\]plan\.md/.exec(String(text || ''));
  return openingSlug(text) || (plan ? plan[1] : '');
}

// The plan a dispatch names: its `Plan:` path, else the plan in the slug's folder at any supported depth,
// under the dispatch's `Tree:` when it names one, else the session root.
function planPaths(root, prompt) {
  const explicit = /\bPlan:\s*`?([^\s`]+\.md)/.exec(prompt);
  const slug = explicit ? '' : openingSlug(prompt);
  if (!explicit && !slug) return [];
  if (explicit && path.isAbsolute(explicit[1])) return [explicit[1]];
  const tree = /\bTree:\s*`?([^\s`]+)/.exec(prompt);
  const bases = [tree && tree[1], root].filter(Boolean);
  if (explicit) return bases.map((base) => path.join(base, explicit[1]));
  return bases.map((base) => specFolder(base, slug)).filter(Boolean).map((folder) => path.join(folder, 'delivery', 'plan.md'));
}

// The plan's highest whole-numbered step heading — every step counts, close-owned ones included,
// so the total matches the plan the reader opens.
function planTotal(root, prompt) {
  for (const file of planPaths(root, prompt)) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    const ids = [...text.matchAll(/^#{2,4}\s+Step\s+(\d+)\b/gm)].map((m) => Number(m[1]));
    const max = Math.max(0, ...ids);
    return max > 0 ? String(max) : null;
  }
  return null;
}

function onDevSpawn(root, ti, resp) {
  if (resolveRole(ti.subagent_type) !== 'developer') return;
  const id = String((resp && resp.agentId) || '');
  const description = String(ti.description || resp.description || '');
  const prompt = String(ti.prompt || resp.prompt || '');
  const name = description.trim().split(/\s+/)[0] || '';
  const cycle = fixRound(prompt);
  const phase = cycle ? 'review-fixes' : /^Analyze\b/.test(prompt.trimStart()) ? 'analyze' : null;
  const total = planTotal(root, prompt);
  const slug = dispatchSlug(prompt);
  writeDevState(root, id, {
    name, range: parseRange(prompt), phase, step: null, ...(total ? { total } : {}), ...(cycle ? { cycle } : {}), ...(slug ? { slug } : {}),
  });
}

// --report: pair each handback with the next resume/spawn that names that agent, and total per
// round. An unpaired handback stays OPEN — the run ended, or the resume never fired. Reporting a
// number there would fabricate the very measurement this exists to take.
function printReport() {
  const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  let lines = [];
  try {
    lines = fs.readFileSync(path.join(root, '.claude', 'audit', 'handoff.jsonl'), 'utf8')
      .split('\n').filter(Boolean);
  } catch { /* no log */ }
  const rows = [];
  for (const l of lines) {
    // A line can parse and still be shaped wrong (hand-edited log, a future producer). Drop anything
    // without a usable timestamp here: an unparseable ts would otherwise make the comparator
    // inconsistent AND put NaN in the output, which reads as a measurement rather than an absence.
    try {
      const r = JSON.parse(l);
      if (Number.isFinite(Date.parse(r && r.ts))) rows.push(r);
    } catch { /* skip a torn line */ }
  }
  if (!rows.length) {
    process.stdout.write('No handoff records — .claude/audit/handoff.jsonl is missing or empty.\n');
    return;
  }
  rows.sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));

  // One forward pass. Each closer closes AT MOST ONE handback — the earliest still-open one it
  // matches — because a `find` that never consumes its match lets a single resume close every
  // preceding handback of that agent and counts the same dead time two or three times over. That
  // inflates the metric, which is the worse failure direction for a number meant to settle an
  // argument about how much of a run is dead time.
  const open = [];
  const gaps = [];
  for (const r of rows) {
    if (r.engine === 'codex') continue; // a seat job's row: listed under the seat below, never a Claude agent's
    if (r.event === 'handback') {
      if (!r.agent_id) continue; // nothing to attribute a gap to
      const gap = {
        agent: String(r.agent_id), type: String(r.agent_type || ''),
        token: r.token || '(none)', at: Date.parse(r.ts), ms: null,
      };
      gaps.push(gap);
      open.push(gap);
      continue;
    }
    if (!r.target) continue;
    const exact = open.findIndex((g) => g.agent === r.target);
    const role = resolveRole(r.target);
    const at = exact === -1
      ? open.findIndex((g) => g.type && role && resolveRole(g.type) === role)
      : exact;
    if (at === -1) continue; // a closer for an agent that never handed back here
    const [g] = open.splice(at, 1);
    g.ms = Date.parse(r.ts) - g.at;
  }

  const width = Math.max(5, ...gaps.map((g) => g.agent.length));
  process.stdout.write('handback -> next resume (ms)\n');
  for (const g of gaps) {
    process.stdout.write(
      `  ${g.agent.padEnd(width)}  ${g.type}  ${g.ms === null ? 'open (never resumed)' : g.ms}\n`
    );
  }
  const byRound = new Map();
  for (const g of gaps) {
    if (g.ms === null) continue;
    byRound.set(g.token, (byRound.get(g.token) || 0) + g.ms);
  }
  process.stdout.write('\nper-round total (ms)\n');
  for (const [token, total] of byRound) process.stdout.write(`  ${token}  ${total}\n`);

  // Human wait: pair each turn-end with the NEXT user-resume in the SAME session. Sessions, not
  // agent roles, are the join key here — Stop and UserPromptSubmit both fire on the main session,
  // never on a subagent, so there is no role to resolve. Same non-double-counting shape as the
  // handback pass above: a FIFO queue per session, so a resume closes at most one still-open
  // turn-end — the earliest one — and an unpaired turn-end stays OPEN rather than reading as zero.
  const openTurns = new Map();
  const turnGaps = [];
  for (const r of rows) {
    if (r.event === 'turn-end') {
      const session = String(r.session || '');
      const prompt = String(r.prompt_id || '');
      const gap = { session, prompt, at: Date.parse(r.ts), ms: null };
      if (!openTurns.has(session)) openTurns.set(session, []);
      const queue = openTurns.get(session);
      const superseded = prompt ? queue.findIndex((g) => g.prompt === prompt) : -1;
      if (superseded !== -1) turnGaps.splice(turnGaps.indexOf(queue.splice(superseded, 1)[0]), 1);
      turnGaps.push(gap);
      queue.push(gap);
      continue;
    }
    if (r.event === 'user-resume') {
      const session = String(r.session || '');
      const queue = openTurns.get(session);
      if (!queue || !queue.length) continue; // a resume with no open turn-end in this session
      const gap = queue.shift();
      gap.ms = Date.parse(r.ts) - gap.at;
    }
  }

  const sessionWidth = Math.max(7, ...turnGaps.map((g) => g.session.length));
  process.stdout.write('\nhuman wait: turn-end -> next user-resume (ms)\n');
  for (const g of turnGaps) {
    process.stdout.write(
      `  ${g.session.padEnd(sessionWidth)}  ${g.ms === null ? 'open (no resume)' : g.ms}\n`
    );
  }
  const bySession = new Map();
  for (const g of turnGaps) {
    if (g.ms === null) continue;
    bySession.set(g.session, (bySession.get(g.session) || 0) + g.ms);
  }
  process.stdout.write('\nhuman wait per-session total (ms)\n');
  for (const [session, total] of bySession) process.stdout.write(`  ${session}  ${total}\n`);

  // Seat jobs: each end row paired with the earliest still-open start row of its role in its session.
  const starts = [];
  const seatJobs = [];
  for (const r of rows) {
    if (r.engine !== 'codex') continue;
    if (r.event === 'spawn' && r.target) { starts.push(r); continue; }
    if (r.event !== 'handback' || !r.agent_id) continue;
    const i = starts.findIndex((s) => s.session === r.session && resolveRole(s.target) === resolveRole(r.agent_type));
    const start = i === -1 ? null : starts.splice(i, 1)[0];
    seatJobs.push({ agent: String(r.agent_id), type: String(r.agent_type || ''), ms: start ? Date.parse(r.ts) - Date.parse(start.ts) : null });
  }
  if (!seatJobs.length && !starts.length) return;
  const seatWidth = Math.max(5, ...seatJobs.map((j) => j.agent.length));
  process.stdout.write('\nseat jobs on Codex: start -> end (ms)\n');
  for (const j of seatJobs) process.stdout.write(`  ${j.agent.padEnd(seatWidth)}  ${j.type}  ${j.ms === null ? 'no start row' : j.ms}\n`);
  for (const s of starts) process.stdout.write(`  ${'(running)'.padEnd(seatWidth)}  ${resolveRole(s.target) || s.target}  no end row\n`);
}

if (process.argv[2] === '--report') {
  try { printReport(); } catch { /* fail silent — a report is never load-bearing */ }
  process.exit(0);
}

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  try {
    const data = JSON.parse(input || '{}');
    const session = String(data.session_id || '');
    const root = process.env.CLAUDE_PROJECT_DIR || data.cwd || process.cwd();

    const token = readRoundToken(root, session);

    const ts = new Date().toISOString();
    const eventName = String(data.hook_event_name || '');

    // Dispatch on hook_event_name FIRST: both new events arrive with no tool_name, exactly like a
    // genuine SubagentStop handback, so they must be routed here before the tool-less branch below
    // ever sees them — otherwise each would be misrecorded as a handback with no agent to blame it on.
    if (eventName === 'SubagentStart') {
      if (data.agent_id && data.agent_type) {
        try { writeStateFile(agentTypesDir(root), String(data.agent_id), { type: String(data.agent_type) }); } catch { /* display-only */ }
      }
      return process.exit(0);
    }
    if (eventName === 'Stop') {
      const promptId = String(data.prompt_id || '');
      appendRecord(root, { ts, event: 'turn-end', prompt_id: promptId, session });
      return process.exit(0);
    }
    if (eventName === 'UserPromptSubmit') {
      const promptId = String(data.prompt_id || '');
      appendRecord(root, { ts, event: 'user-resume', prompt_id: promptId, session });
      return process.exit(0);
    }

    const tool = String(data.tool_name || '');

    if (!tool) {
      // The remaining tool-less payload: a SubagentStop — a subagent has handed back. Stop and
      // UserPromptSubmit are handled above and never reach here.
      const agentId = String(data.agent_id || '');
      if (!agentId) return process.exit(0); // nothing to attribute the gap to
      if (!data.agent_type) return process.exit(0); // internal ~30s event, not a real handback
      // A developer's step checkpoint stamps the plan's step id, its range end the range's last (header).
      const isDev = resolveRole(data.agent_type) === 'developer';
      const text = isDev ? handbackText(data) : '';
      const step = isDev ? stepCheckpoint(text) : '';
      const rangeEnd = isDev && !step ? rangeEndOf(root, agentId, text) : '';
      appendRecord(root, handbackRow({ ts, agentId, agentType: data.agent_type, token, session, step, rangeEnd }));
      if (isDev) {
        try { onDevHandback(root, agentId, step, text); } catch { /* display-only */ }
      }
      return process.exit(0);
    }

    // The other endpoint of a gap: the coordinator went back to an agent, or started a new one.
    // `to` is the documented SendMessage field; `recipient` is accepted because the payload shape is
    // unverified on this CLI and guessing wrong here would silently record nothing.
    const ti = data.tool_input || {};
    // `Agent|Task` is the spawn surface boundary-detector already treats as one thing — matching it
    // here keeps the two hooks from disagreeing about what a spawn is.
    const event = /^(Agent|Task)$/.test(tool) ? 'spawn' : tool === 'SendMessage' ? 'resume' : '';
    if (!event) return process.exit(0); // a tool this hook does not track — zero footprint
    const target = String(
      (event === 'spawn' ? ti.subagent_type : (ti.to || ti.recipient)) || ''
    );
    if (!target) return process.exit(0); // an unaddressable record cannot be paired with a handback
    appendRecord(root, targetRow({ ts, event, target, token, session }));
    try {
      if (event === 'spawn') onDevSpawn(root, ti, parseResponse(data.tool_response));
      else onDevResume(root, target, ti.message);
    } catch { /* the state file is display-only: never block the record above */ }
  } catch { /* fail silent — observe-only */ }
  process.exit(0);
});
