#!/usr/bin/env node
/**
 * Nightcrew remove-tree: deletes the folder of a branch that has landed, or says why it stays.
 *
 *   node remove-tree.js --branch <branch> [--repo <checkout>]
 *   node remove-tree.js --approved <tree> --despite <reason>[,<reason>] --seen <digest> [--branch <branch>] [--repo <checkout>]
 *
 * WHAT IT IS FOR. A worktree left behind after its branch is on the default branch. The first form is the ordinary end
 * of a branch. The second is the owner's yes to one folder the first form kept: the reasons named after `--despite` are
 * passed over, and only `not-landed`, `not-finished` and `unsaved` can be; `--seen` is the kept row's own, so the yes
 * holds for what the owner was shown and nothing later; `--branch` there is the branch the folder was listed under, and
 * Landed is asked of it. It asks nothing and never deletes a branch. Both forms work from the repository's main worktree,
 * whichever checkout `--repo` (default: the current directory) names. Stdout is one JSON object:
 *
 *   {branch, removed: [{tree, branch, records, unsaved}], kept: [{tree, branch, reasons, why, seen}]}
 *
 * `records` is the copy of the folder's records, or null where it had none; a removed row's `unsaved` names the unsaved
 * files that went, or is null. `seen`, on a row a yes can pass over alone, is a digest of the folder's tip and of every
 * unsaved file's path and content. Exit 0 whenever it ran, kept folders included; exit 2 with one stderr line for a usage
 * error, an unknown branch or tree, or a repository git cannot read.
 *
 * WHICH FOLDERS. The worktree with `<branch>` checked out; and where `<branch>` is a campaign's, that campaign's
 * folders. A campaign's branch is the one its `.claude/.campaign-merge` marker names, or the one its
 * `.claude/.campaign-unit` markers name as `startBranch`; the default branch is never one. A marker counts only in a
 * worktree with the marker's own `branch` checked out. A marker copied from a folder before it went counts for a folder
 * a cut call left without its own, and for a campaign that has no folder of that kind left, so what an earlier call kept
 * is found again. The merge folder goes last. The main worktree, a detached one and the default branch's own are never
 * looked at.
 *
 * A FOLDER GOES ONLY WHEN ALL OF THESE HOLD. A check that cannot be read keeps the folder, under its own reason or, for
 * the unsaved files, as `unreadable`, which no yes passes over.
 *   not-landed    `<branch>` is an ancestor of the default branch, or its tree equals a first-parent commit's made there
 *                 after their merge-base (local or remote default branch); another branch's tip is in `<branch>`.
 *   not-finished  no `after-close.md` at its tip still says work is owed; a campaign unit's summary is committed.
 *   unsaved       git's status is clean, every untracked file told; no skip-worktree or assume-unchanged file is on
 *                 disk; no merge, rebase, cherry-pick, revert or bisect is open. An ignored file and an untracked link
 *                 are not unsaved work.
 *   nested        no other worktree and no other repository lies inside.
 *   changed       what was read stays so to the end, and in the approved form matches `--seen`.
 *   locked, in-use   git has not locked it; neither this process nor CLAUDE_PROJECT_DIR, where it is set, is in it.
 *   codex         `codex-job.js seat-release --tree {tree} --close` frees it. That call drops the seat's own copies, so
 *                 it is made only where nothing above keeps the folder; status and tip are read again after it.
 *   records       `.claude/audit/` and `.claude/.campaign-*` are copied to the main worktree's
 *                 `.claude/audit/removed-trees/{folder name}/`, never over an earlier copy; a link is copied as a link.
 *
 * THEN `git worktree move` to `{folder}.nightcrew-removing` (`move` where that is refused, the folder untouched): a folder
 * something holds open is refused there, whole. Untracked links inside are removed without being followed, then
 * `git worktree remove`, then whatever it left. Where git refuses after the move (`remove`), the links and the folder
 * are put back (`unsaved` or `changed` where work arrived in it meanwhile); where that fails, or the deletion stops
 * part-way (`part-removed`), the row's `tree` is where the rest is. An approved folder already gone reads `gone`. A
 * registered worktree already at a `.nightcrew-removing` name is one a cut call left, and is finished: its deleted files
 * are not unsaved work, and it is read through git's own record where its `.git` file is gone.
 *
 * KNOWN LIMIT. A session that works in the folder while holding nothing open there is not seen, nor is a write between
 * the last status read and the move, nor a session whose project folder it is (an agent's shell does not set
 * CLAUDE_PROJECT_DIR). A part-removed folder git has let go of is named in its row and not found by a later call.
 *
 * Read only inside a test run: NIGHTCREW_REMOVE_TREE_TEST_CODEX stands in for the Codex call's answer, and
 * NIGHTCREW_REMOVE_TREE_TEST_HOOK names a module called at the last point before a folder is deleted.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const { spawnSync } = require('child_process');
const { resolveDefaultBranch } = require('./lib/default-branch');
const { containsPath, landingPath } = require('./lib/working-copies');
const { testSeam } = require('./lib/codex-entry');

const REMOVING = '.nightcrew-removing';
const GIT_MS = 120000;
const REMOVE_MS = 15 * 60000;
const CODEX_MS = 180000;
const MAX_BUFFER = 512 * 1024 * 1024;
const NAMED = 20;

const PASSABLE = ['not-landed', 'not-finished', 'unsaved'];
const REASONS = [...PASSABLE, 'nested', 'locked', 'in-use', 'codex', 'records', 'move', 'remove', 'part-removed', 'unreadable', 'changed', 'gone'];
const OPERATIONS = {
  MERGE_HEAD: 'merge', CHERRY_PICK_HEAD: 'cherry-pick', REVERT_HEAD: 'revert', 'rebase-merge': 'rebase', 'rebase-apply': 'rebase',
  sequencer: 'cherry-pick or revert', BISECT_LOG: 'bisect',
};
const AFTER_CLOSE_LINE = /^\*\*After the close:\*\*(.*)$/;
const AFTER_CLOSE_STATUS = /^(done|left|none|not[ \t]+owed|nothing[ \t]+(?:is[ \t]+)?owed)(?:$|[ \t]+[—–-][ \t]+(\S.*)$)/i;
const STILL_TO_DO = /\b(?:owed|pending|except|outstanding|remaining|unfinished|waits|waiting|todo)\b/i;
const USAGE = 'use --branch <branch> [--repo <checkout>], or --approved <tree> --despite <reason>[,<reason>] --seen <digest> [--branch <branch>] [--repo <checkout>]';

// No read may rewrite an index's stat data, and no caller's git variable may name another repository.
const GIT_ENV = { ...process.env, GIT_OPTIONAL_LOCKS: '0' };
for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_PREFIX']) delete GIT_ENV[name];

class Usage extends Error {}

const oneLine = (text) => String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join(' ');

function git(cwd, args, { env = {}, timeout = GIT_MS, input } = {}) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, timeout, maxBuffer: MAX_BUFFER, input, env: { ...GIT_ENV, ...env } });
  const ok = !r.error && r.status === 0;
  return {
    ok,
    status: r.error ? null : r.status,
    stdout: r.stdout || '',
    line: oneLine(r.stderr) || (r.error && r.error.message) || (ok ? '' : `git ${args[0]} exited ${r.status}`),
    timedOut: Boolean(r.error && r.error.code === 'ETIMEDOUT'),
  };
}

const entries = (r) => r.stdout.split('\0').filter(Boolean);

function present(p) {
  try { fs.lstatSync(p); return true; } catch (err) { return err.code !== 'ENOENT' && err.code !== 'ENOTDIR'; }
}

function isLink(p) {
  try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; }
}

const commitOf = (root, ref) => {
  const r = git(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
  return r.ok ? r.stdout.trim() : null;
};

// ── the call ─────────────────────────────────────────────────────────────────────────────────────────

function parseArgs(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 2) {
    const name = /^--(branch|approved|despite|seen|repo)$/.exec(argv[i]);
    const value = argv[i + 1];
    if (!name || !value || value.startsWith('--') || flags[name[1]]) throw new Usage(USAGE);
    flags[name[1]] = value;
  }
  if (flags.approved ? !flags.despite || !flags.seen : !flags.branch || flags.despite || flags.seen) throw new Usage(USAGE);
  const despite = (flags.despite || '').split(',').map((r) => r.trim()).filter(Boolean);
  const unknown = despite.find((r) => !REASONS.includes(r));
  if (unknown || (flags.approved && !despite.length)) throw new Usage(unknown ? `unknown reason ${JSON.stringify(unknown)}` : USAGE);
  return { ...flags, despite: new Set(despite.filter((r) => PASSABLE.includes(r))) };
}

function listTrees(dir) {
  const r = git(dir, ['worktree', 'list', '--porcelain', '-z']);
  if (!r.ok) throw new Usage(`git cannot read the repository at ${dir}: ${r.line}`);
  return r.stdout.split('\0\0').filter((record) => record.startsWith('worktree ')).map((record) => {
    const [first, ...fields] = record.split('\0');
    const branch = fields.find((f) => f.startsWith('branch refs/heads/'));
    const head = fields.find((f) => /^HEAD [0-9a-f]*[1-9a-f]/.test(f));
    const at = path.resolve(first.slice('worktree '.length));
    return {
      path: at,
      cut: at.endsWith(REMOVING),
      branch: branch ? branch.slice('branch refs/heads/'.length) : null,
      head: head ? head.slice('HEAD '.length) : null,
      bare: fields.includes('bare'),
      locked: fields.some((f) => /^locked(?: |$)/.test(f)),
    };
  });
}

const copiesFolder = (root) => path.join(root, '.claude', 'audit', 'removed-trees');
const originalPath = (tree) => (tree.cut ? tree.path.slice(0, -REMOVING.length) : tree.path);

// `{absent}`, `{marker}` read, or `{unreadable}`.
function readMarker(tree, name, folder = '.claude') {
  const file = path.join(tree.path, folder, name);
  if (!present(file)) return { absent: true };
  try {
    const marker = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (marker && typeof marker === 'object' && !Array.isArray(marker)) return { marker };
  } catch { /* read as unreadable */ }
  return { unreadable: true };
}

