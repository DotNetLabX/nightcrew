#!/usr/bin/env node
/**
 * Nightcrew SessionStart nudge: a repo hears about it once when it has NOT declared its verify roles,
 * and once when it HAS but never timed them.
 *
 * WHY THIS EXISTS. The declared verify roster (`.claude/verify.json` → `roles`: build / unit / premerge /
 * full / mutation) is what lets a developer close a step with ONE call instead of rediscovering the build
 * and test commands every run, and what lets the full suite run once on the default branch after a merge,
 * with a record, where features.fullSuite is on.
 * It shipped with no trigger: every consuming repo sat silently undeclared for two weeks and the
 * feature measured nothing (owner ruling 2026-09-09 — "you failed to implement a mechanic to make the
 * agent attentive to this and ask"). This hook is that mechanic's first half; the pre-flight ask in
 * team-lead.md / architect.md is the second.
 *
 * ONE LINE PER CONCERN, ADDRESSED TO THE AGENT AS WORK. Mirrors the channels extension's onboarding nudge: the
 * line opens with a RELAY instruction (speak it in the first user-visible reply, once), because a
 * bare statement of repo state measurably gets filed as background and never spoken. The quoted
 * phrase inside is what the person says back to start the recipe (`declare-verify-roles` skill).
 *
 * WHEN IT FIRES. When `roles` is undeclared — no `.claude/verify.json`, or one without a
 * `roles.unit` string — and, separately, when `roles.unit` IS declared but the file records no
 * measurement for it. That second case exists because every over-broad declaration we have measured
 * was hand-written against a recipe that never asked how long the command takes: an unmeasured
 * declaration is the shape the defect comes in, so it is worth one line. The check reads the
 * declaration ONLY — it runs no command and reads no log, which is the whole reason the recipe now
 * writes the number into the file. A repo happy with the default commit strategy is NOT nagged about
 * `commitStrategy`: that key is optional and the recipe offers it. A verify.json that exists and
 * fails to parse is the LOUD case (the line names the parse failure) — present-but-broken is never
 * treated as absent. Silent on `compact` (same conversation, already told) and on `resume`; `clear`
 * and `startup` nudge again. Opt-out: `"declarationsNudge": false` in `.claude/nightcrew-agents.json`.
 *
 * FILTERED_FULL, OUTSIDE THE LADDER. A `roles.full` carrying a filter clause is not the complete
 * suite the full run makes (after the merge where features.fullSuite is on, in CI, at publish), whatever state the ladder reads — so its line is decided from
 * `roles.full` alone and rides the same injection as the ladder's line (two lines, one output).
 * Warn-only. The clause forms belong to lib/test-runners.js's runner table; this file imports the
 * predicate and holds no list of its own.
 *
 * UNSTOPPED, OUTSIDE THE LADDER. A declared `unit` or `full` whose runner stops a stuck test by a flag in
 * the command, run without it (the composer's joinStop would still add it), hears one warn-only line
 * naming the roles, beside the ladder's, under the same opt-out. node needs no stop in the declaration:
 * verify-run.js applies it at run time.
 *
 * RUNNER MISSING, OUTSIDE THE LADDER. A repo whose step runner (`slow.runner`, else the one its `unit`
 * invokes) no installed plugin serves hears one warn-only line carrying the loader's reason (lib/test-runners.js),
 * under the same opt-out: its named-files and tied runs fall back to the whole `unit` until the language
 * plugin is installed or updated. The line names no plugin.
 *
 * THE GEAR LINE, BESIDE THE LADDER. A repo with no `gear` in `.claude/nightcrew-agents.json` and no profile
 * gear it defines hears one line naming the gear command; a repo `gear` that resolves to nothing
 * (lib/gears.js decides) hears one naming it. Any gear that resolves, `off` included, ends it. Its opt-out is its own:
 * `"gearNudge": false` silences the gear line and nothing else, `"declarationsNudge": false` the
 * verify-roles lines and nothing else.
 *
 * THE RED LINE, FIRST. While the full run on the default branch after its merges (main-run.js, its state in the
 * main checkout) is red, every session start but `compact` and `resume` hears one line before all the others: the
 * failed test files (three at most, then a count), the feature or commit the red was traced to, and the session
 * holding its fix while that claim is live, or that nobody does — or, for a red past its 2 after-merge passes
 * (`capped`), that a blocking backlog row holds it and it is no fix to take. Nothing is said for a green, running, absent or
 * unreadable state. It has no opt-out key: neither `declarationsNudge` nor `gearNudge` silences it.
 *
 * OWN CAP. A separate hook output, capped by the platform independently of the kernel envelope —
 * these lines cost the kernel budget nothing. NOTHING HERE WRITES.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { isFilteredFull, inferRunner, joinStop } = require('./lib/compose-test-command');
const { loadRunner, RUNNERS } = require('./lib/test-runners');
const { resolveGear } = require('./lib/gears');
const { readProfile } = require('./lib/model-presets');
const { mainCheckout } = require('./usage-level');
const { status: mainRunStatus } = require('./lib/main-run');

const RELAY = 'Tell the user once, in your first reply, in your own words, keeping the quoted phrase exactly as written: ';
const NUDGE = RELAY + 'This repo hasn\'t declared its verify roles (the build / unit / full test commands in .claude/verify.json) — until it does, the developer speed features stay off: every run rediscovers the build and test commands, and no full suite can run after the merge where features.fullSuite turns it on. Say "declare verify roles" and I will set them up from this repo\'s conventions, or silence this with "declarationsNudge": false in .claude/nightcrew-agents.json.';
const BROKEN = (why) => RELAY + 'This repo\'s .claude/verify.json exists but does not parse (' + why + ') — the verify gate is running on its detection fallback and the declared roles are unread. Say "declare verify roles" and I will repair it.';
const FILTERED_FULL = RELAY + 'This repo\'s "full" verify role in .claude/verify.json carries a filter clause, so the full run (after the merge where features.fullSuite is on) is not the whole suite — the tests the clause leaves out run at no gate. Slow tests belong in the "unit" exclusion instead: the full run already covers them. Say "declare verify roles" and I will re-propose "full" without the clause, or silence this with "declarationsNudge": false in .claude/nightcrew-agents.json.';
const UNMEASURED = RELAY + 'This repo declared its verify roles but never timed them: .claude/verify.json records no measurement for the "unit" role, the command a step close runs, so nothing shows whether it fits inside the step limit ("stepLimitSeconds", 90 seconds when unset) or is really the whole suite. This is a one-time re-measure after an upgrade, not a fault report. Say "declare verify roles" and I will time the declared commands and record the numbers, or silence this with "declarationsNudge": false in .claude/nightcrew-agents.json.';

const UNSTOPPED = (roles) => RELAY + 'This repo\'s ' + roles.map((r) => '"' + r + '"').join(' and ') + ' verify role' + (roles.length > 1 ? 's run' : ' runs') + ' .NET or Flutter tests with no per-test stop in .claude/verify.json, so one stuck test holds the whole run until its time limit. Say "declare verify roles" and I will add the stop to the declared command, or silence this with "declarationsNudge": false in .claude/nightcrew-agents.json.';

const RUNNER_MISSING = (runner, reason) => RELAY + 'This repo\'s tests run with the ' + runner + ' runner, but ' + reason + ', so a step\'s named-files and tied test runs fall back to the whole "unit" role and take longer. Install or update the language plugin for this repo\'s stack to restore them, or silence this with "declarationsNudge": false in .claude/nightcrew-agents.json.';

const GEAR_OPT_OUT = ', or silence this with "gearNudge": false in .claude/nightcrew-agents.json.';
const NO_GEAR = RELAY + 'This repo has no pipeline gear set. Routine process choices, including who reads the code and who builds it, follow the current question mode. Run "/nc:gear" to see the gears side by side and set one ("off" leaves those choices to the current question mode)' + GEAR_OPT_OUT;
const MISSING_GEAR = (name) => RELAY + 'This repo\'s gear "' + name + '" (the "gear" key in .claude/nightcrew-agents.json) names no gear that exists here — deleted, mistyped, or a custom gear whose plugin is not installed — so the pipeline runs as if no gear were set. Run "/nc:gear" to see the gears and set one' + GEAR_OPT_OUT;

const short = (sha) => String(sha || '').slice(0, 7);
const RED_LINE = ({ branch, red, holder }) => {
  const failed = Array.isArray(red.failed) && red.failed.length
    ? `${red.failed.slice(0, 3).join(', ')}${red.failed.length > 3 ? ` and ${red.failed.length - 3} more` : ''} failed`
    : 'its failures are not named, so only a green full run clears it';
  const trace = red.trace && !red.trace.empty && red.trace.commit ? red.trace : null;
  const traced = trace ? (trace.slug ? `traced to ${trace.slug} (${short(trace.commit)})` : `traced to commit ${short(trace.commit)}`) : 'not traced to one commit';
  const fix = red.capped === true
    ? 'Its 2 after-merge passes are spent: it is held by a blocking backlog row, not a fix to take.'
    : holder ? `${holder} holds the fix.` : 'Nobody holds the fix: the session that takes it claims it with "main-run.js claim" and sends a solo.';
  return `${RELAY}The full test suite on ${branch} is red since its run at ${short(red.commit)} — ${failed}; ${traced}. ${fix}`;
};

// The default branch's full run after its merges (main-run.js), read from the main checkout; null unless it is red.
function redLine(root) {
  try {
    if (!fs.existsSync(path.join(mainCheckout(root), '.claude', 'audit', 'main-run'))) return null;
    const s = mainRunStatus({ root });
    return s && s.red ? RED_LINE(s) : null;
  } catch { return null; }
}

function resolveRoot(evt) {
  const fromEnv = process.env.CLAUDE_PROJECT_DIR;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;
  if (evt && typeof evt.cwd === 'string' && fs.existsSync(evt.cwd)) return evt.cwd;
  return process.cwd();
}

function readJson(file) {
  const raw = fs.readFileSync(file, 'utf8');
  return JSON.parse(raw);
}

/**
 * A measurement counts only when `measured.unit` carries BOTH a positive, finite numeric `ms` and a
 * non-empty `at`. Anything less — an empty object, either field missing, a non-numeric or
 * non-positive `ms`, a `measured` that is not an object at all — is "no measurement", which warns.
 * Never throws: every shape is interrogated defensively because this runs at session start. The
 * finite check is belt-and-braces rather than a JSON case (JSON.parse yields no NaN or Infinity) —
 * `inspect` is exported and can be handed a hand-built object.
 */
