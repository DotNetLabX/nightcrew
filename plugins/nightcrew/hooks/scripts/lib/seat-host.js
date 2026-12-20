'use strict';
/**
 * The holder's in-tree hand-over channel and out-of-tree book of host command boxes.
 * Only the holder's job context supplies the runner and step identity.
 */
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { spawnSync } = require('child_process');
const { newBoxId, hostBoxEnd } = require('./seat-box');
const { fileHash } = require('./tree-hash');

const STEP_RUN_MS = Object.freeze({ 1: 120000, 2: 60000 });
const HEARTBEAT_MS = 2000;
const HEARTBEAT_FRESH_MS = 3 * HEARTBEAT_MS;
const CHANNEL = ['.claude', 'audit', 'seat-host'];
const ID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const REQUEST = new RegExp(`^(${ID})\\.request\\.json$`);
const RECORD = new RegExp(`^${ID}\\.record\\.json$`);
const HEARTBEAT = 'heartbeat.json';
const BOOK = 'host-boxes.json';
const STOP_WAIT_MS = 20000;
const PROBE_LIMIT_MS = 5000;
const PROBE_OUTPUT = 'nightcrew host box probe';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sharingError = (error) => ['EPERM', 'EBUSY', 'EACCES'].includes(error.code);

function stat(file) {
  try { return fs.lstatSync(file); } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function inside(parent, file) {
  const relative = path.relative(parent, file);
  return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function channelFolder(tree, create = false) {
  const root = fs.realpathSync(tree);
  let folder = root;
  for (const part of CHANNEL) {
    folder = path.join(folder, part);
    let info = stat(folder);
    if (!info && create) {
      try { fs.mkdirSync(folder); } catch (error) { if (error.code !== 'EEXIST') throw error; }
      info = stat(folder);
    }
    if (!info) return null;
    if (!info.isDirectory() || !inside(root, fs.realpathSync(folder))) throw new Error(`unsafe channel folder: ${folder}`);
  }
  return folder;
}

function entryPath(tree, name) {
  if (!/^[a-z0-9][a-z0-9.-]*$/.test(name) || name.endsWith('.')) throw new Error('invalid channel entry name');
  const folder = channelFolder(tree);
  if (!folder) throw new Error('channel folder is absent');
  const file = path.join(folder, name);
  const info = stat(file);
  if (info && (!info.isFile() || info.nlink !== 1 || !inside(folder, fs.realpathSync(file)))) {
    throw new Error(`unsafe channel entry: ${name}`);
  }
  return file;
}

function readEntry(tree, name) {
  try { return JSON.parse(fs.readFileSync(entryPath(tree, name), 'utf8')); } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function publish(tree, name, data) {
  const temporary = `${randomUUID()}.tmp`;
  const file = entryPath(tree, temporary);
  fs.writeFileSync(file, JSON.stringify(data), { flag: 'wx' });
  try {
    fs.renameSync(entryPath(tree, temporary), entryPath(tree, name));
  } finally {
    const leftover = entryPath(tree, temporary);
    if (stat(leftover)) fs.unlinkSync(leftover);
  }
}

function ownsChannel(tree, job) {
  return Boolean(job) && readEntry(tree, HEARTBEAT)?.job === job;
}

function clearChannel(tree, { remove = false, job } = {}) {
  const folder = channelFolder(tree);
  if (!folder || (job !== undefined && !ownsChannel(tree, job))) return;
  const names = fs.readdirSync(folder);
  for (const name of names) entryPath(tree, name);
  for (const name of names) fs.unlinkSync(entryPath(tree, name));
  if (remove) fs.rmdirSync(channelFolder(tree));
}

function hostRecordPath(tree, file) {
  if (typeof file !== 'string' || !path.isAbsolute(file) || !RECORD.test(path.basename(file))) {
    throw new Error('invalid host record path');
  }
  const checked = entryPath(tree, path.basename(file));
  if (path.relative(checked, path.resolve(file)) !== '') throw new Error('host record path is outside the channel');
  return checked;
}

function trackedDeletion(tree, file) {
  const relative = path.relative(tree, file).split(path.sep).join('/');
  const git = (...args) => spawnSync('git', ['--literal-pathspecs', ...args], {
    cwd: tree, encoding: 'utf8', timeout: 5000, windowsHide: true,
  });
  const index = git('ls-files', '-z', '--deleted', '--', relative);
  if (index.status === 0 && index.stdout.split('\0').includes(relative)) return true;
  const head = git('cat-file', '-t', `HEAD:./${relative}`);
  return head.status === 0 && ['blob', 'commit'].includes(head.stdout.trim());
}

function selectedPath(tree, input, allowDeletion) {
  if (typeof input !== 'string' || !input.trim() || input.startsWith('-') || input.includes('\0')) {
    throw new Error(`invalid selected path: ${JSON.stringify(input)}`);
  }
  const file = path.resolve(tree, input);
  if (!inside(tree, file)) throw new Error(`selected path is outside the tree: ${input}`);
  const root = fs.realpathSync(tree);
  let ancestor = file;
  let info = stat(ancestor);
  while (!info) {
    ancestor = path.dirname(ancestor);
    info = stat(ancestor);
  }
  const real = fs.realpathSync(ancestor);
  if (path.relative(root, real) !== '' && !inside(root, real)) throw new Error(`selected path is outside the tree: ${input}`);
  if (ancestor === file) {
    if (!inside(root, real) || !fs.statSync(real).isFile()) throw new Error(`selected path is not a file: ${input}`);
    return { file, deleted: false };
  }
  if (!allowDeletion || !fs.statSync(real).isDirectory() || !trackedDeletion(tree, file)) {
    throw new Error(`selected file is missing: ${input}`);
  }
  return { file, deleted: true };
}

function checkSelection(tree, changed, files) {
  if (!Array.isArray(changed) || !Array.isArray(files)) throw new Error('file selections must be arrays');
  return {
    changed: changed.map((file) => selectedPath(tree, file, true).file),
    files: files.map((file) => selectedPath(tree, file, false).file),
  };
}

function inputHashes(tree, changed, files) {
  const inputs = new Map(changed.map((file) => [file, true]));
  for (const file of files) inputs.set(file, false);
  return Object.fromEntries([...inputs].map(([input, allowDeletion]) => {
    let hash = null;
    try {
      const { file, deleted } = selectedPath(tree, input, allowDeletion);
      hash = deleted ? 'deleted' : fileHash(tree, path.relative(tree, file));
    } catch { /* an unreadable input cannot match */ }
    return [input, hash];
  }));
}

function boxBook(folder) {
  const entries = [];
  const file = path.join(folder, BOOK);
  const save = () => {
    const temporary = `${file}.${randomUUID()}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(entries), { flag: 'wx' });
    fs.renameSync(temporary, file);
  };
  return { entries, save };
}

function commandFor(context, request, record) {
  if (!context.units.includes(request.unit)) throw new Error('unit is outside the job’s assignment');
  if (request.attempt !== 1 && request.attempt !== 2) throw new Error('attempt must be 1 or 2');
  const selected = checkSelection(context.tree, request.changed, request.files);
  return { file: process.execPath, args: [
    context.runner, '--profile', 'fast', '--step', '--attempt', String(request.attempt), '--agent', context.agent,
    '--unit', request.unit, '--slug', context.slug, '--tree', context.tree, '--session', context.session,
    '--host-record', record, '--no-handover',
    ...selected.changed.length ? ['--changed', ...selected.changed] : [],
    ...selected.files.length ? ['--files', ...selected.files] : [],
  ] };
}

function boxOutput(dir) {
  if (!dir) return '';
  return ['output.log', 'stderr.log'].map((name) => {
    try { return fs.readFileSync(path.join(dir, name), 'utf8'); } catch { return ''; }
  }).join('');
}

function createServer({ context, bookDir, start, readBox, probeOnly = false, pollMs = 200, now = Date.now, stopWaitMs = STOP_WAIT_MS }) {
  const tree = path.resolve(context.tree);
  const job = { ...context, tree };
  const book = boxBook(bookDir);
  const active = new Map();
  let lastHeartbeat = -Infinity;
  let stopping = false;

  const publishReply = (id, data) => publish(tree, `${id}.reply.json`, data);
  const mark = (entry, state, fields = {}) => {
    Object.assign(entry, { state }, fields);
    book.save();
  };

  async function serve(id, request) {
    if (stopping) return;
    if (!job.boxId || request?.job !== job.boxId) throw new Error('request is not for this job');
    const probe = request.kind === 'probe';
    if (probe && !probeOnly) return publishReply(id, { status: 'probe' });
    if (!probe && (probeOnly || request.kind !== 'run')) throw new Error('request kind is unavailable for this job');
    const recordName = `${id}.record.json`;
    const command = probe
      ? { file: process.execPath, args: ['-e', `process.stdout.write(${JSON.stringify(PROBE_OUTPUT)})`] }
      : commandFor(job, request, entryPath(tree, recordName));
    const entry = { id: newBoxId(), request: id, ...(probe ? { probe: true } : { unit: request.unit, attempt: request.attempt }) };
    book.entries.push(entry);
    mark(entry, 'registered');
    const limitMs = probe ? PROBE_LIMIT_MS : STEP_RUN_MS[request.attempt] + 15000;
    let began;
    try {
      began = await start({ tree, command, boxId: entry.id, limitMs });
    } catch (error) {
      mark(entry, 'uncertain');
      throw error;
    }
    if (began.unavailable) {
      mark(entry, began.launchClaimed ? 'uncertain' : 'failed-to-start', { keeper: began.keeper ?? null });
      throw new Error(`host box could not start: ${began.unavailable}`);
    }
    mark(entry, 'launched', { keeper: began.keeper ?? null });
    const deadline = now() + limitMs;
    let read = readBox(entry.id);
    while (!(read.status?.boxId === entry.id && read.status.boxClosed !== undefined) && now() < deadline) {
      if (stopping) return;
      await delay(Math.min(pollMs, Math.max(1, deadline - now())));
      read = readBox(entry.id);
    }
    if (stopping) return;
    const { status } = read;
    const end = status?.boxClosed === true ? hostBoxEnd(entry, undefined, { read }) : { reason: 'host box end could not be confirmed' };
    if (end.reason) {
      mark(entry, 'uncertain');
      throw new Error(end.reason);
    }
    mark(entry, 'ended');
    const output = boxOutput(began.dir);
    if (probe) {
      if (status.exitCode !== 0 || output.trim() !== PROBE_OUTPUT) throw new Error('the host probe command did not complete');
      return publishReply(id, { status: 'probe' });
    }
    let record;
    try { record = readEntry(tree, recordName); } catch { /* an unreadable record is refused */ }
    publishReply(id, record ? { status: 'record', record, output } : { status: 'refused', reason: 'host gave no readable record', output });
  }

  function tick() {
    if (stopping) return;
    const folder = channelFolder(tree);
    if (!folder) return;
    if (lastHeartbeat !== -Infinity && !ownsChannel(tree, job.boxId)) return;
    const time = now();
    if (time - lastHeartbeat >= HEARTBEAT_MS) {
      publish(tree, HEARTBEAT, { time, job: job.boxId });
      lastHeartbeat = time;
    }
    for (const name of fs.readdirSync(channelFolder(tree))) {
      const id = REQUEST.exec(name)?.[1];
      if (!id || active.has(id)) continue;
      const claim = `${id}.claimed.json`;
      try {
        if (stat(entryPath(tree, claim))) continue;
        fs.renameSync(entryPath(tree, name), entryPath(tree, claim));
      } catch { continue; }
      const task = Promise.resolve().then(() => serve(id, readEntry(tree, claim))).catch((error) => {
        if (!stopping) {
          try { publishReply(id, { status: 'refused', reason: error.message }); } catch { /* the channel cannot publish */ }
        }
      }).finally(() => active.delete(id));
      active.set(id, task);
    }
  }

  async function stop({ cut, ended }) {
    stopping = true;
    const running = book.entries.filter(({ state }) => state !== 'ended' && state !== 'failed-to-start');
    const pending = (entry) => entry.state !== 'ended' && entry.state !== 'failed-to-start';
    const starting = running.filter(({ state }) => state === 'registered');
    await Promise.allSettled([...active.values(), ...running.map(({ id }) => cut(id))]);
    await Promise.allSettled(starting.filter(pending).map(({ id }) => cut(id)));
    const deadline = Date.now() + stopWaitMs;
    while (running.some(pending) && Date.now() < deadline) {
      for (const entry of running.filter(pending)) {
        if (ended(entry, () => {
          if (!entry.goneSeenAt) {
            entry.goneSeenAt = new Date().toISOString();
            book.save();
          }
          return Date.parse(entry.goneSeenAt);
        }, deadline)) mark(entry, 'ended');
      }
      if (running.some(pending) && Date.now() < deadline) await delay(Math.min(pollMs, deadline - Date.now()));
    }
    for (const entry of running.filter(pending)) mark(entry, 'uncertain');
  }

  return { tick, stop, active, entries: book.entries };
}

async function liveChannel(tree, now = Date.now(), job) {
  if (typeof job !== 'string' || !job.trim() || job === 'off') return false;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const heartbeat = readEntry(tree, HEARTBEAT);
      const time = heartbeat?.time;
      return Number.isFinite(time) && now >= time && now - time < HEARTBEAT_FRESH_MS && job === heartbeat.job;
    } catch (error) {
      if (!sharingError(error) || attempt === 2) return false;
      await delay(25);
    }
  }
  return false;
}

function requestHost(tree, request) {
  const id = randomUUID();
  publish(tree, `${id}.request.json`, request);
  return id;
}

async function waitForReply(tree, id, limitMs, { now = () => performance.now(), sleep = delay, pollMs = 100 } = {}) {
  const end = now() + limitMs;
  while (now() < end) {
    try {
      const response = readEntry(tree, `${id}.reply.json`);
      if (response && now() < end) return response;
    } catch (error) {
      if (!sharingError(error)) throw error;
    }
    const remaining = end - now();
    if (remaining > 0) await sleep(Math.min(pollMs, remaining));
  }
  return null;
}

module.exports = { STEP_RUN_MS, channelFolder, clearChannel, hostRecordPath, publish, checkSelection, inputHashes,
  createServer, liveChannel, requestHost, waitForReply, BOOK };
