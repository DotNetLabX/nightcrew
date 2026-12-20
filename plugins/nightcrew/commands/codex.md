---
description: See or change whether Nightcrew may use your Codex account for this Claude Code profile
argument-hint: [on|off]
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/hooks/scripts/codex-switch.js" *)
disable-model-invocation: true
---
!`node "${CLAUDE_PLUGIN_ROOT}/hooks/scripts/codex-switch.js" '$ARGUMENTS'`

Relay the command's output verbatim and in full. If the command could not run, tell the user what failed and ask them to type the command again when the problem is resolved. Only the user's typed command or their question-box answer may change the saved answer.
