---
name: implementation-format
description: Format spec for docs/specs/{slug}/delivery/implementation.md — step blocks, end-of-run summaries, anti-patterns, consumers. Load when writing or reviewing an implementation file.
---

# Implementation File Format

Written by developer **as each step completes**: `docs/specs/{slug}/delivery/implementation.md`. A
solo spawned inside the run writes its own section of it (§ Solo Fixes, below).

**Section map (targeting index).** The file is a fixed head, a variable step region, and a fixed
tail (ADR-22 Extended):

| Part | Headings | Targeted by |
|------|----------|-------------|
| Head | the title line, `**Model:**` | read the first few lines |
| Solo fixes (only when a solo ran) | `## Solo Fixes`, right after the head, one `### Solo fix {n} — {date}` block per spawn | `grep '^### Solo fix '` |
| Steps (variable) | `## Step N — {step name}`, one per plan step, in plan order | `grep '^## Step '` |
| Range notes (variable) | `## Range note — steps {a}–{b}`, one per developer's range, right after that range's last step block (§ Range Notes) | `grep '^## Range note'` — the last hit is the newest |
| Tail (fixed) | `## Key Decisions`, `## Skills Used`, `## Carry-Over Findings`, `## KB Changes`, `## Unfinished Tests` (only when a block carries a `Test problem:` or `Unfinished:` line), `## Deviations from Plan`, `## Self-Review` (Fast lane only), the completion footer | `grep '^## '` — the step blocks match too; read past them |

Grep for the heading you need, then `Read` with `offset/limit` around it rather than reading the
whole file. A crash-resume reads the **last step block** to find where work stopped; a developer that
starts on earlier work reads the newest range note first (§ Range Notes).

`## Self-Review` appears **only on a Fast-lane run** (no reviewer agent), carrying the developer's
own verdict and evidence. It sits with the other tail sections, before the completion footer — the
footer is always the last line of the file. The architect's done-check and the team lead's close both
verify it exists on a Fast run, so it is required there and absent everywhere else.

```
# {Feature Name} — Implementation

**Model:** {your own model's exact id, self-reported from your system context — write "unknown" if unstated, never the model you were dispatched as; see agents-workflow.md § Artifact Formats}

## Step 1 — {step name}
**Files:** `full/path/to/File` — what changed and why; one line per file
**Skills:** {skill-name}, tdd — a skill this conversation loaded at an earlier step as `{skill-name} — loaded at step {n}` — or `None` with the plan's sanction
**Rules:** one entry per rule the step lists under `Satisfies:` — `{ruleName}: tested — {test file} › {test name}` | `{ruleName}: not testable here — {reason}` | `{ruleName}: disputed — Q{n}`; omit the line where the step lists none
**Decisions:** {kind}: implementation choices this step made that the plan did not specify — or `None`; `{kind}` is one word, business (what the customers or the company get or pay), product (what the user sees or can do) or technical (how it is built), and a line without it reads untagged
**Deviations:** what was done differently, and why — or `None`
**Test problem:** {test or build} — {the error | over the speed-up line} — {fixed, green on attempt 2 | fixed, not re-run | not fixed — tried: {what}}; one line per problem a step run showed, written even when attempt 2 is green, else omit the line
**Unfinished:** {files | build} — attempt {1|2} cut at {limit} s, or {test} timed out; only for a cut step run or a timed-out test — never a `Test problem:` line for it as well — else omit the line; one line per cut run
**Bug found:** {the symptom} — {the failing test or record} — {where it was}; only when this step met a bug it did not cause, else omit the line; one line per occurrence, so a block may carry several
**Rule now false:** {area}/{unit} {row id} — {why}; an approved register row this step made false because the plan wants the new behaviour, one line per row, else omit the line; the rule check reads it in this form
**Risk raised:** {why} — light lane only: where this step turned out riskier than its plan line says, else omit the line
**Step done:** {n} — written only by a seat job running on Codex, as the last line of each step it finished; the Codex job helper reads it and no other reader does

## Step 2 — {step name}
...

## Key Decisions
- The step blocks' Decisions lines, gathered — the choices a reviewer or a later reader needs

## Skills Used
| Step | Skill(s) invoked | Notes |
|------|------------------|-------|
| 1 | {skill-name}, tdd | |
| 2 | None | wiring-only step (plan: TDD no) |
| 3 | None — deviation: {reason} | mapped skill not invoked; reason documented |
| 4 | {skill-name} — loaded at step 1 | applied from the text this conversation loaded; not invoked again |

## Carry-Over Findings
| Title | Severity | For | Evidence | Note |
|-------|----------|-----|----------|------|
| {title} | low/medium/high | reviewer/architect | {one-line evidence} | {note} |

## KB Changes
| Entry | Action | What changed |
|-------|--------|-------------|
| `docs/kb/{area}/{entry}.md` | NEW/UPDATE | {brief description} |

## Unfinished Tests
- Step {n}: Test problem: {the line, as written}
- Step {n}: Unfinished: {the line, as written}

## Deviations from Plan
- Steps done differently, with reasons

*Status: COMPLETE — developer, {date}*
```

