# The routine questions — the catalogue

The plugin's fixed owner questions, one entry each. When asked, a question this file holds uses a
**routine ask**, in the standard-question variant: the question sentence, then one line naming the
entry and this run's own facts, with at most one more sentence where one cannot hold them, then the
entry's options.

```
{the question sentence}
{catalogue name}, routine: {this run's own facts, one sentence} {the rest of this run's facts, one sentence — only where the routine line cannot hold them}
```

The word `routine` tells the owner this question comes from a standing rule, and it
appears nowhere else in the ask. The entry's name on that line is the one place a word from the
plain-words list that ships beside this file may appear; every other part of the ask says the plain
thing instead. An ask site names its entry and restates nothing from it — the
entry owns the wording, the option set, the recommendation rule, the away and auto lines and the long form —
and a routine line is valid only with a name this list holds.

For `use Codex`, follow the consent rule (→ codex-dispatch.md § Availability detection). For other entries, when the owner asks for an explanation with `questionsAsText` enabled, follow the reply rule in `research-before-asking.md` § Text form. With text disabled, when the owner answers `explain` or `?` alone, or asks in a sentence what the question is or means,
the entry's **long form** is re-asked in its place, in the relaxed form: the same question sentence,
a paragraph of a why sentence saying why the plugin asks and up to two more sentences, then the same
options word for word, with the same recommended option. A long form names no entry and carries no
routine line, and it says something the routine ask did not. That re-ask counts as no new round, cycle or escalation.
How all of this is composed is stated once in `research-before-asking.md` § Routine questions; this
file holds the entries that section points at, and a reader new to the plugin reads it once.

Each entry's **This run** block is the routine ask's paragraph as it is asked, on one line, with
`{placeholders}` for the run's facts: the routine line and, where one sentence would crowd those
facts, one more sentence. A run whose facts fit the routine line asks it alone. Each entry's **Long
form** block is the question sentence, then its paragraph. The long form may carry the same facts. Each option's consequence is one sentence, and the
long form carries it word for word.

Each entry's **With the owner away** line says what an owner-away run does in place of asking — the
disposition is the same whichever way the run was declared. For most entries the away answerer takes
the recommended option. This line owns the disposition, and the rule it serves is stated once
(→ agents-workflow.md § Owner-away runs).

Ten entries carry an **Under a gear** line: the answer a feature's gear gives in place of the
question, attended or away, or that the question is asked as written under any gear (→ agents-workflow.md § Gears).

With `autoRoutineQuestions` on and the owner present, take the recommended option for any question
the gear leaves unanswered, without asking. This applies to an agent's own ask, a team-lead checkpoint
or relay, and the text form. List each answer taken on its own line in the reply where work next
stops. An entry's **Under auto:** line gives any different handling. Ask an entry marked `asked` as
written. A `conditional` entry describes when the owner still needs to answer. Where a gear answers,
take its value first. Owner-away runs use their away lines.

## Entries

#### Shared: the model-choice option set

The `reader pair`, `reviewer pairing check` and `critic pairing check` entries take their options from
the reader-pair list and its resolver (`agents-workflow.md` § Critic rounds). The pairing checks offer
primaries, and `reader pair` offers the resolved slots together. Recommend the resolver's first
applicable choice for the round, with the pairing check's precedence and the known author models.
Under Speed, offer other eligible models or pairs in list order, resolving the remaining slots against
each proposed primary. Presets without job lists offer applicable pairs in order, from pair 2 where the
collision was set by a spawn parameter or per-agent entry. A family that may check and that the model
preset does not run (`pipeline-guardrails.md` § Model presets) remains a plain choice where its model
differs from the author. A family outside the preset is never recommended. Offer keeping the author's
model last as a plain option. Recommend it only where the resolver reports `authorLeads`.
The set of models eligible to check is closed.

   - **Option rendering:** every option leads with its **concrete model name, resolved at ask time** (from the stamp, config, frontmatter, or the Codex config file), then its reasoning. Never hardcode a model name in an option template. When a name cannot be resolved at ask time, fall back to the ordinal labels `next 1st best` / `next 2nd best` / `Codex default`. Policy vocabulary ("next-best", "first-entry", "neighbor") never appears as option text.
   - **Cheaper picks are first-class:** every option carries an equal-weight reasoning line. Beyond the recommended option leading, that never reorders the list.

### use Codex

**When asked:** before the first use of Codex where the profile has no answer, in the main session (→ codex-dispatch.md § Availability detection).
**Surfaces:** question box only.
**Options:**

| label | consequence | offered when |
|---|---|---|
| yes, use it | a second AI family reviews the work, and the answer is kept for this profile | always |
| no, Claude only | Claude models do the work, and the plugin does not ask again | always |

**Recommended:** yes, use it.
**Under auto:** asked, never taken.
**Under a gear:** asked as written under any gear when the owner is present.
**With the owner away:** leave the question unasked and unanswered, use Claude and list that choice on the run's list.
**Long form:**

