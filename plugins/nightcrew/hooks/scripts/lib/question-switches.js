'use strict';

/**
 * Question style and text mode belong to the Claude Code profile. Text mode requires both.
 * Auto routine questions can also be set by a repo boolean. Tests can opt into a fixture profile
 * with NIGHTCREW_QUESTION_PROFILE_READ=1. Old repo keys are read only for the migration note.
 */
const fs = require('fs');
const path = require('path');
const { testSeam } = require('./codex-entry');
const { readProfile } = require('./model-presets');

const SWITCH_KEYS = ['nightcrewQuestionStyle', 'questionsAsText'];

function questionProfile(env) {
  const canRead = !env.NODE_TEST_CONTEXT || testSeam('NIGHTCREW_QUESTION_PROFILE_READ', env) === '1';
  return canRead ? readProfile(env) : {};
}

function readQuestionSwitches(env = process.env) {
  const profile = questionProfile(env);
  const nightcrewQuestionStyle = profile.nightcrewQuestionStyle === true;
  return {
    nightcrewQuestionStyle,
    questionsAsText: nightcrewQuestionStyle && profile.questionsAsText === true,
  };
}

function repoFeatures(root) {
  try {
    const text = fs.readFileSync(path.join(root, '.claude', 'nightcrew-agents.json'), 'utf8');
    return JSON.parse(text.replace(/^\uFEFF/, ''))?.features;
  } catch {
    return undefined;
  }
}

function readAutoRoutineQuestions(root, env = process.env) {
  const repo = repoFeatures(root)?.autoRoutineQuestions;
  if (typeof repo === 'boolean') return { enabled: repo, source: 'repo' };
  return { enabled: questionProfile(env).autoRoutineQuestions === true, source: 'profile' };
}

function oldQuestionKeys(root) {
  const features = repoFeatures(root);
  return features ? SWITCH_KEYS.filter((key) => Object.hasOwn(features, key)) : [];
}

module.exports = { readQuestionSwitches, readAutoRoutineQuestions, oldQuestionKeys };
