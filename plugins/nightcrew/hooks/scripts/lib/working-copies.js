'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

function landingPath(target, cwd = process.cwd(), links = 16) {
  if (typeof target !== 'string' || !target) return null;
  const root = path.parse(target).root;
  const base = path.resolve(cwd, root);
  const suffix = target.slice(root.length);
  // Keep dot segments until the OS has traversed any links before them.
  let at = suffix ? `${base}${base.endsWith(path.sep) ? '' : path.sep}${suffix}` : base;
  const missing = [];
  for (;;) {
    try {
      return path.resolve(fs.realpathSync.native(at), ...missing);
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') return null;
    }
    try {
      const link = fs.readlinkSync(at);
      if (links === 0) return null;
      const resolved = landingPath(link, path.dirname(at), links - 1);
      return resolved && path.resolve(resolved, ...missing);
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR', 'EINVAL'].includes(error.code)) return null;
    }
    const parent = path.dirname(at);
    if (parent === at) return null;
    missing.unshift(path.basename(at));
    at = parent;
  }
}

const canonicalCase = (p) => p.replace(/^[a-z]:/, (drive) => drive.toUpperCase());

function containsPath(target, root) {
  if (!target || !root) return false;
  const base = canonicalCase(root);
  const candidate = canonicalCase(target);
  return candidate === base || candidate.startsWith(base.endsWith(path.sep) ? base : `${base}${path.sep}`);
}

function checkoutRoot(file, stop) {
  for (let dir = path.dirname(file); dir !== stop; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, '.git'))) return dir;
    if (path.dirname(dir) === dir) break;
  }
  return null;
}

function readGit(cwd, args) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 2000, windowsHide: true });
  return result.status === 0 ? result.stdout : '';
}

function commonDir(root) {
  const dir = readGit(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']).replace(/\r?\n$/, '');
  return path.isAbsolute(dir) ? landingPath(dir) : null;
}

function worktrees(root) {
  return readGit(root, ['worktree', 'list', '--porcelain', '-z']).split('\0\0').flatMap((record) => {
    const [tree, ...fields] = record.split('\0');
    if (!tree.startsWith('worktree ')) return [];
    const directory = tree.slice('worktree '.length);
    if (!path.isAbsolute(directory)) return [];
    return [{ directory, live: !fields.some((field) => /^(bare|prunable)(?: |$)/.test(field)) }];
  });
}

function peerTrees(root, ownSession) {
  let text;
  try { text = fs.readFileSync(path.join(root, '.claude', '.worktree-target'), 'utf8'); } catch { return []; }
  const latest = new Map();
  for (const line of text.split('\n')) {
    try {
      const row = JSON.parse(line);
      if (typeof row?.session_id === 'string' && row.session_id && row.session_id !== ownSession) {
        latest.set(row.session_id, row.tree);
      }
    } catch { /* an incomplete row does not replace the last record */ }
  }
  return [...latest.values()].filter((tree) => typeof tree === 'string' && path.isAbsolute(tree)).map((tree) => landingPath(tree));
}

function sharesCommonDir(root, destination) {
  const common = commonDir(root);
  const destinationCommon = commonDir(destination);
  return Boolean(common && destinationCommon && canonicalCase(common) === canonicalCase(destinationCommon));
}

function isLiveWorktree(target, root) {
  const destination = landingPath(target);
  if (!destination) return false;
  return worktrees(root).some(({ directory, live }) => {
    const checkout = live && landingPath(directory);
    return checkout && canonicalCase(checkout) === canonicalCase(destination);
  }) && sharesCommonDir(root, destination);
}

function workingCopyAccess(target, root, sessionId) {
  if (!target || !root) return null;
  const entries = worktrees(root).map(({ directory, live }) => ({ directory: landingPath(directory), live }));
  const candidate = entries
    .filter(({ directory }) => containsPath(target, directory))
    .sort((a, b) => b.directory.length - a.directory.length)[0];
  if (!candidate) return null;
  if (!candidate.live) return false;
  const destination = candidate.directory;
  if (!sharesCommonDir(root, destination)) return false;
  return !entries.some(({ directory, live }) => live && directory && peerTrees(directory, sessionId)
    .some((tree) => tree && canonicalCase(tree) === canonicalCase(destination)));
}

const inWorkingCopy = (target, root, sessionId) => workingCopyAccess(target, root, sessionId) === true;

module.exports = { checkoutRoot, commonDir, containsPath, inWorkingCopy, isLiveWorktree, landingPath, workingCopyAccess };