// The markers of one kind among the records copied from removed folders, `of` picking the copies by name.
function copiedMarkers(root, name, of = () => true) {
  const parent = copiesFolder(root);
  let copies = [];
  try { copies = fs.readdirSync(parent).filter(of); } catch { /* none kept */ }
  return copies.map((n) => readMarker({ path: path.join(parent, n) }, name, '').marker).filter(Boolean);
}

// The marker a cut call copied before it began to delete the folder, which may have taken the folder's own.
function savedMarker(root, tree, name) {
  const base = path.basename(originalPath(tree));
  return copiedMarkers(root, name, (n) => n === base || n.startsWith(`${base}-`)).find((m) => m.branch === tree.branch);
}

// The folders `branch` ends: its own, then its campaigns', each merge folder last.
function selectFolders(root, trees, branch) {
  const held = (tree, name) => {
    const read = readMarker(tree, name);
    const marker = read.absent && tree.cut ? savedMarker(root, tree, name) : read.marker;
    return marker && marker.branch === tree.branch && typeof marker.campaign === 'string' && marker.campaign ? marker : null;
  };
  const read = trees.map((tree) => ({ tree, unit: held(tree, '.campaign-unit'), merge: held(tree, '.campaign-merge') }));
  const campaigns = new Set();
  for (const { unit, merge } of read) {
    if (merge && merge.branch === branch) campaigns.add(merge.campaign);
    if (unit && unit.startBranch === branch) campaigns.add(unit.campaign);
  }
  // A campaign with a folder of that kind left is read from it alone, or a later one of the same name would be taken for it.
  const left = (kind) => new Set(read.filter((x) => x[kind]).map((x) => x[kind].campaign));
  const [units, merges] = [left('unit'), left('merge')];
  for (const m of copiedMarkers(root, '.campaign-merge')) if (m.branch === branch && !merges.has(m.campaign)) campaigns.add(m.campaign);
  for (const m of copiedMarkers(root, '.campaign-unit')) if (m.startBranch === branch && !units.has(m.campaign)) campaigns.add(m.campaign);
  const mine = read.filter(({ tree, unit, merge }) => tree.branch === branch
    || (unit && campaigns.has(unit.campaign)) || (merge && campaigns.has(merge.campaign)));
  return [...mine.filter((x) => !x.merge), ...mine.filter((x) => x.merge)].map((x) => x.tree);
}

