#!/usr/bin/env node
/**
 * Nightcrew PreToolUse guard for role scope, pushes to main and writes outside the session's folders.
 * The guard covers cooperating agents. The reviewer in-place check reads commands behind
 * launchers and in substitutions. Redirects, tee and copies are unchecked there.
 * The separate `.owner-away` mention rule covers those shell forms because only Write and Edit
 * activate the hook that changes the mark.
 * Silence leaves the decision to the platform.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { isCodeFile } = require('./lib/is-code-file');
const { readSessionPersona } = require('./lib/read-session-persona');
const { resolveRole } = require('./lib/resolve-role');
const { exeName } = require('./lib/shell-words');
const { agentAlone } = require('./lib/acting-alone');
const { isSpawned } = require('./lib/is-spawned');
const { blocksAwayMark } = require('./lib/mark-write');
const { guardCommands, protectedPush } = require('./lib/push-target');
const { checkoutRoot, commonDir, containsPath, landingPath, workingCopyAccess } = require('./lib/working-copies');
// Pipeline roles that must never edit application source — they route code changes to the
// developer (write findings/instructions instead). Code roles (developer, solo) are absent.
const NONCODE_ROLES = new Set(['architect', 'reviewer', 'po', 'critic', 'team-lead', 'learner']);

const REVIEWER_FILES = [
  /(^|\/)docs\/specs\/(?:[^/]+\/)+delivery\/(?:review|review-second|review-third|lessons)\.md$/,
  /(^|\/)docs\/plugin-feedback\//,
  /(^|\/)\.claude\/audit\/lessons-append\//,
  /(^|\/)\.claude\/\.current-agent$/,
];
const REVIEWER_FILES_REASON = 'a reviewer writes only its own review files during a review — review.md, review-second.md, ' +
  'review-third.md or lessons.md under docs/specs/{slug}/delivery/, docs/plugin-feedback/, .claude/audit/lessons-append/, ' +
  '.claude/.current-agent, and scratch or memory paths';
const IN_PLACE_REASON = 'a reviewer never edits the tree under review; run a mutation battery with mutation-run.js';
const MARK_LOCATION = 'in the session scratchpad, or at `.claude/.owner-away` in the working folder if the session ' +
  'has no scratchpad. Read the file first if it already exists';
const MARK_END = 'If the run was declared in the owner\'s words and the owner has written since without declaring ' +
  'it again, the run has ended. Write `off` to `.owner-away` with the Write tool ' + MARK_LOCATION +
  '. Then retry. A run started with the `[UNATTENDED]` marker stays away';

const GIT_VALUED = new Set(['-c', '-C', '--git-dir', '--work-tree', '--namespace', '--config-env', '--super-prefix', '--attr-source']);

// One command, from its executable on. sed and perl read options only up to `--`.
function editsInPlace(words) {
  const exe = exeName(words[0]);
  const rest = words.slice(1);
  const end = rest.indexOf('--');
  const options = end < 0 ? rest : rest.slice(0, end);
  if (exe === 'sed') return options.some((x) => /^-(?!-)[a-z]*i/i.test(x) || /^--in-place(=|$)/.test(x));
  // perl's switch counts only inside a cluster of argument-less switches, so `-Ilib` and `-Mstrict` pass.
  if (exe === 'perl') return options.some((x) => /^-[pnlawsTtWX0-9]*i/.test(x));
  if (exe === 'git') {
    let at = 0;
    while (at < rest.length && rest[at].startsWith('-')) at += GIT_VALUED.has(rest[at]) ? 2 : 1;
    const sub = String(rest[at] || '').toLowerCase();
    return ['apply', 'restore', 'stash'].includes(sub) || (sub === 'checkout' && rest.slice(at + 1).includes('--'));
  }
  return false;
}

const inPlaceEdit = (command) => guardCommands(command).some(editsInPlace);

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => (input += d));
process.stdin.on('end', () => {
  let data;
  try { data = JSON.parse(input || '{}'); } catch { return allow(); }

  const tool = data.tool_name || '';
  const ti = data.tool_input || {};
  const cwd = data.cwd || process.cwd();

  const reason = evaluate(tool, ti, cwd, data);
  if (reason) return decide(reason);
  return allow();
});

function evaluate(tool, ti, cwd, data) {
  const fp = ti.file_path || ti.path || ti.notebook_path || '';
  const isWriteTool = /^(Edit|Write|NotebookEdit|MultiEdit)$/.test(tool);

  if (fp && isWriteTool) {
    const root = projectRoot(data);
    const project = landingPath(root);
    const target = landingPath(fp, cwd);
    const inside = containsPath(target, project);
    const scratch = !inside && inSessionScratch(target, data, cwd);
    const memory = !inside && inSessionMemory(target, data.transcript_path, project);
    const role = activeRole(data);
    const requested = path.resolve(cwd, fp);
    const markWord = tool === 'Write' ? ti.content : ti.new_string;
    const markFile = (tool === 'Write' || tool === 'Edit') && !isSpawned(data) &&
      typeof markWord === 'string' && ['on', 'off'].includes(markWord.trim()) && target &&
      path.basename(requested) === '.owner-away' && path.basename(target) === '.owner-away';
    if (!markFile && NONCODE_ROLES.has(role) && !scratch &&
        (isCodeFile(requested, root) || (target && isCodeFile(target, root)))) {
      return `the ${role} role editing application source (${fp}); non-code roles route code changes ` +
             `to the developer — write findings/instructions instead of editing the file`;
    }
    if (!markFile && role === 'reviewer' && !scratch && !memory
        && (!reviewerFile(requested) || !reviewerFile(target))) return `${REVIEWER_FILES_REASON} (${fp})`;
    if (scratch || memory) return null;
    const copy = !inside || checkoutRoot(target, project) ? workingCopyAccess(target, project, data.session_id) : null;
    if (copy === true || (copy === null && (inside
        || addedFolders(root).some((dir) => containsPath(target, landingPath(dir)))))) return null;
    const link = 'To link it, add its folder to permissions.additionalDirectories in .claude/settings.local.json, or attach it with product plugin setup';
    const action = `write ${target || fp}, outside this session's folders and not linked`;
    return ownerDecision(data, action,
      `${link}. If the owner is away, list the owed write in questions.md or in the conversation`, link);
  }
  if (tool === 'Bash' || tool === 'PowerShell') {
    const command = ti.command || '';
    let markMention = false;
    try {
      markMention = blocksAwayMark(command, { powershell: tool === 'PowerShell' });
    } catch { /* Continue with the remaining guard checks. */ }
    if (markMention) {
      const reason = 'the shell command names `.owner-away`. A shell write never changes the mark';
      const remedy = isSpawned(data) ? 'Only the main session sets the mark' :
        `To set or clear it, write \`on\` or \`off\` to \`.owner-away\` with the Write tool ${MARK_LOCATION}`;
      return `${reason}. ${remedy}. To look at the file, use the Read tool. ` +
        'For a commit message naming it, put the message in a file and use `git commit -F {file}`';
    }
    if (activeRole(data) === 'reviewer' && inPlaceEdit(command)) return IN_PLACE_REASON;
    const target = protectedPush(command, cwd);
    if (target) {
      const branch = target.branch || 'main (destination could not be resolved)';
      const hint = target.unknownDefault ? 'To declare the default branch locally, set defaultBranch in .claude/nightcrew-agents.json' : '';
      return ownerDecision(data, `push ${branch} to ${target.remote || 'the configured remote'}`,
        `The owner can run the push with the ! prefix. If the owner is away, list the owed push in questions.md or in the conversation${hint ? `. ${hint}` : ''}`, hint);
    }
  }
  return null;
}

