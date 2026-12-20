#!/usr/bin/env node
'use strict';
/**
 * The tests tied to a change: the test files that exercise a changed file, as the repo's layout shows it,
 * plus the test files the change itself edits. verify-run.js `--tied` runs them; the CLI lists them.
 *
 *   node tied-tests.js --list --repo <path> --changed <file>...
 *
 * How a changed file ties to tests is its runner's (`tiedSet`, the contract in lib/test-runners.js): node, built
 * in, ties a changed source to every test file whose base name is the source's. A runner with no `tiedSet`,
 * or none installed, ties nothing, and its reason is the fallback.
 *
 * Files lib/tree-hash.js leaves out of the hash (docs/, the pipeline's own writes) are ignored, since no
 * close ever asks for them. Any other changed file that ties to no test makes the set unknown: `fallback`
 * names why, and the caller runs its declared unit. On long node tied runs verify-run.js keeps the ties
 * for files without a matching stepTests pattern and selects the declared tests for files with one. A file
 * another declared runner places (`placedElsewhere`: it ran for the file, reads its kind, and the main runner does
 * not) is not untied: that runner's command covers it, and a change made only of such files leaves the main runner
 * nothing to run and no fallback. The CLI lists those commands under `added`.
 *
 * failedTargets reads a run's output for the test targets it reports failing (each runner's reader), or null
 * when it names none it can place in the repo, names one it cannot place, or ran anything but a listed shape:
 * the runner invoked directly, with listed options only, as its last stage after listed setup stages (a
 * wrapper may stop at its first failing stage; an unlisted shape may hide one). The runner lists its own
 * options and setup stages (`commandShape`); the shell grammar of a stage is lib/test-runners.js's. nodeInvocation reads a
 * command that is one direct node stage in that shape into its executable, options and targets, so
 * verify-run.js can run it as the composer's legs.
 */
const fs = require('fs');
const path = require('path');
const {
  runnerOf, repoRunners, listFiles, loadRunner, RUNNERS, optionEnd, stagesOf, isAssignment, directRunner, setupStage,
} = require('./test-runners');
const { isExcluded } = require('./tree-hash');

const slashes = (p) => String(p).replace(/\\/g, '/');
const relTo = (repo, f) => slashes(path.relative(repo, path.resolve(repo, slashes(f))));
const sessionRoot = (root) => root || process.env.CLAUDE_PROJECT_DIR || process.cwd();

function readConfig(repo) {
  try { return JSON.parse(fs.readFileSync(path.join(repo, '.claude', 'verify.json'), 'utf8')); } catch { return null; }
}

// What tiedSet reads of a repo's verify.json: the runner, the declared unit and the slow declaration.
function declaredFor(cfg) {
  const unit = cfg && cfg.roles && typeof cfg.roles.unit === 'string' ? cfg.roles.unit : '';
  const slow = cfg && cfg.slow && typeof cfg.slow === 'object' ? cfg.slow : null;
  return { runner: runnerOf(cfg), unit, slow };
}

