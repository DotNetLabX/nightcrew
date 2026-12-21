# Nightcrew

Nightcrew gives [Claude Code](https://docs.anthropic.com/en/docs/claude-code) a team of agents to help you build software. It is for developers who want to work from a spec and a plan, make changes, and have someone else review the work. The core works with any programming language. Stack packs such as `nightcrew-dotnet` and `nightcrew-vue` add their own coding skills and conventions.

## Install

In Claude Code, run these commands.

```
/plugin marketplace add DotNetLabX/nightcrew
/plugin install nightcrew@nightcrew
/reload-plugins
```

Start with `/nc:nightcrew`. It shows the commands for planning a feature, building it, making a small fix and managing your backlog.

## What the plugin runs

Nightcrew uses Claude Code agents, commands and skills. The team lead coordinates the work. You can also use a single role, such as `/nc:architect` to make a plan or `/nc:solo` for a small fix.

Local Node.js scripts called hooks run on Claude Code events. They load working rules when sessions or agents start, check actions against those rules, and record tests and handoffs. Some checks can refuse an action. During a build the agents run the project's configured test and build commands.

| Component | Count | Notes |
|-----------|-------|-------|
| **Hooks** | 43 commands across 7 events, over 35 scripts | `inject-rules`, `restore-agent`, `inject-prohibitions`, `inject-reply-style`, `inject-file-links`, `inject-prompt-form`, `inject-question-switches`, `declarations-nudge` (SessionStart); `guard`, `pipeline-gate`, `prohibition-gate`, `test-entry-gate`, `owner-ask-gate`, `checker-effort`, `round-gate`, `audit-logger` (PreToolUse); `save-codex-answer`, `register-persona`, `learner-cadence`, `boundary-detector`, `registry-stamp-check`, `read-tracker`, `compact-reread`, `skill-tracker`, `handoff-tracker`, `lessons-tracker`, `config-advisor`, `register-owner-away`, `plan-check` (PostToolUse); `inject-verify-roles`, `inject-spawn-contract`, `inject-script-folder`, `inject-question-switches`, `handoff-tracker` (SubagentStart); `verify-gate`, `handoff-tracker`, `fix-record-gate` (SubagentStop); `handoff-tracker`, `stop-gate` (Stop); `register-persona`, `handoff-tracker` (UserPromptSubmit). `handoff-tracker` is registered five times, and `read-tracker`, `register-persona`, `inject-question-switches` and `compact-reread` twice each, which is why 43 commands cover 35 script names. `checker-effort` sends back an incomplete agent call with the missing preset model or effort for the spawner to supply. |

## What it stores and reads

- It keeps local logs of agent handoffs, skill use, rule violations and test results in your project's `.claude/audit/` folder. Add this folder to your `.gitignore`.
- If you turn the `token_audit` plugin option on, it also logs tool calls with short argument excerpts and token usage. This option is off by default.
- It keeps the role you chose for the session in `.claude/.personas.json` and restores that role after Claude Code compacts the conversation.
- In your Claude Code profile (`CLAUDE_CONFIG_DIR` or `~/.claude`), it stores model and gear preferences and your answer about using Codex in `nightcrew/profile.json`. It reads the installed-plugin registry and session records. The `save-codex-answer` hook saves your first click on the Codex question.
- It keeps temporary test-run reservations in `~/.nightcrew/run-slots` and Codex job and working-tree reservations in `~/.nightcrew/seats` (or the directories named by `NIGHTCREW_RUN_SLOTS_DIR` and `NIGHTCREW_SEAT_DIR`).
- Before starting a Codex job that can edit files, it copies all existing uncommitted files Git reports, including untracked files, to the seat folder's `copies/` subfolder. Git-ignored files are excluded. These copies allow it to restore missing files from other work and keep missing files from the feature available for recovery. It removes earlier copies when a later editing job starts and all the feature's copied files are present and committed, or at feature close after releasing the working folder. If the close finds a missing feature file, its copy stays until it is restored or its removal committed.
- The seat folder's `box/` subfolder stores prompts, job output and status records. At feature close, it removes finished pipeline-seat and associated verification job folders whose end is confirmed. Direct read-only jobs have their collected, closed folders removed when they are older than seven days and another direct job starts from the same project folder. The seat folder defaults to a location outside the project. If you move it, keep it outside the project.
- The Codex companion manages its own job records in `CLAUDE_PLUGIN_DATA`, normally the Codex plugin's folder under `~/.claude/plugins/data/`. Nightcrew reads Codex's model cache, configuration and session records under `CODEX_HOME` or `~/.codex` to select models and check completed jobs.
- It reads the local Claude Code session record to check the work. When token auditing is on, it also reads token counts from that record. Agents read project files, including your specs, plans, code and conventions.

## What it fetches

A project can name a specification in another Git repository at a specific commit. If the matching clone is among the folders you added to Claude Code and lacks that commit, the plugin runs `git fetch` in that clone. It reads the spec and its rule list at the named commit into temporary files. It keeps the pinned commit as recorded by your project.

## What it sends

The plugin keeps its own logs local and does not upload your work on its own. Git operations use your configured remotes. Claude Code has its own data handling and permissions.

Codex is optional. When Codex is installed and you are present, the free plugins ask once per Claude Code profile before they first use your Codex. Until you say yes, Claude models review and build. If you say yes, your work's specs, plans, code and research questions may be sent to OpenAI using your own Codex account. Paid Nightcrew plugins can also send article drafts, pictures and notes on past sessions, including while you are away. On Windows, Codex may also write the code. Use `/nc:codex` to see your answer, `/nc:codex on` to allow it or `/nc:codex off` to disable it. A job that has already begun will continue.

Claude Code's permission settings supply the general safety checks. Nightcrew adds checks for pushes to the main branch and file-tool writes outside your session's folders. In bypass or don't-ask mode, the agent asks in the chat. Add sensitive paths such as `Read(./.env)` and `Read(./secrets/**)` to Claude Code's deny rules to protect those files.

## Reply form

By default, Nightcrew asks agents to answer at the level you asked and offer more detail if you want it. Use `/nc:style` to see the setting, `/nc:style off` to disable it, or `/nc:style on` to enable it. The setting is stored as `replyStyle` in the project's `.claude/nightcrew-agents.json`. Your own Claude Code output style takes precedence.

## File links

In terminal sessions, agents use clickable `file:///` links to local files in replies. Set `features.clickableFileLinks` to `false` in the project's `.claude/nightcrew-agents.json` to disable them.

## Feature switches

Most features here ship switched off. The `features` object in the project's `.claude/nightcrew-agents.json` holds their named switches, and each of those is off unless its value is the JSON `true` — a missing file, section or key, or any other value, leaves it off. One switch is the opposite: `clickableFileLinks` is on unless its value is the JSON `false`. To turn one on, ask the agent to set it, or add it yourself, for example `"features": { "planCutCandidates": true }`; every other key in the file stays as it is.

| Switch | What it turns on | Default |
|--------|------------------|---------|
| `planCutCandidates` | The architect marks the parts of a plan that could be deferred, both plan reviewers judge each one, and you keep or defer each at plan approval; a deferred part becomes a backlog row. | off |
| `compactReadGuard` | After a compact restores a main-session persona, Nightcrew privately reminds the agent which page of its role to read next. Reminders end when the role has been read or after 20 reminders. Tool calls continue normally. | off |
| `flowAtlas` | Agents may use `docs/flow-atlas/` as one of the repo's maps when the switch is on. The skill that builds the atlas checks the same switch. Off, agents skip the folder and nothing builds it. | off |
| `skillsPerStep` | The architect names every pattern skill a plan step touches, not only one; the developer opens each, the plan critic checks each step's files against the skills, and the code reviewer checks each step's code against the skills it names. | off |
| `pullRequests` | A feature finished on its own branch asks one question at the end: open a pull request on GitHub, or merge now. The pull request carries the run's code review, the run ends there, and nothing merges until a person says so. Off — or with no GitHub remote or no signed-in `gh` — the close asks about the merge alone. | off |
| `codexDirect` | When you allow Codex, on Windows with Codex installed through npm, jobs outside the developer and solo pipeline seats start Codex directly. On other setups those jobs use the Codex plugin's job runner. You can also set `"codexDirect": true` in your Claude Code profile's `nightcrew/profile.json`. A repo that sets the switch to `true` or `false` wins. | off |
| `technicalDecisionsByAgent` | The PO and the architect decide changes to how the work is built themselves — where a check lives, a pattern, a timing value — and show each one in the list of points at the end of the review conversation as a "Technical change" you can overrule; what users get, scope, cost, time and approvals are still asked, and so is any change the source tells them to ask about or that needs your permission. For a repo whose technology you would rather leave to them. | off |
| `clickableFileLinks` | In a terminal session, replies name local files as clickable `file:///` links — see *File links* above. Only the JSON `false` turns it off. | on |

### Your own switches

Set these keys once at the top level of `nightcrew/profile.json` in your Claude Code config folder
(`CLAUDE_CONFIG_DIR` or `~/.claude`). Each Claude Code profile has its own file. Nightcrew reads
`nightcrewQuestionStyle` and `questionsAsText` exclusively from that file at each session start. The
three switches default to off.

```json
{
  "nightcrewQuestionStyle": true,
  "questionsAsText": true,
  "autoRoutineQuestions": true
}
```

- `nightcrewQuestionStyle` puts the question first, then one short paragraph of why and facts in plain words.
  A check sends back a badly shaped question. Off, agents ask in Claude Code's own style. Either way,
  the recommended answer comes first with its confidence, questions are held while you are away, and a
  gear answers its own questions.
- `questionsAsText` shows a question that needs explaining with its explanation in the message. Reply
  with a letter or your own words. Requires `nightcrewQuestionStyle`.
- `autoRoutineQuestions` takes the recommended answers for routine process choices the gear leaves
  open while you are present, and reports what it chose. A boolean `features.autoRoutineQuestions`
  in the repo’s `.claude/nightcrew-agents.json` overrides the profile. Product, scope and approach
  choices still reach you, as do checkpoints whose findings argue against continuing by default.

`useCodex` records your answer. Only your click on the Codex question or your typed `/nc:codex on` or `/nc:codex off` changes it. JSON `true` allows Codex, `false` turns it off, and a missing answer leaves you to be asked. A repository's settings cannot supply this answer.

## The decision review

When a feature runs while you are away, its close writes `docs/specs/{slug}/delivery/decision-review.md`. It lists the choices the team made without you, their reasons, and the options it considered. You can mark a decision `ok` or write `overrule:` with your reason. Ask the PO or architect to read the file to follow up.

## Stack-specific work

Install `nightcrew-dotnet` for .NET and EF Core projects or `nightcrew-vue` for Vue front ends. Both depend on the core plugin, so installing either brings it in too.