function hasMeasurement(cfg) {
  const measured = cfg && cfg.measured;
  if (!measured || typeof measured !== 'object') return false;
  const u = measured.unit;
  if (!u || typeof u !== 'object') return false;
  const msOk = typeof u.ms === 'number' && Number.isFinite(u.ms) && u.ms > 0;
  const atOk = typeof u.at === 'string' && u.at.trim() !== '';
  return msOk && atOk;
}

// The declared `unit` and `full` whose runner stops a stuck test by a flag in the command, run without it:
// the composer's join would still add it. node needs none — verify-run.js applies its stop at run time.
function unstoppedRoles(roles, root) {
  if (!roles || typeof roles !== 'object') return [];
  return ['unit', 'full'].filter((role) => {
    const command = roles[role];
    if (typeof command !== 'string' || !command.trim()) return false;
    const runner = inferRunner(command);
    if (!runner || runner === 'node') return false;
    try { return joinStop({ runner, unit: command, seconds: 1, root }) !== command; } catch { return false; }
  });
}

// The declared step runner (`slow.runner`, else the one the declared unit invokes) when no installed plugin
// serves it, with the loader's reason; null otherwise. node is the core's own.
function missingRunner(cfg, root) {
  const slow = cfg && cfg.slow && typeof cfg.slow.runner === 'string' ? cfg.slow.runner : '';
  const unit = cfg && cfg.roles && typeof cfg.roles.unit === 'string' ? cfg.roles.unit : '';
  const runner = slow || inferRunner(unit);
  if (!runner || runner === 'node' || runner === 'mtp' || !RUNNERS.has(runner)) return null;
  try {
    const { runner: found, reason } = loadRunner(runner, { root });
    return found ? null : { runner, reason };
  } catch { return null; }
}