function reviewerFile(file) {
  return file && REVIEWER_FILES.some((re) => re.test(file.replace(/\\/g, '/')));
}

function activeRole(data) {
  return resolveRole(data.agent_type || readSessionPersona(data.session_id, projectRoot(data)) || '');
}

function projectRoot(data) {
  return process.env.CLAUDE_PROJECT_DIR || data.cwd || process.cwd();
}

// The folders the user added to the session, from the project's local and shared settings and the
// user's own; a file that cannot be read or parsed, or an entry that is not a string, adds nothing.
// A leading `~` is the user's home folder; other entries resolve against the project root.
function addedFolders(root) {
  const configDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  const files = [
    path.join(root, '.claude', 'settings.local.json'),
    path.join(root, '.claude', 'settings.json'),
    path.join(configDir, 'settings.json'),
  ];
  const dirs = [];
  for (const file of files) {
    let listed;
    try { listed = JSON.parse(fs.readFileSync(file, 'utf8')).permissions.additionalDirectories; } catch { continue; }
    if (!Array.isArray(listed)) continue;
    for (const entry of listed) {
      if (typeof entry !== 'string' || !entry.trim()) continue;
      const named = entry.trim();
      const home = /^~(?=$|[\\/])/.test(named) ? path.join(os.homedir(), named.slice(1)) : named;
      dirs.push(path.resolve(root, home));
    }
  }
  return dirs;
}

