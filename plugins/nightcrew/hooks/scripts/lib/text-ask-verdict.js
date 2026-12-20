/**
 * On an attended main session's Stop with text questions enabled, check the final message's closing ask.
 * Send it back once if that ask points to lettered options without a text-form question in their topic.
 * A retry, an incomplete final message or any read or parse error lets the stop through.
 */
'use strict';

const { agentAlone } = require('./acting-alone');
const { opensTurn, recordKey, tailLines, textEnding, textMessages } = require('./critique-verdict');
const { TEXT_TITLE_RE, TEXT_QUESTION_RE } = require('./question-blocks');
const { readQuestionSwitches } = require('./question-switches');

const TAIL_BYTES = 256 * 1024;
const STOP_RE = /^ {0,3}(?:\*\*)?Stopped\s+[—–-]\s+needs you\b(?:\*\*)?\s*[:.]?\s*(?:\*\*)?/i;
const BOLD_TITLE_RE = /^ {0,3}\*\*(\d+)\.\s+.+\s[—–]\s+([^*]+?)\.\*\*\s*$/;
const OPTION_RE = /^(?:\*\*)?\(?(\d*)([A-F])\)?(?:\*\*)?[ \t]*[.):–—-](?:\*\*)?[ \t]+\S/;
const OPTION_FIELD_RE = /^ {0,3}(?:Example|Gains|Costs|Confidence):/i;
const LIST_MARKER_RE = /^([-*+•]|\d{1,9}[.)])([ \t]+|$)/;
const FENCE_RE = /^(`{3,}|~{3,})(.*)$/;
const TOPIC_ITEM = String.raw`\d+(?:\s*[-–]\s*\d+|\s+to\s+\d+)?`;
const TOPIC_ITEM_RE = new RegExp(TOPIC_ITEM, 'gi');
const TOPICS_RE = new RegExp(String.raw`\btopics?\s+(${TOPIC_ITEM}(?:(?:\s*,\s*(?:(?:and|or)\s+)?|\s+(?:and|or|&)\s+)${TOPIC_ITEM})*)\b`, 'gi');

function normalizeLineEndings(text) {
  return text.replaceAll('\r\n', '\n');
}

function finalMessage(event) {
  const lines = tailLines(event.transcript_path, TAIL_BYTES, { keepCompleteFirstLine: true });
  if (!lines) return;

  const records = [];
  let opener;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].trim()) continue;
    let record;
    try { record = JSON.parse(lines[i]); } catch { /* A later boundary may still establish a complete message. */ }
    if (!record || typeof record !== 'object' || Array.isArray(record)) records.push(null);
    else if (record.type === 'user' || record.type === 'assistant') records.push(record);
    if (record && opensTurn(record)) {
      opener = record;
      break;
    }
  }

  const seen = new Set();
  const pendingToolCallIds = new Set();
  const afterBoundary = [];
  let boundary = false;
  for (const record of records.reverse()) {
    if (!record) {
      boundary = false;
      pendingToolCallIds.clear();
      continue;
    }
    const id = recordKey(record);
    if (seen.has(id)) continue;
    seen.add(id);
    const blocks = Array.isArray(record.message?.content) ? record.message.content : [];
    if (record.type === 'assistant') {
      if (!opener) {
        for (const block of blocks) {
          if (block?.type === 'tool_use' && block.id) pendingToolCallIds.add(block.id);
        }
      }
      if (boundary) afterBoundary.push(record);
      continue;
    }
    const results = blocks.filter((block) => block?.type === 'tool_result');
    if (record === opener || results.length) {
      // Without the turn opener, an unpaired result could be a replay of a result outside the tail.
      boundary = Boolean(opener);
      for (const block of results) {
        if (pendingToolCallIds.delete(block.tool_use_id)) boundary = true;
      }
      afterBoundary.length = 0;
    }
  }
  if (!boundary) return;

  const payload = typeof event.last_assistant_message === 'string'
    ? normalizeLineEndings(event.last_assistant_message).trimEnd() : '';
  if (!afterBoundary.length) return payload;
  const recorded = textMessages(afterBoundary).at(-1);
  if (!recorded?.final) return;
  const ending = textEnding([{ ...recorded, text: normalizeLineEndings(recorded.text) }], payload);
  if (ending.earlier.length === 0) return ending.final;

  const lastBlock = { text: normalizeLineEndings(recorded.parts.at(-1)), final: true };
  const blockEnding = textEnding([lastBlock], payload);
  if (blockEnding.earlier.length === 0) return [...recorded.parts.slice(0, -1), blockEnding.final].join('\n');
}

function pointedTo(run, closing) {
  const keys = [...closing.matchAll(/\b(\d*)([A-F])\b/g)];
  const topics = [...closing.matchAll(TOPICS_RE)].flatMap(([, list]) => list.match(TOPIC_ITEM_RE));
  const topicNumber = Number(run.number);
  const namedTopic = topics.some((item) => {
    const [first, last] = item.match(/\d+/g);
    return last === undefined ? run.number === first
      : Number.isSafeInteger(topicNumber) && topicNumber >= Number(first) && topicNumber <= Number(last);
  });
  if (keys.length) {
    return keys.some(([, number, letter]) => run.letters.includes(letter)
      && (number ? run.number === number : !topics.length || namedTopic));
  }
  if (topics.length) return namedTopic || !run.number;
  return /\bletters?\b/i.test(closing);
}

function columnAfter(column, whitespace) {
  for (const char of whitespace) column += char === '\t' ? 4 - column % 4 : 1;
  return column;
}

function listContent(body, indent, columns) {
  while (columns.at(-1) > indent) columns.pop();
  let parent = columns.at(-1) || 0;
  let listed = false;
  let code = indent - parent >= 4;
  for (let marker; !code && (marker = LIST_MARKER_RE.exec(body));) {
    parent = columns.at(-1) || 0;
    const markerEnd = indent + marker[1].length;
    indent = columnAfter(markerEnd, marker[2] || ' ');
    code = indent - markerEnd > 4;
    columns.push(code ? markerEnd + 1 : indent);
    body = body.slice(marker[0].length);
    listed = true;
  }
  return { body, parent, contentColumn: columns.at(-1) || 0, listed, code };
}

function hasUnformattedAsk(text) {
  const runs = [];
  const columns = [];
  let closing;
  let closingContinues = false;
  let topic;
  let ideas = false;
  let hasQuestion = false;
  let run;
  let fence;
  let previousBlank = true;
  let optionParagraph = false;

  for (const line of text.split(/\r?\n/)) {
    const paragraphStart = previousBlank;
    previousBlank = !line.trim();
    if (previousBlank) {
      optionParagraph = false;
      continue;
    }

    const readClosingContinuation = closingContinues;
    closingContinues = false;
    const leading = /^[ \t]*/.exec(line)[0];
    const indent = columnAfter(0, leading);
    const content = line.slice(leading.length);
    if (fence && indent >= fence.column) {
      const marker = FENCE_RE.exec(content);
      if (marker && indent <= fence.column + 3 && marker[1].startsWith(fence.marker) && !marker[2].trim()) {
        fence = undefined;
      }
      continue;
    }
    fence = undefined;
    const { body, parent, contentColumn, listed, code } = listContent(content, indent, columns);
    const belongsToOption = run && indent >= run.continuationColumn;
    if (code) {
      if (listed && !belongsToOption) run = undefined;
      continue;
    }
    if (body.startsWith('>')) {
      if (!belongsToOption) run = undefined;
      continue;
    }
    const marker = FENCE_RE.exec(body);
    if (marker && (marker[1][0] === '~' || !marker[2].includes('`'))) {
      fence = { marker: marker[1], column: contentColumn };
      if (!belongsToOption) run = undefined;
      continue;
    }

    const title = TEXT_TITLE_RE.exec(line);
    const boldTitle = BOLD_TITLE_RE.exec(line);
    if (title || boldTitle) {
      topic = (title || boldTitle)[1];
      ideas = boldTitle?.[2].trim().toLowerCase() === 'ideas';
      hasQuestion = false;
      run = undefined;
      continue;
    }
    if (paragraphStart && TEXT_QUESTION_RE.test(line)) {
      hasQuestion = true;
      run = undefined;
      continue;
    }
    const stop = STOP_RE.exec(line);
    if (stop) {
      closing = line.slice(stop[0].length).trim();
      closingContinues = !closing;
      run = undefined;
      continue;
    }
    const option = OPTION_RE.exec(body);
    if (option) {
      const number = option[1] || topic;
      if (!run || run.number !== number || run.parent !== parent) {
        run = { number, parent, letters: [] };
        if (number !== topic || (!ideas && !hasQuestion)) runs.push(run);
      }
      run.letters.push(option[2]);
      run.continuationColumn = listed ? contentColumn : indent + 1;
      optionParagraph = true;
    } else if (!belongsToOption && (listed || (!optionParagraph && !OPTION_FIELD_RE.test(body)))) {
      run = undefined;
    }
    if (readClosingContinuation && !listed && !option && indent <= 3) closing = body;
  }

  return Boolean(closing && runs.some((run) => run.letters.length >= 2 && pointedTo(run, closing)));
}

function textAskVerdict(event, root) {
  try {
    if (event.stop_hook_active === true || agentAlone(event, root) || !readQuestionSwitches().questionsAsText) return;
    const text = finalMessage(event);
    if (text && hasUnformattedAsk(text)) {
      return {
        decision: 'block',
        reason: 'The closing ask points to lettered options without a text-form question. Read research-before-asking.md § Text form and resend the ask in that form.',
      };
    }
  } catch { /* Let the stop through when the message cannot be checked. */ }
}

module.exports = { textAskVerdict };
