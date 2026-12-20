'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { commandsOf, exeName } = require('./shell-words');

const HEADS = 'refs/heads/';
const GLOBAL_VALUE = new Set(['-c', '--config-env', '--git-dir', '--work-tree', '--namespace', '--super-prefix', '--attr-source']);
const PUSH_VALUE = new Set(['-o', '--push-option', '--repo', '--receive-pack', '--exec', '--recurse-submodules']);
const DYNAMIC = /[$`*?]/;

function readGit(cwd, args) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 2000, windowsHide: true });
  return result.status === 0 ? result.stdout.trim() : null;
}

function textFile(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch { return ''; }
}

function branchRules(cwd, remote, read, fetchSpecs) {
  const names = new Set(['main', 'master']);
  const remotePrefix = `refs/remotes/${remote}/`;
  const remoteHead = read(['symbolic-ref', '--quiet', `${remotePrefix}HEAD`]);
  const cached = remoteHead && (fetchSpecs
    ? branchFromTracking(remoteHead, fetchSpecs)
    : remoteHead.startsWith(remotePrefix) && remoteHead.slice(remotePrefix.length));
  if (cached) names.add(cached);
  const root = read(['rev-parse', '--show-toplevel']) || cwd;
  const base = root && textFile(path.join(root, '.claude', '.base-branch')).split(/\r?\n/)[0].trim();
  if (base) names.add(base.replace(/^refs\/heads\//, ''));
  let configured;
  try {
    configured = JSON.parse(textFile(path.join(root, '.claude', 'nightcrew-agents.json')))?.defaultBranch?.trim();
    if (configured) names.add(configured.replace(/^refs\/heads\//, ''));
  } catch { /* unreadable config adds no protected name */ }
  return { names, known: Boolean(cached || configured || base) };
}

function protectedBranches(cwd, remote, read = (args) => readGit(cwd, args)) {
  return branchRules(cwd, remote, read).names;
}

function inDirectory(cwd, dir) {
  if (dir === '') return cwd;
  if (!dir || /[$`*?]/.test(dir)) return null;
  const expanded = /^~(?:[/\\]|$)/.test(dir) ? path.join(os.homedir(), dir.slice(1)) : dir;
  return cwd || path.isAbsolute(expanded) ? path.resolve(cwd || expanded, expanded) : null;
}

function gitCommand(words, cwd) {
  let at = 1;
  const options = [];
  while (words[at]?.startsWith('-')) {
    const arg = words[at++];
    if (arg === '-C') cwd = inDirectory(cwd, words[at++]);
    else if (GLOBAL_VALUE.has(arg)) options.push(arg, words[at++] ?? '');
    else if (arg.startsWith('--') && arg.includes('=') && GLOBAL_VALUE.has(arg.split('=')[0])) options.push(arg);
    else if (arg.startsWith('-c') && arg.length > 2) options.push(arg);
  }
  return { verb: words[at], cwd, options, args: words.slice(at + 1) };
}

function destinations(args) {
  const positional = [];
  let remote;
  let bulk = false;
  let tags = false;
  let dryRun = false;
  let deleting = false;
  let options = true;
  for (let i = 0; i < args.length; i++) {
    const word = args[i];
    if (!options || !word.startsWith('-')) { positional.push(word); continue; }
    const [flag, value] = word.split(/=(.*)/s, 2);
    if (flag === '--') { options = false; continue; }
    if (['--all', '--branches', '--mirror'].includes(flag)) bulk = true;
    if (flag === '--tags') tags = true;
    if (flag === '--no-tags') tags = false;
    const short = /^-[^-]+$/.test(flag) ? flag.slice(1).split('o')[0] : '';
    if (flag === '--delete' || short.includes('d')) deleting = true;
    if (flag === '--dry-run') dryRun = true;
    if (flag === '--no-dry-run') dryRun = false;
    if (short.includes('n')) dryRun = true;
    if (flag !== '-o' && short && flag === `-${short}o`) { i++; continue; }
    if (!PUSH_VALUE.has(flag)) continue;
    const optionValue = value === undefined ? args[++i] : value;
    if (flag === '--repo') remote = optionValue;
  }
  remote ||= positional.shift();
  return { remote, specs: positional, bulk, tags, dryRun, deleting };
}

function readConfig(read) {
  const raw = read(['config', '--null', '--list']);
  if (raw === null) return null;
  const values = new Map();
  for (const entry of raw.split('\0').filter(Boolean)) {
    const at = entry.indexOf('\n');
    const key = at < 0 ? entry : entry.slice(0, at);
    const value = at < 0 ? 'true' : entry.slice(at + 1);
    if (!values.has(key)) values.set(key, []);
    values.get(key).push(value);
  }
  return values;
}