**One append per step.** A step block is written **once**, when that step completes (under a
`per-step` commit strategy, immediately before that step's commit). Never re-open the file to revise
an earlier block, and never spread one step's record across several edits — the churn this format
exists to remove was a measured 64 reads and 61 edits across 10 steps, nearly all of it spent
re-finding fixed per-topic sections to append a line to each. **Two writes amend that timing, and
nothing else does:** a step that meets a bug this developer did not cause writes its block early,
with a `Bug found:` line, before it hands back (the step is still in progress — it finishes that same
block when it resumes, and a fresh developer finishes it from the partial block); and a solo writes
its own block, any carry-over rows and, where the tail lacks one, their table, during the run (§ Solo Fixes).
A range note is no step block: it is its own append, made once at a range's last step (§ Range Notes).

**Flags the close gate reads.** Two flags are greped out of this file by name, so they must appear
here verbatim, not paraphrased: an **`M3 re-mine`** flag (a registry rule the change falsified whose
tests could not be updated in the same pass) and a **`Distill owed: {module} — {date}`** flag (a
module whose concept digest the change made stale). Write each on the `Deviations:` line of the step
that caused it, or in a tail section when it surfaces later. An `M3 re-mine` flag blocks the run's
close until discharged; a `Distill owed` flag becomes the module's `## Owed` row at the close and is
discharged by the summary drafted in the review and published at the close, or by the next feature that
touches the module — the rules are the Registry guardrail's and the close gate's;
this format only fixes where they live.

**What a step run leaves for the end.** Every problem a developer's step run shows
(`developer.md` § The step test rule) — a failing test, a failed build, a test over the speed-up
line — is one `Test problem:` line, fixed or not, with what was tried. A step run whose record reads `reason: "timeout"`, or a test in its
`timed_out` list, is not finished rather than red: it writes one `Unfinished:` line, naming what was
cut and the limit, and no `Test problem:` line. At the end of the run the developer gathers every
such line — a solo block's `Unfinished:` lines included — into `## Unfinished Tests`, the way Key
Decisions is gathered, without reopening an earlier block; the section is absent when there is
none. Its readers take each entry as not verified at the step: the close's runs, CI, the full run after
the merge where `features.fullSuite` is on, and the solo either sends a red to, start from them.

**A fix round has no step of its own.** When the reviewer returns findings, every step block is
already closed and there is no current step to append to. Add one `## Fix Round N` block in the step
region, after the last step block and its range note, with the same four fields — `Files:` names what the fixes touched,
`Deviations:` records any other finding you did not act on and why — plus the round's `Test problem:` and
`Unfinished:` lines as a step block writes them, `**Left out:**` lines and `**Class checked:**` lines. Each
finding you weighed and left out — between the round's bar and its always-fix line (→ agents-workflow.md § Fix rounds) —
gets one `**Left out:** {fix-list row}: later | drop — {one-line reason}` line; a row at or above the
always-fix line, or a done-check item, is never left out, and listed here it stays open. Each finding the round fixed gets one
`**Class checked:** {fix-list row}: {the search, as run} — {siblings fixed | none found | listed: {where}}`
line: the search for the same flaw in sibling code, not only the line the finding cited. A round
that fixed only done-check items (a missing step, a skill slip, a test slip) writes one
`**Class checked:** none — {why}` line, and a round that fixed no finding writes
`**Class checked:** none — every finding left out`. A `Fixes applied` hand-back whose round block lacks them is
sent back once. Never rewrite the original step blocks
to make them look as though they had been right the first time: the sequence of what was built and
what was corrected is what a resume and a re-review both read. A bug met in a fix round that this
developer did not cause goes on a `Bug found:` line in that round's block, never in a closed step
block. A round dispatched as `Hand-up {n}` — the fix round that carries an architect's ruling on a
solo hand-up (a solo's `too big`, or any other case the coordinator forwards to the architect that
way), outside the fix-round cap — is headed `## Fix Round Hand-up {n}` in place of the
cycle number.

**Required sections.** Every implementation.md carries a `## Step N` block for **every** plan step,
plus `## Key Decisions`, **`## Skills Used`** (a per-step table — never omit it), `## Deviations from
Plan`, and the completion footer. `## Skills Used` is a **required section**, not optional: the
architect's done-check treats its **absence as a hard Fail** (it scores skill conformance against
`.claude/audit/skill-invocations.log` and uses this section as the corroborating cross-check), so a
missing section leaves the gate nothing to cross-check and fails structurally. `## Carry-Over
Findings`, `## KB Changes` and `## Unfinished Tests` are included when they have content.