function inSessionScratch(target, data, cwd) {
  if (typeof data.session_id !== 'string' || !data.session_id) return false;
  if (data.scratchpad_dir) return containsPath(target, landingPath(data.scratchpad_dir, cwd));
  const temp = landingPath(path.join(process.env.CLAUDE_CODE_TMPDIR || os.tmpdir(), 'claude'));
  if (!containsPath(target, temp)) return false;
  const folders = path.relative(temp, target).split(path.sep).slice(0, -1);
  return folders.includes(data.session_id);
}

function inSessionMemory(target, transcript, root) {
  if (typeof transcript !== 'string' || !path.isAbsolute(transcript)) return false;
  const project = path.dirname(transcript);
  const projects = path.basename(path.dirname(project));
  if ((process.platform === 'win32' ? projects.toLowerCase() : projects) !== 'projects') return false;
  if (containsPath(target, landingPath(path.join(project, 'memory')))) return true;
  const profileProjects = landingPath(path.dirname(project));
  if (!root || !containsPath(target, profileProjects)) return false;
  const [, folder, ...rest] = path.relative(profileProjects, target).split(path.sep);
  if (folder !== 'memory' || !rest.length) return false;
  const gitDir = commonDir(root);
  if (!gitDir || path.basename(gitDir) !== '.git') return false;
  const repoKey = path.dirname(gitDir).replace(/[^A-Za-z0-9]/g, '-');
  return containsPath(target, landingPath(path.join(profileProjects, repoKey, 'memory')));
}

// Bypass and don't-ask modes show no hook question, so there the agent's own question in the chat is the ask.
function ownerDecision(data, action, remedy, askHint = '') {
  const root = projectRoot(data);
  if (agentAlone(data, root)) {
    const markOnly = !agentAlone({ ...data, session_id: undefined }, root);
    return `${action}. ${remedy}${markOnly ? `. ${MARK_END}` : ''}`;
  }
  if (['bypassPermissions', 'dontAsk'].includes(data.permission_mode)) return null;
  const hint = askHint ? ` ${askHint}.` : '';
  return { permissionDecision: 'ask', permissionDecisionReason: `Nightcrew guard asks the owner to approve: ${action}.${hint}` };
}

function decide(decision) {
  const result = typeof decision === 'string'
    ? { permissionDecision: 'deny', permissionDecisionReason: `Nightcrew guard blocked: ${decision}.` }
    : decision;
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      ...result,
    }
  }));
  process.exit(0);
}

function allow() { process.exit(0); }
