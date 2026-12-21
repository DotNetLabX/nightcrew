#!/usr/bin/env node
'use strict';

const fs = require('fs');
const { CATALOGUE_PATH } = require('./lib/standard-questions');
const { testSeam } = require('./lib/codex-entry');
const { isSpawned } = require('./lib/is-spawned');
const { commandPrefix } = require('./lib/plugin-names');
const { consentOf } = require('./lib/codex-consent');
const { profileFile, writeProfile } = require('./lib/model-presets');

const command = `/${commandPrefix}codex`;

function readCodexQuestion(env = process.env) {
  let text;
  try { text = fs.readFileSync(testSeam('NIGHTCREW_CODEX_CATALOGUE', env) || CATALOGUE_PATH, 'utf8'); } catch { return null; }
  const entry = text.split(/^### /m).find((section) => /^use Codex\r?\n/.test(section));
  if (!entry) return null;
  const block = entry.split(/^#{1,2} /m)[0];
  const longForm = /^\*\*Long form:\*\*\s*\r?\n```[^\r\n]*\r?\n([\s\S]*?)\r?\n```/m.exec(block)?.[1];
  const [sentence, ...paragraph] = (longForm || '').split(/\r?\n/);
  const thisRun = /^\*\*This run:\*\*\s*\r?\n```[^\r\n]*\r?\n([\s\S]*?)\r?\n```/m.exec(block)?.[1];
  const table = block.split(/^\*\*Options:\*\*\s*$/m)[1]?.split(/^\*\*/m)[0];
  const rows = (table || '').split(/\r?\n/).filter((line) => line.startsWith('|'));
  const labels = rows.slice(2).map((row) => row.split('|')[1].trim());
  if (!sentence.endsWith('?') || labels.length !== 2 || labels.some((label) => !label) || labels[0] === labels[1]) return null;
  return { sentence, yes: labels[0], no: labels[1], disclosure: paragraph.join('\n').trim(), thisRun };
}

const normalize = (text) => String(text ?? '').replace(/[*_]/g, '').trim().replace(/\s+/g, ' ').replace(/ +\?/g, '?').toLowerCase();

function matchingQuestions(questions, question) {
  return Array.isArray(questions) ? questions.filter((q) => normalize(q?.question).includes(normalize(question.sentence))) : [];
}

function validCodexQuestion(asked, question) {
  if (!asked || asked.multiSelect || typeof asked.question !== 'string') return false;
  const texts = [asked.question, ...Array.from(asked.question.matchAll(/\r?\n[ \t]*\r?\n/g), (m) => asked.question.slice(0, m.index))].map(normalize);
  const forms = [question.disclosure, question.thisRun].filter(Boolean).map((text) => normalize(`${question.sentence} ${text}`));
  if (!forms.some((form) => texts.includes(form))) return false;
  const labels = Array.isArray(asked.options) ? asked.options.map((option) => normalize(option?.label)) : [];
  const yes = normalize(question.yes);
  return labels.length === 2 && labels.includes(normalize(question.no)) &&
    (labels.includes(yes) || labels.includes(`${yes} (recommended)`));
}

function answerFrom(event, question) {
  const matching = matchingQuestions(event.tool_input?.questions, question);
  if (matching.length !== 1 || !validCodexQuestion(matching[0], question)) return null;
  const asked = matching[0];
  const answers = event.tool_response?.answers;
  if (!answers || typeof answers !== 'object' || !Object.hasOwn(answers, asked.question)) return null;
  const answer = normalize(answers[asked.question]);
  const yes = normalize(question.yes);
  if (answer === normalize(question.no)) return false;
  if (answer === yes || (answer === `${yes} (recommended)` && asked.options.some((option) => normalize(option?.label) === answer))) return true;
  return null;
}

function saveAnswer(event, env = process.env) {
  if (event?.tool_name !== 'AskUserQuestion') return null;
  const question = readCodexQuestion(env);
  if (!question) return null;
  if (!matchingQuestions(event.tool_input?.questions, question).length) return null;
  const unchanged = (reason) => `${reason} No Codex answer was saved. You can type ${command} on or ${command} off.`;
  if (isSpawned(event)) return unchanged('An agent asked the question.');
  const answer = answerFrom(event, question);
  if (answer === null) return unchanged('The question box gave no matching Codex answer.');
  try {
    const saved = writeProfile((profile) => !answer || consentOf(profile) === 'unasked' ? { useCodex: answer } : null, env);
    const state = consentOf(saved.profile) === 'yes' ? 'allowed' : 'not allowed';
    if (saved.written === false) return unchanged(`Codex is already ${state} for this profile.`);
    return `Saved: Codex is now ${answer ? 'on' : 'off'} for this profile. Profile: ${saved.path}`;
  } catch (error) {
    return unchanged(`Could not save your answer in ${profileFile(env)}: ${error.message}`);
  }
}

module.exports = { readCodexQuestion, matchingQuestions, validCodexQuestion, answerFrom, saveAnswer };

if (require.main === module) {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => { input += chunk; });
  process.stdin.on('end', () => {
    let event;
    try { event = JSON.parse(input); } catch { return; }
    const context = saveAnswer(event);
    if (context) process.stdout.write(JSON.stringify({ hookSpecificOutput: {
      hookEventName: 'PostToolUse', additionalContext: context.replace(/\r?\n/g, ' '),
    } }) + '\n');
  });
}