/** Returns { state: 'declared' | 'unmeasured' | 'absent' | 'broken', why?, filtered, unstopped, missing? } — never throws. */
function inspect(root) {
  const file = path.join(root, '.claude', 'verify.json');
  if (!fs.existsSync(file)) return { state: 'absent', filtered: false, unstopped: [] };
  let cfg;
  try { cfg = readJson(file); } catch (e) { return { state: 'broken', why: String(e && e.message || e).slice(0, 120), filtered: false, unstopped: [] }; }
  const roles = cfg && cfg.roles;
  const filtered = Boolean(roles && typeof roles === 'object' && typeof roles.full === 'string' && isFilteredFull(roles.full));
  const unstopped = unstoppedRoles(roles, root);
  const missing = missingRunner(cfg, root);
  const extra = missing ? { missing } : {};
  if (roles && typeof roles === 'object' && typeof roles.unit === 'string' && roles.unit.trim()) {
    return { state: hasMeasurement(cfg) ? 'declared' : 'unmeasured', filtered, unstopped, ...extra };
  }
  return { state: 'absent', filtered, unstopped, ...extra };
}

function readAgentsConfig(root) {
  try {
    const cfg = readJson(path.join(root, '.claude', 'nightcrew-agents.json'));
    return cfg && typeof cfg === 'object' && !Array.isArray(cfg) ? cfg : {};
  } catch { return {}; }
}