```
May Nightcrew use your Codex?
Your work's specs, plans, code and research questions may be sent to OpenAI using your own Codex account. Paid Nightcrew plugins can also send article drafts, pictures and notes on past sessions, including while you are away. On Windows, Codex may also write the code.
```

**This run:**

```
Use Codex, routine: your specs, plans, code and research questions may be sent to OpenAI on your own Codex account, and paid Nightcrew plugins can send article drafts, pictures and notes on past sessions, including while you are away. On Windows, Codex may also write the code.
```

### slug confirmation

**When asked:** asked in the closing turn of a conversation on a source, else before a spec is written, and again when an ad-hoc slug outgrows a solo change and is re-slugged.
**Surfaces:** question box; questions file.
**Options:**

| label | consequence | offered when |
|---|---|---|
| the proposed name | the spec folder and the branch take it | always |
| a name you give instead | you name it; folder and branch follow | always |

**Recommended:** the proposed name, unless the user has already named one in the conversation.
**With the owner away:** the proposed name is taken and goes on the run's list.
**Long form:**

```
Is {the proposed name} the right name for this feature?
A rename later moves both the spec folder and the working branch, so the name is cheapest to settle now. The proposed name is {the proposed name}, built from {the words it came from}.
```

**This run:**

```
Slug confirmation, routine: the proposed name is {the proposed name}. It is built from {the words it came from}.
```

### review mode

**When asked:** asked in the closing turn of a conversation on a source; otherwise before a spec goes Ready, before a plan is written, and at a technical definition checkpoint when no closing turn asked it.
**Surfaces:** question box; checkpoint report.
**Options:**

| label | consequence | offered when |
|---|---|---|
| an independent critic reads it | a second reader raises gaps before work starts | always |
| self-review only | fastest; gaps surface later, during the build | always |

**Recommended:** an independent critic where the work is complex or costly to get wrong, or touches shipped or production code; self-review otherwise.
**With the owner away:** the away answerer takes the recommended option.
**Under a gear:** not asked; the gear's review is taken — self-review, Codex alone, or a critic — and named in the record with the gear. Under `off` or where the gear says ask me, follow the catalogue's rule for the current mode.
**Long form:**

```
How should this {artifact} be reviewed?
A gap found before the work starts costs a paragraph, and the same gap found mid-build costs a rewrite. This {artifact} comes from {its author}, and it is {its size or intent class}.
```

**This run:**

```
Review mode, routine: this {artifact} comes from {its author}. It is {its size or intent class}.
```

### options panel

**When asked:** asked in the closing turn in the plan type's place, with the plan-review question, only when the cost-of-being-wrong gate trips; the plan type then follows in the panel's result turn when the panel is taken, and in the turn right after the closing turn when it is declined.
**Surfaces:** question box; checkpoint report.
**Options:**

| label | consequence | offered when |
|---|---|---|
| run the panel | independent positions are drafted and merged before the plan | the gate tripped |
| skip the panel | the plan proceeds on one position | always |

**Recommended:** run the panel when the design is expensive to reverse, skip it otherwise.
**With the owner away:** the away answerer takes the recommended option: where the panel runs, the plan is written for the approach you recommend, and that choice goes on the run's list.
**Under auto:** run the panel and ask the owner which approach to take.
**Long form:**

```
Run an options panel on this design?
Two positions drafted apart and then merged surface the disagreements one position never notices. Here the design was flagged for {what it flagged}. Reversing this design would cost {what reversing it costs}.
```

**This run:**

```
Options panel, routine: the design was flagged for {what it flagged}. Reversing this design would cost {what reversing it costs}.
```

### plan overwrite or resume

**When asked:** asked when a plan already exists for this feature at analysis time.
**Surfaces:** question box.
**Options:**

| label | consequence | offered when |
|---|---|---|
| resume the existing plan | the work continues from where it stopped | a plan exists |
| overwrite it | the existing plan is replaced; its steps are lost | a plan exists |

**Recommended:** resume, unless the existing plan predates a decision that changed the feature.
**With the owner away:** resume; a plan is never overwritten.
**Under auto:** always resume the existing plan. Never overwrite it.
**Long form:**

```
Resume the existing plan, or overwrite it?
An existing plan carries decisions taken and questions answered, and a fresh plan pays for them again. The plan for this feature was written on {when it was written} and got as far as {how far}.
```

**This run:**

```
Plan overwrite or resume, routine: a plan for this feature was written on {when it was written}. It got as far as {how far}.
```

### reviewer pairing check

**When asked:** asked at a review outside the first round — a re-review that covers no built step, or a later round whose author changed — when the reviewer model matches a model that wrote the code. A first-round match uses `reader pair`.
**Surfaces:** question box; checkpoint report.
**Options:** derived — see the shared model-choice option set above.
**Recommended:** the primary the resolver returns for this review, as specified in the shared model-choice option set.
**With the owner away:** the pairing check runs as attended and takes the option it would have recommended, with no ask (`team-lead.md` § Checker-Seat Pairing Check).
**Long form:**

