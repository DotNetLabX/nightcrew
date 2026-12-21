#!/usr/bin/env node
/**
 * Nightcrew PreToolUse(Agent|Task) model-preset hook. Sends back a spawn that needs a preset model or
 * effort, asking the spawner to supply the missing values. Explicit values take precedence.
 *
 * The preset and gear resolution use lib/model-presets.js and lib/gears.js. Standard and Speed
 * cover the reader seats; a preset that supplies a seat's model also covers that seat's effort.
 * A learner or solo session never takes a gear, whatever context survives.
 *
 * Per-spawn effort is available since Claude Code 2.1.292. A readable older session record
 * suppresses that field; an unavailable version uses the current tool's fields.
 * A consuming repo's same-named project agent or an environment-forced model is not detected.
 *
 * Exit 0: a deny with the missing values, or silence on a complete, unmatched or unreadable call.
 */
const fs = require('fs');
const path = require('path');

const PLUGIN_ROOT = path.resolve(__dirname, '..', '..');
const DEFAULT_PRESET = 'standard';

let mp = null;
try { mp = require('./lib/model-presets'); } catch { mp = null; }

const EFFORT_BY_FAMILY = mp ? { ...mp.table().presets[DEFAULT_PRESET].effort.byFamily } : {};
const FAMILY_RE = mp ? mp.familyPattern() : /(?!)/;
const TOOLS = ['Agent', 'Task'];
const AGENT_EFFORTS = new Set(['low', 'medium', 'high', 'xhigh', 'max']);
const GEAR_EXEMPT_ROLES = new Set(['learner', 'solo']);

function family(value) {
  const v = String(value).trim().toLowerCase();
  const m = v.match(FAMILY_RE);
  return m ? m[1] : v;
}

function frontmatterModel(agent) {
  try {
    const text = fs.readFileSync(path.join(PLUGIN_ROOT, 'agents', `${agent}.md`), 'utf8');
    const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    const fm = m ? m[1].match(/^model:\s*(\S+)\s*$/m) : null;
    return fm ? fm[1] : '';
  } catch { return ''; }
}

const hasValue = (v) => (typeof v === 'string' ? v.trim() !== '' : v !== undefined && v !== null);
const rootOf = (data) => process.env.CLAUDE_PROJECT_DIR || data.cwd || process.cwd();

function presetInForce(data) {
  try { return mp.resolvePreset({ root: rootOf(data), env: process.env }); } catch { return { preset: DEFAULT_PRESET }; }
}

/** Row 5's runtime level for the spawning session's active gear context, or null. Never throws. */
function gearEffort(data) {
  try {
    const { valueOf, EFFORT_LEVELS } = require('./lib/gears');
    const { resolveRole } = require('./lib/resolve-role');
    const { readSessionPersona } = require('./lib/read-session-persona');
    const { resolveDeclaredTree } = require('./lib/worktree-target');
    const root = rootOf(data);
    const session = data.session_id;
    if (GEAR_EXEMPT_ROLES.has(resolveRole(data.agent_type || readSessionPersona(session, root) || 'main'))) return null;
    const v = valueOf({ setting: 5, root, tree: resolveDeclaredTree(root, session), session, env: process.env });
    return Object.hasOwn(EFFORT_LEVELS, v.value) ? EFFORT_LEVELS[v.value] : null;
  } catch { return null; }
}

function supportsEffort(data) {
  if (!data.transcript_path) return true;
  const { tailLines } = require('./lib/critique-verdict');
  const lines = tailLines(data.transcript_path, undefined, { keepCompleteFirstLine: true }) || [];
  for (let i = lines.length - 1; i >= 0; i--) {
    let record;
    try { record = JSON.parse(lines[i]); } catch { continue; }
    const version = typeof record?.version === 'string' && record.version.match(/^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/);
    if (!version) continue;
    const [, major, minor, patch] = version.map(Number);
    return major > 2 || (major === 2 && (minor > 1 || (minor === 1 && patch >= 292)));
  }
  return true;
}

function missingValuesFor(data) {
  if (!mp || !data || typeof data !== 'object' || !TOOLS.includes(data.tool_name)) return null;
  const input = data.tool_input;
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const type = input.subagent_type;
  const kind = typeof type === 'string' ? mp.agentRole(type) : null;
  if (!kind) return null;
  const given = input.model;
  if (given !== undefined && given !== null && typeof given !== 'string') return null;
  const { preset, lists } = presetInForce(data);
  const fill = mp.seatFor(preset, { agentType: type });
  const reader = kind === 'readers';
  if (!fill && !reader) return null;
  const out = {};
  let model = hasValue(given) ? given : null;
  let seatEffort = null;
  if (!model && fill) { model = fill.model; out.model = model; seatEffort = fill.effort; }
  if (!model) {
    const { commandPrefix } = require('./lib/plugin-names');
    model = frontmatterModel(type.startsWith(commandPrefix) ? type.slice(commandPrefix.length) : type);
  }
  if (!hasValue(input.effort)) {
    const f = family(model);
    const gearFamily = mp.gearEffortFamily(preset);
    const listEffort = reader && hasValue(given) && lists?.review.find((entry) => entry.model === f)?.effort;
    const effort = seatEffort || listEffort || (reader && gearFamily && f === gearFamily && gearEffort(data))
      || mp.effortFor(preset, f, { seat: reader });
    if (AGENT_EFFORTS.has(effort) && supportsEffort(data)) out.effort = effort;
  }
  return Object.keys(out).length ? out : null;
}

function main(raw) {
  let missing = null;
  try { missing = missingValuesFor(JSON.parse(raw || '{}')); } catch { missing = null; }
  if (missing) {
    const values = Object.entries(missing).map(([field, value]) => `${field}: ${value}`).join(', ');
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: `Nightcrew model preset: send the same call again with ${values}. This is no failed start and no schedule stop. A round gate refusal still decides.`,
      },
    }));
  }
  // No process.exit: on an asynchronous stdout it drops the write still pending.
  process.exitCode = 0;
}

module.exports = { missingValuesFor, family, EFFORT_BY_FAMILY, FAMILY_RE };

if (require.main === module) {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => (input += d));
  process.stdin.on('end', () => main(input));
}