function refMatch(pattern, ref) {
  const star = pattern.indexOf('*');
  if (star < 0) return pattern === ref ? '' : null;
  const prefix = pattern.slice(0, star);
  const suffix = pattern.slice(star + 1);
  return ref.startsWith(prefix) && ref.endsWith(suffix) && ref.length > prefix.length + suffix.length
    ? ref.slice(prefix.length, ref.length - suffix.length) : null;
}

function branchFromTracking(ref, specs) {
  const excluded = specs.filter((spec) => spec.startsWith('^'));
  const branches = new Set();
  for (const spec of specs) {
    const [source, tracking] = spec.replace(/^\+/, '').split(':');
    if (!source.startsWith(HEADS) || !tracking) continue;
    const value = refMatch(tracking, ref);
    if (value === null) continue;
    const branch = source.replace('*', () => value);
    if (!excluded.some((entry) => refMatch(entry.slice(1), branch) !== null)) branches.add(branch.slice(HEADS.length));
  }
  return branches.size === 1 ? branches.values().next().value : null;
}

function probePush(push, runner, changes) {
  const args = destinations(push.args);
  if (args.dryRun) return [];
  const make = (remote, branches, unsettled = false, rules) => ({ remote, branches, unsettled, rules });
  const unknown = (remote) => make(remote, [], true);
  if (!push.cwd || changes.config) return [unknown(args.remote)];
  const read = (gitArgs) => runner(push.cwd, [...push.options, ...gitArgs]);
  const values = readConfig(read);
  if (!values) return [unknown(args.remote)];
  const all = (key) => values.get(key) ?? [];
  const config = (key) => all(key).at(-1);
  const configuredMode = config('push.default')?.toLowerCase() || 'simple';
  const mode = configuredMode === 'tracking' ? 'upstream' : configuredMode;
  const branchDependent = !args.remote || !args.specs.length || args.specs.some((spec) => {
    const clean = spec.replace(/^\+/, '');
    return clean.endsWith(':HEAD') || !clean.includes(':') && !args.deleting && (clean === 'HEAD' || mode === 'upstream');
  });
  if (changes.head && branchDependent) return [unknown(args.remote)];
  const current = branchDependent ? read(['symbolic-ref', '--quiet', '--short', 'HEAD']) : null;
  const defaultRemote = (name) => (name && config(`branch.${name}.pushremote`))
    || config('remote.pushdefault') || (name && config(`branch.${name}.remote`)) || 'origin';
  const remote = args.remote || defaultRemote(current);
  const group = all(`remotes.${remote}`).flatMap((members) => members.trim().split(/\s+/)).filter(Boolean);
  return (group.length ? group : [remote]).map((name) => {
    if (args.bulk || DYNAMIC.test(name) || all(`remote.${name}.push`).length
        || /^(true|yes|on|[1-9]\d*)$/i.test(config(`remote.${name}.mirror`) ?? '')) return unknown(name);
    if (args.tags && !args.specs.length) return make(name, []);
    const fetchSpecs = all(`remote.${name}.fetch`);
    let branches;
    if (args.specs.length) {
      branches = args.specs.flatMap((spec) => {
        const clean = spec.replace(/^\+/, '');
        const colon = clean.indexOf(':');
        if (!clean || DYNAMIC.test(clean)) return [null];
        let dst = colon >= 0 ? clean.slice(colon + 1) : clean;
        if (dst === 'HEAD') dst = current;
        if (!dst) return [null];
        if (dst.startsWith('refs/') && !dst.startsWith(HEADS)) return [];
        const branch = dst.replace(/^refs\/heads\//, '');
        if (colon >= 0 || args.deleting || mode !== 'upstream') return [branch];
        const upstream = all(`branch.${branch}.merge`);
        // The source name may still be the destination of an explicit source-only push.
        if (!upstream.length && config(`branch.${branch}.remote`) === undefined) return [branch];
        if (config(`branch.${branch}.remote`) !== name || upstream.length !== 1 || !upstream[0].startsWith(HEADS)) return [null];
        return [branch, upstream[0].slice(HEADS.length)];
      });
    } else {
      if (mode === 'matching' || !current) return unknown(name);
      const upstream = name === defaultRemote(current) ? read(['rev-parse', '--symbolic-full-name', '@{push}']) : null;
      const branch = name === '.' && upstream && upstream.startsWith(HEADS) ? upstream.slice(HEADS.length)
        : upstream ? branchFromTracking(upstream, fetchSpecs) : null;
      branches = [branch];
    }
    if (branches.includes(null)) return unknown(name);
    if (!branches.length || branches.some((branch) => branch === 'main' || branch === 'master')) return make(name, branches);
    return make(name, branches, false, branchRules(push.cwd, name, read, fetchSpecs));
  });
}

function guardCommands(command) {
  // The shared reader scans substitutions separately from statements. Remove top-level comments
  // before that scan so a substitution written in a comment cannot be mistaken for a push.
  const uncommented = String(command).replace(/"(?:\\.|[^"\\])*"|'[^']*'|\$\{#[^{}\r\n]*\}|(?:^|[\s;&|(){}])#[^\r\n]*/g,
    (match) => /^['"]/.test(match) ? match : match.startsWith('${#') ? '$' : match[0] === '#' ? '' : match[0]);
  return commandsOf(uncommented, { shellSyntax: true });
}

const BRANCH_LIST = new Set(['--list', '--all', '--remotes', '--contains', '--no-contains', '--merged', '--no-merged', '--points-at']);
const CONFIG_READ = new Set(['get', 'list', '-l', '--list', '--get', '--get-all', '--get-regexp', '--get-urlmatch']);
const CONFIG_READ_OPTIONS = new Set(['--system', '--global', '--local', '--worktree', '--includes', '--no-includes',
  '-z', '--null', '--name-only', '--show-origin', '--show-scope', '--fixed-value']);

function branchQuery(args) {
  let listing = false;
  let names = 0;
  for (let i = 0; i < args.length; i++) {
    const word = args[i];
    if (word === '--') return listing || names + args.length - i - 1 === 0;
    const [flag, value] = word.split('=', 2);
    if (BRANCH_LIST.has(flag) || /^-[arvl]*[arl][arvl]*$/.test(flag)) listing = true;
    else if (flag === '--format' || flag === '--sort') { if (value === undefined) i++; }
    else if (flag === '--show-current' || flag === '--verbose' || /^-v+$/.test(flag)) continue;
    else if (word.startsWith('-')) return false;
    else names++;
  }
  return listing || names === 0;
}

function configQuery(args) {
  let query = false;
  let positional = 0;
  for (let i = 0; i < args.length; i++) {
    const word = args[i];
    if (word === '--') return query || positional + args.length - i - 1 === 1;
    const [flag, value] = word.split('=', 2);
    const firstPositional = !query && !positional;
    if (firstPositional && word === 'edit') return false;
    if (firstPositional && CONFIG_READ.has(word)) query = true;
    else if (CONFIG_READ_OPTIONS.has(word)) continue;
    else if (['-f', '--file', '--blob', '--type'].includes(flag)) { if (value === undefined) i++; }
    else if (word.startsWith('-')) return false;
    else positional++;
  }
  return query || positional === 1;
}

function changesConfig(verb, args) {
  if (verb === 'branch') return !branchQuery(args);
  if (verb === 'config') return !configQuery(args);
  if (verb === 'remote') {
    const action = args.find((arg) => arg !== '-v' && arg !== '--verbose');
    return action !== undefined && action !== 'get-url' && action !== 'show';
  }
  return verb === 'worktree' && args[0] !== 'list';
}

function readPushTargets(command, cwd, runner = readGit) {
  const pushes = [];
  let dir = cwd;
  const changes = { head: false, config: false };
  for (const words of guardCommands(command)) {
    const exe = exeName(words[0]);
    if (['cd', 'chdir', 'sl', 'set-location'].includes(exe)) {
      const target = words.slice(1).find((w) => !w.startsWith('-'));
      dir = inDirectory(dir, target || '~');
    }
    if (exe !== 'git') continue;
    const git = gitCommand(words, dir);
    if (git.verb === 'push') pushes.push(...probePush(git, runner, changes));
    if (['checkout', 'switch', 'symbolic-ref', 'update-ref'].includes(git.verb)) changes.head = true;
    if (changesConfig(git.verb, git.args)) changes.config = true;
  }
  return pushes;
}

function protectedPush(command, cwd, runner = readGit) {
  for (const target of readPushTargets(command, cwd, runner)) {
    if (target.unsettled) return { ...target, branch: null };
    if (!target.branches.length) continue;
    const builtin = target.branches.find((name) => name === 'main' || name === 'master');
    if (builtin) return { ...target, branch: builtin };
    const branch = target.branches.find((name) => target.rules.names.has(name));
    if (branch) return { ...target, branch };
    if (!target.rules.known) return { ...target, branch: null, unknownDefault: true };
  }
  return null;
}

module.exports = { guardCommands, protectedBranches, protectedPush, readPushTargets };
