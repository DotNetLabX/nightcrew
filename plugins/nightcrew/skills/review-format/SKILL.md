---
name: review-format
description: Format spec for the review artifact — severity ratings, verdict, findings, evidence table. Load when writing or consuming review.md.
---

# Review Format

The two checks after a build run **at the same time**, so each writes its own file:

- **`done-check.md`** — the architect's done check (Step 1): step dispositions, process slips and one PASS/FAIL verdict per check. Only the architect writes it, or its dispatcher persists a Codex check (→ codex-dispatch.md § Done check).
- **`review.md`** — the reviewer's code review (Step 2) and its re-reviews, plus the coordinator's fix list for each round and, on the light lane, its risky-steps line. Severity findings and one verdict per review section — APPROVED, COMMENT or REQUEST CHANGES; APPROVED and COMMENT both satisfy the reviewer-verdict condition of the close predicate.

Six sibling verdict files are sanctioned beside `review.md` and no others (`plan-review.md` does NOT exist): `done-check.md` at the architect's seat; `review-codex.md`, `review-second.md` and, under a gear that adds a third reader, `review-third.md` at the reviewer seat; `review-critic.md` and `review-critic-codex.md` at the critic seat. The critic writes no file; the persona persists its message to `review-critic.md` under the critic-round layout (→ agents-workflow.md § Critic rounds).

**Section map (targeting index).** The fixed top-level headings agents target for a section read (ADR-22 Extended): in `done-check.md`, `## Step 1 — Done-Check` with one `### Check {k}` block per check; in `review.md`, `## Step 2 — Risky steps` (the light lane only, ahead of the first review), `## Step 2 — Code Review` (the first review), `## Step 2 — Re-review (cycle {N})` (and its round-less forms, `(solo fix {n})` and `(hand-up {n})`), `## Step 2 — Fix list, cycle {N}` (and `## Step 2 — Fix list, hand-up {n}`) and `## Step 2 — Merge, no fix round`. Grep `^##` for live line numbers, then `Read` with `offset/limit` around the section you need rather than the whole file.

The team lead greps **named sections**, not bare `Verdict:` lines, to avoid stacked-verdict ambiguity.

**Past features:** a feature closed before this release keeps its done check as a `## Step 1 — Done-Check` section inside `review.md`; readers fall back to that section only when `done-check.md` is absent.

## Review Checklist

### Step 1: Done check (architect, no code reading, writes `done-check.md`)
- Every plan step has a corresponding implementation.md entry
- No plan steps missing or silently skipped
- Reported deviations have reasons
- No unexpected files or scope creep
- Skill-conformance evidence (`.claude/audit/skill-invocations.log`): a log **absent entirely** — the file missing from both the local and the main-checkout `.claude/audit/` — is a **disclosed evidence gap**, scored per the architect done-check, not a Fail. An **empty scoped window inside an existing log** is NOT the absent-file case and keeps the normal Fail disposition
- On the light lane, a light-format plan's step is graded on its outcome and its acceptance evidence, never its approach; a test acceptance with no fast record naming its test is a `test slip — step {n}: no acceptance record` (the grading is the architect's Step 1 done check)