```
Which model reviews this step?
A model can miss the same issues when it checks its own work. This time {the author model} wrote the code, and the reviewer is set to {the reviewer model} too.
```

**This run:**

```
Reviewer pairing check, routine: {the author model} wrote the code, and the reviewer is set to {the reviewer model} too.
```

### critic pairing check

**When asked:** asked at a review outside the first round — a later round whose author changed — when the critic model matches the model that wrote the spec or plan. A first-round match uses `reader pair`.
**Surfaces:** question box; checkpoint report.
**Options:** derived — see the shared model-choice option set above.
**Recommended:** the primary the resolver returns for this review, as specified in the shared model-choice option set.
**With the owner away:** the pairing check runs as attended and takes the option it would have recommended, with no ask (`team-lead.md` § Checker-Seat Pairing Check).
**Long form:**

```
Which model reviews the {artifact}?
A model can miss the same gaps when it checks its own work. This time {the author model} wrote the {artifact}, and {the checker model} is set to check it. This review allows {what it allows}.
```

**This run:**

```
Critic pairing check, routine: {the author model} wrote the {artifact}, and {the checker model} is set to check it. This review allows {what it allows}.
```

### reader pair

**When asked:** asked once per feature, at its first first-round review (once per consolidation at the learner's seat), and again where the pick would lead with the author's model or was only presumed; a one-reader pick is asked again at the next kind of review; never where the owner has already named the checking model for that spawn.
**Surfaces:** question box; checkpoint report.
**Options:**

| label | consequence | offered when |
|---|---|---|
| {the primary model}, with {the second model} reading second | each model brings a separate read to every review of this feature | the shared model-choice option set gives the two slots |
| {the checker model} alone | one reader, cheaper and faster than a pair, for this review only — the next kind of review asks again — and the record says the second was skipped | the configured model is an eligible primary in the shared option set |

**Recommended:** the pair the resolver returns for this review, as specified in the shared model-choice option set. Its second slot reflects the pairing check's precedence, including an eligible `jobs.secondReader` entry. When the list can fill only one slot, show the returned model and disclose the missing reader.
**With the owner away:** the pairing check runs as attended — its precedence, its collision check and its second-reader rules unchanged — and takes its recommended option with no ask, recorded `presumed` (`team-lead.md` § Checker-Seat Pairing Check).
**Under a gear:** not asked; the gear's pair is taken, its second reader still the repo's `jobs.secondReader` where that is set and usable, and named in the record with the gear. Under `off`, where the gear says ask me, or in a consolidation that takes no gear, follow the catalogue's rule for the current mode.
**Under auto:** take the recommended pair and record it as `auto` (`team-lead.md` § Checker-Seat Pairing Check).
**Long form:**

```
Who should read this feature's work at this review?
Two models from different families bring different perspectives to the review. A two-reader pick covers every review of this feature; one reader covers this review only. This time {the author model} wrote the {artifact}, and {the checker model} is set to check it.
```

**This run:**

```
Reader pair, routine: {the author model} wrote the {artifact}, and {the checker model} is set to check it.
```

### branch or worktree election

**When asked:** on the default branch or an unrelated branch, just before the first developer starts, or at the start of a solo. Never ask while writing a spec or plan.
**Surfaces:** question box.
**Options:**

| label | consequence | offered when |
|---|---|---|
| continue on this branch | work lands on the branch already checked out | always |
| a new branch from the default | clean history; it still shares this working copy | always |
| a new branch stacked on this one | builds on unmerged work already here | the current branch is not the default |
| a separate working copy | this feature is isolated; the folder is removed after its merge | always |

**Recommended:** by tree state and work shape. Name this feature's planning records in the ask and exclude its own spec-folder records and backlog lines when classifying implementation dirt.

- Dirty tree, dirt belongs to **this same work** (fix-cycle) → recommend **continue here**.
- Dirty tree, dirt is **unrelated / another feature's in-flight work** → recommend **worktree** (isolate the new work; never build on a tree you can't commit cleanly). Stash-then-branch is fallback guidance only — when a worktree is impractical — never a first-class option.
- Clean tree, small single-commit change → recommend **continue here**.
- Clean tree, multi-commit / PR-bound feature → recommend **new `{slug}` branch from the default**.
- New work **builds on** the current unmerged branch → recommend **stacked branch**.
- Work will run **in parallel** with other active work in this checkout (another session/agent), is long-running, or sits on a dirty tree that must stay untouched → recommend **worktree**.

**With the owner away:** follow the branch matrix's unattended column with its dirty-tree and stale-default overlays for every seat, solo included (`agents-workflow.md` § Branch Pre-Flight & Default-Branch Resolution).
**Under auto:** take the recommended option, including a worktree when recommended. Open a worktree for an existing feature branch checked out nowhere. For a detached HEAD, create `{slug}` at the current commit. List the choice where work next stops.
**Long form:**

```
Where should this feature's work happen?
A folder shared with another session's unsaved changes cannot take a commit without sweeping them up. You are on {the branch}. The folder holds {its changed files and whose they are}.
```