/** The gear line this repo owes, or null — never throws. */
function gearLine(root, cfg) {
  if (cfg.gearNudge === false) return null;
  const gear = cfg.gear;
  if (gear === undefined || gear === null || gear === '') {
    try {
      const profile = readProfile().gear;
      if (typeof profile === 'string' && profile && resolveGear(profile, { root, config: cfg }).gear) return null;
    } catch { /* an unreadable profile is no gear */ }
    return NO_GEAR;
  }
  try {
    if (typeof gear === 'string' && resolveGear(gear, { root, config: cfg }).gear) return null;
  } catch { return null; }
  return MISSING_GEAR(String(gear).slice(0, 60));
}

function inject(text) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text },
  }));
  process.exit(0);
}

function main(evt) {
  const source = evt && evt.source;
  if (source === 'compact' || source === 'resume') return process.exit(0);
  const root = resolveRoot(evt);
  const cfg = readAgentsConfig(root);
  const lines = [];
  const red = redLine(root);
  if (red) lines.push(red);
  if (cfg.declarationsNudge !== false) {
    const r = inspect(root);
    if (r.state === 'broken') lines.push(BROKEN(r.why));
    else if (r.state === 'unmeasured') lines.push(UNMEASURED);
    else if (r.state === 'absent') lines.push(NUDGE);
    if (r.filtered) lines.push(FILTERED_FULL);
    if (r.unstopped.length) lines.push(UNSTOPPED(r.unstopped));
    if (r.missing) lines.push(RUNNER_MISSING(r.missing.runner, r.missing.reason));
  }
  const gear = gearLine(root, cfg);
  if (gear) lines.push(gear);
  if (lines.length === 0) return process.exit(0);
  return inject(lines.join('\n'));
}

if (require.main === module) {
  let raw = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (c) => { raw += c; });
  process.stdin.on('end', () => {
    let evt = {};
    try { evt = raw.trim() ? JSON.parse(raw) : {}; } catch { evt = {}; }
    try { main(evt); } catch { process.exit(0); } // fail open — a nudge must never break a session start
  });
  // A hook invoked without a piped stdin still runs the check.
  if (process.stdin.isTTY) { try { main({}); } catch { process.exit(0); } }
}

module.exports = { inspect, NUDGE, UNMEASURED, FILTERED_FULL, UNSTOPPED, RELAY, NO_GEAR, MISSING_GEAR };
