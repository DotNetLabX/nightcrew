'use strict';

const fs = require('fs');
const path = require('path');
const { readOwnerAway } = require('./read-owner-away');

const FORMAT = 'use summary-format to match the Status heading and first Purpose bullet under Key Outcomes to the newest purpose-check.md block';
const RECORD = 'complete the newest item-12 block in purpose-check.md with its date, measurement, usability, evidence and, for a miss, a new question ID';
const DEFERRED = 'built, not usable yet: needs ';
const MISSED = /^purpose missed, closed on the owner's word \(\d{4}-\d{2}-\d{2}\)$/;

function readDeliveryFile(delivery, file) {
  const target = path.join(delivery, file);
  return fs.lstatSync(target, { throwIfNoEntry: false }) ? fs.readFileSync(target, 'utf8') : null;
}

function readEvidence(read, file) {
  try { return (read(file) ?? '').replace(/\r\n/g, '\n'); }
  catch { return ''; }
}

function hasDetail(text) {
  return text.trim() !== '' && !/^\{[^{}]*\}$/.test(text.trim());
}

function currentMeasurement(text) {
  const blocks = text.split(/^##[ \t]+/m).slice(1);
  const newest = blocks.pop();
  if (!newest || !/^\d{4}-\d{2}-\d{2}[ \t]*\n/.test(newest)) return null;

  const fields = new Map();
  for (const [, name, value] of newest.matchAll(/^(measurement|usability|question|evidence):[ \t]*(.*)$/gm)) {
    if (fields.has(name)) return null;
    fields.set(name, value.trim());
  }
  const measurement = fields.get('measurement');
  const usability = fields.get('usability') ?? '';
  const question = fields.get('question');
  if (!['met', 'missed', 'not measurable before the merge'].includes(measurement)) return null;
  const missing = usability.startsWith('missing ') && hasDetail(usability.slice('missing '.length));
  if ((!missing && usability !== 'nothing missing') || !hasDetail(fields.get('evidence') ?? '')) return null;

  if (measurement === 'missed') {
    if (!/^Q\d+$/.test(question ?? '')) return null;
    const alreadyUsed = new RegExp(`^question:[ \\t]*${question}[ \\t]*$`, 'm');
    if (blocks.some((block) => alreadyUsed.test(block))) return null;
  } else if (question !== undefined) {
    return null;
  }

  return { result: measurement === 'met' && missing ? 'met, not usable yet' : measurement, question };
}

function ownerAcceptedMiss(text, id) {
  const sections = text.replace(/<!--[\s\S]*?-->/g, '').split(/^##[ \t]+/m).slice(1);
  const entries = sections.filter((section) => section.match(/^Q\d+\b/)?.[0] === id);
  if (entries.length !== 1) return false;

  const [heading, ...lines] = entries[0].split('\n');
  const body = lines.join('\n');
  const [fields, ...subsections] = body.split(/^###[ \t]+/m);
  const answers = subsections.filter((section) => /^Answer[ \t]*\n/.test(section));
  if (answers.length !== 1) return false;
  const [, ...answer] = answers[0].split('\n');
  const choices = answer.filter((line) => /^[ \t]*\*\*Choice:\*\*/i.test(line));
  if (choices.length !== 1 || choices[0].trim() !== '**Choice:** Close as missed') return false;

  const reply = answer.map((line) => line.trim().replace(/^(?:>[ \t]*)+/, ''))
    .filter((line) => !/^(?:-[ \t]*){3,}$|^(?:\*[ \t]*){3,}$|^(?:_[ \t]*){3,}$/.test(line))
    .map((line) => line.replace(/^(?:(?:[-*+]|\d+[.)])[ \t]+)+/, ''))
    .filter((line) => !/^\*\*[^:*]+:\*\*/.test(line))
    .map((line) => line.replace(/[*_`]/g, '').trim())
    .filter((line) => !/^(?:By|Choice|Date|From|To|Status|Source):/i.test(line))
    .filter((line) => !/^\[Recipient fills this in, sets Status → Answered\]$/i.test(line));
  const replyText = reply.join('\n');
  return /\bpurpose missed\b/i.test(heading)
    && /^\*\*To:\*\*[ \t]+user[ \t]*$/m.test(fields)
    && /^\*\*Status:\*\*[ \t]+(?:Answered|Resolved)[ \t]*$/m.test(fields)
    && reply.some(hasDetail)
    && !/^(?:presumed\b|answered\s+from\s+[\s\S]*?\bnot\s+owner-confirmed\b)/im.test(replyText)
    && !/\b(?:keep\s+fixing|stop\s+here|option\s+[13ac]|\d+[ac])\b/i.test(replyText)
    && !/^[13ac][.!)]?$/im.test(replyText);
}

function hasPurpose(plan) {
  const [header] = (plan ?? '').split(/^#{2,6}[ \t]/m, 1);
  return /^\*\*Purpose:\*\*[ \t]*\S/m.test(header);
}

function purposeDenial({ delivery, summary, root, session, read = (file) => readDeliveryFile(delivery, file) }) {
  let plan;
  try { plan = read('plan.md'); }
  catch {
    return 'cannot read plan.md. Restore read access to plan.md before closing';
  }
  if (!hasPurpose(plan)) return null;

  const current = currentMeasurement(readEvidence(read, 'purpose-check.md'));
  if (!current) return RECORD;

  const text = String(summary ?? '').replace(/\r\n/g, '\n');
  const headings = [...text.matchAll(/^## Status:[ \t]*(.*)$/gm)];
  const statusHeading = headings.length === 1 ? headings[0][1].trim() : '';
  const status = statusHeading.startsWith('COMPLETE — ') ? statusHeading.slice('COMPLETE — '.length) : '';
  const outcome = text.match(/^## Key Outcomes[ \t]*\n(?:[ \t]*\n)*- (?:\*\*Purpose:\*\*|Purpose:)[ \t]+([^\n]+)$/m)?.[1].trim() || '';
  const [result, ...details] = outcome.split(' — ');
  const evidence = details.join(' — ');
  if (result !== current.result || !hasDetail(evidence)) return FORMAT;

  if (status === 'usable' && result === 'met') return null;
  if (status.startsWith(DEFERRED)
      && (result === 'met, not usable yet' || result === 'not measurable before the merge')) {
    const needs = status.slice(DEFERRED.length).match(/^(.+), (.+)$/);
    if (needs && hasDetail(needs[1]) && hasDetail(needs[2])
        && evidence.startsWith('needs ') && hasDetail(evidence.slice('needs '.length))) return null;
  }

  if (MISSED.test(status) && result === 'missed') {
    if (readOwnerAway(session, root) && !ownerAcceptedMiss(readEvidence(read, 'questions.md'), current.question)) {
      return `the owner is away and the current purpose miss holds the close. Record their verbatim reply and one “Close as missed” choice in questions.md ${current.question}, with Status Answered or Resolved`;
    }
    return null;
  }
  return FORMAT;
}

module.exports = { hasPurpose, purposeDenial, readDeliveryFile };
