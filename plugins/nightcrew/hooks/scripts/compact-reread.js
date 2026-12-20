#!/usr/bin/env node
'use strict';

// Async PostToolUse hook: --read records coverage, --other only reminds.
// Both modes may emit hidden additionalContext and must let the tool and turn proceed.

const fs = require('fs');
const path = require('path');
const { enabled, readState, updateState, applyRead, progress, isPendingRerun } = require('./lib/compact-reread');
const { markerRole } = require('./lib/persona-marker');
const { readRegistry } = require('./lib/persona-record');

const REMINDER_LIMIT = 20;

function reminder(state) {
  const { count, next } = progress(state);
  const total = state.totalLines === undefined ? '' : ` of ${state.totalLines}`;
  const input = JSON.stringify({ file_path: state.file, offset: next, limit: 200 });
  return `If this file is still your active role and you are still missing line ${next}, finish re-reading it before continuing. `
    + `${count}${total} whole lines received. Next Read: ${input}. Use a direct Read outside Code Mode. `
    + 'If the page is too large, retry at the same offset with limit 50 or smaller. '
    + 'If limit 1 is still too large and your context permits, try once with limit 1 and allow_large: true. '
    + 'If that is unavailable or still fails, continue without that line and skip further retries at this offset.';
}

function roleFileExists(file) {
  try { return fs.statSync(file).isFile(); } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false;
    throw error;
  }
}

function logRelease(root, sessionId, compact) {
  const dir = path.join(root, '.claude', 'audit');
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, 'violations.log'), `${JSON.stringify({
    ts: new Date().toISOString(), rule: 'compact-reread-released', session_id: sessionId, compact, blocked: false
  })}\n`);
}

function run(event, mode) {
  if (event?.hook_event_name !== 'PostToolUse' || Object.hasOwn(event, 'agent_id')) return;
  const { session_id: sessionId, tool_name: toolName } = event;
  if (typeof toolName !== 'string' || !toolName) return;
  const isRead = toolName === 'Read';
  if (mode !== (isRead ? '--read' : '--other')) return;

  const root = process.env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd();
  const state = readState(root, sessionId);
  if (!state) return;
  const writtenRole = toolName === 'Write' || toolName === 'Edit' ? markerRole(root, event) : null;
  let context;
  const result = updateState(root, sessionId, state.compact, (current) => {
    if (!enabled(root) || current.reminders >= REMINDER_LIMIT || !roleFileExists(current.file)) return null;
    const role = path.basename(current.file, '.md');
    const entry = readRegistry(root)[sessionId];
    if (entry?.rereadCompleted === current.compact || (!entry?.rereadPrompt && entry?.agent && entry.agent !== role)) {
      return null;
    }
    // The async persona registration can still be pending when the switch's own reminder runs.
    if (writtenRole && (writtenRole !== role || isPendingRerun(entry, writtenRole, current.compact))) return current;
    const next = isRead ? applyRead(current, event, root) : current;
    if (!next) return null;
    context = reminder(next);
    const reminders = next.reminders + 1;
    return reminders === REMINDER_LIMIT ? null : { ...next, reminders };
  });
  if (!result || !context) return;
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: context }
  }));
  if (!result.state) logRelease(root, sessionId, state.compact);
}

let raw = '';
process.stdout.on('error', () => {});
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => { raw += chunk; });
process.stdin.on('error', () => {});
process.stdin.on('end', () => {
  try { run(JSON.parse(raw), process.argv[2]); } catch { /* a reminder is best effort */ }
});
