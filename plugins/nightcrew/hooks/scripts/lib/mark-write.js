'use strict';

const { readHeredocs } = require('./heredocs');
const { exeName } = require('./shell-words');

const MARK = '.owner-away';
const SEARCHES = new Set(['grep', 'rg', 'findstr', 'select-string', 'sls']);
const GIT_SEARCHES = new Set(['grep', 'log', 'show', 'diff', 'status', 'commit']);
const GIT_VALUE_OPTIONS = new Set(['-C', '-c', '--config-env', '--git-dir', '--work-tree',
  '--namespace', '--super-prefix', '--attr-source']);
const REDIRECT = /&>>?|>>|>[|&]?|<<<|<<-?|<[>&]?/y;
const SEPARATOR = /[;\n]|\|[|&]?|&&?/y;
const BACKTICK = '\x60';

const mentionsMark = (text) => text.toLowerCase().includes(MARK);
const isMarkPath = (value) => value.split(/[/\\]/).at(-1).toLowerCase() === MARK;

function readWord(source, start, powershell) {
  let value = '';
  let quote = '';
  let quoted = false;
  let complex = false;
  let end = start;
  for (; end < source.length; end++) {
    const ch = source[end];
    const next = source[end + 1];
    if (!quote && /[\s|&;<>]/.test(ch)) break;
    if (ch === quote) { quote = ''; continue; }
    if (!quote && (ch === "'" || ch === '"')) { quote = ch; quoted = true; continue; }
    const escape = powershell ? ch === BACKTICK : ch === '\\' &&
      (quote ? /["\\$]/.test(next) || next === BACKTICK : /[\s"'\\|&;<>(){}$]/.test(next) || next === BACKTICK);
    if (quote !== "'" && escape && next !== undefined) { value += next; end++; quoted = true; continue; }
    if ((!quote && '(){}'.includes(ch)) || (quote !== "'" &&
      ((ch === '$' && next === '(') || (!powershell && ch === BACKTICK)))) complex = true;
    value += ch;
  }
  return { value, end, quoted, complex: complex || Boolean(quote) };
}

function* statements(source, powershell) {
  let start = 0;
  let line = 0;
  let words = [];
  let redirects = [];
  let piped = false;
  for (let at = 0; at < source.length;) {
    REDIRECT.lastIndex = at;
    const op = REDIRECT.exec(source)?.[0];
    if (op) {
      const last = words.at(-1);
      const fd = last?.end === at && !last.quoted && /^(?:\d+|\*)$/.test(last.value) ? words.pop().value : '';
      redirects.push({ op, fd, line });
      at += op.length;
      continue;
    }
    SEPARATOR.lastIndex = at;
    const separator = SEPARATOR.exec(source)?.[0];
    if (separator) {
      const pipe = separator === '|' || separator === '|&';
      yield { text: source.slice(start, at), words, redirects, piped: piped || pipe };
      at += separator.length;
      start = at;
      piped = pipe;
      words = [];
      redirects = [];
      if (separator === '\n') line++;
    } else if (/\s/.test(source[at])) at++;
    else if (source[at] === '#') {
      while (at < source.length && source[at] !== '\n') at++;
    } else {
      const word = readWord(source, at, powershell);
      const redirect = redirects.at(-1);
      if (redirect && !redirect.target) redirect.target = word;
      else words.push(word);
      for (; at < word.end; at++) if (source[at] === '\n') line++;
    }
  }
  yield { text: source.slice(start), words, redirects, piped };
}

function isSearch(words) {
  if (words.some(({ complex }) => complex)) return false;
  const command = exeName(words[0]?.value);
  if (command !== 'git') return SEARCHES.has(command);
  let i = 1;
  while (words[i]?.value.startsWith('-')) i += GIT_VALUE_OPTIONS.has(words[i].value) ? 2 : 1;
  return GIT_SEARCHES.has(words[i]?.value);
}

const isHeredoc = ({ op }) => op === '<<' || op === '<<-';
const rejectsSearchRedirect = ({ op, target }) => target &&
  ((op.includes('>') && isMarkPath(target.value)) || (target.complex && mentionsMark(target.value)));

function writesHeredocAsData({ words, redirects, piped }, powershell) {
  if (powershell || piped || words.length !== 1 || exeName(words[0].value) !== 'cat' || redirects.length !== 2) {
    return false;
  }
  const input = redirects.find(isHeredoc);
  const output = redirects.find(({ op }) => op === '>' || op === '>>' || op === '>|');
  return input?.target && (!input.fd || input.fd === '0') && (!output?.fd || output.fd === '1') &&
    output?.target?.value && !output.target.complex && !/[$*?[\]\x60]/.test(output.target.value);
}

function blocksAwayMark(command, { powershell = false } = {}) {
  if (typeof command !== 'string' || !mentionsMark(command)) return false;
  const { lines, bodies, hereStrings } = readHeredocs(command, { joinContinuations: false });
  if (hereStrings.some(({ body }) => mentionsMark(body))) return true;

  const byLine = new Map();
  for (const { at, body } of bodies) {
    if (!byLine.has(at)) byLine.set(at, { bodies: [], dataInputs: [] });
    byLine.get(at).bodies.push(body);
  }
  for (const statement of statements(lines.join('\n'), powershell)) {
    if (mentionsMark(statement.text) && (statement.text.includes('\n') ||
        !isSearch(statement.words) || statement.redirects.some(rejectsSearchRedirect))) return true;
    for (const input of statement.redirects.filter(isHeredoc)) {
      byLine.get(input.line)?.dataInputs.push(writesHeredocAsData(statement, powershell) ? input.target : null);
    }
  }
  for (const { bodies, dataInputs } of byLine.values()) {
    if (bodies.some((body, i) => mentionsMark(body) &&
        (bodies.length !== dataInputs.length || !dataInputs[i] ||
         (!dataInputs[i].quoted && /\$\(|\x60/.test(body))))) return true;
  }
  return false;
}

module.exports = { blocksAwayMark };
