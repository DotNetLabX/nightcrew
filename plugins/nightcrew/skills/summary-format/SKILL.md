---
name: summary-format
description: Format spec for docs/specs/{slug}/delivery/summary.md — written by the team lead after approval, or by the standalone architect at the close of an Architect-Led Fast Lane run. The closing commit carrying it records completion. Load when closing a pipeline run.
---

# Summary File Format

Written after approval at the close: `docs/specs/{slug}/delivery/summary.md`. The closing commit records the completed close. **Producers** (below) covers who writes it.

**Producers.** Two: the team lead (pipeline runs), or the standalone architect at the close of an Architect-Led Fast Lane run (`architect.md`) — the lane's mode-scoped ownership exception. **Every** `summary.md` carries one mode line, right under its title: `Mode: team pipeline ({definition})` from the team lead, or `Mode: architect-led fast lane ({level}, {definition})` from the architect, where `{level}` is `light` (the fast lane with its checks turned down, `architect.md`) or `full`, and `{definition}` is `spec`, `bug` or `epic` (the file under `definition/`: `spec.md`, `bug.md` or `epic.md`), else `ADR` (an ADR-collapsed definition), else `plan only`. A summary written before this grammar keeps the line it has. The learner-cadence hook reads the file's existence. The team lead checks for the closing commit before treating the run as done. The pipeline gate requires the mode line on a whole-file write. A reader of the closed run's record matches the phrase `architect-led fast lane`, so the architect's line always keeps that phrase.

**The `**Full suite:**` line is required in EVERY summary.md** — including one for a repo that
declares no suite, where it reads `undeclared`. An absent line and a disclosed absence are different
claims, and only the second is evidence that anyone checked.

`summary.md` is written before any full suite runs. With `features.fullSuite` off no pipeline stage runs one — publish
and CI do — and the line reads `not run — features.fullSuite off`; with it on, the suite runs once on the
default branch after the merge when the `full suite after merge` answer is to run it. Its result goes to the communication log and the
closing report, never back into this file. Either way the line states what ran before the merge, each value
transcribed from the newest record of that run at this tree's content, never from recollection:
`tied` from the tied runs that cover the change, `premerge` from the `premerge` role's record, or
`undeclared` where the repo names no `premerge` role. Where a passing complete record at this content
discharged the close in their place (a gear's handover run, or another feature's run), the line names
it and its slug instead. Where the repo declares no `roles.full` the line reads `undeclared`, and where
no full run follows — a close whose commit never reaches the default branch, or a skip answer — it reads `not run — {why}` in place of
`after the merge`. **A summary never states that a complete run passed when none ran before it was
written.** A red whose every failure passed in the solo's proof call with nothing of its fix in it, or whose only
failures are timeouts in tests the change did not touch, still closes, and so does a red at the close's
cap, its rows on the Notes' blocking line; the Notes' flaky line or its `Timed out, sent to solo:`
line says why. The gate that produces the records, and the fork a red takes, are
`team-lead.md` § Close Gate item 5 — cited, not restated.

**The `**Tests and builds:**` line sits under the full-suite line in every summary.md** — what the feature
spent on test runs and builds, summed from the run records. The summary's writer runs
`test-time.js --slug {slug} --tree {the feature's tree}`, found beside `verify-run.js`, and copies the line it
prints, never a figure of its own. A part marked `≈` counts verify-gate runs that carry no pipeline token,
matched by session and time. Where the script cannot run, the line reads `not measured — {why}`, so a missing
figure never reads as zero. It is a figure, never a verdict: nothing consumes it as a gate.

**The `**Map delta:**` line is required in EVERY summary.md too — and it is never a verdict.** It
carries no pass/fail and nothing consumes it as a gate. It exists so that a reader can see the map's
drift trend across closes without anyone having to run anything. **Transcribed verbatim, never
recomputed** — exactly as the full-suite line is transcribed from its record.

What gets transcribed is the meter's **headline line**. When rows do cite changed files the meter
also prints one indented line per file; those are detail for whoever chases the drift, not part of
this record. Where the repo has no architecture map the meter prints nothing and the line reads
`none`; where the path to the meter could not be had it reads `unavailable`; and where the meter
could not measure it prints its own reason ending `; skipped.` — an unstamped map, a basis that no
longer resolves, a tree that is not a git repository — which is transcribed as-is. **Every one of
those is a COMPLETE record, not a gap** — otherwise a reader treats the absence of a number as an
open item, which is precisely what this line is designed not to create.