**This run:**

```
Branch or worktree election, routine: you are on {the branch}. The folder holds {its changed files and whose they are}.
```

### verify-roles declaration

**When asked:** asked at pre-flight, once per repo, when the repo declares no unit verify command; and at a campaign's preparation, when the repo declares no full suite.
**Surfaces:** question box.
**Options:**

| label | consequence | offered when |
|---|---|---|
| declare them now | the repo's conventions are read and a block is proposed for your approval | always |
| skip for this run | the run proceeds and names the gap in its report | always |
| stop asking in this repo | the prompt is silenced; the speed features stay off | always |

**Recommended:** declare now — it is one pass, and every later run reuses it.
**With the owner away:** the run declares them by the `declare-verify-roles` skill's unattended path in the settled build tree after branch pre-flight, before the first developer starts. A campaign's coordinator declares them at preparation, and a campaign unit never declares.
**Under auto:** use the `declare-verify-roles` skill's unattended path in the settled build tree, after applying the branch recommendation and before the first developer starts. A campaign unit uses its coordinator's declaration.
**Long form:**

```
Declare this repo's verify commands now?
Each run needs to know how to test this repo, and the answer is stored here so it is asked only once. This repo has not declared {which commands}. Without them, each run {what it does instead}.
```

**This run:**

```
Verify-roles declaration, routine: this repo has not declared {which commands}. Without them, each run {what it does instead}.
```

### checkpoint decision

**When asked:** when the checkpoint asks whether the pipeline should advance to its next phase. Give a separate choice its own catalogue entry where one applies, or ask it as an ordinary decision. Under auto, any such owner choice still follows its own rule.
**Surfaces:** checkpoint report; question box; text form.
**Options:**

| label | consequence | offered when |
|---|---|---|
| the default action | the pipeline moves to its next phase | always |
| {the alternative} | {what picking it changes} | the checkpoint offers one |

The report's own `Stop` line is a template element, never one of this entry's options, so it is
neither listed here nor counted toward the four a question may carry.

**Recommended:** the default action, unless the checkpoint's own findings argue against it.
**With the owner away:** the recommended option, subject to a stop rule the owner named and the three choices that wait for the owner (→ agents-workflow.md § Owner-away runs).
**Under auto:** conditional — take the default action unless the checkpoint's own findings argue against it. Ask the owner in that case.
**Long form:**

```
What happens next?
Moving on builds the next phase on what this one found, and stopping gives up the time spent so far. The {phase that just finished} is done. Its findings were {what they were}.
```

**This run:**

```
Checkpoint decision, routine: the {phase that just finished} is done. Its findings were {what they were}.
```

### research companion

**When asked:** where the `research` skill (`nightcrew-pro`) is in your skill list, asked beside a question whose options are already full and a fact would settle it.
**Surfaces:** question box; questions file.
**Options:**

| label | consequence | offered when |
|---|---|---|
| measure it first | this answer waits and is re-asked with what the data shows | always |
| answer now | the recommendation stands, unverified | always |

**Recommended:** measure first when the fact would change the recommendation, not just its wording.
**With the owner away:** the research runs where the question it serves is one the run proceeds on.
**Under auto:** asked — it stays with the question that still reaches the owner, in the same box where a box is used.
**Long form:**

```
Measure {the target} before answering the question beside this one?
An answer given now stands on a guess, and if a later measurement contradicts it, the work is redone. The question beside this one rests on {the unknown}. Measuring {the target} would cost about {the rough cost}.
```

**This run:**

```
Research companion, routine: the other question rests on {the unknown}. Measuring {the target} would cost about {the rough cost}.
```

### merge at close

**When asked:** asked at the closing commit, attended, when the run ends on a branch with no pull request.
**Surfaces:** question box.
**Options:**

| label | consequence | offered when |
|---|---|---|
| squash-merge now | the branch lands on the default line; records still to be written after the close land in a second merge under the same yes, and the working copy is removed once the last merge is in | always |
| stop at the commit | the branch is handed to you by name and nothing merges | always |

**Recommended:** squash-merge when the run closed clean, no blocking row is open, nothing else is building on the branch and `mergeAtClose` permits it. Otherwise `stop at the commit`.
**With the owner away:** the recommended option.
**Long form:**

```
Squash-merge {the branch} into {the default branch} now?
Until the branch lands, this work exists only here, so anything built on it starts unmerged. This feature's work is committed on {the branch}. It is not yet on {the default branch}, and a separate working copy is {in play or not}.
```

**This run:**

```
Merge at close, routine: this feature's work is committed on {the branch}. It is not yet on {the default branch}, and a separate working copy is {in play or not}.
```

### pull request or merge

**When asked:** asked once, at a run's closing commit or when a solo's change is finished, before anything is pushed or merged, when the work sits on a branch other than the default, only where the repo sets `features.pullRequests` to `true` in `.claude/nightcrew-agents.json` and GitHub can be used (a GitHub remote, `gh` installed and signed in). It takes the place of `merge at close`.
**Surfaces:** question box.
**Options:**

