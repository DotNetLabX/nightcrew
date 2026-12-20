'use strict';

// The compact number fences hooks that already sampled state. A hook that starts late can sample a
// newer compact and occasionally add or miss a reminder. After another hook adopts a new disk
// revision, disk identity and hash alone cannot identify a delayed page from the previous revision.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { newToken, take, release } = require('./file-lock');

const SESSION_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const LOCK_STALE_MS = 5000;
const LOCK_WAIT_MS = 200;
const waitCell = new Int32Array(new SharedArrayBuffer(4));

function statePath(root, sessionId) {
  if (typeof sessionId !== 'string' || !SESSION_ID.test(sessionId)) return null;
  return path.join(root, '.claude', 'compact-reread', `${sessionId}.json`);
}

function enabled(root) {
  try {
    const config = JSON.parse(fs.readFileSync(path.join(root, '.claude', 'nightcrew-agents.json'), 'utf8'));
    return config?.features?.compactReadGuard === true;
  } catch { return false; }
}

function roleSnapshot(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const stat = fs.fstatSync(fd, { bigint: true });
    if (!stat.isFile()) return null;
    const bytes = fs.readFileSync(fd);
    return {
      dev: String(stat.dev),
      ino: String(stat.ino),
      revision: crypto.createHash('sha256').update(bytes).digest('hex'),
      bytes
    };
  } finally { fs.closeSync(fd); }
}

function withLock(stateFile, update) {
  const lock = `${stateFile}.lock`;
  const token = newToken();
  const deadline = performance.now() + LOCK_WAIT_MS;
  while (performance.now() < deadline) {
    if (take(lock, { staleMs: LOCK_STALE_MS, token, pidOnly: true })) {
      try { return update(); } finally { release(lock, token); }
    }
    const remaining = deadline - performance.now();
    if (remaining > 0) Atomics.wait(waitCell, 0, 0, Math.min(10, remaining));
  }
  return null;
}

function writeAtomic(file, body) {
  const temporary = `${file}.${newToken()}.tmp`;
  try {
    fs.writeFileSync(temporary, body, { flag: 'wx' });
    fs.renameSync(temporary, file);
  } finally {
    try { fs.unlinkSync(temporary); } catch { /* temporary file already moved or absent */ }
  }
}

const generationPath = (file) => `${file}.generation`;

function currentGeneration(file, compact) {
  try { return fs.readFileSync(generationPath(file), 'utf8') === String(compact); } catch { return false; }
}

const positiveInt = (value) => Number.isSafeInteger(value) && value > 0;
const nonnegativeInt = (value) => Number.isSafeInteger(value) && value >= 0;

function readStateFile(file) {
  try {
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!state || typeof state.file !== 'string' || !path.isAbsolute(state.file)
        || typeof state.dev !== 'string' || !/^\d+$/.test(state.dev)
        || typeof state.ino !== 'string' || !/^\d+$/.test(state.ino)
        || typeof state.revision !== 'string' || !/^[0-9a-f]{64}$/.test(state.revision)
        || !positiveInt(state.compact) || !nonnegativeInt(state.reminders)
        || !Array.isArray(state.covered)
        || (state.totalLines !== undefined && !positiveInt(state.totalLines))) return null;
    let previousEnd = -1;
    for (const range of state.covered) {
      if (!Array.isArray(range) || range.length !== 2) return null;
      const [start, end] = range;
      if (!positiveInt(start) || !positiveInt(end) || start <= previousEnd + 1 || end < start
          || state.totalLines === undefined || end > state.totalLines) return null;
      previousEnd = end;
    }
    return currentGeneration(file, state.compact) ? state : null;
  } catch { return null; }
}

function readState(root, sessionId) {
  const file = statePath(root, sessionId);
  return file ? readStateFile(file) : null;
}

function updateState(root, sessionId, compact, change) {
  try {
    const file = statePath(root, sessionId);
    if (!file) return null;
    return withLock(file, () => {
      const current = readStateFile(file);
      if (!current || current.compact !== compact) return null;
      const next = change(current);
      if (!currentGeneration(file, compact)) return null;
      if (next === null) fs.unlinkSync(file);
      else if (next !== current) writeAtomic(file, JSON.stringify(next));
      return currentGeneration(file, compact) ? { state: next } : null;
    });
  } catch { return null; }
}

