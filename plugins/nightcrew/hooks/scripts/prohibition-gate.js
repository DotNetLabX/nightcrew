#!/usr/bin/env node
/**
 * Nightcrew PreToolUse prohibition gate (SYNCHRONOUS — can block).
 *
 * Always-on prohibitions that prose alone did not carry (ADR-100 Decision 5: a decidable K1
 * never ships prose-only). One script, with each check denying with a self-correcting reason. A
 * deny holds on every seat it reaches, a background subagent's included (honoured at Claude Code
 * 2.1.293, 2.1.301 and 2.1.318 — ADR-13); gate (b) alone still logs a background writer to
 * .claude/audit/violations.log and exits 0, by an owner's ruling.
 *
 *   (a) UNSCOPED STAGING (CL-150). `git add -A|--all|-u|--update`, a bare `.`/`*` pathspec, and
 *       `git commit -a|--all` stage whatever happens to be in the tree — another feature's in-flight
 *       work included. Only the step-commit helper refused these before; a coordinating session's own
 *       close commit was prose-only. Reach: any MAIN session whose active role is one of the eight
 *       known roles. A persona-less session is untouched, so the plugin never polices a user's
 *       ordinary git work in a consuming repo. A spawned agent's call is check (c)'s, not this one's.
 *
 *   (b) APPROVAL SCOPE. "An approval is scoped to the facts you presented" reduced to the one thing
 *       a hook can see: the set of paths the ask named. The asking persona stamps them to its own
 *       session's file, .claude/approval-scope/{session_id}.json — one file per session, so two
 *       sessions in one checkout never replace each other's stamp. The gate reads only the file named
 *       by the payload's own session id (an id lib/safe-id.js refuses has no file); the legacy
 *       single-slot .claude/.approval-scope is never read. While that stamp is live (its content
 *       names the same session, younger than the 16 h personas TTL) a file edit outside the
 *       declared set is refused. The platform's scratch and
 *       memory folders (lib/is-code-file.js `isScratchPath`, `isMemoryPath`) are never scope: they lie
 *       outside the project, so no ask could name them, and refusing them would bar every approved run
 *       from its own scratch files and memories. The live set and the test against it are exported
 *       (`readApprovedSet`, `inApprovedSet`) for a script that checks an edit after the fact.
 *
 *       SHELL-SIDE WRITES ARE OUT OF SCOPE, by design and disclosed rather than half-enforced: a
 *       command's target paths are not reliably parseable, so `printf x > src/b.js` passes this gate.
 *       The measured failure was a file edit; the shell half stays written guidance.
 *
 *   (c) A SPAWNED AGENT'S GIT WRITE. A Bash or PowerShell call from a spawned agent whose command runs
 *       a git write — judged by the boundary detector's own parser (`gitWrite`), so one parser
 *       decides both — is refused before it runs, with a reason naming the way that needs no write.
 *       Each refusal logs one line carrying `blocked: true`: a refused call fires no PostToolUse, so
 *       the detector never sees it, and a detector line for a git write means one really ran. Reach:
 *       a spawned team lead is never refused; otherwise a spawned agent whose own role is a known
 *       role, or any spawned agent in a session whose persona is one.
 *
 *       Before (c) and before any role is read: a spawned agent's call that runs the close command
 *       (`close-run.js`, read by the detector's `closeRun`) is refused, the team lead included, with
 *       fixed text asking it to hand `close run owed` back, and logged once with `blocked: true` under
 *       its own rule. The command commits, merges and pushes inside node, so the team lead's exemption
 *       from (c) never reaches it.
 *
 *   (d) CODEX ANSWER. After the spawned close and git-write refusals, shell calls naming an answer
 *       change and file edits changing this profile's answer are refused, regardless of role or stamp.
 *       Plain readers and the switch's report and help pass this check.
 *
 * FAIL OPEN on every uncertainty — bad JSON, a missing session, an unresolvable role, an unparseable
 * or absent stamp, a missing file_path — so the gate can never wedge a run, including -p.
 *
 * LATENCY: this is a third synchronous PreToolUse hook on every edit and shell call, so the first act
 * is `needsInspection`, a pure decision made before any registry or stamp read. A spawned shell call
 * always goes on to the parser, which reads no file; check (c) reads the persona registry only after
 * it says write.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { resolveRole, KNOWN_ROLES } = require('./lib/resolve-role');
const { isSpawned } = require('./lib/is-spawned');
const { readSessionPersona } = require('./lib/read-session-persona');
const { isScratchPath, isMemoryPath } = require('./lib/is-code-file');
const { isSafeId } = require('./lib/safe-id');
const { commandPrefix } = require('./lib/plugin-names');

const STAMP_DIR_REL = path.join('.claude', 'approval-scope');
const TTL_MS = 16 * 60 * 60 * 1000; // the personas TTL — register-persona.js owns the number
const FILE_TOOLS = /^(Write|Edit|MultiEdit|NotebookEdit)$/;
const SHELL_TOOLS = /^(Bash|PowerShell)$/;
const CODEX_SWITCH_RE = /(?:^|[^\w-])codex-switch(?:\.js)?\b/i;
const CODEX_PROFILE_RE = /\buseCodex\b/i;
const CODEX_TARGET_RE = /\bprofile\.json\b|\bwriteProfile\b/i;

// Anchored on the git invocation and tolerant of interposed git GLOBAL flags (`git --no-pager add`),
// which match only flag-shaped tokens and never a subcommand — the badBash house style.
const GIT_VERB_RE = /\bgit\s+(?:-{1,2}[\w-]+(?:=\S+)?\s+)*(add|commit)\b([^&|;]*)/;

/**
 * Does this call need inspecting at all? Pure, exported, and called before anything touches disk.
 * True for a shell call naming a staging verb or a Codex answer change, or a file tool with a stamp or profile target.
 */
