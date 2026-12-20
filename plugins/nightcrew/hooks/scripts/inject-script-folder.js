#!/usr/bin/env node
/**
 * Nightcrew inject-script-folder (F173, D5; F179). SubagentStart: a spawned agent never sees the
 * session-start plugin-paths block (ADR-70), so it cannot locate a shipped script on its own.
 * - `team-lead`: one line with the resolved scripts folder, for the Codex job helper.
 * - `po` and `learner`: the same line, because each dispatches a Codex critic through the Codex job
 *   helper (`codex-job.js`) and cannot otherwise find it.
 * - `critic` (a second reader resolves to `critic`): the same line, because a plan review re-runs
 *   `plan-check.js` over the plan and compares its findings with the plan's pasted `## Plan check`.
 * - `architect` and `reviewer` (a second reader resolves to `reviewer`): the same folder plus the
 *   `lessons-append.js` invocation, because the done check and the code review now run at once and
 *   append to one lessons.md. The architect also finds the Codex job helper there.
 * - Every nightcrew pipeline role (KNOWN_ROLES, developer and solo included): one more line, last, naming
 *   the on-demand rules folder, so the agent file's `→ {file}.md § …` pointers resolve. Developer and
 *   solo get that line alone.
 * Every other spawn (helpers, other plugins' agents) gets nothing, so no other context grows.
 *
 * Fail-silent: an absent agent_type, another role, or unparseable stdin is exit 0 with empty stdout.
 */
'use strict';
const path = require('path');
const crypto = require('crypto');
const { resolveRole, KNOWN_ROLES } = require('./lib/resolve-role');

const SCRIPTS = path.resolve(__dirname).replace(/\\/g, '/');
const FOLDER = `Nightcrew plugin scripts folder (resolved at spawn): ${SCRIPTS}`;
const RULES = `Nightcrew on-demand rules folder (resolved at spawn): ${path.resolve(__dirname, '..', '..', 'rules', 'on-demand').replace(/\\/g, '/')}`
  + ' — a pointer in your agent file such as "→ agents-workflow.md § Gears" names a file there.';

// The scratch name is random per spawn: a primary reviewer and its second reader share the role.
function lessonsLine(role, root) {
  const scratch = `${root}/.claude/audit/lessons-append/${role}-${crypto.randomBytes(4).toString('hex')}.md`;
  return `${FOLDER}\nLessons while another agent may be writing lessons.md: Write your text to `
    + `${scratch}, then run `
    + `node "${SCRIPTS}/lessons-append.js" --file {absolute path of the feature's lessons.md — in a worktree lane, the lane's copy} `
    + `--role ${role} --from ${scratch} `
    + '(add --section "Skill Gaps" for that heading). If the script cannot be found or run, or the scratch file '
    + 'cannot be written, append with Edit — a lost lesson is acceptable, a stall is not.';
}

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  try {
    const data = JSON.parse(input || '{}');
    const role = data.agent_type ? resolveRole(data.agent_type) : '';
    let context = '';
    if (role === 'team-lead' || role === 'po' || role === 'learner' || role === 'critic') context = FOLDER;
    else if (role === 'architect' || role === 'reviewer') {
      context = lessonsLine(role, path.resolve(process.env.CLAUDE_PROJECT_DIR || data.cwd || process.cwd()).replace(/\\/g, '/'));
    }
    if (KNOWN_ROLES.has(role)) context = context ? `${context}\n${RULES}` : RULES;
    if (!context) return process.exit(0);
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'SubagentStart',
        additionalContext: context,
      },
    }));
  } catch { /* fail silent */ }
  process.exit(0);
});