The line itself never blocks a close. The **one** case where the underlying meter does is a repo
that declares `Map cadence: per-merge` in its anchored-set manifest, having asked for the block; the
default is `milestone`, under which it never blocks. That mechanism belongs to the gate, not to this
format — the gate that produces the line is `team-lead.md` § Close Gate, the map-delta item, cited
by content anchor and never by ordinal, because an ordinal pointer silently redirects when an item is
inserted above it.

**Section map (targeting index).** `summary.md`'s fixed top-level headings — the set agents target for a section read (ADR-22 Extended): `## Status`, `## What Was Built`, `## Key Outcomes`, `## Deviations from Plan`, `## Notes`. Grep `^##` for live line numbers, then `Read` with `offset/limit` around the section you need rather than the whole file.

```
# {Feature Name} — Summary
Mode: team pipeline ({definition}) | architect-led fast lane ({level}, {definition})
Gear: {gear} — {campaign | switch | repo | profile} | none — at the spec review: {gear | none}, only where it differed

## Status: COMPLETE{purpose result suffix, when the plan has a Purpose line}

## What Was Built
- [1-3 sentence description of the feature/change]

## Key Outcomes
- **Purpose:** {paired result and evidence, when the plan has a Purpose line}
- [Files created/modified count]
- [Build status]
- **Full suite:** after the merge | not run — features.fullSuite off | not run — {why} | undeclared — before it: tied {pass} · premerge {pass | undeclared}{ | complete {pass} ({slug})}
- **Tests and builds:** {test-time.js's line after its label, verbatim} | not measured — {why}
- **Map delta:** {the meter's headline line verbatim} | none | unavailable
- **Rules:** {n} listed behaviour rules without a disposition · {n} `tested` rules whose named test does not exist (the done-check's report-only count, from the newest footed check in `done-check.md` — any completion footer counts, a Codex check's `*Status: COMPLETE — Codex, persisted by {session}, {date}*` included; omit the line when the plan listed no rules). In an architect-led fast lane, also the close's rulings, one per row: `{unit} {row id}: {ruling}`
- **Risky steps:** {the line of `review.md`'s risky-steps section, verbatim} — the light lane only
- [Review verdict and cycle count]

## Deviations from Plan
- [Any deviations, or "None"]

## Notes
- [Anything the user should know before committing]
- **Under the bar:** {the rows, one per line, `[LEVEL] title — file:line (source)`} | none — **Carry-over row:** {row id} | none (no MEDIUM) | no backlog (this list is the record) | none ({gear} gear — not fixed, this list is the record)
- **Left out:** {the findings, one per line, `[LEVEL] title — file:line — later | drop — {reason}`} | none
- **Slow tests kept:** {`{test} — {reason}`, one per line} | none
- **Timed out, sent to solo:** {`{file}:{line} {test} — {the solo's commit | pending}`, one per line} | none — the solo runs after the closing commit (`team-lead.md` § After the Close), so its commit is usually `pending` here; a test it does not clear goes to a backlog row
- **Flaky — passed in the solo's proof call with no fix:** {`{file} — {its failing test}`, one per line} — **Backlog row:** {row id} | no backlog (this line is the record) | none
- **Rules not checked — time limit:** {`{rule} — {verifier: fails | verifier: unclear | no verdict}`, one per line, those a verifier saw fail first} — **Backlog row:** {row id} | no backlog (this line is the record) | none
- **Blocking, open:** {the backlog rows a close left at the fix-round limit, and those a red at a test stage's two passes left (with the summary gate's waiver line, verbatim), one per line, `{row id | no backlog} — [LEVEL] title`, a CRITICAL first} | none
- **Decision review:** {file} — {cards} cards, {shortList} in the short list | not written — {why} — owner-away runs only
```

When the plan has a `**Purpose:**` line, use the measurement and usability in the newest block of `delivery/purpose-check.md` (`team-lead.md` § Close Gate, item 12). Pair exactly one Status heading with the first Key Outcomes bullet:

| Status heading | First Key Outcomes bullet |
|----------------|---------------------------|
| `## Status: COMPLETE — usable` | `- **Purpose:** met — {evidence}` |
| `## Status: COMPLETE — built, not usable yet: needs {part or step}, {where it is done}` | `- **Purpose:** met, not usable yet — needs {part or step and evidence}` or `- **Purpose:** not measurable before the merge — needs {part or step and evidence}` |
| `## Status: COMPLETE — purpose missed, closed on the owner's word ({date})` | `- **Purpose:** missed — {evidence}` |