function needsInspection(data, stampExists) {
  const tool = String((data && data.tool_name) || '');
  const ti = (data && data.tool_input) || {};
  if (SHELL_TOOLS.test(tool)) return isSpawned(data) || GIT_VERB_RE.test(String(ti.command || '').toLowerCase()) || namesCodexChange(ti.command);
  if (FILE_TOOLS.test(tool)) return Boolean(stampExists) || isConsentFile(ti, process.env.CLAUDE_PROJECT_DIR || data.cwd || process.cwd());
  return false;
}

/** Short flag clusters expand: `-am` carries `a`. Long flags are compared whole. */
function flagChars(token) {
  return /^-[a-z]+$/.test(token) ? token.slice(1).split('') : [];
}

/**
 * The unscoped-staging form this command uses, or null. Returns the matched invocation so the deny
 * reason can quote what the author actually typed.
 */
function unscopedStaging(command) {
  const c = String(command || '').toLowerCase();
  const m = c.match(GIT_VERB_RE);
  if (!m) return null;
  const verb = m[1];
  const tokens = m[2].trim().split(/\s+/).filter(Boolean);
  const flags = tokens.filter((t) => t.startsWith('-'));
  const paths = tokens.filter((t) => !t.startsWith('-'));
  const shorts = flags.flatMap(flagChars);
  const has = (long, short) => flags.includes(long) || shorts.includes(short);

  if (verb === 'commit' && has('--all', 'a')) return m[0].trim();
  if (verb === 'add') {
    if (has('--all', 'a') || has('--update', 'u')) return m[0].trim();
    // A bare `.` or `*` is the same act spelled as a pathspec. `./docs/x.md` is a real path.
    if (paths.length > 0 && paths.every((p) => p === '.' || p === '*')) return m[0].trim();
  }
  return null;
}

/** Root-relative, forward slashes, case-folded on Windows. */
function relPath(fp, root) {
  const abs = path.isAbsolute(fp) ? fp : path.join(root, fp);
  const rel = path.relative(root, abs).split(path.sep).join('/');
  return process.platform === 'win32' ? rel.toLowerCase() : rel;
}

