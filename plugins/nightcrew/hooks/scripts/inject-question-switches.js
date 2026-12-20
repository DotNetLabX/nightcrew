#!/usr/bin/env node
/**
 * SessionStart (startup, clear, compact, resume) and pipeline-role SubagentStart report the effective
 * question switches and the source of the auto switch. SessionStart also points to the form when text questions are on.
 * Only startup, clear and resume can relay the old-key note to the owner. Malformed events and events outside these
 * audiences emit no envelope.
 */
'use strict';

const { profileFile } = require('./lib/model-presets');
const { readCodexConsent } = require('./lib/codex-consent');
const { readQuestionSwitches, readAutoRoutineQuestions, oldQuestionKeys } = require('./lib/question-switches');
const { resolveRole, KNOWN_ROLES } = require('./lib/resolve-role');

const NOTE_SOURCES = new Set(['startup', 'clear', 'resume']);
const state = (enabled) => enabled ? 'on' : 'off';

function contextFor(event) {
  const { hook_event_name: hookEventName, source, agent_type: agentType } = event;
  if (hookEventName === 'SubagentStart') {
    if (!KNOWN_ROLES.has(resolveRole(agentType))) return;
  } else if (hookEventName !== 'SessionStart' || (source !== 'compact' && !NOTE_SOURCES.has(source))) {
    return;
  }

  const root = process.env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd();
  const { nightcrewQuestionStyle, questionsAsText } = readQuestionSwitches();
  const auto = readAutoRoutineQuestions(root);
  const textForm = hookEventName === 'SessionStart' && questionsAsText
    ? ' · text-form asks: research-before-asking.md § Text form' : '';
  const consent = {
    yes: 'Codex allowed', no: 'Codex not allowed', unasked: 'Codex not asked yet',
    unreadable: `Codex not allowed (unreadable profile: ${profileFile(process.env)})`,
  }[readCodexConsent()];
  const lines = [
    `Question switches: Nightcrew question style ${state(nightcrewQuestionStyle)} · questions as text ${state(questionsAsText)} (both profile only) · auto routine questions ${state(auto.enabled)} (${auto.source})${textForm} · ${consent}`,
  ];
  if (hookEventName === 'SessionStart' && NOTE_SOURCES.has(source)) {
    const keys = oldQuestionKeys(root);
    if (keys.length) {
      lines.push(`Tell the user once, in your first reply: this repo's settings still set ${keys.join(', ')} under features, which are no longer read. Set them at the top level of your own profile, outside any features object — ${profileFile(process.env)} (nightcrew/profile.json in your Claude Code config folder), for example {"nightcrewQuestionStyle": true, "questionsAsText": true} — and remove them from this repo's features to stop this note.`);
    }
  }
  return { hookEventName, additionalContext: lines.join('\n') };
}

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => { input += chunk; });
process.stdin.on('end', () => {
  try {
    const hookSpecificOutput = contextFor(JSON.parse(input) || {});
    if (hookSpecificOutput) process.stdout.write(JSON.stringify({ hookSpecificOutput }));
  } catch { /* Malformed input has no audience. */ }
});