// ── the checks: each returns null, or the sentence that says why the folder stays ──────────────────────

function landedFault(ctx) {
  const { root, branch, tip, deflt } = ctx;
  const local = `refs/heads/${deflt.name}`;
  const listed = git(root, ['for-each-ref', '--format=%(refname) %(upstream)', local, `refs/remotes/*/${deflt.name}`]);
  const found = listed.stdout.split(/\r?\n/).filter(Boolean).map((l) => l.split(' '));
  const upstream = (found.find(([ref]) => ref === local) || [])[1];
  const refs = found.map(([ref]) => ref).filter((ref) => ref === local || ref === upstream || ref === `refs/remotes/origin/${deflt.name}`);
  if (!refs.length) return `the default branch ${deflt.name} cannot be read`;
  if (refs.some((ref) => git(root, ['merge-base', '--is-ancestor', tip, ref]).status === 0)) return null;
  const tree = git(root, ['rev-parse', '--verify', '--quiet', `${tip}^{tree}`]);
  if (!tree.ok) return `the tree of ${branch} cannot be read`;
  for (const ref of refs) {
    const base = git(root, ['merge-base', tip, ref]);
    if (!base.ok) continue;
    const line = git(root, ['log', '--first-parent', '--format=%T', `${base.stdout.trim()}..${ref}`]);
    if (line.ok && line.stdout.split('\n').includes(tree.stdout.trim())) return null;
  }
  return `${branch} is not on the default branch ${deflt.name}`;
}

