'use strict';

const fs = require('fs');
const { profileFile } = require('./model-presets');
const { testSeam } = require('./codex-entry');

function consentOf(profile) {
  if (!profile || !Object.hasOwn(profile, 'useCodex')) return 'unasked';
  if (profile.useCodex === true) return 'yes';
  if (profile.useCodex === false) return 'no';
  return 'unasked';
}

function readCodexConsent(env = process.env) {
  if (env.NODE_TEST_CONTEXT) {
    const answer = testSeam('NIGHTCREW_CODEX_CONSENT', env);
    if (['no', 'unasked', 'unreadable'].includes(answer)) return answer;
    if (testSeam('NIGHTCREW_CODEX_CONSENT_PROFILE_READ', env) !== '1') return 'unasked';
  }
  try {
    const profile = JSON.parse(fs.readFileSync(profileFile(env), 'utf8').replace(/^\uFEFF/, ''));
    return profile && typeof profile === 'object' && !Array.isArray(profile) ? consentOf(profile) : 'unreadable';
  } catch (error) {
    return error.code === 'ENOENT' ? 'unasked' : 'unreadable';
  }
}

function consentRefusal(env = process.env) {
  const notAllowed = readCodexConsent(env);
  if (notAllowed === 'yes') return null;
  const reason = {
    no: 'You turned Codex off for this profile.',
    unasked: 'You have not yet allowed Nightcrew to use Codex.',
    unreadable: `Your Codex answer could not be read from ${profileFile(env)}.`,
  }[notAllowed];
  return { notAllowed, reason };
}

module.exports = { consentOf, readCodexConsent, consentRefusal };
