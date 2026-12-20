/**
 * Nightcrew critique check (Stop, SYNCHRONOUS — can refuse once per turn).
 *
 * Every critique in an interview turn ends with one line, `Change: none` or `Change: {what it adds, removes or
 * replaces}` (research-before-asking.md § Interview). The check reads interview turns only — a turn holding a title of
 * type `Decide` or `Read` (or the older `your decision` / `read only`), or a progress line `Step {n} of {total}` — and
 * there counts every legacy titled topic whatever its type word, so a type a skill adds is counted without being named here.
 * It refuses a turn in which a Read topic (`read only` included) declares a change, or whose declared changes outnumber
 * the questions its question boxes asked. A topic ends at the next title or at the progress line. It counts questions;
 * it never reads what a question says, and it cannot see a change a critique leaves undeclared.
 *
 * TEXT TOPICS: with `questionsAsText` and `nightcrewQuestionStyle` both JSON `true` in the owner's profile, a text title also
 * marks an interview turn. Outside fences, titles and questions start at column zero after a blank line or at message start.
 * Each final text topic needs its own question and allows one change line. Earlier topics must recur there with
 * their number and change intact unless this check already passed them in a final message for the same owner prompt.
 * A passing check saves those topics in the session marker. Box counts still apply to the other topic types.
 * With text off, a final text title is refused back to the question box.
 *
 * THE TECHNICAL-DECISIONS SWITCH: `features.technicalDecisionsByAgent` in `.claude/nightcrew-agents.json` under the root,
 * read once per stop that reaches the check, on only when it is the JSON `true`. Off, a line opening `Technical change:` (the
 * `Change:` line's bullet and bold forms) is read as a `Change:` line, so a technical change on a Read topic is refused
 * and asks a question like any other change. On, that line is not read: a change only to how the work is built is the
 * persona's own Read topic, shown in the Read turn. A missing, unreadable or unparseable file reads off — the stricter
 * side, where the owner keeps the question; every other failure stays fail-open. The refusal text names the mode, and on, the
 * two cases still asked: the source says to ask, or the change needs the owner's permission.
 *
 * REACH: an architect or PO persona, including a foreground agent started with `--agent`, with the owner present. Every other session, an
 * owner-away one and bad JSON exit before the transcript is opened.
 *
 * REFUSES ONCE PER OWNER PROMPT: `{"decision":"block","reason":…}` on the first failing stop. With
 * `stop_hook_active`, or at a later stop of a prompt already refused (a marker per session under
 * `.claude/audit/critique-check/`), the turn is still evaluated but stdout stays empty — a second block, or any
 * additionalContext, would continue a turn the persona may be unable to fix. After a refusal, a later stop of the same
 * prompt reads only the text and the question boxes that came after it.
 *
 * THE TURN: from the user record holding the owner's own typed prompt to the end of the transcript, read from its
 * last TAIL_BYTES; a record written twice is read once. The payload's `last_assistant_message` is the turn's final
 * text, counted once when the transcript already holds it — only text after the last tool result, of the last
 * assistant message, is taken for that copy. A box is paired with the first result after it; it counts its questions
 * when answered or declined, none when the owner-ask gate refused it or it ended in another error.
 *
 * FAIL OPEN: an unreadable transcript, an opening outside the bytes read, a malformed line in the turn or a box with no
 * result skip turn-wide checks. With text off, the final title check can still use the readable tail or Stop payload.
 * Every refusal, every miss that only logs, and every fail-open pass whose final message is an
 * interview turn with a titled topic append one `rule: "critique-change"` line to `.claude/audit/violations.log`. Exit 0 on every path.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const { resolveRole } = require('./resolve-role');
const { readSessionPersona } = require('./read-session-persona');
const { readOwnerAway } = require('./read-owner-away');
const { readQuestionSwitches } = require('./question-switches');
const { isSafeId } = require('./safe-id');

const { TEXT_TITLE_RE, TEXT_QUESTION_RE } = require('./question-blocks');

const RULE = 'critique-change';
const REACH = new Set(['architect', 'po']);
const TAIL_BYTES = 4 * 1024 * 1024;

const TITLE_RE = /^\s*\*\*(\d+)\.\s+(.+)\s[—–]\s+([^—–*]+?)\.?\*\*\s*$/;
// The line that ends every interview turn after the first, bold or plain, alone on its line.
const PROGRESS_RE = /^\s*(?:\*\*)?Step\s+\d+\s+of\s+\d+\.?(?:\*\*)?\s*$/i;
// A title of one of these types, or a progress line, makes a turn an interview turn. The two older words are read as
// Decide and Read, so a core updated before the paid plugin still checks the old skill's turns.
const INTERVIEW_TYPES = new Set(['decide', 'read', 'your decision', 'read only']);
const READ_TYPES = new Set(['read', 'read only']);
const CHANGE_RE = /^\s*(?:[-*+•]\s+)?(?:\*\*)?change(?:\*\*)?\s*:(?:\*\*)?\s*(.*?)\s*$/i;
// Read only while the technical-decisions switch is off.
const TECHNICAL_CHANGE_RE = /^\s*(?:[-*+•]\s+)?(?:\*\*)?technical change(?:\*\*)?\s*:(?:\*\*)?\s*(.*?)\s*$/i;
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;
const INDENTED_CODE_RE = /^(?: {4}| {0,3}\t)/;
const QUOTE_RE = /^\s*(?:>\s*)+/;
const QUOTE_PREFIX_RE = /^(?: {0,3}>[ \t]?)+/;
const CONTAINER_PREFIX_RE = /^(?:[ \t]*(?:>[ \t]?|(?:[-*+]|\d{1,9}[.)])(?:[ \t]+|$)))+/;
// "No change" is a sentinel alone — `none`, `no change(s)`, `nothing`, `n/a` or a lone dash, in optional parentheses,
// with an optional full stop — or a sentinel, an em dash and a reason. Any other remainder is a change.
const NO_CHANGE_RE = /^\(?\s*(?:none|no changes?|nothing|n\/a|[-–—])\s*\)?\.?(?:\s+—\s+\S.*)?$/;
const TEXT_OFF_PROBLEM = 'the text form is off. Ask the question in the question box this turn';

// true for a declared change, false for no change, null for an empty value (no declaration).
function isChange(value) {
  const v = value.replace(/[`*_]/g, '').trim().toLowerCase();
  if (!v) return null;
  return !NO_CHANGE_RE.test(v);
}

// `{ topics, interview }`: every titled topic with its declared changes, and whether the text holds an interview title
// or a progress line. `technicalOff` reads a `Technical change:` line as a declared change too.
function parseTopics(text, technicalOff = true, textEnabled = false) {
  const changeRes = technicalOff ? [CHANGE_RE, TECHNICAL_CHANGE_RE] : [CHANGE_RE];
  const topics = [];
  let interview = false;
  let current = null;
  let fence = null;
  let quotedFence = false;
  let fenceIndent = 0;
  let afterBlank = true;
  let inParagraph = false;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const startsTextLine = textEnabled && afterBlank;
    afterBlank = !raw.trim();
    const indented = INDENTED_CODE_RE.test(raw);
    const container = textEnabled && !indented ? CONTAINER_PREFIX_RE.exec(raw)?.[0] || '' : '';
    let fenceLine = fence ? raw : raw.slice(container.length);
    if (fence && quotedFence) fenceLine = raw.replace(QUOTE_PREFIX_RE, '');
    if (fence && fenceIndent && fenceLine.startsWith(' '.repeat(fenceIndent))) fenceLine = fenceLine.slice(fenceIndent);
    const f = FENCE_RE.exec(fenceLine);
    if (fence) {
      // Only a bare fence of the opening's character, at least as long, closes it.
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !fenceLine.slice(f[0].length).trim()) fence = null;
      continue;
    }
    if (f) {
      inParagraph = false;
      fence = f[1];
      quotedFence = container.includes('>');
      fenceIndent = container.replace(/^.*>[ \t]?/, '').length;
      continue;
    }
    if (QUOTE_RE.test(raw) || container.includes('>')) {
      inParagraph = false;
      continue;
    }
    inParagraph = !afterBlank && (!indented || inParagraph);
    if (indented && !inParagraph) continue;
    const textTitle = startsTextLine && TEXT_TITLE_RE.exec(raw);
    if (textTitle) {
      current = { number: textTitle[1], title: textTitle[2], changeLines: [], hasQuestion: false };
      topics.push(current);
      interview = true;
      continue;
    }
    if (startsTextLine && current?.changeLines && TEXT_QUESTION_RE.test(raw)) {
      current.hasQuestion = true;
      continue;
    }
    const line = raw.replace(/`[^`]*`/g, '');
    if (indented && !CHANGE_RE.test(line)) continue;
    const title = TITLE_RE.exec(line);
    if (title) {
      current = { number: title[1], title: title[2].trim(), type: title[3].trim().toLowerCase(), changes: 0 };
      if (INTERVIEW_TYPES.has(current.type)) interview = true;
      topics.push(current);
      continue;
    }
    if (PROGRESS_RE.test(line)) { interview = true; current = null; continue; }
    if (!current) continue;
    const re = changeRes.find((r) => r.test(line));
    if (!re) continue;
    const m = re.exec(raw) || re.exec(line);
    if (current.changeLines) {
      const label = re === CHANGE_RE ? 'change' : 'technical change';
      current.changeLines.push(`${label}: ${flat(m[1]).toLowerCase()}`);
    } else if (isChange(m[1]) === true) current.changes++;
  }
  return { topics, interview };
}

// The titled topics of an interview turn, whatever their type word; none for any other turn. `scope` decides whether
// the turn is an interview turn, `texts` which topics are counted.
function checked(texts, scope = texts, technicalOff = true, textEnabled = false) {
  if (!scope.some((t) => parseTopics(t, technicalOff, textEnabled).interview)) return [];
  return texts.flatMap((t) => parseTopics(t, technicalOff, textEnabled).topics);
}

function hasTextTitle(text) {
  return text.includes('●') && parseTopics(text, false, true).topics.some((topic) => topic.changeLines);
}

function readFeatures(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, '.claude', 'nightcrew-agents.json'), 'utf8'))?.features;
  } catch { return undefined; }
}

function coversTopic(candidate, topic) {
  return candidate.number === topic.number && topic.changeLines.every((line) => candidate.changeLines.includes(line));
}

function checkTextTopics(earlier, final, shown, technicalOff) {
  const textTopics = (text) => parseTopics(text, technicalOff, true).topics.filter((topic) => topic.changeLines);
  const finalTopics = textTopics(final);
  const describe = (topic) => `text topic ${topic.number} "${topic.title}"`;
  const covered = shown.concat(finalTopics.filter((topic) => topic.hasQuestion && topic.changeLines.length <= 1));
  const problems = [];
  for (const topic of finalTopics) {
    if (!topic.hasQuestion) problems.push(`${describe(topic)} needs its own question line`);
    if (topic.changeLines.length > 1) problems.push(`${describe(topic)} may hold at most one Change: line`);
  }
  for (const topic of earlier.flatMap((message) => textTopics(message.text))) {
    if (!covered.some((candidate) => coversTopic(candidate, topic))) {
      problems.push(`${describe(topic)} and its declared change must appear in the final message`);
    }
  }
  return { problems, finalTopics };
}

const flat = (s) => String(s).replace(/\s+/g, ' ').trim();

// The shapes a platform- or agent-inserted user line takes, for lines that carry no `origin`.
const NOT_TYPED = [/^<task-notification>/, /^<agent-message/, /^<teammate-message/, /^Another Claude session sent a message:/, /^\[Request interrupted/];
const WRAPPER_OPEN = /^\s*<(system-reminder|command-name|command-message|command-args|local-command-stdout|local-command-stderr)>/;

// Text made only of wrapper blocks. Walked block by block: one backtracking pattern over the whole text runs for
// minutes on a dozen-odd blocks followed by typed text.
function wrapperOnly(text) {
  let rest = text;
  while (rest.trim()) {
    const open = WRAPPER_OPEN.exec(rest);
    if (!open) return false;
    const close = rest.indexOf(`</${open[1]}>`, open[0].length);
    if (close === -1) return false;
    rest = rest.slice(close + open[1].length + 3);
  }
  return true;
}

function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((b) => b && b.type === 'text').map((b) => String(b.text || '')).join('\n');
}

// A box counts its questions when the owner answered it or declined it; a box the owner-ask gate refused, or that
// ended in any other error, asked nothing.
const DECLINE = /doesn't want to proceed/;

function counts(resultBlock) {
  if (!resultBlock.is_error) return true;
  return DECLINE.test(textOf(resultBlock.content));
}

function opensTurn(r) {
  if (r.type !== 'user' || !r.message) return false;
  const c = r.message.content;
  if (Array.isArray(c) && c.some((b) => b && b.type === 'tool_result')) return false;
  if (r.origin) return r.origin.kind === 'human';
  if (r.isMeta || r.isCompactSummary) return false;
  const text = textOf(c).trim();
  if (NOT_TYPED.some((re) => re.test(text))) return false;
  if (Array.isArray(c) && c.some((b) => b && b.type === 'image')) return true;
  return Boolean(text) && !wrapperOnly(text);
}

function textMessages(records) {
  const groups = [];
  let current = null;
  for (const record of records) {
    const content = record.message?.content;
    if (!Array.isArray(content)) continue;
    if (record.type === 'user') {
      if (content.some((block) => block?.type === 'tool_result')) current = null;
      continue;
    }
    const id = record.message.id || record;
    if (current?.id !== id) current = null;
    for (const block of content) {
      if (block?.type === 'tool_use' || block?.type === 'server_tool_use') current = null;
      if (block?.type !== 'text') continue;
      if (!current) {
        current = { id, parts: [] };
        groups.push(current);
      }
      current.parts.push(String(block.text || ''));
    }
  }
  return groups.map((group) => ({
    text: group.parts.join('\n'), parts: group.parts, final: group === current,
  }));
}

function textEnding(messages, payload, refused) {
  const earlier = messages.slice(refused?.textCount || 0);
  if (refused?.textFinal && earlier[0]?.text.trimEnd() === refused.textFinal) earlier.shift();
  if (refused && refused.textCount === undefined) {
    const old = new Set(refused.texts.map(flat));
    while (earlier.length && old.has(flat(earlier[0].text))) earlier.shift();
  }
  const recorded = earlier.at(-1)?.final ? earlier.at(-1).text.trimEnd() : '';
  if (recorded && (!payload || recorded === payload || recorded.endsWith(`\n${payload}`))) {
    earlier.pop();
    return { earlier, final: recorded, unrecorded: '' };
  }
  if (recorded && payload.startsWith(`${recorded}\n`)) earlier.pop();
  return { earlier, final: payload, unrecorded: payload };
}

function tailLines(transcriptPath, byteLimit = TAIL_BYTES, { keepCompleteFirstLine = false } = {}) {
  let fd;
  try {
    fd = fs.openSync(transcriptPath, 'r');
    const size = fs.fstatSync(fd).size;
    const len = Math.min(size, byteLimit);
    const buf = Buffer.alloc(len);
    const start = size - len;
    fs.readSync(fd, buf, 0, len, start);
    const lines = buf.toString('utf8').split('\n');
    if (start > 0) {
      const before = Buffer.alloc(1);
      if (!keepCompleteFirstLine || fs.readSync(fd, before, 0, 1, start - 1) !== 1 || before[0] !== 10) {
        lines.shift();
      }
    }
    return lines;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch { /* ignore */ }
  }
}