// The kinds of file each runner reads, by extension. A runner not listed reads every kind as the main runner and
// none as another.
const READS = new Map([
  ['vstest', ['.cs', '.fs', '.vb', '.razor', '.cshtml', '.csproj', '.fsproj', '.vbproj', '.props', '.targets', '.sln', '.slnx', '.json', '.config', '.resx']],
  ['node', ['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts', '.json']],
  ['vitest', ['.vue', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.mts', '.cts', '.css', '.scss', '.sass', '.less']],
]);
READS.set('mtp', READS.get('vstest'));

const kindOf = (f) => path.posix.extname(slashes(f)).toLowerCase();

// The changed files another runner placed for the change (`otherTied`'s items): named among the files a command ran
// for, of a kind that runner reads and the main runner does not.
function placedElsewhere(added, main) {
  const mainReads = READS.get(main);
  if (!mainReads) return [];
  const placed = new Set();
  for (const item of added || []) {
    const reads = READS.get(item.name);
    if (!reads || !item.ranFor) continue;
    for (const f of item.files || []) if (reads.includes(kindOf(f)) && !mainReads.includes(kindOf(f))) placed.add(f);
  }
  return [...placed];
}

// `placed`: changed files another runner places (placedElsewhere). One the main runner leaves untied is taken out
// before the fallback is decided, and the main runner ties what is left; with nothing left, no command and no fallback.
function tiedSet({ repo, changed, runner, unit = '', slow = null, listing = null, stopSeconds = 0, root = null, placed = null }) {
  const named = [...new Set((changed || []).map((f) => relTo(repo, f)))];
  const considered = named.filter((f) => !isExcluded(f));
  const result = (fields) => ({
    runner, changed: named, ignored: named.filter(isExcluded), targets: [], untied: [], commands: [], fallback: null, ...fields,
  });
  if (considered.length === 0) return result({ fallback: "no changed file outside docs/ and the pipeline's own files" });
  if (!runner) return result({ fallback: 'no test runner in .claude/verify.json' });
  const loaded = loadRunner(runner, { root: sessionRoot(root) });
  if (!loaded.runner) return result({ fallback: loaded.reason });
  if (typeof loaded.runner.tiedSet !== 'function') return result({ fallback: `the ${runner} runner ties no tests` });
  const files = listing || listFiles(repo);
  const tieOf = (subset) => loaded.runner.tiedSet({ repo, changed: subset, listing: files, unit, slow, stopSeconds });
  let tie = tieOf(considered);
  const elsewhere = new Set((placed || []).map((f) => relTo(repo, f)));
  const out = tie.untied.filter((f) => elsewhere.has(f));
  if (out.length) {
    const left = considered.filter((f) => !out.includes(f));
    if (left.length === 0) return result({ placed: out });
    tie = tieOf(left);
  }
  const moved = out.length ? { placed: out } : {};
  if (tie.untied.length) return result({ targets: tie.targets, untied: tie.untied, fallback: `no tied test for ${tie.untied.join(', ')}`, ...moved });
  if (tie.fallback) return result({ targets: tie.targets, fallback: tie.fallback, ...moved });
  return result({ targets: tie.targets, commands: tie.commands, ...moved });
}

// What each other runner the repo declares runs for the change, whatever its main runner does with it: its tied
// commands, one entry a command, with the changed files it placed. What a runner does with a file it cannot place is
// its own tiedSet's: Vitest runs what it can place, while .NET and node answer no commands at all.
function otherTied({ repo, changed, cfg, stopSeconds = 0, root = null }) {
  const considered = [...new Set((changed || []).map((f) => relTo(repo, f)))].filter((f) => !isExcluded(f));
  const main = runnerOf(cfg);
  const { unit, slow } = declaredFor(cfg);
  const others = considered.length ? repoRunners(cfg).filter((name) => name !== main && RUNNERS.has(name) && name !== 'mtp') : [];
  return others.flatMap((name) => {
    const { runner } = loadRunner(name, { root: sessionRoot(root) });
    if (!runner || typeof runner.tiedSet !== 'function') return [];
    const tie = runner.tiedSet({ repo, changed: considered, listing: listFiles(repo), unit, slow, stopSeconds });
    return tie.commands.map((text, i) => ({ text, name, ops: runner, files: tie.ranFor ? tie.ranFor[i] : tie.targets, ranFor: Boolean(tie.ranFor) }));
  });
}

// The command shapes a red run's list is read from, and nothing else: the strict stage grammar of
// test-runners.js (`stagesOf`), which the caller reads as null outside it.

// The shape tables of each runner a check reads, loaded once per call.
function shapes(root) {
  const cache = new Map();
  return (runner) => {
    if (!cache.has(runner)) {
      const { runner: r } = loadRunner(runner, { root: sessionRoot(root) });
      cache.set(runner, r && r.commandShape ? r.commandShape : null);
    }
    return cache.get(runner);
  };
}

// A red run proves its failures are all there were only when the runner itself ran every test: the
// runner invoked directly, in a listed shape, as the last stage, after setup stages only. A wrapper can
// stop at its first failing stage, and so can the shell's chain; a shape not listed may hide either.
// Returns the runner, or ''.
function accountingRunner(command, shapeOf) {
  const stages = stagesOf(command);
  if (!stages) return '';
  const runner = directRunner(stages.at(-1), shapeOf);
  return runner && stages.slice(0, -1).every((s) => setupStage(s, shapeOf)) ? runner : '';
}

// A command that is one direct `node … --test …` stage in a listed shape, read into what a run needs to
// recompose it as argument lists: the executable, the listed environment assignments before it, its node
// options and its targets. null for anything else — a setup stage, a wrapper, another runner.
function nodeInvocation(command, { root = null } = {}) {
  const shapeOf = shapes(root);
  const stages = stagesOf(command);
  if (!stages || stages.length !== 1 || directRunner(stages[0], shapeOf) !== 'node') return null;
  const options = shapeOf('node').options;
  const words = stages[0];
  const env = {};
  let start = 0;
  for (; isAssignment(words[start]); start++) {
    const at = words[start].text.indexOf('=');
    env[words[start].text.slice(0, at)] = words[start].text.slice(at + 1);
  }
  const args = words.slice(start + 1).map((w) => w.text);
  const opts = [];
  const targets = [];
  for (let i = 0; i < args.length;) {
    if (args[i] === '--test') { i++; continue; }
    if (!args[i].startsWith('-')) { targets.push(args[i++]); continue; }
    const end = optionEnd(options, args, i);
    opts.push(...args.slice(i, end));
    i = end;
  }
  return { exe: words[start].text, env, options: opts, targets };
}

// A partial list reads as the whole one, so one failure a reader cannot place makes the list unknown.
// Every installed runner's reader reads the output, whichever runner the command invoked.
function failedTargets({ output, repo, command = null, listing = null, root = null }) {
  if (command !== null && !accountingRunner(command, shapes(root))) return null;
  const found = new Set();
  for (const name of RUNNERS) {
    const { runner } = loadRunner(name, { root: sessionRoot(root) });
    if (!runner) continue;
    const hits = runner.failedTargets({ output, repo, listing });
    if (hits === null) return null;
    for (const t of hits) found.add(t);
  }
  return found.size ? [...found].sort() : null;
}

module.exports = { tiedSet, otherTied, placedElsewhere, failedTargets, nodeInvocation, runnerOf, declaredFor, readConfig, listFiles };

function cli(argv) {
  const at = (flag) => argv.indexOf(flag);
  const repo = at('--repo') >= 0 ? argv[at('--repo') + 1] : process.cwd();
  const changed = [];
  if (at('--changed') >= 0) {
    for (let i = at('--changed') + 1; i < argv.length && !argv[i].startsWith('--'); i++) changed.push(argv[i]);
  }
  if (at('--list') < 0 || changed.length === 0 || !repo) {
    return { err: 'usage: tied-tests.js --list --repo <path> --changed <file>...' };
  }
  const root = path.resolve(repo);
  const cfg = readConfig(root);
  const declared = declaredFor(cfg);
  const added = otherTied({ repo: root, changed, cfg });
  const set = tiedSet({ repo: root, changed, ...declared, placed: placedElsewhere(added, declared.runner) });
  return { out: { ...set, added: added.map((a) => ({ runner: a.name, command: a.text, ...(a.ranFor ? { files: a.files } : { targets: a.files }) })) } };
}

if (require.main === module) {
  const { out, err } = cli(process.argv.slice(2));
  if (err) {
    process.stderr.write(`tied-tests: ${err}\n`);
    process.exit(2);
  }
  process.stdout.write(`${JSON.stringify(out)}\n`);
}