const containedFault = (ctx, tree, tip) => (tree.branch === ctx.branch || git(ctx.root, ['merge-base', '--is-ancestor', tip, ctx.tip]).status === 0
  ? null
  : `${tree.branch} holds a commit ${ctx.branch} lacks`);

// The text after the first `**After the close:**` line outside a fenced code block, or null.
function afterCloseStatus(text) {
  let fence = null;
  for (const line of text.split(/\r?\n/)) {
    const mark = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) fence = null;
    } else if (mark && !(mark[1][0] === '`' && mark[2].includes('`'))) {
      fence = mark[1];
    } else {
      const m = AFTER_CLOSE_LINE.exec(line);
      if (m) return m[1].trim();
    }
  }
  return null;
}

function afterCloseFault(status) {
  if (status === null) return 'has no status line';
  const m = AFTER_CLOSE_STATUS.exec(status);
  const open = !m || (m[1].toLowerCase() !== 'left' && m[2] && STILL_TO_DO.test(m[2]));
  return open ? `reads "${status.slice(0, 120)}"` : null;
}

function finishedFault(ctx, tree, tip) {
  const unit = readMarker(tree, '.campaign-unit');
  if (unit.unreadable) return 'its campaign unit marker cannot be read';
  const listed = git(ctx.root, ['ls-tree', '-r', '-z', '--name-only', tip, '--', 'docs/specs']);
  if (!listed.ok) return `its feature folders cannot be read: ${listed.line}`;
  const files = entries(listed);
  const branch = tree.branch.toLowerCase();
  const notes = new Set(files.filter((f) => {
    const m = /(?:^|\/)([^/]+)\/delivery\/after-close\.md$/.exec(f);
    return m && branch.includes(m[1].toLowerCase());
  }));
  const faults = [];
  if (unit.marker) {
    const { unit: slug, stories } = unit.marker;
    if (typeof slug !== 'string' || !slug) return 'its campaign unit marker names no unit';
    const folders = Array.isArray(stories) && stories.length ? stories.map((s) => `${slug}/${s}`) : [slug];
    for (const folder of folders) {
      const at = (name) => files.filter((f) => f.endsWith(`/${folder}/delivery/${name}`));
      if (!at('summary.md').length) faults.push(`${folder} has no committed summary.md`);
      for (const f of at('after-close.md')) notes.add(f);
    }
  }
  for (const file of notes) {
    const shown = git(ctx.root, ['show', `${tip}:${file}`]);
    const fault = shown.ok ? afterCloseFault(afterCloseStatus(shown.stdout)) : `cannot be read: ${shown.line}`;
    if (fault) faults.push(`${file} ${fault}`);
  }
  return faults.length ? faults.join('; ') : null;
}