| label | consequence | offered when |
|---|---|---|
| open a pull request | the branch is pushed, the code review is posted on it where there is one, and the run ends there; a person merges it on GitHub | always |
| merge now | the branch lands on the default line; any records still to be written after the close land in a second merge under the same yes, and the working copy is removed once the last merge is in | unless `mergeAtClose` is `never` |
| stop here | no pull request opens and nothing merges; the work stays on the branch | always |

**Recommended:** open a pull request.
**With the owner away:** the recommended option.
**Long form:**

```
Open a pull request for {the branch}, or merge it into {the default branch}?
A pull request lets a person read the change on GitHub before it lands, while a merge puts it on {the default branch} at once. This work is finished on {the branch}, and a separate working copy is {in play or not}.
```

**This run:**

```
Pull request or merge, routine: this work is finished on {the branch}, and a separate working copy is {in play or not}.
```

### push

**When asked:** before pushing to main with the owner present and auto off, including at a closing commit. A push to a feature branch needs no question.
**Surfaces:** question box.
**Options:**

| label | consequence | offered when |
|---|---|---|
| push to {the remote} | the commits leave this machine and others can see them | always |
| keep it local | nothing is published; the commits stay here | always |

**Recommended:** push when the run closed clean and the branch is meant to be shared.
**With the owner away:** `keep it local` for main and list the branch and remote for the owner. At the team lead's push gate, push a feature branch. No other seat pushes, save the branch of a pull request that `pull request or merge` opens.
**Under auto:** take the recommendation. If it calls for a protected push, use the separate guarded command (→ team-lead.md § Commit Protocol) with the close's settled tree and the explicit remote and branch.
**Long form:**

```
Push {the branch} to {the remote}?
A push is hard to take back, because once the commits are out, anyone with access has them. There are {how many} local commits on {the branch}, and {the remote} has not seen them.
```

**This run:**

```
Push, routine: {how many} commits are local on {the branch}, and {the remote} has not seen them.
```

### learner approval gate

**When asked:** asked before any lesson is promoted into a shared file.
**Surfaces:** question box; checkpoint report; text form.
**Options:**

| label | consequence | offered when |
|---|---|---|
| apply the promotions | the listed edits land in the listed files | always |
| apply a subset you name | only what you name lands | always |
| apply none | nothing changes; the lessons stay recorded | always |

**Recommended:** apply, where every promotion carries its measured size and a pruning pass has run.
**With the owner away:** nothing is promoted; the proposals are listed.
**Under auto:** asked — the owner decides which proposals become standing rules.
**Long form:**

```
Apply these promotions?
Each line added to a shared file is read by every later run, so its cost is paid again and again. There are {the count} lessons ready for {which files}. They would add {the measured growth}.
```

**This run:**

```
Learner approval gate, routine: {the count} lessons are ready for {which files}. They would add {the measured growth}.
```

### plan only

**When asked:** asked when a request with no spec reaches a standalone architect.
**Surfaces:** question box.
**Options:**

| label | consequence | offered when |
|---|---|---|
| plan it now | the plan alone defines it; once it is written I recommend lighter or full checks, and you choose before its review | always |
| shape a spec first | a written spec comes first, then the plan | always |
| small enough for Solo | one session makes the change with no plan and no separate review | the change fits Solo's scope |

**Recommended:** plan it now, where the request has no product what to shape; a spec first where it has one.
**With the owner away:** shape a spec first; a plan-only definition is never chosen without you.
**Long form:**

```
How should this change be defined?
A plan alone starts sooner, and a written spec settles what to build before anything is planned. The request is {its intent class}, has no spec, and would change {what it changes}.
```

**This run:**

```
Plan only, routine: the request is {its intent class}, has no spec, and would change {what it changes}.
```

### plan type

**When asked:** asked in the closing turn, or in the Options Panel's result turn when a panel runs, or in the turn right after the closing turn when the panel was offered and declined, only when the architect expects a full plan; a plan it expects light is written light, and a refactoring plan always takes the full format.
**Surfaces:** question box.
**Options:**

| label | consequence | offered when |
|---|---|---|
| light plan | a short plan, reviewed in one round where you then pick the fastest build, and written out in full first for any other | always |
| full plan | every section is written, so any way of building it can follow | always |

**Recommended:** the plan the architect expects, which is `full plan`, since the question is asked only then.
**With the owner away:** not asked; the plan takes the format the architect expects.
**Under a gear:** not asked; the plan takes the gear's plan detail, named in the record with the gear. Under `off` or where the gear says ask me, follow the catalogue's rule for the current mode.
**Long form:**

```
How detailed should the plan be?
A short plan is written and reviewed sooner, and a full plan holds every section any way of building it needs. The change is {its intent class}, and I expect a full plan. It would have {its step count and the mix of step kinds}.
```

**This run:**