/**
 * Surfaces a stamp never covers. A coordinator's close edits are not "scope": the delivery folder of
 * the stamped slug at any depth under docs/specs/, any lessons file, this plugin's own local state,
 * the closure surfaces, and the plugin feedback folder, which the main session files itself.
 *
 * CASE IS FOLDED ON BOTH SIDES HERE, on every platform — deliberately, and unlike `inScope`.
 * `relPath` folds only on win32 because a case-sensitive filesystem genuinely distinguishes
 * `src/A.js` from `src/a.js`, and the DECLARED-SCOPE comparison must respect that. The literals
 * below are different in kind: they are well-known surfaces, and two of them carry capitals in
 * practice — every Nightcrew slug does, and the changelog is `CHANGELOG.md`. Folding only one side left
 * this function denying a slug's own delivery folder and the plugin's changelog on Linux, which is
 * to say denying the two surfaces it exists to protect. Folding widens an ALLOW list by casing
 * alone: it can never deny more than before.
 */
function alwaysAllowed(rel, slug) {
  const p = String(rel).toLowerCase();
  const base = p.split('/').pop();
  if (p.startsWith('.claude/')) return true;
  if (slug && inOwnDelivery(p, String(slug).toLowerCase())) return true;
  if (/^docs\/specs\/.+\/lessons\.md$/.test(p)) return true;
  if (p === 'docs/backlog.md' || p.startsWith('docs/programs/') || p.startsWith('docs/plugin-feedback/')) return true;
  return base === 'changelog.md' || base === 'plugin.json';
}

/** Is `p` under this feature's delivery folder, never one nested in another feature's? [prohibition-gate BR-50] */
function inOwnDelivery(p, slug) {
  const at = p.indexOf(`/${slug}/delivery/`);
  return p.startsWith('docs/specs/') && at >= 'docs/specs'.length && !p.slice(0, at + 1).includes('/delivery/');
}

/**
 * Normalise a DECLARED entry, preserving its trailing slash. `path.relative` drops it, which would
 * silently demote a declared directory prefix to an exact-path entry — every file under it then
 * reads as out of scope while the stamp looks correct.
 */
function relDeclared(entry, root) {
  const isDir = /[\\/]$/.test(String(entry));
  const rel = relPath(entry, root);
  return isDir && rel && !rel.endsWith('/') ? `${rel}/` : rel;
}

function inScope(rel, declared) {
  return declared.some((d) => (d.endsWith('/') ? rel.startsWith(d) : rel === d));
}

const stampFile = (root, sid) => (isSafeId(sid) ? path.join(root, STAMP_DIR_REL, `${sid}.json`) : null);