The tail sections are **end-of-run summaries**, written once when the implementation is done — they
gather what the step blocks already recorded, for a reader who wants the whole run at a glance —
`## Carry-Over Findings` also takes every solo block's `Left:` items (§ Solo Fixes). The
two per-file inventory sections this format used to require at the end (Files Created / Files
Modified) are **dropped**: each step block's `Files:` line already carries that, in plan order, next
to the work that caused it.

**Completion footer.** The final line above is written exactly once — when the implementation
round is genuinely done (all steps, verification run). While work is in progress the file ends
without it. The footer is how the artifact **self-certifies**: the team lead trusts the footer,
not the completion message, so a stranded message costs nothing (ADR-17).

## Range Notes

At the last hand-back of its range — "range complete", or "ready for Step 1" — a build developer
appends one range note right after its last step block: before that step's commit where steps are
committed, and before the tail where the same hand-back writes it. It is short, appended and never
rewritten; each range adds its own, and a fix round's block goes after it, in the step region.

```
## Range note — steps {a}–{b}
**Done:** the plan steps built so far, this range's and every earlier one's
**Files:** each file this range created or changed — paths only, one line
**Open:** each unfinished or failing test, bug found, or deviation a later step must know, with its step — or `None`
**Carried:** whatever the note before this one left open and is still open — or `None`
```

It carries no `**Decisions:**` line: the decisions stay on the step blocks, where the decision reader
looks for them. The next developer reads the newest note and the blocks after it first, and an earlier block
only where its own work builds on it (`developer.md` § Plan Workflow — Two Phases). No check looks for a range note: a missing one
changes only what the next developer reads.

## Solo Fixes

A solo spawned inside a feature's run — for a red run on the handover ladder (the handover's tied run, or a run at close), for a red full run after the merge (where `features.fullSuite` is on), for a merge-in conflict at close, for a bug a developer met and did
not cause, for a rule ruled `code wrong` with no fix round open, or after the closing commit for the timed-out tests the change did not touch — records its work here, never in a step block. The section sits **immediately after the
head, before the first step block**: a developer's step blocks are appended at the end of the file,
so they never land after it, mid-build or at close. The first solo creates the section; each later
solo inserts its block inside it, after the last solo block. Solo appends its own model id to the
`**Model:**` stamp, as any writer of the file does.

```
## Solo Fixes

### Solo fix {n} — {date}
**Failure:** the failing test or record, the developer's `Bug found:` line, the rule and its ruling, or the timed-out tests, as given
**Cause:** what made it fail
**Approach:** what it will change — written before the first edit
**Files:** `full/path/to/File` — what changed; one line per file
**Class checked:** other places with the same flaw — fixed, or listed
**Verify:** each fast call it ran, as run — and its outcome: green | red | unfinished
**Unfinished:** {files | whole unit run} — cut at {limit} s; only when that call was cut at its limit
**Slow kept:** {test} — {reason}; only for a test its one speed-up try left over the speed-up line, one line per test
**Left:** each listed instance or follow-up, one per line — or `None`
**Verdict:** fixed | too big | not caused here — {for `not caused here`, the act that would clear it}
```

