'use strict';
/**
 * A command line read as the commands it runs, for the hooks that judge a command by what it executes,
 * never by what it names: guard.js (a reviewer's in-place edits) and test-entry-gate.js (the mutation runner).
 *
 * `statements` splits a line at `; & | ( ) { }` and newlines outside quotes, into lists of words with their
 * quotes taken off. A `#` that opens a word outside quotes comments out the rest of its line. A backslash
 * outside quotes stays literal, so a Windows path stays whole; inside double quotes it escapes only `"` and `\`.
 *
 * `commandsOf` returns every command a line runs, each from its executable on, past its assignments and
 * launchers (`sudo`, `env`, `timeout 5`, `xargs -n 1`, …). It reads the same way, up to four levels deep, a
 * `$(…)` or backtick body (inside double quotes too), a `bash -c` / `sh -c` string, `cmd /c`, `pwsh -c` /
 * `-Command`, `eval` and each `find -exec` clause.
 * With `shellSyntax` it also skips redirections, including operands with backslash-escaped whitespace,
 * control words and PowerShell output assignments.
 *
 * `exeName` is a word's file name, lower-cased, `.exe` dropped.
 *
 * Not read: a `$(…)` body ends at the first `)` that closes it, quotes inside it not counted, so a quoted `)`
 * ends it early; `env -S` text is a value, never a command.
 */

// Words that run the command after them, each with the options that take a value.
const LAUNCHERS = new Map([
  ['sudo', ['-u', '-g', '-h', '-p']], ['doas', ['-u']], ['env', ['-u', '-C', '-S']], ['command', []], ['builtin', []],
  ['nice', ['-n']], ['ionice', ['-c', '-n']], ['nohup', []], ['time', []], ['exec', ['-a']], ['stdbuf', []],
  ['xargs', ['-I', '-n', '-L', '-P', '-s', '-d', '-a', '-E']], ['timeout', ['-s', '-k', '--signal', '--kill-after']],
  ['do', []], ['then', []], ['else', []], ['elif', []], ['!', []],
]);
const MAX_DEPTH = 4;
const CONTROL_WORDS = new Set(['if', 'until', 'while']);
const POWERSHELL_TYPE = /^\[[\w.`,+[\]]+\]/;
const POWERSHELL_ASSIGNMENT = /^(?:[+*/%-]|\?\?)?=(.*)$/;

const exeName = (w) => String(w).replace(/^.*[/\\]/, '').replace(/\.exe$/i, '').toLowerCase();

function substitutions(s) {
  const out = [];
  let quote = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote === "'") { if (ch === "'") quote = ''; continue; }
    if (ch === "'" && !quote) { quote = ch; continue; }
    if (ch === '"') { quote = quote ? '' : '"'; continue; }
    if (ch === '`') {
      const end = s.indexOf('`', i + 1);
      out.push(s.slice(i + 1, end < 0 ? s.length : end));
      if (end < 0) break;
      i = end;
    } else if (ch === '$' && s[i + 1] === '(') {
      let depth = 1;
      let j = i + 2;
      for (; j < s.length && depth; j++) depth += s[j] === '(' ? 1 : s[j] === ')' ? -1 : 0;
      out.push(s.slice(i + 2, depth ? j : j - 1));
      i = j - 1;
    }
  }
  return out;
}