/** The session's live approved set — `{slug, ts, declared}` — or null: no stamp, another session's, or one past the TTL. */
function readApprovedSet(root, sid) {
  const file = stampFile(root, sid);
  if (!file) return null;
  let stamp;
  try { stamp = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
  if (!stamp || !sid || stamp.session_id !== sid) return null;
  const age = Date.now() - Date.parse(stamp.ts);
  if (!(age >= 0) || age > TTL_MS) return null;
  const declared = (Array.isArray(stamp.paths) ? stamp.paths : []).map((p) => relDeclared(p, root));
  return { slug: stamp.slug, ts: stamp.ts, declared };
}

/** A path the approved set covers: always-allowed surfaces and the declared paths. */
function inApprovedSet(fp, root, set) {
  const rel = relPath(fp, root);
  return alwaysAllowed(rel, set.slug) || inScope(rel, set.declared);
}

const GIT_WRITE_RULE = 'subagent git write refused';
const GIT_WRITE_REASON =
  'a git write from a spawned agent — the coordinating session owns commits and the repository state. ' +
  'The way with no git write: delete or rename with `rm`/`mv` and name the paths to the step-commit helper ' +
  '(`commit-step.js`) where your dispatch declares per-step commits; see new files with ' +
  '`git status --porcelain --untracked-files=all` or `git ls-files --others --exclude-standard`, search them ' +
  'with `git grep --untracked`, diff one with `git diff --no-index`; undo an edit by editing again. ' +
  'A git write you still need goes in your hand-back.';

const CLOSE_RUN_RULE = 'subagent close run refused';
const CLOSE_RUN_REASON =
  'the close command runs from the main session — a spawned agent never runs `close-run.js`, the team lead ' +
  'included. Hand `close run owed` back to the session that spawned you.';

/** This spawned shell call runs the close command, read by the detector's parser. Any exception allows. */
function runsCloseRun(data) {
  try {
    const { closeRun } = require('./boundary-detector');
    return closeRun(data.tool_input && data.tool_input.command, data.tool_name);
  } catch {
    return false;
  }
}

/** Check (c): this spawned shell call runs a git write and is in reach. Any exception allows. */
function refusesGitWrite(data, root) {
  try {
    // Required only on a spawned shell call's path, so no other call loads the parser.
    const { gitWrite } = require('./boundary-detector');
    if (!gitWrite(data.tool_input && data.tool_input.command, data.tool_name)) return false;
    const own = resolveRole(data.agent_type);
    if (own === 'team-lead') return false;
    return KNOWN_ROLES.has(own) || KNOWN_ROLES.has(resolveRole(readSessionPersona(data.session_id, root)));
  } catch {
    return false;
  }
}

function namesCodexChange(command) {
  const text = String(command || '');
  return (CODEX_SWITCH_RE.test(text) && /\b(?:on|off)\b/i.test(text)) ||
    (CODEX_PROFILE_RE.test(text) && CODEX_TARGET_RE.test(text));
}

function changesCodexAnswer(command) {
  if (!namesCodexChange(command)) return false;
  const { commandsOf, exeName } = require('./lib/shell-words');
  const { readHeredocs } = require('./lib/heredocs');
  const text = readHeredocs(String(command)).lines.join('\n');
  if (/>/.test(text.replace(/"[^"]*"|'[^']*'/g, ''))) return true;
  return commandsOf(text, { shellSyntax: true }).some(([exe, ...args]) => {
    const name = exeName(exe);
    if (name === 'node' || name === 'nodejs') return !['--check', '--test', '-c'].includes(args[0]);
    if (name === 'sed') return args.some((a) => /^--in-place(?:=|$)|^-[a-z]*i/i.test(a));
    if (name === 'find') return args.some((a) => /^-(?:delete|fprint|fprintf|fls)$/.test(a));
    return !/^(?:git|grep|rg|cat|head|tail|ls|wc|diff|get-content|select-string|get-childitem|cd|pushd|popd|echo|printf|pwd|true|set-location)$/.test(name);
  });
}

function isConsentFile(ti, root = process.cwd()) {
  const fp = String(ti.file_path || '');
  if (!/\bprofile\.json$/i.test(fp)) return false;
  const { profileFile } = require('./lib/model-presets');
  return relPath(fp, root) === relPath(profileFile(), root);
}

function changesProfileAnswer(tool, ti) {
  const { consentOf } = require('./lib/codex-consent');
  const { profileFile } = require('./lib/model-presets');
  const answer = (text) => {
    try { return consentOf(JSON.parse(text.replace(/^\uFEFF/, ''))); } catch { return 'unasked'; }
  };
  let before = '';
  try { before = fs.readFileSync(profileFile(), 'utf8'); } catch (error) { if (error.code !== 'ENOENT') return false; }
  const lf = (value) => String(value ?? '').replace(/\r\n/g, '\n');
  let after = lf(before);
  if (tool === 'Write') after = lf(ti.content);
  else for (const edit of tool === 'Edit' ? [ti] : ti.edits || []) {
    const old = lf(edit.old_string), next = lf(edit.new_string);
    if (!old || !after.includes(old)) return false;
    after = edit.replace_all ? after.split(old).join(next) : after.replace(old, () => next);
  }
  return answer(before) !== answer(after);
}

function main(input) {
  let data;
  try { data = JSON.parse(input || '{}'); } catch { return allow(); }

  const root = process.env.CLAUDE_PROJECT_DIR || data.cwd || process.cwd();
  const sid = data && data.session_id;
  const stampPath = stampFile(root, sid);
  let stampExists = false;
  try { stampExists = Boolean(stampPath) && fs.existsSync(stampPath); } catch { /* fail open */ }

  if (!needsInspection(data, stampExists)) return allow();

  const background = isSpawned(data);
  const tool = String(data.tool_name || '');
  const ti = data.tool_input || {};

  // Before any role is read: the team lead's exemption from check (c) does not reach the close command.
  if (background && SHELL_TOOLS.test(tool) && runsCloseRun(data)) {
    logViolation(root, { agent: resolveRole(data.agent_type), tool, path: String(ti.command || ''), rule: CLOSE_RUN_RULE, blocked: true });
    return deny(CLOSE_RUN_REASON);
  }

  // ── check (c) ─────────────────────────────────────────────────────────────
  if (background && SHELL_TOOLS.test(tool) && refusesGitWrite(data, root)) {
    logViolation(root, { agent: resolveRole(data.agent_type), tool, path: String(ti.command || ''), rule: GIT_WRITE_RULE, blocked: true });
    return deny(GIT_WRITE_REASON);
  }

  if ((SHELL_TOOLS.test(tool) && changesCodexAnswer(ti.command)) ||
      (/^(Write|Edit|MultiEdit)$/.test(tool) && isConsentFile(ti, root) && changesProfileAnswer(tool, ti))) {
    return deny(`Only the person using this profile may change its Codex answer. Ask them to type /${commandPrefix}codex on or /${commandPrefix}codex off.`);
  }

  const role = resolveRole(data.agent_type || readSessionPersona(data.session_id, root) || 'main');

  // ── gate (a) ──────────────────────────────────────────────────────────────
  if (SHELL_TOOLS.test(tool)) {
    // Foreground only, and only for an active Nightcrew persona.
    if (background || !KNOWN_ROLES.has(role)) return allow();
    const matched = unscopedStaging(ti.command);
    if (!matched) return allow();
    return deny(
      `unscoped staging (\`${matched}\`). Stage this run's intended paths by name — ` +
      '`git add <path> …` — and verify the staged set with `git diff --cached --name-only` ' +
      'before committing (team-lead § Commit Protocol).'
    );
  }

  // ── gate (b) ──────────────────────────────────────────────────────────────
  const fp = String(ti.file_path || ti.path || ti.notebook_path || '');
  if (!fp || isScratchPath(fp, root) || isMemoryPath(fp, root, data.transcript_path)) return allow();

  const stamp = readApprovedSet(root, sid);
  if (!stamp) return allow();
  if (inApprovedSet(fp, root, stamp)) return allow();

  const rel = relPath(fp, root);
  const n = stamp.declared.length;
  if (background) {
    const rule = `approval-scope: edit outside the stamped set (${n} paths, ${stamp.slug})`;
    logViolation(root, { agent: role, tool, path: rel, rule });
    process.stdout.write(JSON.stringify({
      systemMessage: `Nightcrew prohibition gate: ${role} ${tool} -> ${rel} (${rule}). Logged to .claude/audit/violations.log.`,
    }));
    return process.exit(0);
  }
  return deny(
    `\`${rel}\` is outside the approved scope (${n} paths stamped ${stamp.ts} for ${stamp.slug}). ` +
    'The approval covered the facts you presented — re-present the ask with the new fact, then ' +
    `re-stamp \`.claude/approval-scope/${sid}.json\` (or delete it to proceed unscoped).`
  );
}

// Same record shape as the log's other writers (boundary-detector.js and read-tracker.js among them):
// the team lead greps this file, so a writer inventing its own key names would fragment the triage.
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
      permissionDecisionReason: `Nightcrew prohibition gate blocked: ${reason}`,
    },
  }));
  process.exit(0);
}

function allow() { process.exit(0); }

module.exports = { needsInspection, unscopedStaging, alwaysAllowed, relPath, readApprovedSet, inApprovedSet };

if (require.main === module) {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => (input += d));
  process.stdin.on('end', () => main(input));
}