```
Plan type, routine: the change is {its intent class}, and I expect a full plan. It would have {its step count and the mix of step kinds}.
```

### build lane

**When asked:** asked right after a standalone plan is written, before its review, to settle who builds it and how it is reviewed; the options are listed by preference, the recommended one first.
**Surfaces:** question box.
**Options:**

| label | consequence | offered when |
|---|---|---|
| fastest — lighter checks | it is built now, then checked once at lower effort, with one round of fixes | the plan declares no developer split |
| fast — full checks | it is built now in this session; up to three reviews and three fixes, so fewer issues slip through | the plan declares no developer split |
| thorough — full team | separate roles build and review it in a new session, started from a prompt you are given; it catches the most and can run while you are away | always |
| stop after the plan | nothing is built; the plan waits | always |

**Recommended:** `thorough — full team` for more than 8 developer-built steps or a declared developer split; otherwise the level the plan's `**Lane:**` header names — `fastest — lighter checks` for light, `fast — full checks` for full. The other offered options follow by preference: after `thorough — full team` — `fast — full checks`, then `fastest — lighter checks`; after `fast — full checks` — `thorough — full team`, then `fastest — lighter checks`; after `fastest — lighter checks` — `fast — full checks`, then `thorough — full team`; `stop after the plan` always last. The recommendation's reason says why in plain words — the plan's size, a developer split — and never names the `fullChecks` list.
**With the owner away:** not asked; the away answerer takes the recommended option, from the finished plan.
**Under a gear:** not asked; the build takes the gear's lane, named in the record with the gear, the owner present or away. Under `off` or where the gear says ask me, follow the catalogue's rule for the current mode.
**Under auto:** on a standalone plan whose lane neither a gear nor the owner set, take `fast — full checks` when `thorough — full team` is recommended. At the pick, re-cut any declared developer split into build slices, and cut slices where work divides. Keep full checks while the slices stand in for that division (→ architect.md § Check Level and Plan Size). Otherwise take the recommended option. A gear that chooses `full team` still hands off.
**Long form:**

```
Who builds this plan?
A session building its own plan also reviews it, and separate roles read it fresh but add rounds. The plan is {its intent class} with {its step count and the mix of step kinds}. The available lanes are {which ones}.
```

**This run:**

```
Build lane, routine: the plan is {its intent class} with {its step count and the mix of step kinds}. The available lanes are {which ones}.
```

### cut candidates

**When asked:** asked at a standalone plan's approval, only where the repo turns the feature on (`features.planCutCandidates` in `.claude/nightcrew-agents.json`), one question per part offered for deferring, at most three questions to a box, every answer in before any part is cut; asked as written under any gear, since it asks what is built, not how; never under `stop after the plan`.
**Surfaces:** question box; text form.
**Options:**

| label | consequence | offered when |
|---|---|---|
| Keep it | it is built with the rest of the plan, as its steps say | always |
| Defer it | it leaves this plan and becomes the backlog row {the proposed backlog row} | the repo keeps a backlog |
| Defer it | it leaves this plan, and the plan and the approval message name it as cut | the repo keeps no backlog |

A part's label runs to at most 40 characters and what deferring it loses to at most 35, so every line fits; the proposed backlog row is written as its id inside backticks, never bare.

**Recommended:** `Defer it` only when two readers from two model families both say `safe to defer` at medium or better — and where the first round had more readers, every one of them; otherwise `Keep it`, which any `keep`, any low, a disagreement, a part changed after its verdicts or fewer than two verdicts gives.
**With the owner away:** apply the purpose-unmet cut rule (→ agents-workflow.md § Owner-away runs). For other offered parts, the away answerer takes the recommended option. A deferred part writes no backlog row and goes on the run's list with its verdicts.
**Under auto:** asked — the owner decides which parts of the scope to defer.
**Long form:**

```
Keep {the part} in this plan, or defer it?
A part built only for a rare case, a seldom-run flow or a second copy can often wait without anyone missing it. Deferring {the part} loses {what deferring it loses}. {each reader's verdict and confidence}.
```

**This run:**

```
Cut candidates, routine: deferring {the part} loses {what deferring it loses}. {each reader's verdict and confidence}.
```

### usable when

**When asked:** ask before starting or resuming work when the owner could only use the result as requested after another part is done. Apply the hold in agents-workflow.md § All Agents.
**Surfaces:** question box; text form; questions file for the record.
**Options:**

| label | consequence | offered when |
|---|---|---|
| Do the missing part here too | We include the missing work so you can use the result. | the missing part is in reach in this repo |
| Continue as is | We do the work as planned, and the closing report names what you still need. | always |
| Stop | We stop before starting this work. | always |

**Recommended:** `Do the missing part here too` where it is in reach in this repo. Otherwise recommend `Continue as is` and name the missing part.
**With the owner away:** `Do the missing part here too` where it is in reach, else `Continue as is`. List the answer and the missing part. On `Continue as is`, the close records `built, not usable yet` with what is missing, subject to the purpose check (`team-lead.md` § Close Gate).
**Under a gear:** asked as written under any gear when the owner is present. The away line applies when the owner is away.
**Under auto:** asked — the owner decides what work to include.