function recordKey(record) {
  return typeof record.uuid === 'string' && record.uuid ? record.uuid : JSON.stringify(record);
}

// The turn's conversation records, or `{ failed }` with the readable suffix when the turn cannot be read whole.
// Request copies (`api-request-blob`) and other records are skipped.
function readTurn(transcriptPath) {
  if (!transcriptPath) return { failed: 'no transcript path' };
  const lines = tailLines(transcriptPath);
  if (!lines) return { failed: 'the transcript cannot be read' };
  const records = [];
  let opener = null;
  let malformed = false;
  for (let i = lines.length - 1; i >= 0 && !opener; i--) {
    if (!lines[i].trim()) continue;
    let r;
    try { r = JSON.parse(lines[i]); } catch { malformed = true; continue; }
    if (!r || (r.type !== 'user' && r.type !== 'assistant')) continue;
    if (opensTurn(r)) opener = r;
    else if (!malformed) records.push(r);
  }
  const prompt = opener ? String(opener.promptId || opener.uuid || opener.timestamp || textOf(opener.message.content).slice(0, 200)) : undefined;
  const openingMissing = 'the turn\'s opening is not inside the bytes read';
  // A record written twice is read once, the first copy kept: a repeated result would otherwise pair with a later
  // call that reuses its id.
  const seen = new Set();
  const unique = [];
  for (const r of records.reverse()) {
    const key = recordKey(r);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(r);
  }
  if (malformed) return { prompt, failed: opener ? 'a line in the turn is malformed' : openingMissing, records: unique };
  if (!opener) return { failed: openingMissing, records: unique };
  const texts = [];
  const calls = [];
  for (const r of unique) {
    const content = r.message && Array.isArray(r.message.content) ? r.message.content : [];
    if (r.type === 'user' && content.some((b) => b && b.type === 'tool_result')) {
      for (const t of texts) t.final = false;
    }
    for (const b of content) {
      if (!b) continue;
      if (r.type === 'assistant' && b.type === 'text') texts.push({ text: String(b.text || ''), id: r.message.id, final: true });
      if (r.type === 'assistant' && b.type === 'tool_use' && b.name === 'AskUserQuestion') {
        const qs = b.input && Array.isArray(b.input.questions) ? b.input.questions.length : 0;
        calls.push({ id: b.id, questions: qs, result: null });
      }
      if (r.type === 'user' && b.type === 'tool_result') {
        const call = calls.find((c) => c.id === b.tool_use_id && c.result === null);
        if (call) call.result = b;
      }
    }
  }
  if (calls.some((c) => !c.result)) return { prompt, failed: 'a question box has no result', records: unique };
  // The final message is the text after the last tool result, of the last assistant message.
  const finalId = texts.length ? texts[texts.length - 1].id : undefined;
  for (const t of texts) if (t.id !== finalId) t.final = false;
  let questions = 0;
  for (const c of calls) if (counts(c.result)) questions += c.questions;
  return { texts, questions, prompt, ownerPrompt: textOf(opener.message.content), records: unique };
}

