---
description: Show the model presets side by side and the one in force, or choose this Claude Code profile's preset (standard, fable, or speed) - add --repo to set it for this repo only
argument-hint: "[standard | fable | speed | set {preset} [--repo]]"
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/hooks/scripts/model-preset.js" *)
disable-model-invocation: true
---
!`node "${CLAUDE_PLUGIN_ROOT}/hooks/scripts/model-preset.js" '$ARGUMENTS'`

The block above is this command's result, already run, as one JSON object. Do not edit the profile
file or the config file yourself as part of relaying it; the command has already made whatever change
it was going to make. Relay it as follows, adding nothing about models the result does not say.

- **With no argument** it shows the presets. Say which preset is in force (`preset`) and where it
  comes from (`source`): `profile` is this Claude Code profile's choice, `repo` is this repo's own
  setting, and `unset` means the speed preset runs by default. Then show `presets` as
  one table: a row per `runs` entry's `setting`, a column per preset in `presets` order, each cell its
  `value`, with the column of the preset in force marked, then a Need and a Why column from the row's
  `need` and `why` (blank where the row has none). Where `ignored` lists entries, report each setting
  and its `why` when given. End with the profile file
  (`profilePath`) and the two ways to change: `/nc:model-preset {preset}` for every repo this
  profile opens, and `--repo` added for this repo only.
- **After a preset name or `set`** it names the preset written (`set`), where (`written`, the file
  `path`) and the preset now in force. Say that agents a session starts from now on run on it, and
  that a session the user opens themselves keeps the model they pick. Where `note` is present, relay
  it as it is.
- **With `error`** it is a refusal: relay the error's text as it is — it names the fix — and change
  nothing.

*Editor's note: the argument above is wrapped in **single** quotes deliberately. The CLI substitutes
it textually before the shell parses the line, so single quotes still yield exactly one argument
while keeping `$(…)`, backticks and backslashes in whatever the user typed literal; the script
splits that one argument into words itself.*

If the block above shows an unexpanded plugin-root placeholder where a path should be, or a "cannot
find module" error, run the script yourself from the session's project folder and relay its output
instead: take the plugin root from the session-start payload's `Nightcrew plugin root:` line, and pass
the argument the user typed (or an empty string if they gave none) as the script's single argument.
If that also fails, say so plainly and change nothing.
