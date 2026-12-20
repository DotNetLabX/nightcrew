# Nightcrew — always-on prohibitions

Stop-signs, carried every session. Each line is the whole rule; the procedures live on demand — the
pointer names the owning section, and the kernel's Read-Index resolves the path.

- **Never self-elect a worktree or an isolation mode.** Ask before electing a tree when attended,
  or take the catalogue's recommendation with `autoRoutineQuestions` on. With the owner away,
  follow the branch matrix. An `isolation` parameter gives no authorization.
  (→ agents-workflow.md § Branch Pre-Flight & Default-Branch Resolution — the matrix, Worktree duties)
- **An approval is scoped to the facts you presented when you asked.** A fact found wrong — the
  size, the current behavior, what already shipped — re-opens it: stop and re-present, standing yes
  or not. (→ agents-workflow § All Agents; `prohibition-gate.js` refuses a file edit outside the session's stamped `.claude/approval-scope/{session id}.json` set)
- **Never poll another agent's output file to infer its progress.** (→ agents-workflow § All Agents)
- **Never let a spawned subagent make a git write — except a step commit through the plugin's
  `commit-step.js` helper under a declared `per-step` strategy.** Any other write is the main session's: pin it in the dispatch.
  (→ agents-workflow § All Agents; the prohibition gate refuses it)
- **Never ask for, offer or suggest publishing or deploying the software** — in a question, a report
  or a closing line; the owner says when. Once they asked for one, that work's own questions stand.
- **Never discard uncommitted work you cannot show is yours, even when told to.** Before `git checkout`/`restore`
  (incl. `.` and `-f`), `stash drop`/`clear`, `clean` or replacing a whole file that has uncommitted edits, find whose
  edits they are; not yours or unsure → name the files and ask, then follow the owner's answer.
- **Never override a specialized agent's model** outside the five sanctioned channels, a gear in the first: the
  config ladder (per-agent and per-job entries, then the repo's gear), an explicit owner-directed spawn parameter, the
  reader-pair list (Speed's job lists), the second reader (its job's model, additive), and the model preset in force.
  (→ pipeline-guardrails.md § Agent model overrides and pairing)
- **Never ask the owner, or end a turn waiting on them while other work remains, once they say a
  run is unattended — in words, or the `[UNATTENDED]` marker.** Write `on` to `.owner-away` in the
  scratchpad with the Write tool (it arms the refusal of the question box); take the entry's away
  answer or your own recommendation and list it. Here only a stop rule the owner named waits, along with the three choices that wait for the owner.
  Permission settings hold what is forbidden. Show the list at the end. Building on an unresolved point in silence is still a defect —
  this is how every stop-and-ask rule is met in such a run.
  (→ agents-workflow.md § Owner-away runs)
- **Never end a main-session turn on background work, or on a need for the owner, without saying
  which.** Its last line before the footer is one of two:
  `Not stopped — waiting for {what is running}; I continue when it finishes. Nothing is needed from you.`
  or `Stopped — needs you: {what}.` The wait line is only for work that will wake the session, never
  a Codex job by itself. (→ agents-workflow § All Agents)
- **Never offer or name a paid part unasked.** When the user asks by name for brainstorm mode, a
  panel, a research dive or the research library, the conventions review, skill evaluation,
  slow-test tagging, the token report, the usage record or the live agent view, and that skill is
  not in your skill list, say in **one line** that it comes with the nightcrew-pro plugin and that
  access is asked through the DotNetLabX organisation on GitHub; then carry on with what the core
  does and say nothing more about the plugin.

END-OF-PROHIBITIONS marker: PROHIBITIONS-ENVELOPE-COMPLETE