const sameFile = (a, b) => a.dev === b.dev && a.ino === b.ino;

function addRange(covered, start, end) {
  const ranges = [...covered, [start, end]].sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [first, last] of ranges) {
    const previous = merged.at(-1);
    if (previous && first <= previous[1] + 1) previous[1] = Math.max(last, previous[1]);
    else merged.push([first, last]);
  }
  return merged;
}

function progress(state) {
  const count = state.covered.reduce((sum, [start, end]) => sum + (end - start + 1), 0);
  const first = state.covered[0];
  return { count, next: first?.[0] === 1 ? first[1] + 1 : 1 };
}

function isPendingRerun(entry, role, compact) {
  return entry?.agent === role && entry.rereadPrompt?.compact === compact && entry.rereadPrompt.hasCommand === true;
}

function applyRead(state, event, root) {
  const requested = event.tool_input?.file_path;
  if (typeof requested !== 'string' || !requested) return state;
  // Code Mode gives the inner result to JavaScript. The outer tool output can omit the page.
  if (typeof event.tool_use_id === 'string' && /^(?:repl_|toolu_cc_)/.test(event.tool_use_id)) return state;
  let role;
  try { role = roleSnapshot(state.file); } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
  if (!role) return null;
  const { bytes, ...snapshot } = role;
  if (!sameFile(snapshot, state) || snapshot.revision !== state.revision) {
    const { totalLines, ...previous } = state;
    return { ...previous, ...snapshot, covered: [] };
  }

  const file = path.resolve(event.cwd || root, requested);
  if (file !== state.file) {
    const { dev, ino } = fs.statSync(file, { bigint: true });
    if (!sameFile({ dev: String(dev), ino: String(ino) }, state)) return state;
  }
  const { startLine, numLines, totalLines, truncatedByTokenCap, content } = event.tool_response?.file || {};
  if (!positiveInt(startLine) || !positiveInt(numLines) || !positiveInt(totalLines)
      || numLines > totalLines - startLine + 1 || (state.totalLines !== undefined && totalLines !== state.totalLines)) {
    return state;
  }
  let wholeLines = numLines;
  if (truncatedByTokenCap === true) {
    const lastReturned = typeof content === 'string'
      ? (startLine === 1 ? content.replace(/^\uFEFF/, '') : content).split(/\r?\n/)[numLines - 1]
      : undefined;
    const lastOnDisk = bytes.toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/)[startLine + numLines - 2];
    if (lastReturned === undefined || lastReturned !== lastOnDisk) wholeLines--;
  }
  const covered = wholeLines ? addRange(state.covered, startLine, startLine + (wholeLines - 1)) : state.covered;
  if (covered.length === 1 && covered[0][0] === 1 && covered[0][1] === totalLines) return null;
  return { ...state, totalLines, covered };
}

function arm(root, event, file) {
  try {
    if (Object.hasOwn(event, 'agent_id')) return;
    const stateFile = statePath(root, event.session_id);
    if (!stateFile) return;
    const roleFile = file && enabled(root) ? file : null;
    const generation = generationPath(stateFile);
    if (!roleFile && !fs.existsSync(generation) && !fs.existsSync(stateFile)) return;
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    const compact = crypto.randomInt(1, 2 ** 48 - 1);
    // A compact must fence the preceding generation even while its state lock is held.
    writeAtomic(generation, String(compact));
    if (!roleFile) return;
    withLock(stateFile, () => {
      const role = roleSnapshot(roleFile);
      if (!role || !currentGeneration(stateFile, compact)) return;
      const { dev, ino, revision } = role;
      writeAtomic(stateFile, JSON.stringify({ file: roleFile, dev, ino, revision, compact, covered: [], reminders: 0 }));
    });
  } catch { /* restoring the role pointer takes priority */ }
}

module.exports = { arm, enabled, readState, updateState, applyRead, progress, isPendingRerun };
