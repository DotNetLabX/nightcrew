#!/usr/bin/env node
/**
 * Nightcrew persona registration — records a session's role in the HOST project's .claude/.personas.json
 * (shape and prune: lib/persona-record.js). Two events reach it:
 *
 *   UserPromptSubmit — a prompt that is a persona command (`/{plugin}:{agent}`, or a bare `/{agent}`)
 *     whose plugin ships `agents/{agent}.md` records `{agent, plugin, unattended?, transcript?}`. The
 *     prompt arrives as typed, so the role is recorded whether or not the model later writes the
 *     trigger file. Runs synchronously on every prompt: anything not starting with `/` leaves before
 *     any file is read. A prompt hook's stdout reaches the model, so it prints one thing only: when a
 *     session recorded as `architect`, and not as unattended, sends the team-lead command without
 *     `[UNATTENDED]`, a notice that a full-team build costs less from a new session. It is worked out from the entry read
 *     before the write, and never blocks or changes what is recorded.
 *   PostToolUse(Write|Edit) of .claude/.current-agent — the persona commands' own write, and the only
 *     path for the "be {agent}" phrase, which has no command. Naming the role already recorded keeps
 *     the entry's plugin, unattended mark and transcript; naming another role replaces the entry.
 *
 * Why a hook and not the command itself: a slash command is model-run and never learns its own
 * session_id; a SessionStart-injected id would be shared/raced across concurrent tabs. The hook
 * payload is the only place both the session_id and the chosen role meet.
 *
 * Two files BY DESIGN (don't "unify" them): `.claude/.current-agent` is only the WRITE-TRIGGER —
 * nothing ever reads it back; `.claude/.personas.json` is the durable per-session registry that
 * guard.js / audit-logger.js / restore-agent.js consume.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { isSpawned } = require('./lib/is-spawned');

const COMMAND = /^\/(?:([a-z0-9][a-z0-9._-]*):)?([a-z][a-z-]{1,30})(?=\s|$)/;
const NEW_SESSION_NOTICE = 'This session was recorded as the architect and now takes the team lead\'s role, so it carries '
  + 'its whole conversation into every later call. A full-team build costs less from a new session: offer the owner a '
  + 'ready prompt for a new team-lead session, naming the plan to build, and carry on here only if the owner says so '
  + '(or already chose this session after that offer).';

let raw = '';
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  try { run(); } catch { /* never block a prompt or a tool call */ }
  process.exit(0);
});

function run() {
  let evt = {};
  try { evt = JSON.parse(raw || '{}'); } catch { return; }

  // Subagent events carry agent_id AND the PARENT's session_id (Probe P1, 2026-06-10) — a
  // background subagent's event would silently reassign the MAIN session's persona. Persona
  // commands run main-thread only; ignore every subagent event. A `--agent` main session carries
  // agent_type but no agent_id, and registers like any main session.
  if (isSpawned(evt) || !evt.session_id) return;

  const root = process.env.CLAUDE_PROJECT_DIR || evt.cwd || process.cwd();
  const isPrompt = evt.hook_event_name === 'UserPromptSubmit' || (!evt.hook_event_name && typeof evt.prompt === 'string');
  if (isPrompt) {
    const text = String(evt.prompt || '').trimStart();
    if (!text.startsWith('/')) return;
    const m = text.match(COMMAND);
    if (!m) return;
    const unattended = text.includes('[UNATTENDED]');
    let planner = false;
    record(evt, root, (prev, ctx) => {
      const found = ctx.findAgent(m[2], { plugin: m[1] || null, root: ctx.root });
      if (!found) return prev;
      planner = m[2] === 'team-lead' && !unattended && !!prev && prev.agent === 'architect' && !prev.unattended;
      return {
        agent: m[2], plugin: found.plugin,
        ...(unattended ? { unattended: true } : {}),
        ...transcriptOf(evt),
      };
    }, true);
    if (planner) process.stdout.write(JSON.stringify({
      hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: NEW_SESSION_NOTICE },
    }));
    return;
  }

  if (evt.hook_event_name && evt.hook_event_name !== 'PostToolUse') return;
  const { markerRole } = require('./lib/persona-marker');
  const agent = markerRole(root, evt);
  if (!agent) return;
  record(evt, root, (prev, ctx) => {
    if (prev && prev.agent === agent) {
      const plugin = prev.plugin ? {} : pluginOf(ctx, agent);
      return { ...prev, ...plugin, ...(prev.transcript ? {} : transcriptOf(evt)) };
    }
    return { agent, ...pluginOf(ctx, agent), ...transcriptOf(evt) };
  });
}

function transcriptOf(evt) {
  return typeof evt.transcript_path === 'string' && evt.transcript_path ? { transcript: evt.transcript_path } : {};
}

function pluginOf(ctx, agent) {
  const found = ctx.findAgent(agent, { root: ctx.root });
  return found ? { plugin: found.plugin } : {};
}

function hasPersonaCommand(base, agent) {
  try { return !!base && fs.statSync(path.join(base, 'commands', `${agent}.md`)).isFile(); }
  catch { return false; }
}

// Loads the registry, prunes it, and stores what `next` returns for this session (unchanged when it
// returns the previous entry). Libraries load here, after the cheap exits above.
function record(evt, root, next, isPrompt = false) {
  const { readRegistry, prune, writeRegistry } = require('./lib/persona-record');
  const { findAgent, pluginRoot } = require('./lib/plugin-root');
  const reg = readRegistry(root);
  const pruned = prune(reg);
  const prev = reg[evt.session_id];
  const entry = next(prev, { root, findAgent });
  if (entry === prev) {
    if (pruned) writeRegistry(root, reg);
    return;
  }

  const reread = require('./lib/compact-reread');
  const pending = reread.readState(root, evt.session_id);
  delete entry.rereadPrompt;
  delete entry.rereadCompleted;
  if (isPrompt && (pending || prev?.rereadPrompt || reread.enabled(root))) {
    const confirmed = prev?.rereadPrompt ? prev.rereadPrompt.confirmedPersona : prev;
    const { agent, plugin, unattended } = confirmed || {};
    entry.rereadPrompt = { confirmedPersona: agent ? { agent, plugin, unattended } : null };
    if (pending) {
      entry.rereadPrompt.compact = pending.compact;
      entry.rereadPrompt.hasCommand = hasPersonaCommand(pluginRoot(entry.plugin, root), entry.agent);
    }
  }
  if (pending) {
    const { compact, file } = pending;
    const confirmed = !isPrompt && (entry.agent !== path.basename(file, '.md') || reread.isPendingRerun(prev, entry.agent, compact));
    if (confirmed || prev?.rereadCompleted === compact) entry.rereadCompleted = compact;
  }
  reg[evt.session_id] = { ...entry, ts: Date.now() };
  writeRegistry(root, reg);
  if (!isPrompt && pending && entry.rereadCompleted === pending.compact) {
    reread.updateState(root, evt.session_id, pending.compact, () => null);
  }
}