// Git in the worktree itself; through git's own record of it where a cut call has deleted the `.git` file.
function gitIn(ctx, tree) {
  if (present(path.join(tree.path, '.git'))) return { run: (args, opts) => git(tree.path, args, opts) };
  const common = git(ctx.root, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  const records = path.join(common.stdout.trim(), 'worktrees');
  let names = [];
  try { names = common.ok ? fs.readdirSync(records) : []; } catch { /* none found */ }
  const mine = names.map((n) => path.join(records, n)).find((dir) => {
    try { return samePath(path.resolve(dir, fs.readFileSync(path.join(dir, 'gitdir'), 'utf8').trim()), path.join(tree.path, '.git')); } catch { return false; }
  });
  if (!mine || !tree.cut) return null;
  return { run: (args, opts = {}) => git(tree.path, args, { ...opts, env: { GIT_DIR: mine, GIT_WORK_TREE: tree.path } }) };
}

function samePath(a, b) {
  const [x, y] = [landingPath(a), landingPath(b)];
  return Boolean(x && y) && containsPath(x, y) && containsPath(y, x);
}

// The path is a link, or is reached through one: what it names is not in this folder.
function throughLink(dir, rel) {
  const parts = rel.split('/').filter(Boolean);
  return parts.some((_, i) => isLink(path.join(dir, ...parts.slice(0, i + 1))));
}

// What a path holds, told apart from anything else it could hold; a link is never followed.
function contentOf(dir, rel) {
  const above = path.posix.dirname(rel);
  if (above !== '.' && throughLink(dir, above)) return 'behind a link';
  const full = path.join(dir, rel);
  let st;
  try { st = fs.lstatSync(full); } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return 'absent';
    throw err;
  }
  if (st.isSymbolicLink()) return `link ${fs.readlinkSync(full)}`;
  if (!st.isFile()) return 'no file';
  const hash = createHash('sha256');
  const chunk = Buffer.alloc(1 << 20);
  const fd = fs.openSync(full, 'r');
  try {
    for (let n; (n = fs.readSync(fd, chunk, 0, chunk.length, null)) > 0;) hash.update(chunk.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return `file ${hash.digest('hex')}`;
}

const digestOf = (tree, parts) => createHash('sha256').update(JSON.stringify([tree.head, ...parts])).digest('hex').slice(0, 16);

// `fault`, the sentence naming what is unsaved, or null; `seen`, its digest; `unreadable` where either cannot be told.
function readUnsaved(ctx, tree) {
  if (!present(tree.path)) return { fault: null, seen: digestOf(tree, []) };
  const unreadable = (why) => ({ fault: null, seen: null, unreadable: why });
  const at = gitIn(ctx, tree);
  if (!at) return unreadable('git cannot read the folder');
  if (tree.cut) {
    // With its .gitignore deleted, what it ignored would read as untracked; an existing file is never written over.
    const gone = at.run(['ls-files', '-d', '-z', '--', '.gitignore', '*/.gitignore']);
    if (!gone.ok) return unreadable(`its deleted files cannot be listed: ${gone.line}`);
    if (gone.stdout) {
      const back = at.run(['checkout-index', '-z', '--stdin'], { input: gone.stdout });
      if (!back.ok) return unreadable(`its .gitignore cannot be put back: ${back.line}`);
    }
  }
  const status = at.run(['-c', 'core.fsmonitor=false', 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames', '--ignore-submodules=none']);
  if (!status.ok) return unreadable(`its status cannot be read: ${status.line}`);
  const flagged = at.run(['ls-files', '-v', '-z']);
  if (!flagged.ok) return unreadable(`its tracked files cannot be read: ${flagged.line}`);
  tree.tracked = new Set(entries(flagged).map((e) => e.slice(2)));
  if (!tree.gitDir) {
    const dir = at.run(['rev-parse', '--absolute-git-dir']);
    if (!dir.ok) return unreadable(`its git folder cannot be read: ${dir.line}`);
    tree.gitDir = dir.stdout.trim();
  }

  const found = entries(status).filter((e) => !(tree.cut && e.startsWith(' D ')) && !(e.startsWith('?? ') && throughLink(tree.path, e.slice(3))))
    .map((e) => [e.slice(0, 2), e.slice(3)]);
  for (const entry of entries(flagged)) {
    const tag = entry[0];
    if ((tag === 'S' || tag !== tag.toUpperCase()) && present(path.join(tree.path, entry.slice(2)))) found.push([tag, entry.slice(2)]);
  }
  const files = found.map(([, rel]) => rel);
  const faults = [];
  if (files.length) {
    const more = files.length > NAMED ? `, and ${files.length - NAMED} more` : '';
    faults.push(`${files.length} unsaved ${files.length === 1 ? 'file' : 'files'}: ${files.slice(0, NAMED).join(', ')}${more}`);
  }
  const open = Object.keys(OPERATIONS).filter((name) => present(path.join(tree.gitDir, name)));
  if (open.length) faults.push(`a ${[...new Set(open.map((name) => OPERATIONS[name]))].join(', a ')} is open`);
  const fault = faults.length ? faults.join('; ') : null;
  try {
    return { fault, seen: digestOf(tree, [...found.map(([mark, rel]) => [mark, rel, contentOf(tree.path, rel)]), ...open.map((name) => [name, contentOf(tree.gitDir, name)])]) };
  } catch (err) {
    return { fault, seen: null, unreadable: `an unsaved file cannot be read: ${err.message}` };
  }
}

// Every link in the folder and every `.git` below its top, no link followed.
function walk(root) {
  const found = { links: [], repos: [] };
  const todo = [''];
  while (todo.length) {
    const rel = todo.pop();
    for (const entry of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const name = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.name === '.git') { if (rel) found.repos.push(rel); continue; }
      // A directory entry can read as a link where the file system only marks it; lstat decides.
      const st = entry.isSymbolicLink() ? fs.lstatSync(path.join(root, name)) : entry;
      if (st.isSymbolicLink()) found.links.push(name);
      else if (st.isDirectory()) todo.push(name);
    }
  }
  return found;
}

function nestedFault(ctx, tree) {
  const here = landingPath(tree.path);
  if (!here) return 'the folder cannot be read';
  const inside = ctx.all.filter((t) => t.path !== tree.path && present(t.path) && containsPath(landingPath(t.path), here)).map((t) => t.path);
  let repos;
  try { repos = walk(tree.path).repos; } catch (err) { return `its folders cannot all be read: ${err.message}`; }
  const all = [...new Set([...inside, ...repos.map((r) => path.join(tree.path, r))])];
  return all.length ? `another checkout lies inside it: ${all.slice(0, NAMED).join(', ')}` : null;
}

function inUseFault(tree) {
  const here = landingPath(tree.path);
  const within = (dir) => { const at = landingPath(dir); return !here || !at || containsPath(at, here); };
  let cwd = null;
  try { cwd = process.cwd(); } catch { /* read as inside */ }
  if (within(cwd)) return 'this call runs from inside it';
  const project = process.env.CLAUDE_PROJECT_DIR;
  return project && within(project) ? 'this session\'s project folder is inside it' : null;
}

function codexFault(ctx, tree) {
  let text = testSeam('NIGHTCREW_REMOVE_TREE_TEST_CODEX');
  if (text === undefined) {
    const r = spawnSync(process.execPath, [path.join(__dirname, 'codex-job.js'), 'seat-release', '--tree', tree.path, '--close'],
      { cwd: ctx.root, encoding: 'utf8', windowsHide: true, timeout: CODEX_MS, maxBuffer: MAX_BUFFER });
    if (r.error || r.status !== 0) return `the Codex check could not be made: ${(r.error && r.error.message) || oneLine(r.stderr) || `exit ${r.status}`}`;
    text = r.stdout;
  }
  let answer = null;
  try { answer = JSON.parse(String(text).trim().split(/\r?\n/).pop()); } catch { /* read as unreadable */ }
  if (!answer || typeof answer !== 'object' || typeof answer.kept !== 'number') return 'the Codex check gave no readable answer';
  if (!answer.held && !(answer.kept > 0) && !answer.reason) return null;
  const said = [answer.held && `held by ${answer.held}`, answer.heldReason, answer.kept > 0 && `${answer.kept} Codex server(s) kept`,
    ...(Array.isArray(answer.why) ? answer.why : []), answer.reason].filter(Boolean);
  return oneLine(said.join(': '));
}

// ── the records ──────────────────────────────────────────────────────────────────────────────────────

function makeLink(target, at, folder) {
  const kinds = folder && path.isAbsolute(target) ? ['junction', 'dir'] : folder ? ['dir'] : ['file', 'junction'];
  let last;
  for (const kind of kinds) {
    try { fs.symlinkSync(target, at, kind); return; } catch (err) { last = err; }
  }
  throw last;
}

function leadsToFolder(link) {
  try { return fs.statSync(link).isDirectory(); } catch { return false; }
}

function copyWhole(from, to) {
  const st = fs.lstatSync(from);
  if (st.isSymbolicLink()) makeLink(fs.readlinkSync(from), to, leadsToFolder(from));
  else if (st.isDirectory()) {
    fs.mkdirSync(to);
    for (const name of fs.readdirSync(from)) copyWhole(path.join(from, name), path.join(to, name));
  } else if (st.isFile()) fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
  else throw new Error(`${from} is neither a file, a folder nor a link`);
}

// `{copy}` (null where the folder has no records of its own) or `{fault}`, the part copied removed.
function saveRecords(ctx, tree) {
  const claude = path.join(tree.path, '.claude');
  let copy = null;
  try {
    if (!present(claude) || isLink(claude)) return { copy };
    const audit = path.join(claude, 'audit');
    const parent = copiesFolder(ctx.root);
    // An audit folder that leads to the copy's own parent would be copied into itself.
    const loops = isLink(audit) && containsPath(landingPath(parent), landingPath(audit));
    const names = fs.readdirSync(claude).filter((n) => n.startsWith('.campaign-') || (n === 'audit' && !loops));
    if (!names.length) return { copy };
    if (containsPath(landingPath(parent), landingPath(tree.path))) return { fault: 'the main worktree keeps its audit folder inside this folder' };
    fs.mkdirSync(parent, { recursive: true });
    const base = path.basename(originalPath(tree));
    for (let n = 1; !copy; n++) {
      const at = path.join(parent, n === 1 ? base : `${base}-${n}`);
      try { fs.mkdirSync(at); copy = at; } catch (err) { if (err.code !== 'EEXIST') throw err; }
    }
    for (const name of names) copyWhole(path.join(claude, name), path.join(copy, name));
    return { copy };
  } catch (err) {
    return { fault: `its records could not be copied: ${err.message}${dropCopy(copy)}` };
  }
}

function dropCopy(copy) {
  if (!copy) return '';
  try { fs.rmSync(copy, { recursive: true, force: true }); return ''; } catch (err) { return ` — the copy at ${copy} could not be removed: ${err.message}`; }
}

// ── the removal ──────────────────────────────────────────────────────────────────────────────────────

const held = (ctx, faults) => faults.some((f) => !ctx.despite.has(f.reason));

function removed(tree, records, faults) {
  const passed = faults.find((f) => f.reason === 'unsaved');
  return { removed: { tree: originalPath(tree), branch: tree.branch, records, unsaved: passed ? oneLine(passed.why) : null } };
}

function kept(tree, faults, { at = tree.path, note } = {}) {
  const approvable = tree.seen && faults.every((f) => f.reason === 'changed' || PASSABLE.includes(f.reason));
  const why = oneLine([...faults.map((f) => f.why), note].filter(Boolean).join('; '));
  return { kept: { tree: at, branch: tree.branch, reasons: faults.map((f) => f.reason), why, ...(approvable ? { seen: tree.seen } : {}) } };
}

// Reads what is unsaved into `faults`: a reason already there takes the new sentence.
function checkUnsaved(ctx, tree, faults) {
  const put = (reason, why) => {
    const known = faults.find((f) => f.reason === reason);
    if (why && known) known.why = why;
    else if (why) faults.push({ reason, why });
  };
  const read = readUnsaved(ctx, tree);
  tree.seen = read.seen;
  put('unsaved', read.fault);
  put('unreadable', read.unreadable);
  put('changed', ctx.seen && read.seen && read.seen !== ctx.seen ? 'it is not as the owner was shown it' : null);
}

function beforeRemove(moved) {
  const hook = testSeam('NIGHTCREW_REMOVE_TREE_TEST_HOOK');
  if (hook) require(path.resolve(hook))('before-remove', { moved });
}

function unlinkOnly(link) {
  try { fs.unlinkSync(link); } catch (err) {
    if (err.code !== 'EPERM' && err.code !== 'EISDIR') throw err;
    fs.rmdirSync(link);
  }
}

function deleteFolder(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (err) { return err.message; }
  return present(dir) ? 'it is still there' : null;
}

// A path that cannot be resolved reads as one git still lists.
const registered = (ctx, dir) => !landingPath(dir) || listTrees(ctx.root).some((t) => !landingPath(t.path) || samePath(t.path, dir));

// Finishes what a cut call left: the rest of the folder, then git's record of it.
function finishCut(ctx, tree, records, faults) {
  if (present(tree.path)) {
    beforeRemove(tree.path);
    checkUnsaved(ctx, tree, faults);
    if (held(ctx, faults)) return kept(tree, faults, { note: dropCopy(records) });
  }
  const fault = deleteFolder(tree.path);
  if (fault) return kept(tree, [{ reason: 'part-removed', why: `the rest of it is at ${tree.path}: ${fault}` }]);
  const gone = git(ctx.root, ['worktree', 'remove', tree.path]);
  return gone.ok ? removed(tree, records, faults) : kept(tree, [{ reason: 'part-removed', why: `the folder is gone and git kept its record of it: ${gone.line}` }]);
}

function removeFolder(ctx, tree, records, faults) {
  const moved = `${tree.path}${REMOVING}`;
  const stop = (reason, why) => kept(tree, [...faults, { reason, why }], { at: present(moved) ? moved : tree.path });
  const stays = (reason, why) => kept(tree, [...faults, { reason, why: why + dropCopy(records) }]);
  if (present(moved)) return stays('move', `${moved} already exists`);
  const gone = git(ctx.root, ['worktree', 'move', tree.path, moved]);
  if (!gone.ok) {
    if (present(tree.path) && !present(moved)) return stays('move', gone.line);
    return stop('part-removed', `the move stopped part-way, the folder is at ${moved}: ${gone.line}`);
  }

  const links = [];
  // Undoes the move; what cannot be undone is named with the path the folder is at.
  const putBack = (why) => {
    const failed = [];
    for (const link of links) {
      try { makeLink(link.target, path.join(moved, link.rel), link.folder); } catch (err) { failed.push(`the link ${link.rel} to ${link.target} could not be put back: ${err.message}`); }
    }
    const back = present(tree.path) ? { ok: false, line: `${tree.path} exists again` } : git(ctx.root, ['worktree', 'move', moved, tree.path]);
    if (!back.ok) failed.push(`the folder is at ${moved}: ${back.line}`);
    if (back.ok && !failed.length) {
      checkUnsaved(ctx, tree, faults);
      return held(ctx, faults) ? kept(tree, faults, { note: why + dropCopy(records) }) : stays('remove', why);
    }
    return stop(back.ok ? 'remove' : 'part-removed', [why, ...failed].join('; '));
  };
  try {
    for (const rel of walk(moved).links.filter((l) => !tree.tracked.has(l))) {
      const at = path.join(moved, rel);
      const link = { rel, target: fs.readlinkSync(at), folder: leadsToFolder(at) };
      unlinkOnly(at);
      links.push(link);
    }
  } catch (err) {
    return putBack(`a link inside it could not be removed: ${err.message}`);
  }
  beforeRemove(moved);

  // Forced, git reads nothing again before it deletes.
  const force = faults.some((f) => f.reason === 'unsaved');
  if (force) {
    const now = [...faults];
    checkUnsaved(ctx, { ...tree, path: moved }, now);
    if (held(ctx, now)) return putBack('it changed before it was deleted');
  }
  const taken = git(ctx.root, ['-c', 'status.showUntrackedFiles=all', 'worktree', 'remove', ...(force ? ['--force'] : []), moved], { timeout: REMOVE_MS });
  if (!taken.ok) {
    if (taken.timedOut) return stop('part-removed', `the deletion stopped part-way, the rest is at ${moved}: ${taken.line}`);
    if (registered(ctx, moved)) return putBack(taken.line);
  }
  const fault = deleteFolder(moved);
  return fault ? stop('part-removed', `the rest of it is at ${moved}: ${fault}`) : removed(tree, records, faults);
}

function handle(ctx, tree) {
  const tip = tree.head;
  const onDisk = present(tree.path);
  if (!onDisk && !tree.cut) return ctx.seen ? kept(tree, [{ reason: 'gone', why: 'it is already gone, and git still lists it' }]) : null;
  if (!tip) return kept(tree, [{ reason: 'not-landed', why: `the tip of ${tree.branch} cannot be read` }]);
  const faults = [];
  const check = (reason, why) => { if (why) faults.push({ reason, why }); };
  check('not-landed', [ctx.landed, containedFault(ctx, tree, tip)].filter(Boolean).join('; '));
  check('not-finished', finishedFault(ctx, tree, tip));
  checkUnsaved(ctx, tree, faults);
  check('nested', onDisk ? nestedFault(ctx, tree) : null);
  check('locked', tree.locked ? 'git has it locked' : null);
  check('in-use', onDisk ? inUseFault(tree) : null);
  if (held(ctx, faults)) return kept(tree, faults);
  if (!onDisk) return finishCut(ctx, tree, null, faults);

  check('codex', codexFault(ctx, tree));
  if (held(ctx, faults)) return kept(tree, faults);
  checkUnsaved(ctx, tree, faults);
  const now = listTrees(ctx.root).find((t) => t.path === tree.path);
  if (!now || now.branch !== tree.branch || now.head !== tip) {
    tree.seen = null;
    return kept(tree, [{ reason: 'changed', why: `${tree.branch} changed while it was checked` }]);
  }
  if (held(ctx, faults)) return kept(tree, faults);
  const saved = saveRecords(ctx, tree);
  check('records', saved.fault);
  if (held(ctx, faults)) return kept(tree, faults);
  return tree.cut ? finishCut(ctx, tree, saved.copy, faults) : removeFolder(ctx, tree, saved.copy, faults);
}

function approvedTree(all, root, named) {
  const tree = all.find((t) => samePath(t.path, named));
  if (!tree) throw new Usage(`${named} is not a worktree of ${root}`);
  if (tree.path === root) throw new Usage(`${named} is the main worktree, which is never removed`);
  if (!tree.branch) throw new Usage(`${named} has no branch checked out`);
  return tree;
}

function main(argv) {
  const flags = parseArgs(argv);
  const all = listTrees(path.resolve(flags.repo || process.cwd()));
  if (!all.length || all[0].bare) throw new Usage('the repository has no main worktree');
  const root = all[0].path;
  const deflt = resolveDefaultBranch(root);
  const approved = flags.approved ? approvedTree(all, root, path.resolve(flags.approved)) : null;
  if (approved && approved.branch === deflt.name) throw new Usage(`${flags.approved} holds the default branch, which is never removed`);
  const branch = flags.branch || approved.branch;
  const tip = (all.find((t) => t.branch === branch) || {}).head || commitOf(root, `refs/heads/${branch}`);
  if (!tip) throw new Usage(`unknown branch ${branch}`);

  const ctx = { root, all, deflt, branch, tip, despite: flags.despite, seen: flags.seen };
  const linked = all.slice(1).filter((t) => t.branch && !t.bare && t.branch !== deflt.name);
  const trees = approved ? [approved] : branch === deflt.name ? [] : selectFolders(root, linked, branch);
  const out = { branch, removed: [], kept: [] };
  if (trees.length) ctx.landed = landedFault(ctx);
  for (const tree of trees) {
    let row;
    try { row = handle(ctx, tree); } catch (err) {
      const at = present(tree.path) ? tree.path : `${tree.path}${REMOVING}`;
      row = kept(tree, [{ reason: 'remove', why: `an unexpected failure, the folder is at ${at}: ${err && err.message}` }], { at });
    }
    if (row && row.removed) out.removed.push(row.removed);
    if (row && row.kept) out.kept.push(row.kept);
  }
  process.stdout.write(`${JSON.stringify(out)}\n`);
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  process.stderr.write(`remove-tree: ${oneLine(err && err.message)}\n`);
  process.exitCode = 2;
}
