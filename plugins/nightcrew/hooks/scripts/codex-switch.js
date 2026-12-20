#!/usr/bin/env node
// Usage: codex-switch.js [on|off|--help]. Exit 0 for success, 2 for a refusal or a failed read/write.
'use strict';

const { profileFile, writeProfile } = require('./lib/model-presets');
const { readCodexConsent } = require('./lib/codex-consent');
const { commandPrefix } = require('./lib/plugin-names');
const { readCodexQuestion } = require('./save-codex-answer');

const command = `/${commandPrefix}codex`;
const usage = `Usage: ${command} [on|off] (no argument reports the saved answer).`;
const fallbackDisclosure = 'Your work’s specs, plans, code and research questions may be sent to OpenAI using your own Codex account. Paid Nightcrew plugins can also send article drafts, pictures and notes on past sessions, including while you are away. On Windows, Codex may also write the code.';

function switchMode(args) {
  return args.length > 1 ? null : String(args[0] || '').trim().toLowerCase();
}

function main(args, env = process.env) {
  const mode = switchMode(args);
  const file = profileFile(env);
  const fail = (why) => { console.log(`cannot run — ${why}. ${usage}`); return 2; };
  if (mode === '--help') { console.log(usage); return 0; }
  if (!['', 'on', 'off'].includes(mode)) return fail('unknown argument; no answer was written');
  if (!mode) {
    const answer = readCodexConsent(env);
    if (answer === 'unreadable') return fail(`your Codex answer could not be read from ${file}`);
    console.log(`Codex ${answer === 'yes' ? 'allowed' : answer === 'no' ? 'not allowed' : 'not asked yet'} for this profile.\nProfile: ${file}\n${usage}`);
    return 0;
  }
  try {
    writeProfile({ useCodex: mode === 'on' }, env);
  } catch (error) {
    return fail(`your profile ${file} could not be written (${error.message})`);
  }
  console.log(`Saved: Codex is now ${mode} for this profile.\nProfile: ${file}`);
  console.log(mode === 'on' ? `${readCodexQuestion(env)?.disclosure || fallbackDisclosure} This answer applies now, including in this session.` : 'A Codex job that has already begun will continue.');
  return 0;
}

module.exports = { switchMode, main };
if (require.main === module) process.exitCode = main(process.argv.slice(2));
