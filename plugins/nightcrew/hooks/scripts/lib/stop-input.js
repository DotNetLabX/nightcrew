'use strict';

function runHook(decide) {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => { input += chunk; });
  process.stdin.on('end', () => {
    try {
      const event = JSON.parse(input);
      if (!event || typeof event !== 'object' || Array.isArray(event)) return;
      const root = process.env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd();
      const output = decide(event, root);
      if (output) process.stdout.write(JSON.stringify(output));
    } catch { /* Hook failures leave the original turn alone. */ }
  });
}

module.exports = { runHook };