On `Do the missing part here too`, the architect adds the part as a plan change. Rewrite the approved scope stamp on that answer and have the plan review's primary read the change before building. For a solo, widen the proposal. If that part proves too big for this feature, record it as a backlog row and ask again with `Continue as is` and `Stop` only. On `Continue as is`, record the answer once and name the missing part in the close's purpose result. Intermediate reports carry no recurring notice.

**Long form:**

```
What should we do about the work still needed before you can use this?
I’m asking now because this work alone would leave something you need undone. You still need {the missing part and where it is done}.
```

**This run:**

```
Usable when, routine: you will still need {the missing part and where it is done} before you can use the result.
```

### purpose missed

**When asked:** ask at the close with the owner present when the purpose check measured a miss (`team-lead.md` § Close Gate, item 12).
**Surfaces:** question box; text form; questions file for the record.
**Options:**

| label | consequence | offered when |
|---|---|---|
| Keep fixing | We make another fix and check the result again. | always |
| Close as missed | We close the work and record that it fell short with your approval. | always |
| Stop here | We stop and keep the branch, with nothing merged. | always |

**Recommended:** `Keep fixing`.
**With the owner away:** the close holds (→ agents-workflow.md § Owner-away runs). Leave the question open with the miss evidence for the owner.
**Under a gear:** asked as written under any gear when the owner is present. The away line applies when the owner is away.
**Under auto:** asked — the owner decides whether to accept the measured miss.

On `Keep fixing`, run a fix round where the cap allows. At the cap, run a **purpose round** on the hand-up dispatch with a fresh developer. The owner's answer gives it authority in place of a solo hand-up or a third `Bug found`. The architect writes the plan change for the miss, which supplies the round's items. Reopen the follow-up review and the done check's re-check as for a hand-up, then run item 12 again. On `Close as missed`, the summary records `purpose missed, closed on the owner's word ({date})`. On `Stop here`, keep the branch and stop before merging.

Use the `questions.md` entry named by `question:` in the newest block of `delivery/purpose-check.md` (`team-lead.md` § Close Gate, item 12). Its heading contains `purpose missed`. After the owner replies, set `**Status:** Answered` and put their verbatim reply under `### Answer` on lines separate from the single canonical choice line. Record `**Choice:** Close as missed`, `**Choice:** Keep fixing`, or `**Choice:** Stop here`. The same evidence remains valid if the entry is later marked `Resolved`. A campaign unit uses the same fields for the relayed owner reply.

**Long form:**

```
What should we do after the work fell short of its goal?
I’m asking because finishing would accept a result that fell short. The result was {the measured result and the target}.
```

**This run:**

```
Purpose missed, routine: the result was {the measured result and the target}.
```

### spec additions

**When asked:** asked before a spec goes Ready, once its source check lists rules the spec's author or a reviewer added with no source behind them, and the owner has not kept; one batch for every such rule, each question a multi-select of at most three rules plus the option `None of these`, so two to four options always; at most three questions to a box, and past nine rules a second box.
**Surfaces:** question box; questions file; text form.
**Options:**

| label | consequence | offered when |
|---|---|---|
| {the addition} | {why it is there, or what is lost without it} | one option per added rule, at most three to a question |
| None of these | none of these rules is built | always — last, or first where it is recommended |

An added rule is restated in plain words — no marker, no bracket, no emphasis — each row at most two lines: the label says what it does, the description why it is there or what is lost without it. Beside that description, show its rarity and build effort on 1–10 scales. Rarity 1 means it happens all the time and 10 means almost never. Effort 1 is cheapest. Each recommended rule's description closes with its own confidence clause. A ticked rule is kept, and marked kept by the owner with the date; an unticked one is dropped to the spec's Out of Scope. `None of these` ticked beside rules counts the rules. Where the asker recommends dropping every rule of a question, `None of these` is listed first and recommended.

**Recommended:** the rules the asker would keep, listed first together — a rare case, since none has a source; otherwise `None of these`.
**With the owner away:** not asked; its author settles each rule by its own recommendation: one it would keep is marked `added — kept, owner away {YYYY-MM-DD}`, the others drop to the spec's Out of Scope, and each goes on the run's list.
**Under a gear:** asked as written under any gear, since it asks what is built, not how.
**Under auto:** asked — the owner decides which proposed additions belong in the spec.
**Long form:**

```
Which of these rules should be built?
Behaviour nobody asked for is cheaper to drop now than to build and take out later. No source asked for these rules: {the additions}.
```

**This run:**

```
Spec additions, routine: {how many} rules in {the spec} have no source behind them.
```

### plan departures

**When asked:** asked with the owner present, before the build, for unanswered tagged choices that add behaviour no source asks for, build differently from the pattern the owner named to mirror, or build on a part carrying a removal tag. Check for unanswered uses of a tagged part on resume too. Use one batch for every such row, packed as `spec additions` is — at most three rows plus `None of these` to a question, at most three questions to a box, a second box past nine; asked as written under any gear, since it asks what is built, not how.
**Surfaces:** question box; questions file; text form.
**Options:**