**The verdicts.** `fixed` — it made the change its approach named. The fast calls' outcomes are
recorded apart, on `Verify:`, and the coordinator routes on them (`team-lead.md` § Message Handoffs (you are the hub)):
mid-build, green stands, red resumes the solo once and then goes to the architect, unfinished is left
to the close's runs. On the handover ladder the solo's proof is one call by name over every failed test file, with no tied call
after it, and the stage's second pass follows whatever it shows: that pass decides, and at its cap the stage
ends not verified (→ agents-workflow.md § Red runs); a failure that cannot be named, or a by-name run cut at
its limit, is left to that pass. `too big` — the fix is outside
solo's size rule, or would change something the plan or the spec decided; nothing is left half-done,
and a `questions.md` entry to the architect points at the block. `not caused here` — the failure is
real but nothing in this feature's change caused it (a default branch that moved, the environment, a
test that fails only sometimes for a reason outside the feature), and the block names the act that
would clear it.

**Written during the run.** A solo block is written by its solo before the hand-back — the
`Approach:` line before the first edit. A solo resumed with a new record (a red on its own fast call,
or a red proof on the ladder — its next attempt) keeps its `{n}`: it appends an `Attempt {k} — {date}` part, `{k}` the attempt's number, to its own block
— that bold line, then the fields from `Failure:` to `Verdict:` for the new record — and hands back
with the same `{n}`; the block's last `Verdict:` is the one that stands. Its `Left:` items reach
`## Carry-Over Findings` so the readers that must disposition that table see them: where the table
already exists, solo appends one row per item itself; where the tail is already written without it (a
red at handover or at close after the last developer finished), solo adds the table to the tail, before
the completion footer, holding its own rows; otherwise the developer who writes the tail gathers every
`Left:` line into it, as `Unfinished:` lines are gathered. Either way the row's
Note cell opens `solo fix {n} —`, which names its source.

## Anti-patterns

- **"Updated file" without explaining what changed.** Every `Files:` entry states what changed and why — not just that the file was touched.
- **Omitting deviation reasons.** Every deviation needs a reason. "Plan said X, did Y" is incomplete — add why Y was better or necessary.
- **Listing files without linking to plan steps.** A file belongs to the step block whose work touched it. If a file was touched that no plan step required, say why on that block's `Deviations:` line.
- **Writing all at once at the end.** Update implementation.md after each step completes — not all at the end. Enables resume-from-timeout and gives architect incremental visibility.
- **Re-opening the file to revise a finished block.** A completed step's block is done. Something learned later about an earlier step goes in the current step's block or a tail section — reworking old blocks is exactly the read-then-edit churn the step-block shape removes.
- **Empty or missing Skills Used section.** Every step gets a row — the skill(s) actually invoked, or loaded at an earlier step (`loaded at step {n}`), or `None` with the plan's sanction (`TDD: no`, `Skill: None`; on a light-format plan, the step line's `None` and no `TDD: yes`) or a documented deviation reason. The architect's done-check verifies this table against the plan's Skill Mapping — a light-format plan's step lines, where it has no table; a mapped skill silently skipped is a Fail finding.
- **Missing operator-owed callout.** When a step fired a plan-sanctioned fallback (live connection/credential unavailable at build time), its step block carries an explicit `OPERATOR ACTION REQUIRED` note + the helper script path — the fallback is a valid deviation only with that documentation.

## Consumers

| Agent | What they read | Impact of stale data |
|-------|---------------|---------------------|
| Architect | The step blocks (files, decisions, deviations, and `Rules:` for the report-only rule count) plus `## Skills Used` against the plan's Skill Mapping; `## Unfinished Tests` as not verified at the step — the close's runs, CI, the full run after the merge where `features.fullSuite` is on, and their solo start from it; `## Solo Fixes` as work done outside the plan's steps, never a step | Done check misses gaps or falsely fails |
| Reviewer | All sections, especially `## Carry-Over Findings`; `## Solo Fixes` as code in the diff no step block names; `## Unfinished Tests` as not verified at the step — the close's runs, CI, the full run after the merge where `features.fullSuite` is on, and their solo start from it | Reviewer misses developer-flagged risks, reads a cut step as verified, or leaves a solo fix unread |
| Developer (resume) | The last `## Step N` block, to find where work stopped; a developer on earlier work, the newest `## Range note` and the blocks after it | Duplicate work or missed steps on resume |
| Developer (fresh fix round or hand-up) | The round's fix list, `## Solo Fixes` for what a solo already found and changed, the newest `## Range note` and the blocks after it, and an earlier step block only where its fix row builds on it | Re-investigates a bug a solo already diagnosed, or undoes its fix |
