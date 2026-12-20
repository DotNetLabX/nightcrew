'use strict';
/**
 * Known file times are the sum of its test timings in the latest appended passing event record.
 * Across the session and main checkout logs the later timestamp wins. A missing time counts as zero.
 */

const fs = require('fs');
const path = require('path');
const { mainCheckout } = require('../usage-level');
const { sameTree } = require('./tree-hash');

const CHUNK_BYTES = 64 * 1024;

function latestTimes(root, files) {
  const found = new Map();
  let fd;
  try {
    fd = fs.openSync(path.join(root, '.claude', 'audit', 'verify-verdict.json'), 'r');
    let position = fs.fstatSync(fd).size;
    let tail = Buffer.alloc(0);
    const wanted = new Set(files);
    const readLine = (line) => {
      let record;
      try { record = JSON.parse(line.toString('utf8')); } catch { return; }
      if (record?.source !== 'verify-run' || record.verdict !== 'pass' || record.events !== true || record.reason === 'timeout' || !Array.isArray(record.test_times)) return;
      const sums = new Map();
      for (const t of record.test_times) {
        if (!wanted.has(t?.file) || !Number.isFinite(t.ms) || t.ms < 0) continue;
        sums.set(t.file, (sums.get(t.file) || 0) + t.ms);
      }
      for (const [file, ms] of sums) {
        found.set(file, { ms, ts: record.ts });
        wanted.delete(file);
      }
    };
    while (position > 0 && wanted.size) {
      const length = Math.min(position, CHUNK_BYTES);
      position -= length;
      const buffer = Buffer.allocUnsafe(length);
      const bytes = fs.readSync(fd, buffer, 0, length, position);
      const block = Buffer.concat([buffer.subarray(0, bytes), tail]);
      let end = block.length;
      while (end > 0 && wanted.size) {
        const newline = block.lastIndexOf(10, end - 1);
        if (newline < 0) break;
        readLine(block.subarray(newline + 1, end));
        end = newline;
      }
      tail = block.subarray(0, end);
    }
    if (wanted.size && tail.length) readLine(tail);
  } catch { /* an unavailable log supplies no further measurements */ }
  finally { if (fd !== undefined) fs.closeSync(fd); }
  return found;
}

function knownTimes(root, files) {
  const own = latestTimes(root, files);
  const main = mainCheckout(root);
  if (!sameTree(main, root)) {
    for (const [file, time] of latestTimes(main, files)) {
      if (!own.has(file) || Date.parse(time.ts) > Date.parse(own.get(file).ts)) own.set(file, time);
    }
  }
  return new Map([...own].map(([file, time]) => [file, time.ms]));
}

function fitStepTests({ root, named, added, limitMs, concurrency }) {
  const candidates = added.filter((file) => !named.includes(file));
  if (!candidates.length) return { added: [], skipped: [] };
  const times = knownTimes(root, [...new Set([...named, ...candidates])]);
  const timeOf = (file) => times.get(file) || 0;
  const budget = limitMs / 2;
  let total = [...new Set(named)].reduce((sum, file) => sum + timeOf(file), 0);
  const fit = [];
  const skipped = [];
  for (const file of candidates.sort((a, b) => timeOf(a) - timeOf(b))) {
    const ms = timeOf(file);
    if (ms <= budget && (total + ms) / concurrency <= budget) {
      fit.push(file);
      total += ms;
    } else skipped.push({ file, seconds: ms / 1000 });
  }
  return { added: fit.sort(), skipped };
}

module.exports = { fitStepTests, knownTimes };