| label | consequence | offered when |
|---|---|---|
| {the departure} | {why it is there, or what is lost without it} | one option per tagged row, at most three to a question |
| None of these | each addition is removed, each departure follows the pattern, and each use of a part being removed takes the intended path | always — last, or first where it is recommended |

A row, `Builds on` rows included, follows the wording, the two lines, the scores and the confidence clause of `spec additions`. A ticked row is kept as planned; an unticked addition is removed, and an unticked pattern departure is rebuilt to follow the pattern. One the pattern cannot carry goes back to the owner with why. An unticked `Builds on` row is replanned onto the intended path, building it where needed, in slices where large. `None of these` ticked beside rows counts the rows. Where the asker recommends dropping every row of a question, `None of these` is listed first and recommended.

Each question's header is `Choices {n}`, numbered within its box; `{the pattern}` is the pattern the owner named to mirror, or what was asked where no pattern was named.

**Recommended:** drop each `Builds on` row and use the intended path. Recommend keeping a departure a source requires, since the ticket wins over the pattern, and any other row the asker judges a rare case. List the recommended keeps first together, or recommend `None of these` where there are none.
**With the owner away:** for any unanswered `Builds on` row, replan onto the intended path before dispatch. Apply the three owner holds before accepting any `Adds:` or `Departs from` row (→ agents-workflow.md § Owner-away runs). When it loosens a rule the owner set, leave an open owner question and hold the work the change names. Other rows that clear the holds stand as written and go on the run's list without a replan or extra read.
**Under a gear:** asked as written under any gear, since it asks what is built, not how.
**Under auto:** asked — the owner decides which proposed departures to keep.
**Long form:**

```
Which of these choices should be built as planned?
Before we build {the feature}, choose which planned additions, departures from {the pattern}, or uses of a part already due for removal to keep. For each part due for removal, the choices show the cheaper path and the intended path. {the departures}.
```

**This run:**

```
Plan departures, routine: {the feature} has {how many} choices about added behavior, departures from a pattern or use of a part due for removal.
```

### plan fixes

**When asked:** asked at a plan's approval in the `fastest — lighter checks` lane, when its review ran round 1 only and that round fixed a CRITICAL or HIGH finding in the plan; after the `cut candidates` and `plan departures` questions.
**Surfaces:** question box; text form.
**Options:**

| label | consequence | offered when |
|---|---|---|
| a second round on the fixes | the reader who led the review checks the fixes again in about {the first round's minutes} minutes while the build starts, and anything it finds is fixed before the code is checked | always |
| build now | the build starts on the fixes as written, and a gap they left shows only when the code is reviewed | always |

**Recommended:** `a second round on the fixes` where any fix changes what the built code must do — a rule it applies, an input it accepts or refuses, a contract other code relies on; `build now` where every fix changes only wording, a name or where something is written. The recommended option is listed first.
**With the owner away:** not asked; the second round runs beside the build, and a fix it does not mark closed goes on the run's list (→ agents-workflow.md § Gears).
**Under a gear:** not asked where the gear's plan review already ran its round 2, which re-read the fixes. Where it ran round 1 only, under `off`, or where the gear says ask me, follow the catalogue's rule for the current mode.
**Long form:**

```
Re-check the plan's fixes while it builds, or build on them as they are?
Nobody reads a plan's fixes before the build, and a gap they leave costs less to fix in the plan than in code. The first review round found {how many} serious problems: {each fix, in a few words}. Of these fixes, {how many} change what the code must do, not only how the plan says it.
```

**This run:**

```
Plan fixes, routine: the plan's one review round found {how many} serious problems, all fixed in the plan. The fixes are {each fix, in a few words}, and {how many} of them change what the code must do.
```

`{each fix, in a few words}` names every fix, about four words each and at most about 55 characters in all; a longer list shortens each fix, never drops one.

### full suite after merge

**When asked:** asked once at a close, after the closing commit, only where the repo sets `features.fullSuite` to `true` in `.claude/nightcrew-agents.json` and the run opens no pull request; with the flag off no stage runs the full suite and this is never asked.
**Surfaces:** question box.
**Options:**

| label | consequence | offered when |
|---|---|---|
| run it after the merge | every test runs once on {the default branch} after the merge, and a failure gets one fix and one more run | always |
| skip it | nothing more runs now; the next publish and the server's checks run every test later | always |

**Recommended:** `skip it` where the change touches no file on the repo's `fullChecks` list; `run it after the merge` where it touches one.
**With the owner away:** skip it, and the skip goes on the run's list.
**Long form:**

```
Run every test once on {the default branch} after this merge?
The whole test set can take many minutes, and each change was already tested where it was made. This feature changes {what it changes}.
```

**This run:**

```
Full suite after merge, routine: this feature changes {what it changes}.
```