function critiqueVerdict(data, root) {
  const role = resolveRole(readSessionPersona(data.session_id, root) || (!data.agent_id && data.agent_type));
  if (!REACH.has(role)) return;
  if (readOwnerAway(data.session_id, root)) return;
  const features = readFeatures(root);
  const technicalOff = features?.technicalDecisionsByAgent !== true;
  const { questionsAsText: textEnabled } = readQuestionSwitches();
  const turn = readTurn(data.transcript_path);
  const last = typeof data.last_assistant_message === 'string' ? data.last_assistant_message : '';
  const marker = turn.prompt !== undefined && isSafeId(data.session_id)
    ? path.join(root, '.claude', 'audit', 'critique-check', data.session_id) : '';
  const { refused, shown = [] } = marker ? readMarker(marker, turn.prompt) : {};
  const reportFailure = (reason, evidence) => {
    const outcome = data.stop_hook_active === true ? 'logged — retry stop'
      : refused ? 'logged — prompt already refused once' : 'refused';
    if (marker && outcome === 'refused') {
      writeMarker(marker, { prompt: turn.prompt, ...evidence, ...(shown.length ? { shown } : {}) });
    }
    logViolation(root, { agent: role, tool: 'Stop', rule: RULE, outcome, reason });
    if (outcome === 'refused') return { decision: 'block', reason };
  };
  if (turn.failed) {
    const final = !textEnabled && turn.records ? textEnding(textMessages(turn.records), last.trimEnd()).final : last;
    if (!textEnabled && hasTextTitle(final)) {
      return reportFailure(`Nightcrew critique check: ${TEXT_OFF_PROBLEM}.`, { texts: [final] });
    } else if (checked([last], [last], technicalOff, textEnabled).length) {
      logViolation(root, { agent: role, tool: 'Stop', rule: RULE, outcome: `passed — ${turn.failed}`, reason: 'the turn was not checked' });
    }
    return;
  }
  // The final message may sit in the transcript whole, in part, or not yet: its blocks there are dropped and the
  // payload's copy read once. A topic's block never runs past its own text block.
  const blocks = turn.texts.slice();
  if (last.trim()) {
    const tail = () => blocks[blocks.length - 1];
    while (blocks.length && tail().final && flat(tail().text) && flat(last).includes(flat(tail().text))) blocks.pop();
    blocks.push({ text: last });
  }
  const texts = blocks.map((b) => b.text);
  // After a refusal of this owner prompt, the refused text and the questions asked by then were judged already: a
  // later stop reads only the text and the questions that came after.
  const judged = refused ? refused.texts.map(flat).filter(Boolean) : [];
  const fresh = refused ? texts.filter((t) => !judged.some((j) => j.includes(flat(t)))) : texts;
  const asked = refused ? Math.max(0, turn.questions - refused.questions) : turn.questions;
  const topics = checked(fresh, texts, technicalOff, textEnabled).filter((topic) => !topic.changeLines);
  const messages = textEnabled || texts.some((text) => text.includes('●')) ? textMessages(turn.records) : [];
  const ending = textEnding(messages, last.trimEnd(), refused);
  const { problems, finalTopics } = textEnabled
    ? checkTextTopics(ending.earlier, ending.final, shown, technicalOff)
    : { problems: [], finalTopics: [] };
  if (!textEnabled && hasTextTitle(ending.final)) problems.push(TEXT_OFF_PROBLEM);
  for (const t of topics) {
    if (READ_TYPES.has(t.type) && t.changes > 0) problems.push(`topic ${t.number} "${t.title}" is a Read topic but declares a change`);
  }
  const changes = topics.reduce((sum, t) => sum + t.changes, 0);
  if (changes > asked) {
    const named = topics.filter((t) => t.changes > 0).map((t) => `${t.number} "${t.title}"`).join(', ');
    problems.push(`the turn declares ${changes} change(s) (topics ${named}) but its question boxes asked ${asked} question(s)`);
  }
  if (!problems.length) {
    const newlyShown = finalTopics.filter((topic) => !shown.some((candidate) => coversTopic(candidate, topic)));
    if (marker && newlyShown.length) {
      writeMarker(marker, {
        prompt: turn.prompt, ...refused,
        shown: shown.concat(newlyShown.map(({ number, changeLines }) => ({ number, changeLines }))),
      });
    }
    return;
  }
  const reason = `Nightcrew critique check: ${problems.join('; ')}. A critique that changes the source's fix is a Decide topic: `
    + (textEnabled ? 'follow the text form in the final message, with one question in a code span under each text topic. '
      : 're-title it `Decide` and ask each change in the question box this turn. ')
    + (technicalOff
      ? 'A `Technical change:` line is a declared change too while this repo has technical decisions off '
        + '(`features.technicalDecisionsByAgent`).'
      : 'A change only to how the work is built is yours here: end that critique with a `Technical change:` line in '
        + 'place of `Change:`, and the topic stays Read — unless the source tells you to ask or the change needs the '
        + 'owner\'s permission, which stay Decide.');
  return reportFailure(reason, {
    questions: turn.questions, texts,
    ...(textEnabled ? { textCount: messages.length, textFinal: ending.unrecorded } : {}),
  });
}

function readMarker(file, prompt) {
  try {
    const m = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (m?.prompt !== prompt) return {};
    return {
      refused: Array.isArray(m.texts) ? {
        questions: Number(m.questions) || 0, texts: m.texts.map(String), textCount: m.textCount, textFinal: m.textFinal,
      } : null,
      shown: Array.isArray(m.shown) ? m.shown.filter((topic) => typeof topic?.number === 'string' && Array.isArray(topic.changeLines)) : [],
    };
  } catch { return {}; }
}

function writeMarker(file, state) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(state));
  } catch { /* the marker is best-effort */ }
}

function logViolation(root, row) {
  try {
    const dir = path.join(root, '.claude', 'audit');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'violations.log'), JSON.stringify({ ts: new Date().toISOString(), ...row }) + '\n');
  } catch { /* observation must never wedge the stop */ }
}

module.exports = { critiqueVerdict, readTurn, tailLines, opensTurn, recordKey, textMessages, textEnding };
