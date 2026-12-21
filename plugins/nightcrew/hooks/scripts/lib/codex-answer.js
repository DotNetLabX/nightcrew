'use strict';
/** Decides whether a shell command names, and would make, a change to the saved Codex answer, for prohibition-gate.js. */

const CODEX_SWITCH_RE = /(?:^|[^\w-])codex-switch(?:\.js)?\b/i;
const CODEX_ANSWER_RE = /(?<![\p{L}\p{N}_./\\-])(?:on|off)(?![\p{L}\p{N}_/\\]|[.-]+[\p{L}\p{N}_])/iu;
const CODEX_PROFILE_RE = /\buseCodex\b/i;
const CODEX_TARGET_RE = /\bprofile\.json\b|\bwriteProfile\b/i;

const BACKSLASH = '\\';
const isWordChar = (ch) => ch !== undefined && /\w/.test(ch);
const isEscapeLetter = (ch) => ch === 'n' || ch === 'r' || ch === 't';

/** Copy `text`, letting `swap(text, i)` replace the run starting at each backslash with `{ text, length }`. */
function rewriteBackslashes(text, swap) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const found = text[i] === BACKSLASH ? swap(text, i) : null;
    if (found) {
      out += found.text;
      i += found.length - 1;
    } else {
      out += text[i];
    }
  }
  return out;
}

const escapedLetter = (text, i) => (isEscapeLetter(text[i + 1]) ? { text: ' ', length: 2 } : null);

function escapedLetterEndingWord(text, i) {
  const after = text[i + 2];
  const endsWord = i + 2 === text.length || after === BACKSLASH || /[\s"';&|<>]/.test(after);
  return isEscapeLetter(text[i + 1]) && endsWord ? { text: ' ', length: 2 } : null;
}

function lineContinuation(text, i) {
  if (text[i + 1] === '\n') return { text: '', length: 2 };
  return text[i + 1] === '\r' && text[i + 2] === '\n' ? { text: '', length: 3 } : null;
}

function escapedAnswer(text, i) {
  if (i > 0 && !/[\s;&|()=]/.test(text[i - 1])) return null;
  const on = text.slice(i + 1, i + 3).toLowerCase() === 'on' && !isWordChar(text[i + 3]);
  const off = text.slice(i + 1, i + 4).toLowerCase() === 'off' && !isWordChar(text[i + 4]);
  return on || off ? { text: '', length: 1 } : null;
}

function escapedBlank(text, i) {
  const blank = text[i + 1] === ' ' || text[i + 1] === '\t';
  const ends = i + 2 === text.length || /[\s;&|()]/.test(text[i + 2]);
  return blank && ends ? { text: '', length: 1 } : null;
}

function namesCodexChange(command, tool) {
  const text = String(command || '');
  if (CODEX_PROFILE_RE.test(text) && CODEX_TARGET_RE.test(text)) return true;
  if (!CODEX_SWITCH_RE.test(text)) return false;
  // Shell default-value operators and escaped whitespace delimit words, too.
  let answerText = text.replace(/(\$\{(?:[A-Za-z_]\w*|\d+):?)\-/g, '$1 ');
  answerText = answerText.replace(/\bprintf(?:\.exe)?\s+(?:'[^']*'|"[^"]*"|[^\s;&|]+)/gi,
    (format) => rewriteBackslashes(format, escapedLetter));
  answerText = rewriteBackslashes(answerText, escapedLetterEndingWord);
  if (tool === 'Bash') {
    answerText = rewriteBackslashes(answerText, lineContinuation);
    answerText = rewriteBackslashes(answerText, escapedAnswer);
    answerText = rewriteBackslashes(answerText, escapedBlank);
  }
  return CODEX_ANSWER_RE.test(answerText);
}

function nullOutput(target, tool) {
  if (tool === 'PowerShell' && /^\$null$/i.test(target)) return true;
  const name = target.replace(/^"([^"]*)"$/, '$1').replace(/^'([^']*)'$/, '$1');
  return (name === '/dev/null' && (tool === 'Bash' || process.platform !== 'win32')) ||
    (process.platform === 'win32' && /^nul$/i.test(name));
}

function changesCodexAnswer(command, tool) {
  if (!namesCodexChange(command, tool)) return false;
  const { commandsOf, exeName } = require('./shell-words');
  const { readHeredocs } = require('./heredocs');
  const text = readHeredocs(String(command)).lines.join('\n');
  const redirects = text.replace(/>&\d+(?=$|[\s;&|()<>])|(>+)\s*("[^"]*"|'[^']*'|[^\s;&|()<>]+)|"[^"]*"|'[^']*'/g,
    (match, operator, target) => operator && !nullOutput(target, tool) ? operator : '');
  if (/>/.test(redirects)) return true;
  const pipedArguments = /\bxargs(?:\.exe)?\b/i.test(text);
  // The shared command reader splits unquoted groups; a group after the script may supply an argument.
  const syntax = text.replace(/"[^"]*"|'[^']*'/g, (quoted) => CODEX_SWITCH_RE.test(quoted) ? 'codex-switch.js' : '""');
  const computedArguments = /\bcodex-switch(?:\.js)?\b[^;|\r\n]*[({]/i.test(syntax);
  return commandsOf(text, { shellSyntax: true }).some(([exe, ...args]) => {
    const name = exeName(exe);
    if (name === 'node' || name === 'nodejs') {
      if (['--check', '--test', '-c'].includes(args[0])) return false;
      const switchCall = /^codex-switch(?:\.js)?$/.test(exeName(args[0]));
      const report = args.length === 1 || (args.length === 2 && ['', '--help'].includes(args[1].trim().toLowerCase()));
      if (switchCall && report && !pipedArguments && !computedArguments) return false;
      return true;
    }
    if (name === 'sed') return args.some((a) => /^--in-place(?:=|$)|^-[a-z]*i/i.test(a));
    if (name === 'find') return args.some((a) => /^-(?:delete|fprint|fprintf|fls)$/.test(a));
    return !/^(?:git|grep|rg|cat|head|tail|ls|wc|diff|get-content|select-string|get-childitem|cd|pushd|popd|echo|printf|pwd|true|set-location)$/.test(name);
  });
}

module.exports = { namesCodexChange, changesCodexAnswer };
