'use strict';

const path = require('path');
const { readOwnerAway } = require('./read-owner-away');

function headless(env) {
  return /^sdk-/.test(env.CLAUDE_CODE_ENTRYPOINT || '') || env.CLAUDE_CODE_SESSION_ATTENDED === '0';
}

function agentAlone(event, root, env = process.env) {
  return Boolean(event.agent_id) || headless(env) || readOwnerAway(event.session_id, root);
}

function scriptAlone({ roots = [], env = process.env, sessionId = env.CLAUDE_CODE_SESSION_ID } = {}) {
  if (headless(env)) return true;
  const dirs = [env.CLAUDE_PROJECT_DIR, process.cwd(), ...roots].filter(Boolean).map((dir) => path.resolve(dir));
  return [...new Set(dirs)].some((dir) => readOwnerAway(sessionId, dir));
}

module.exports = { agentAlone, scriptAlone };
