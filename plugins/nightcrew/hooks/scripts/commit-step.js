#!/usr/bin/env node
/**
 * Nightcrew commit-step: the ONE sanctioned subagent git write (F81 Step 8, ADR-96).
 *
 *   node commit-step.js --slug <slug> --step <n> --msg-file <path> [--tree <path>] -- <path>...
 *
 * WHY THIS EXISTS. Under the `per-step` commit strategy the developer commits each finished step on
 * the slug branch. That reverses a standing prohibition (ADR-18/20: pipeline agents never commit),
 * and it is worth reversing for exactly one reason: after a watchdog kill — measured at ~13% of runs
 * in a consuming repo — a commit boundary is the only thing that separates a finished step from the
 * half-done one. `implementation.md` CLAIMS a step is done; a commit PROVES it.
 *
 * WHY A HELPER RATHER THAN A LICENCE TO RUN GIT. Every guard below is something a prose rule can
 * only ask for. Handing a subagent `git commit` grants it `git push`, `git reset` and `--amend` in
 * the same breath; handing it this script grants it one commit, on a branch this script checked,
 * over paths it was explicitly given. The prohibition stays absolute for raw git (the prohibition
 * gate refuses a subagent's git write through either shell) — this is a narrow, named,
 * inspectable hole in it, not a general relaxation.
 *
 * NOT DETECTOR-AWARE BY DESIGN. boundary-detector.js flags a subagent shell command in which `git`
 * is followed by a verb that changes the repository. This script's invocation names no such verb
 * after a `git`, so it is silent by construction — no carve-out, no branch-awareness, nothing for a
 * forged command to imitate. That is the whole reason the helper runs git INSIDE node instead of
 * shelling out a git line.
 *
 * ONE TREE, NEVER A REDIRECT. Root is `--tree` → CLAUDE_PROJECT_DIR → cwd, then the enclosing
 * repository (`git rev-parse --show-toplevel`). The session-keyed `.worktree-target` redirect that
 * verify-gate.js and the read-only declaration readers honour is deliberately NOT consulted here.
 * Those readers MEASURE a tree; this one WRITES to it, and reading the config from tree A while
 * committing into tree B is the F51 defect (measure one tree, record about another) with a write on
 * the end. A CLI also has no hook payload to match a session against.
 *
 * REFUSALS ARE TOTAL AND READABLE. Every guard fails before anything is staged, exits 2, and prints
 * one JSON line naming the reason. Exit 2 is "you invoked me wrong or the preconditions do not
 * hold"; there is no exit 1, because this script has no "your suite is red" outcome. A refusal that
 * had already staged files would leave the developer's index in a state it did not ask for and
 * cannot see — so the one refusal that happens AFTER staging (git itself rejecting the commit, e.g.
 * a repo pre-commit hook) undoes its own staging first, and undoes only what it added.
 *
 * A UNIT MARKER MAY NAME THE BRANCH. Where the tree holds `.claude/.campaign-unit`, written by a
 * campaign runner, and that marker names the current branch and this slug — as its unit or as one of
 * its stories — the branch is accepted without naming the slug: an epic's story is committed on the
 * epic's branch. The marker is trusted as written, so outside a campaign a marker somebody wrote by
 * hand lets this helper accept a branch that does not name the slug — never the default branch.
 *
 * WHAT IT WILL NEVER DO: `git add -A` or any unscoped stage; `--amend`; `push`; `reset`; `rebase`;
 * `stash`; a branch change; a commit on the default branch. Those are the coordinating session's or
 * nobody's.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { staleRegistries, advisoryMessage } = require('./lib/registry-stamp');
const { resolveDefaultBranch } = require('./lib/default-branch');

// One-line JSON on stdout, both ways. The caller is a model reading a tool result, so the refusal
// has to say which of the guards fired — a bare exit code would leave it guessing among six.
function refuse(reason, extra = {}) {
  process.stdout.write(JSON.stringify({ ok: false, reason, ...extra }) + '\n');
  return 2;
}

// `--` ends the flags and begins the paths. Written out rather than reusing verify-run.js's
// parseArgs: that one has no notion of a positional tail, and a path that happens to start with `-`
// (or a flag value that does) must not be able to shift the boundary.
function parseArgs(argv) {
  const flags = {};
  const paths = [];
  let i = 0;
  for (; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { i++; break; }
    if (!a.startsWith('-')) continue;          // a stray positional before `--` is not a path
    // `-F` is accepted as an alias for `--msg-file` because that is git's own spelling for the same
    // thing, and the invocation delivered into a developer's context is copied by hand.
    const key = a === '-F' ? 'msg-file' : a.replace(/^--?/, '');
    const next = argv[i + 1];
    flags[key] = next !== undefined && next !== '--' ? argv[++i] : true;
  }
  for (; i < argv.length; i++) paths.push(argv[i]);
  return { flags, paths };
}

function git(cwd, args, input) {
  return spawnSync('git', args, { cwd, encoding: 'utf8', input });
}

// The message the caller wrote, plus the provenance trailer. Appended in node rather than passed
// through `git interpret-trailers` so the caller's bytes are never re-flowed: the message file is
// routinely a here-string carrying `$`, backticks and quotes, and a round trip through another tool
// is one more chance to mangle them. Idempotent — re-stamping an already-stamped message is a
// no-op, so a retried invocation cannot grow two trailers.
function withTrailer(message, slug, step) {
  const trailer = `Nightcrew-Step: ${slug}/${step}`;
  const body = message.replace(/\s+$/, '');
  if (new RegExp(`(^|\\n)${trailer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`).test(body)) return `${body}\n`;
  return `${body}\n\n${trailer}\n`;
}

// True only where the tree's unit marker names this branch and this slug, each matched whole. An
// absent or unparseable marker, another branch or another slug: false, and the slug rule decides.
function unitMarkerNames(root, branch, slug) {
  let marker;
  try { marker = JSON.parse(fs.readFileSync(path.join(root, '.claude', '.campaign-unit'), 'utf8')); }
  catch { return false; }
  if (!marker || typeof marker !== 'object' || marker.branch !== branch) return false;
  return marker.unit === slug || (Array.isArray(marker.stories) && marker.stories.includes(slug));
}

function main() {
  const { flags, paths } = parseArgs(process.argv.slice(2));

  const start = typeof flags.tree === 'string'
    ? flags.tree
    : (process.env.CLAUDE_PROJECT_DIR || process.cwd());

  const top = git(start, ['rev-parse', '--show-toplevel']);
  if (top.status !== 0) return refuse('not inside a git repository', { tree: start });
  const root = top.stdout.trim();

  // The declared strategy. A missing file, unreadable file, malformed JSON or absent key all mean
  // "not declared", which is a refusal rather than an error: the default strategy is 2 commits, and
  // under it no subagent commit is sanctioned at all.
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(path.join(root, '.claude', 'nightcrew-agents.json'), 'utf8')); }
  catch { cfg = {}; }
  if (cfg.commitStrategy !== 'per-step') {
    return refuse(
      'this repo has not declared the per-step commit strategy — set commitStrategy: "per-step" in ' +
      '.claude/nightcrew-agents.json, or leave commits to the coordinating session',
      { declared: cfg.commitStrategy || null });
  }

  const slug = typeof flags.slug === 'string' ? flags.slug : '';
  const step = typeof flags.step === 'string' ? flags.step : '';
  const msgFile = typeof flags['msg-file'] === 'string' ? flags['msg-file'] : '';
  if (!slug || !step || !msgFile) {
    return refuse('usage: --slug <slug> --step <n> --msg-file <path> -- <path>...');
  }
  // The step number goes into a commit trailer that a later attribution check parses line by line,
  // so it has to BE a number: a value carrying a newline would inject extra trailer lines, and a
  // non-numeric one would be reported as null in the result while still reaching the message.
  if (!/^\d+$/.test(step)) {
    return refuse(`--step must be a whole number, got ${JSON.stringify(step)}`);
  }

  let message;
  try { message = fs.readFileSync(msgFile, 'utf8'); }
  catch { return refuse(`the message file cannot be read: ${msgFile}`); }

  const branch = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']).stdout.trim();

  const defaultBranch = resolveDefaultBranch(root).name;

  if (branch === defaultBranch) {
    return refuse(
      `refusing to commit on the default branch (${defaultBranch}) — a step commit belongs on the ` +
      'slug branch, and integration is what reaches the default branch',
      { branch, defaultBranch });
  }

  // Containment is ONE-WAY: the branch must name the slug, never the reverse. The pre-flight
  // matrix's heuristic accepts either direction because it only has to CLASSIFY a branch well enough
  // to ask a question; this has to decide whether to write. Under the two-way rule a branch called
  // `on` would "match" the slug F12-SessionRecovery, and the cost of that mistake here is a
  // commit on someone else's branch. Case-folded, and `/` segments come along for free because this
  // is a plain substring test on the whole name.
  if (!branch.toLowerCase().includes(slug.toLowerCase()) && !unitMarkerNames(root, branch, slug)) {
    return refuse(
      `the current branch (${branch}) does not name the slug (${slug}) — a step commit goes on the ` +
      "feature's own branch",
      { branch, slug });
  }

  // No paths means no commit. There is deliberately no "commit whatever is dirty" mode: the caller
  // naming its own files is what makes the commit attributable to a step, and an empty list would
  // otherwise reach `git add --` and stage nothing while still producing a commit object.
  if (paths.length === 0) {
    return refuse('at least one path is required after `--` — this helper never stages by itself');
  }

  // A path missing from the tree is a deletion when HEAD tracks it — a file, or a folder whose files it
  // tracks — and is committed as one. Any other missing path is refused HERE, before anything is
  // staged, so the refusal is this helper's and names the path rather than git's add error.
  const rel = (p) => path.relative(root, path.resolve(root, p)).replace(/\\/g, '/');
  const lists = (args) => {
    const r = git(root, args);
    return r.status === 0 && (r.stdout || '').trim() !== '';
  };
  const absent = paths.filter((p) => !fs.existsSync(path.resolve(root, p)));
  const missing = absent.filter((p) => !lists(['ls-tree', '-r', '--name-only', 'HEAD', '--', rel(p)]));
  if (missing.length) {
    return refuse(`these paths do not exist: ${missing.join(', ')}`, { missing });
  }
  // A deletion already staged leaves nothing in the index for the path to match, and `git add` refuses
  // a pathspec that matches nothing, so such a path reaches the commit without being added.
  const toAdd = paths.filter((p) => !absent.includes(p) || lists(['ls-files', '--', rel(p)]));

  // The registry co-commit check, run over the paths about to be staged. registry-stamp-check.js
  // keys on a Bash `git … commit`, which this commit never passes through, so without this call the
  // check would go dark for exactly the commits `per-step` creates. It WARNS and commits: the
  // matcher is a v1 basename heuristic its own author graded tolerant of wrong misses, so a false
  // match must not be able to wedge the commit boundary this strategy exists to provide. Never
  // stricter than the hook it shares its implementation with.
  let warnings = [];
  try {
    const stale = staleRegistries(root, paths.map((p) => path.relative(root, path.resolve(root, p))));
    if (stale.length) warnings = [advisoryMessage(stale)];
  } catch { /* the advisory is best-effort; it never decides whether the commit happens */ }
  for (const w of warnings) process.stderr.write(w + '\n');

  // The index entries under the paths about to be staged — mode, object, stage and name, as `ls-files -s`
  // prints them — before we touch anything. Needed to undo OUR staging precisely if the commit fails
  // below: what the caller had staged under a listed path is put back as it was, content and mode, since
  // dropping it would destroy work this script was never given. `-z`: a name with a non-ASCII character
  // or a tab comes back verbatim, never quoted, so the undo can name it.
  const entriesNow = () => {
    const entries = new Map();
    const out = toAdd.length ? (git(root, ['ls-files', '-s', '-z', '--', ...toAdd]).stdout || '') : '';
    for (const line of out.split('\0').filter(Boolean)) {
      const name = line.slice(line.indexOf('\t') + 1);
      entries.set(name, [...(entries.get(name) || []), line]);
    }
    return entries;
  };
  const before = entriesNow();

  // Stage ONLY what was listed. `--` separates paths from revisions so a file named like a branch
  // cannot be reinterpreted, and there is no code path here that can widen this set.
  if (toAdd.length) {
    const add = git(root, ['add', '--', ...toAdd]);
    if (add.status !== 0) return refuse(`git add failed: ${(add.stderr || '').trim()}`);
  }

  // Undo our own staging, and only ours. Called when the commit fails: a refusal that left files
  // staged would (a) leave a tree the caller cannot clean up, since it may not run git, and (b) feed
  // the NEXT step commit foreign content. Compared entry by entry: an entry the call changed or added is
  // dropped, and the one it replaced, if any, is written back.
  const unstageOurs = () => {
    const after = entriesNow();
    const changed = [...new Set([...before.keys(), ...after.keys()])]
      .filter((name) => String(before.get(name)) !== String(after.get(name)));
    const added = changed.filter((name) => after.has(name));
    if (added.length) git(root, ['update-index', '--force-remove', '--', ...added]);
    const back = changed.flatMap((name) => before.get(name) || []);
    if (back.length) git(root, ['update-index', '-z', '--index-info'], back.map((line) => `${line}\0`).join(''));
  };

  // A temp file rather than stdin: `-F` is the shape a human uses for a multi-line message, and the
  // bytes reach git without passing through a shell that could expand them.
  //
  // `--cleanup=verbatim` because fidelity is this script's contract, and the DEFAULT is not verbatim:
  // it strips trailing whitespace, and a repo that sets `commit.cleanup=strip` would silently drop
  // every body line starting with `#` — a markdown heading or an issue reference. Fidelity must not
  // depend on the consuming repo's git config.
  //
  // The trailing pathspec is what makes the commit SCOPED rather than merely the staging: without
  // it, `git commit` commits the whole index, so anything the caller (or a previous failed attempt)
  // had staged would ride along silently. With it, this commit contains the listed paths and
  // nothing else, whatever else the index holds.
  const tmp = path.join(os.tmpdir(), `nightcrew-commit-step-${process.pid}-${Date.now()}.txt`);
  fs.writeFileSync(tmp, withTrailer(message, slug, step), 'utf8');
  const commit = git(root, ['commit', '--cleanup=verbatim', '-F', tmp, '--', ...paths]);
  try { fs.unlinkSync(tmp); } catch { /* best-effort */ }
  if (commit.status !== 0) {
    unstageOurs();
    return refuse(`git commit failed: ${((commit.stderr || '') || (commit.stdout || '')).trim()}`);
  }

  process.stdout.write(JSON.stringify({
    ok: true,
    sha: git(root, ['rev-parse', 'HEAD']).stdout.trim(),
    branch,
    step: Number(step),
    files: paths,
    warnings,
  }) + '\n');
  return 0;
}

process.exit(main());