Use `usable` when the purpose measurement passed and nothing is missing. A passing measurement with a missing outside part after `Continue as is` uses `built, not usable yet` and names the part. A measured miss takes precedence and needs the owner's `Close as missed` choice. Use the date of the answer in `YYYY-MM-DD` form. `pipeline-gate.js` checks the result on a whole-file write, and `close-run.js after` checks the final summary. For a plan without the line, use the plain `## Status: COMPLETE` heading and omit the purpose bullet.

**The `**Decision review:**` line** appears only on a run the owner left (→ agents-workflow.md § Owner-away runs), from a team lead's or an architect's close; an attended run and a campaign unit omit it. It is added after the rest of the file is written, once `decision-review.js` has run (`team-lead.md` § Close Gate, the decision-review item): `{file}`, `{cards}` and `{shortList}` are copied from the JSON it prints — the file it wrote, the decisions shown as cards, and those with no recorded alternative listed one line each. Where the program could not be run or printed `ok: false`, the line reads `not written — {why}`, its error or the reason; it never blocks the close.

**The `Gear:` line** sits under the mode line in every summary: the gear the plan header names (`gear.js fix` printed it), or `none`, and — only where it differed — the gear in force at the spec review, from the spec's `**Gear at review:**` line (→ agents-workflow.md § Gears).

**The `**Under the bar:**` line** is the union of every under-bar block in `review.md` — each fix list's (the block after the follow-up line, `review-format`) and each `## Step 2 — Merge, no fix round` section's — keeping the rows that no later round fixed, deduped by file:line and title — the items the fix-round bar left recorded but unfixed (→ agents-workflow.md § Fix rounds). `none` when no block left any. Its **Carry-over row** field names the backlog row the close wrote for the MEDIUMs among them and the findings left out `later`, by its id — the gate that writes it is `team-lead.md` § Close Gate, the carry-over-row item, cited and not restated. It reads `none (no MEDIUM)` when the union holds LOWs only and no finding was left out `later`, `none ({gear} gear — not fixed, this list is the record)` under a gear that leaves those findings unfixed, and `no backlog (this list is the record)` in a repo with no backlog file.

**The `**Left out:**` line** sits beside it and gathers every `**Left out:**` line of `implementation.md`'s fix-round blocks — the findings a developer weighed between the round's bar and its always-fix line and left out (→ agents-workflow.md § Fix rounds) — each with its reason, keeping only a finding's newest line and dropping a finding a later round fixed, deduped by file:line and title, as the under-bar union is. Those left out `later` are also listed on the carry-over row, which they alone are reason to write; those left out `drop` get no row. `none` when no developer left one out.

**The three test lines name tests, not a run.** They are apart from the `slow` a complete record may carry, which says a crowded machine slowed the whole run. `Slow tests kept:` gathers every `Slow kept:` line of `implementation.md`, which only a solo block carries (`implementation-format`): a test still over the speed-up line after its one try, kept with its reason. `Timed out, sent to solo:` lists every timeout in a test the change did not touch that a record of the round let through the close (`team-lead.md` § Close Gate, the tests item), or the full run after the merge (where `features.fullSuite` is on) lists. The solo runs after the closing commit, so the line reads `pending` when it is written; in a campaign unit no solo runs, and the line names the backlog row instead. `Flaky — passed when re-run alone:` lists each failed test file of a red run of the round that passed when re-run once by name from the coordinating session, or that passed on the once-unchanged re-run where `--files` cannot take its target — flaky, never fixed in the run (`team-lead.md` § Close Gate, the tests item); its **Backlog row** field names the one row the close wrote listing them, or reads `no backlog (this line is the record)` in a repo with no backlog file. Each line reads `none` when there is nothing to list.

**The `**Rules not checked — time limit:**` line** lists the rows the rule check left unread — a second stalled reader's (`finish --without`), or a cut on the owner's word (`close`) — as the command printed them, a row a verifier saw fail first, says which of the two it was, and names the one backlog row the close wrote for them, or reads `no backlog (this line is the record)` in a repo with no backlog file (→ rules/on-demand/rule-check.md § What a result owes). `none` when every row was read.

**The `**Risky steps:**` line** appears on a light-lane run only (mode line level `light`), or a team pipeline run on the light path under a gear: it transcribes the one line of `review.md`'s `## Step 2 — Risky steps` section verbatim, the failed-recheck form included, so the close record says which steps had the second reader's full read (`review-format`); on a light-lane run whose plan carries `**Skills per step:** on`, that reader also ran the skills check over every other step (→ architect.md § Light Lane (standalone only)). Every other summary omits it.