function statements(command, { shellSyntax = false } = {}) {
  const s = String(command).replace(/\\\r?\n/g, ' ');
  const redirect = /&>>?|>(?:>|&|\|)?|<<<|<<-?|<[&>]?/y;
  const out = [];
  let words = [];
  let word = null;
  let quote = '';
  let redirectTarget = false;
  const endWord = () => {
    if (word === null) return;
    if (!redirectTarget) words.push(word);
    word = null;
    redirectTarget = false;
  };
  const endCommand = () => { endWord(); if (words.length) out.push(words); words = []; redirectTarget = false; };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote === "'") { if (ch === "'") quote = ''; else word += ch; continue; }
    if (quote === '"') {
      if (ch === '"') quote = '';
      else if (ch === '\\' && (s[i + 1] === '"' || s[i + 1] === '\\')) word += s[++i];
      else word += ch;
      continue;
    }
    if (redirectTarget && ch === '\\' && /[\\ \t]/.test(s[i + 1] ?? '')) {
      word = (word ?? '') + ch + s[++i];
      continue;
    }
    if (ch === '#' && word === null) {
      while (i + 1 < s.length && s[i + 1] !== '\n' && s[i + 1] !== '\r') i++;
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; word = word ?? ''; continue; }
    if (shellSyntax && '<>&'.includes(ch)) {
      redirect.lastIndex = i;
      if (redirect.test(s)) {
        if (ch !== '&' && word !== null && /^(?:\d+|\*)$/.test(word) && s.slice(i - word.length, i) === word) word = null;
        endWord();
        redirectTarget = true;
        i = redirect.lastIndex - 1;
        continue;
      }
    }
    if (';&|\n\r(){}'.includes(ch)) { endCommand(); continue; }
    if (/\s/.test(ch)) { endWord(); continue; }
    word = (word ?? '') + ch;
  }
  endCommand();
  return out;
}

function powershellValueIndex(words, i) {
  let target = words[i];
  while (POWERSHELL_TYPE.test(target)) target = target.replace(POWERSHELL_TYPE, '') || words[++i] || '';
  const variable = /^\$[\w:.]+/.exec(target);
  if (!variable) return null;
  const operator = target.slice(variable[0].length) || words[++i] || '';
  const assignment = POWERSHELL_ASSIGNMENT.exec(operator);
  if (!assignment) return null;
  if (!assignment[1]) return i + 1;
  words[i] = assignment[1];
  return i;
}

// The index of the executable: past assignments, launchers and their options.
function launched(words, shellSyntax) {
  let i = 0;
  for (;;) {
    const w = words[i];
    if (w === undefined) return i;
    if (shellSyntax) {
      const valueIndex = powershellValueIndex(words, i);
      if (valueIndex !== null) { i = valueIndex; continue; }
      if (CONTROL_WORDS.has(w)) { i++; continue; }
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w)) { i++; continue; }
    const name = exeName(w);
    const valued = LAUNCHERS.get(name);
    if (!valued) return i;
    for (i++; i < words.length && /^[-+]./.test(words[i]); i++) if (valued.includes(words[i])) i++;
    if (name === 'timeout' && /^\d/.test(words[i] || '')) i++;
  }
}

function expand(words, depth, options) {
  const cmd = words.slice(launched(words, options.shellSyntax));
  if (!cmd.length) return [];
  const out = [cmd];
  if (depth >= MAX_DEPTH) return out;
  const exe = exeName(cmd[0]);
  const rest = cmd.slice(1);
  const nested = (text) => out.push(...commandsOf(text, options, depth + 1));
  if (/^(ba|z|da|k)?sh$/.test(exe)) {
    const at = rest.findIndex((x) => /^-[a-z]*c[a-z]*$/.test(x));
    if (at >= 0 && rest[at + 1] !== undefined) nested(rest[at + 1]);
  } else if (exe === 'cmd') {
    if (rest.some((x) => /^\/[ck]$/i.test(x))) nested(rest.filter((x) => !/^\/[a-z]$/i.test(x)).join(' '));
  } else if (exe === 'pwsh' || exe === 'powershell') {
    const at = rest.findIndex((x) => /^-c(o(m(m(a(n(d)?)?)?)?)?)?$/i.test(x));
    if (at >= 0) nested(rest.slice(at + 1).join(' '));
  } else if (exe === 'eval') {
    nested(rest.join(' '));
  } else if (exe === 'find') {
    rest.forEach((x, at) => { if (/^-(exec|execdir|ok|okdir)$/.test(x)) out.push(...expand(rest.slice(at + 1), depth + 1, options)); });
  }
  return out;
}

function commandsOf(text, options = {}, depth = 0) {
  const s = String(text);
  const out = statements(s, options).flatMap((words) => expand(words, depth, options));
  if (depth < MAX_DEPTH) for (const body of substitutions(s)) out.push(...commandsOf(body, options, depth + 1));
  return out;
}

module.exports = { exeName, statements, commandsOf };