### Step 2: Code review (reviewer, reads implementation)
- Each plan instruction has corresponding code that matches
- Referenced patterns and skills were followed
- Naming conventions match coding standards
- Comment noise: narration/rationale comments that restate what the code shows, or history in a comment (feature or bug ids, review rounds, dates) — LOW, MEDIUM when pervasive; exempt: constraint comments, `[{unit} BR-n]` tags, tooling suppressions (e.g. `// Stryker disable`), conventions-mandated forms.
- The run record the brief names is cited in its state — the handover's tied-run `pass` for the reviewed tree (no complete run is made before the merge), the newest complete `pass` for that tree where one exists, `running` (a gear's complete run beside the review, not landed yet), `undeclared` (no `unit` role), or a follow-up's producer record (`not verified at this round` when cut or missing); never re-run the whole suite to stand in for it
- Platform-conditional check: **a green suite proves the code works on your platform, nothing more.** Grep the diff for `process.platform` (or any OS/filesystem-conditional) in shipped code; for each hit, force the branch to the other side and re-run the affected test files by name (`--files`) before approving — tests that spawn the script inherit the author's OS and cannot tell "correct" from "correct here". Authoring-side mirror worth filing as a finding: a platform-conditional normaliser's consumers must each declare which side they need — folding is right against well-known names, wrong against paths the user supplied, and the two must not share a helper silently
- Concurrent-append discipline: **a read-before-write rule makes your read atomic with your write, never with the other agent's** — so two agents can each obey it and still collide. Two measured shapes: a string-anchored `Edit` resolving *inside* another checker's still-open block, and a sequential id claimed from a shared register that a peer commits first. Re-read the file's true end immediately before appending; prefer one `## Pass {X}` region per checker, else serialize appends through the team lead. No two shipped checkers share this file — the done check and the second reader each write their own sibling, and a Codex verdict is persisted by the session that dispatched it — but the coordinator's fix list now lands while checks are still running, so the case is live for it: the coordinator writes the fix list only after the primary's Step-2 section is complete. Reordering afterwards is not the fix, it edits another checker's artifact
- Plan-mandated tests are executed under a filter that *includes* them — a green baseline that *excludes* a required test (e.g. a `--filter Category!=Integration` run when the plan mandates an `Integration`-tagged test) says nothing about that test and can hide it shipping RED. Run the mandated test by name; and verify a tagged test's *actual* dependency before deeming it un-runnable (an in-process integration test with no live dependency still runs)
- No new patterns invented
- Business/domain rules enforced at the architectural layer the project's conventions specify (not leaked into transport/handler code)
- Deviations flagged with verdict: plan wrong or code wrong
- Security: no hardcoded secrets, inputs validated, no injection vectors
- Logic: all branches reachable, no off-by-one, null handling correct
- Performance: check for performance anti-patterns per loaded conventions
- Data-loading depth: when logic accesses nested/related data, verify the data layer actually loads it to that depth — missing loads cause silent null/zero results, not runtime errors
- Boundary tests for threshold logic: when code uses `> N` / `>= N` conditions, verify tests exist at exactly N and N+1
- Negative-assertion gates traced: a "X is never called" / "no regression" / `CallCount == 0` assertion is a real gate **only** if a reachable path exists from the exercised entry point to X in the test wiring. Trace the spy / captured dependency before trusting the negative — a spy on a dependency the path never invokes asserts nothing (a vacuous test that passes for the wrong reason)
- Skill mapping verified: any "None" disposition in the Skill Mapping was warranted (no existing skill actually covers the step)
- `Satisfies:` traceability (where present): for any plan step carrying a `Satisfies:` annotation (an `AC-n`, an ADR unit, or a `{ruleName}` from the slug's rule list), verify the implemented code actually traces to that target — the defense against intent drift (code that runs but does the wrong thing). This is a **where-present** check, not a mandate: a step without `Satisfies:` is not a finding (the annotation is optional and existing plans predate it), and plan-level coverage of the rule list's behaviour rows is the architect's duty and the plan critic's check — never a review finding
- Relocation/refactor moves: verify at least one moved or "verbatim-adopted" block **mechanically** (`diff` against `git show {pre-commit}:{path}`), never by reading both copies — a verbatim-move claim from the developer or a prior pass is a relayed fact, and single-word qualifier drops survive prose reading but not a diff
- Producer/consumer literal check: when the change adds a parser for a contract string (a stamp line, a required heading, a tag grammar), grep that literal across the shipped prose the *producing* agent reads, and close the round trip by instantiating the producer's documented template **by hand** — never by running the parser's own fixture, which can agree with the parser while the shipped template disagrees with both. A literal living only in the parser and its test fixture is an unreachable check however green the suite (the vacuous-gate class — `rules/on-demand/engineering-discipline.md` § Failure-mode direction)
- Mutation evidence scored, not read: when the record cites a mutation sweep as its sanction (e.g. for a retro-fit step that skipped red-first), run your own battery instead of accepting the count — an author's mutants are drawn from the branches the author already reasoned about, so the sweep systematically misses scope decisions and rulings that arrived after the matrix was written. **Scale: a handful, 3–10** — enough to sample independently, never a full mine (`mine-oracle-strength`, in `nightcrew-miner`, is the blind-battery instrument; this is not it). **Aim** at the guards encoding *ratified rulings* — answered questions, scope decisions, exclusions — rather than the verdict rows the author's matrix already covers, plus the code the fix itself added. **Run it with `mutation-run.js`** (beside `verify-run.js`), manifest and report in your scratch folder — one entry per mutant: `id`, `file`, exact `find` and `replace`, its `tests`; `--link` a git-ignored folder such as `node_modules`. It works in a scratch copy of the tree as reviewed, never the files under review, refuses an absent or repeated anchor, subtracts the baseline's failures, and **counts a kill only where a node test fails an assertion** — a timeout, load failure or thrown error is never a kill; its scores hold for the host it names. Other runners' mutants read `unscored`: score them by hand by the same rules. Keep a pre-fix copy — a free differential oracle for "did this fix flip any exit code?". Re-run **per fix cycle**; pick the class the round calls for — deletion finds missing guards, refinement (swap an exact key/lookup for a heuristic one) finds guards whose *precision* is unasserted, **set membership** (remove one member of a policy set the tests iterate — a `for (const k of SET) assert(...)` loop pins no membership at all), **threshold boundary** (N−1 for every `>= N`; a fixture sitting exactly at N says nothing about N−1), and — on a **fix cycle** — **one constraint at a time**: drop each claimed pin singly, require each mutant to die on its own, then mutate the original bug **back in** to prove the regression test prevents rather than describes it (a pin dying only under the blanket widening is a guard rail, not a discriminator). **Aim at the function that spends a ratified constant, never the constant** — a constant asserted by name reads as coverage, which is what makes the gap invisible.
- Causal-finding grammar: a finding asserting *causation* (a diagnosed defect mechanism — "X causes Y") names the mechanism — the variable/path that produces the failure — or its causal attribution is tagged **`correlation-only`** and capped at MEDIUM. Carve-out: a **directly-observed** CRITICAL/HIGH impact (data loss, security, silent incorrect output) keeps its severity floor even when the mechanism is unproven — file the impact at full severity and route the unproven attribution to Open Questions; never collapse both into a non-blocking MEDIUM

## Severity Ratings
- **CRITICAL**: Security vulnerability, data loss risk, fundamentally wrong approach. Blocks merge.
- **HIGH**: Logic error, missing error handling, plan deviation without justification. Should fix.
- **MEDIUM**: Suboptimal pattern, minor inconsistency. Consider fixing.
- **LOW**: Style preference, minor improvement. Optional.

## Origin (causal classification)

Each finding carries an **Origin** alongside its Severity — *where the defect was introduced*.
Severity says how much it hurts and Confidence how sure you are; Origin says where the *process*
leaked, so a recurring class of finding points at the stage that should have caught it. It never
changes the verdict — it is a tag, not a gate.

| Origin | The defect's root | Routes to |
|--------|-------------------|-----------|
| **requirements** | The spec / acceptance criteria asked for the wrong thing, or didn't ask. Fixing only the code leaves the spec wrong. | PO / user (via team lead) |
| **design** | The plan or architecture is the root; the code faithfully implements a flawed plan. | Architect, not developer |
| **implementation** | The code diverges from a correct plan. The default developer-fix path. | Developer |
| **external** | A dependency, platform, or upstream contract is the cause (a library bug, a Claude Code platform change, a sibling service). | Often a follow-up, not a same-cycle fix |

A finding whose origin is genuinely unclear defaults to **implementation**. The architect's Step-1
done-check dispositions are not findings and carry no Origin — Origin is a Step-2 finding field
(and applies to any standalone remediation finding written in the same block).

## Confidence Score (0–100)

Each finding carries a numeric **Confidence** (0–100) — how sure you are it is real and correctly
diagnosed. It bands onto the categorical labels the checklist and self-audit use:

| Score | Band | Basis |
|-------|------|-------|
| 80–100 | HIGH | Hard evidence — file:line, confirmed behavior, a reproduced failure. |
| 50–79 | MEDIUM | Likely, but the developer may hold context you don't. |
| 0–49 | LOW | A hunch, not a finding. |

**Report cutoff — ≥80.** Only findings scoring **≥80** belong in `## Findings` as asserted
findings. A finding below 80 is **moved to `## Open Questions`** — surfaced for the developer to
confirm or refute, **never silently dropped**. The point is to keep a genuine-but-uncertain CRITICAL
(say a security risk you're only 70% sure of) visible as an Open Question rather than asserting it
at full severity or losing it.

**Causal-attribution grammar (not a second threshold).** A finding asserting *causation* names its mechanism — the variable/path producing the failure — or the causal attribution is tagged **`correlation-only`** and capped at MEDIUM; a **directly-observed** CRITICAL/HIGH impact (data loss, security, silent incorrect output) keeps its severity floor (impact filed at full severity, unproven attribution routed to Open Questions). This is a *grammar* requirement, not a number: the ≥80 cutoff above remains the **sole** thin-evidence threshold.

## Verdict
- **APPROVED**: Nothing open — no finding at any level.
- **REQUEST CHANGES**: Any CRITICAL or HIGH issue present.
- **COMMENT**: Only MEDIUM/LOW, no blockers.

APPROVED and COMMENT both satisfy the reviewer-verdict condition of the close predicate; REQUEST CHANGES holds the close.

## Review Output Format

The done check writes `docs/specs/{slug}/delivery/done-check.md`; the code review, each re-review, the coordinator's fix list and its light-lane risky-steps line write `docs/specs/{slug}/delivery/review.md` — with one carve-out: a reviewer dispatched as a **second reader** (the first review, or a follow-up whose `Covers:` lists steps) writes the same Step-2 content to `review-second.md` instead, appending a new `## Verdict:` section per round, and the coordinator merges every reader's findings into the fix list. A **third reader** (the first review only, under a gear that adds one) writes the same way to `review-third.md`. A second or third reader promoted to primary after Codex dropped writes that round's `review.md` section itself and re-heads its own section in its own file to `## Promoted to primary — round {n}`. Where Codex is the code review's primary, the reviewer is always that second reader, and the session that dispatched Codex writes the Step-2 section from Codex's verdict (below).

**`done-check.md` (architect writes):** one `## Step 1 — Done-Check` heading, then one `### Check {k}` block per check, newest last. The newest block **with a completion footer** is the current verdict; a block without one is still in flight. A re-check re-checks only what the check it names failed — except a re-check after a hand-up, which scores the steps built or redone and the plan change its dispatch names, so an earlier PASS never leaves it empty. A Codex check — where a repo names Codex as its done check — carries three lines of its own, written by the session that dispatched it: `**Model:** codex`, `Checker: Codex — persisted by {session}`, and the footer `*Status: COMPLETE — Codex, persisted by {session}, {date}*`; its form is in codex-dispatch.md § Done check.

```
## Step 1 — Done-Check

### Check {k} — {date} — {after the build | after fix cycle {N} | after hand-up {n}}

**Model:** {your own model's exact id, self-reported from your system context — write "unknown" if unstated, never the model you were dispatched as; see agents-workflow.md § Artifact Formats}
**Re-checks:** check {j}        ← a re-check only

| Step | Disposition | Notes |
|------|-------------|-------|
| 1 — {step name} | Implemented / Deviated / Missing / Superseded / N/A | {reason if not Implemented} |
...

**Process slips:**              ← omit when none
- skill slip — step {n}: {skill}
- test slip — {the raw command as logged}
- test slip — step {n}: no acceptance record     ← the light lane only

**Rules:** {n} listed behaviour rules without a disposition · {n} `tested` rules whose named test does not exist
{plan-hygiene or evidence-gap notes, if any}

**Verdict: PASS** (or **Verdict: FAIL — {the failed steps and slips}**)

*Status: COMPLETE — architect, {date}*
```

**Fix list (coordinator writes, in `review.md`):** the coordinator opens one section per round when the round opens (→ agents-workflow.md § Fix rounds), after the primary's Step-2 section. Every item is a numbered list row — never a `### [SEVERITY]` heading, which the verdict-integrity gate reads as an open finding — naming its source or sources (`done check`, `rule check`, `reviewer`, `second reader`, `Codex`); an item several readers reported is listed once. Failed steps first, then process slips, then the rule check's `code wrong` rulings (`team-lead.md` § Close Gate, item 1), then review findings. A `code wrong` row is always in and carries no level; it makes no follow-up review due by itself, since the rule check's re-check before the summary reads every `code wrong` row again. The `Bar:` line under the heading names the round's bar and its always-fix line, both read off the round table (→ agents-workflow.md § Fix rounds): only the items that reach the bar are numbered above the follow-up line, and a finding between the two lines is the developer's to weigh. Where readers disagree on a finding's level, its row carries the settlement in the level brackets with a one-line reason — `[MEDIUM — contested LOW/MEDIUM: {reason}]`. The in-bar rows close with the **follow-up line**, the one place both pipelines decide whether a follow-up review is owed:

```
## Step 2 — Fix list, cycle {N}
Bar: {the round's bar} · always fixed: {the round's always-fix line}

1. step {n} — missing (done check)
2. skill slip — step {n}: {skill} (done check)
3. test slip — {the raw command as logged} (done check)
4. code wrong — `{area}/{unit}` {row id}: {the rule, in a few words} (rule check)
5. [HIGH] {finding title} — `path/to/file:line` (reviewer, second reader)
6. [MEDIUM — contested LOW/MEDIUM: {reason}] {finding title} — `path/to/file:line` (Codex, reviewer)
...

Follow-up review: due — covers steps {list | none}    (or: Follow-up review: none due; on the last fix: Follow-up review: none due — last fix)

**Under the bar — recorded, not fixed:**
7. [LOW] {finding title} — `path/to/file:line` (second reader)
...
```

Items below the bar follow the follow-up line, under the bold line `**Under the bar — recorded, not fixed:**` — a bold line, never a heading, so it stays out of the section map — as numbered rows `{n}. [LEVEL] title — file:line (source)` that continue the list's numbering. The developer reads the block and never fixes it; open questions keep their own place and never go in it. Omit the block when nothing sits under the bar.

**The list is written in instalments.** Rows a check that lands after the round opened adds go under the bold line `**Added when {check} came in:**` — a bold line, never a heading, so it stays out of the section map and every reader that counts the file's headings — continuing the list's numbering; a raised level is edited in its own row, in the contested form; an item the working-tree check found already fixed goes to the under-bar block as `fixed in round` — a CRITICAL or HIGH excepted, which stays a row marked `fixed in round` and keeps the follow-up due — and is listed in the summary's Notes as fixed, never in the carry-over row. The follow-up line and the under-bar block are written last, when the round ends; until then the list has neither, and the developer works every row, weighing those between the `Bar:` line's two lines.

The follow-up is **due** when the list holds a failed step or a skill slip (a step built or redone in the round), or the review asked for changes; the line then names the built or redone steps, or `none`. A row whose contested range reaches HIGH counts as HIGH, and `pipeline-gate.js` refuses `due` where none of these conditions holds. It reads `Follow-up review: none due` when the round's done-check items are test slips only and the review approved. On the last fix it reads `Follow-up review: none due — last fix`, whatever the list holds (→ agents-workflow.md § Fix rounds). "The review asked for changes" means a `REQUEST CHANGES` — a CRITICAL or HIGH open: a round whose items are all leveled findings below that, with no step built or redone, reads `none due` whichever check raised them, a COMMENT or a Codex NO-GO over MEDIUMs included. Any merge that leaves nothing in the round's bar is a `## Step 2 — Merge, no fix round` section instead, carrying the merged verdicts; it may carry the under-bar block.

**A hand-up fix list** — the coordinator's one-item list carrying an architect's ruling on a solo hand-up (a solo's `too big`, or any other case the coordinator forwards to the architect that way) — is headed `## Step 2 — Fix list, hand-up {n}`, holds the single row `1. solo fix {n} — ruling questions.md Q{m}` and no `Bar:` line, and is never counted against the fix-round cap. When `review.md` does not exist yet (a hand-up before the first code review), the coordinator creates it holding just this section; the first code review later adds its own section by its normal append.

**Risky steps (coordinator writes, in `review.md`, light lane only):** before the first light code round the coordinator runs the risk recheck and writes the one line it prints as the `## Step 2 — Risky steps` section, ahead of `## Step 2 — Code Review`; where `review.md` does not exist yet it creates the file holding just this section. It is written once and never repeated on a follow-up. The line, as the recheck prints it:

```
## Step 2 — Risky steps

Risky steps: Step {n} ({source}; {source}), Step {m} ({source}), item {path} ({kind}) · Unplanned: {path}, {path}
```

Risky steps come first, in plan order, each with every source that holds, separated by `; `: `kind: {id}` — a file the plan step's own `Files:` names matches a sensitive-path kind; `architect` — the plan marks the step `Risk: risky`; `developer` — its `implementation.md` block carries `Risk raised:`; `recheck: {id}` — a file the step itself changed matches a kind, and none of the other three holds; `recheck: shared with Step {n}` — none of those four holds, but the step shares a changed file with a risky step, `{n}` being the first such step in plan order. Sharing repeats until no further step becomes risky, so a step made risky by sharing passes it on. Kind ids are `migration`, `security`, `secrets` and `dependency`, several comma-joined in that order. Then each risky item — a changed file no step names that matches a kind — and, after ` · Unplanned: `, the changed files no step names that match nothing. `none` stands for an empty part (`Risky steps: none · Unplanned: none`). A failed recheck replaces the whole line with `Risky steps: recheck failed — {why}; every step treated risky`. The second reader is briefed from this line and the main reader reads the whole change, the `Unplanned:` files included (→ architect.md § Light Lane (standalone only)).

**Re-review (reviewer writes — or, on the Codex pair, the dispatching session):** every re-review is appended as its own section, with Edit, never by rewriting the file — the first review's findings stand, and a whole-file write would put them beside a later APPROVED:

```
## Step 2 — Re-review (cycle {N})

Covers: the round's changes; steps built or redone: {list | none}.
**Model:** {your own model's exact id}

## Verdict: APPROVED | REQUEST CHANGES | COMMENT

{findings, evidence and footer in the Code Review layout below}
```

**A round-less follow-up.** A follow-up review that no fix round preceded — a solo fix, or a hand-up developer's work, made after the first review started — is dispatched `Re-review after fixes. Solo fix {n}. Covers: …` (or `… Hand-up {n}. Covers: …`) and appended — by the reviewer or, on the Codex pair, the dispatching session — as `## Step 2 — Re-review (solo fix {n})` (or `## Step 2 — Re-review (hand-up {n})`) in the same layout. It is never counted as a fix cycle; the cycle form stays for every fix round. A solo fix made for a red at the close's runs — or a hand-up after it — takes no follow-up review: the re-run decides, and `summary.md` Notes lists the fix as fixed at the close run, not reviewed. One made for a `code wrong` rule with no round open takes none either: the rule check's next re-check decides, and Notes lists it as fixed at the rule check, not reviewed.

`## Step 2 — Code Review` is the first review and is never rewritten.

**Step 2 — Code Review section (reviewer writes — or, on the Codex pair, the dispatching session):** a section persisted from a Codex primary keeps this layout, puts the provenance line `Primary: Codex — {GO | NO-GO}, persisted by {session}` under its verdict, and writes `**Model:** codex` plus any model the job reported — never the persisting session's own model (→ codex-dispatch.md § Code-review seat).

```
## Step 2 — Code Review

## Reviewed By
[Who performed this review: reviewer, /review (skill), an external review tool, or a combination]
**Model:** {your own model's exact id, self-reported from your system context — write "unknown" if unstated, never the model you were dispatched as; see agents-workflow.md § Artifact Formats}

## Verdict: APPROVED | REQUEST CHANGES | COMMENT

## Pre-commitment Predictions
- [What you expected to find vs what you found]

## Findings

### [SEVERITY] Finding title
**File:** `path/to/file:line`
**Origin:** requirements | design | implementation | external
**Issue:** What's wrong
**Fix:** Specific suggestion
**Confidence:** NN/100
**Rule now false:** {area}/{unit} {row id} — {why}; only where the change makes an approved register row false, in this form: the rule check reads it

## Positive Observations
- [What was done well]

## Gaps
- [Edge cases or paths not covered]

**Beyond the limit:**
- {the way round} — {the words of the plan's limit that rule it out}

## Open Questions
- [Low-confidence findings moved here by self-audit]

## Evidence
| Check | Result | Command | Output |
|-------|--------|---------|--------|
| Run record | pass/fail/running/undeclared/not verified at this round | the record the brief names | {path · verdict · when} |
| {test file} | pass/fail | `verify-run.js --profile fast --files {file}` — one row per named file run to prove a finding | [summary] |

*Status: COMPLETE — reviewer, {date}*
```

**The `Beyond the limit:` list** appears only where the plan's header carries `**Limit:**` and a reader has items for it, in the Step-2 section of any review file, each reader in its own. It is a bold line and its items, with no `###` heading and no severity, so no gate reads it as a finding, and it takes no fix-list row. Where one reader lists an item and another levels it, the level stands.

**Completion footer.** Each writer ends its own block with `*Status: COMPLETE — {role}, {date}*`
when it is done — the architect each `### Check {k}` block (a Codex check's dispatcher writes
`*Status: COMPLETE — Codex, persisted by {session}, {date}*` in its place), the reviewer the Code Review section
and each Re-review section. The
footer is how the artifact **self-certifies**: the team lead trusts the footer, not the
completion message, so a stranded message costs nothing (ADR-17).

## Anti-patterns

- **Findings without file:line evidence.** Every CRITICAL or HIGH finding must cite an exact file path and line number. "The handler doesn't validate input" is not a finding — `src/area/Thing.ext:42` is.
- **Severity inflation.** Style preferences, naming choices, and minor inconsistencies are LOW by definition. Flagging them as HIGH inflates the fix burden and trains the developer to ignore severity ratings. When in doubt, write it as LOW or move to Open Questions.
- **Approving without citing the run record.** "Should work" is not evidence. Every approval cites the run record the brief names in the Evidence table; an approval citing none is grounds for REQUEST CHANGES on the review itself. Re-running the suite is not evidence the record lacks — it is the duplicate run the record exists to remove.
- **Rubber-stamping fix cycles.** On cycles 2 and 3, re-check the areas adjacent to each fix — not just the exact lines changed. A fix that introduces a regression in a nearby call site is still a failed review.
- **Writing a critic verdict to review.md.** The critic returns findings by message only — it does not write to any file. Do not create `plan-review.md` — that file does not exist in the Nightcrew artifact model.
- **Writing the done check into review.md.** The done check has its own file; the architect never writes `review.md` as done-check author (a past feature's in-file section is read, never extended).
- **Stacked verdicts.** Never put more than one verdict line in a single block. Each `### Check {k}` block, the Code Review section and each Re-review section carry exactly one verdict line — their own.

## Consumers

| Agent | What they read | Action taken |
|-------|---------------|-------------|
| Developer | The `## Step 2 — Fix list, cycle {N}` section (failed steps, slips, findings) | Fixes each numbered row it does not leave out, above the follow-up line, every row while there is none yet, notes in implementation.md |
| Architect (done check) | Writes `done-check.md` | Adds a `### Check {k}` block: dispositions, slips, PASS/FAIL |
| Dispatcher of a Codex done check (team lead, or the fast-lane architect) | The Codex job's collected output | Persists it as a `### Check {k}` block in the Codex form (→ codex-dispatch.md § Done check) |
| Architect (escalation) | Step 2 findings and the fix lists | Decides plan wrong vs code wrong |
| No agent | The `Beyond the limit:` list | None: it is the record of what the check knowingly leaves open |
| Team Lead | `done-check.md`'s newest footed check for its verdict and any `Missing` marker; the Code Review / newest Re-review section for its verdict line | Writes the fix list and routes one round to the developer when an item reaches the round's bar, or closes on the close predicate |
