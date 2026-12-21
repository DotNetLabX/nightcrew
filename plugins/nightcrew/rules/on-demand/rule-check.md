# Rule Check

> Read when: a feature's rule check is run, ruled, resumed or finished later.

The check of the business rules a feature touches against the built code — its own rule list, and the approved rules
beside its change — with the rulings those readings owe and the register writes and module summaries that follow. A
feature does not close while one of those rules is unread. A tool runs each pass: `rule-check.mjs` lists the rows,
writes the record and ends the pass.
It sits in `mine-verify-cover/tools/` of the mining skills, beside `rule-record.mjs` and `promote-rows.mjs` — load
the `locate-miner` skill (`nightcrew-miner`) for the folder. Every command takes
`--root {session root} --folder docs/specs/{slug}`, and `start` also `--repo {tree}`; each prints one JSON object,
and a refusal exits 2 naming its cause.

**Before the first pass, run the tool with no arguments.** A usage text with no `rule-check.mjs finish` line is an
older mining plugin (its `unfinished` is a kind of pass):
§ An older mining plugin replaces what this file says of `finish`, `repoint` and the rules beside the change.

## When it runs, and who runs it

- **Who owes it:** every feature in a tree that holds at least one rule register (a file under
  `docs/business-rules/` with a rule row), and every feature with a rule list
  (`docs/specs/{slug}/definition/spec-rules.md`, or the `specRules` path `sdd-read.js` prints). An `adhoc-*` slug
  never does. A pass that finds nothing to read ends itself in one command.
- The coordinator runs it — the team lead, or the lane's architect in the architect's own lanes — never one
  background agent. A spawned coordinator hands `rule check owed` back to its main session.
- **No rule list?** A feature that did not qualify (`po.md`'s **rule-shaped behavior** gate) records one line in
  summary.md, *nothing to promote*; its passes read the registers alone. A qualified feature whose spec header reads
  `Rule list: not landed` has its list mined during the build (`team-lead.md` § Mine-from-spec Dispatch (spec arm),
  item 5), and `start` refuses until it lands; after the second failed mining run, add `--registers-only`.
- **Without the mining skills** (`nightcrew-miner`) nothing is read, ruled or promoted. For a feature that owes the
  check the coordinator writes `rule-check.md` by hand: one line saying so, which names each unruled `pending-triage`
  row of the registers the feature changed as `{area}/{unit} {PREFIX}-n` — not ruled, not blocking — and the footer
  `*Status: COMPLETE — not run, mining skills not installed*`. One summary.md line names the install,
  `/plugin install nightcrew-miner@nightcrew-miner`.

## A pass

1. `start --pass {kind}` lists the rows, writes the head or opens a `## Delta` block and prints the pass's key, the
   groups of at most 8 rows, the `toRule` rows, its `notes` and one brief per group — above 8 groups, the path of a
   file holding the brief. A pass inside the feature has no clock.
2. One verifier per group, up to 8 at once, each given the brief the tool printed: a read-only `general-purpose`
   verifier on the `audit` job's model (→ pipeline-guardrails.md § Helper agents — model and type), the same one the
   registry guardrail uses. A verifier hands each row back with `add` as it goes.
3. Where the repo runs the `audit` helper job on Codex (→ codex-dispatch.md § Helper job), the job takes the group's
   Codex brief under the helper job's own time limit; its returned block goes in with `add --from {file}`.
4. `verified --pass {key}` once the last verifier is in. It prints the rows owed a ruling and the rows still unread;
   an unread row takes a late verdict with `add`, and `verified` again prints the rulings then owed.
5. `repoint --pass {key}` moves the pointer of each approved row that was read as holding and whose pointer no longer
   resolves. Write an `## Owed` row for each module it prints in `owed`; a row in `couldNot` is the ruling
   architect's. A register lock it cannot take: run it again.
6. The rulings (§ The ruling), then an `## Owed` row for each module they touched.
7. `finish --pass {key}`. It ends the pass only when every row is read, every ruling owed is written and, from the
   re-check on, no rule pointer is broken that was whole before the feature. Until then it writes nothing and
   prints `left`: each thing still owed and the command that clears it. Clear those and run it again.

In the close, step 5 starts only once the mutation re-check is in (`team-lead.md` § Close Gate, item 10), so a
register has one writer at a time.

**What a pass reads.** The rule list's rows the plan delivers — a row on the plan's *Not delivered by this feature*
list is written `not delivered`, never read — and the **approved** rows (`verified` or `mutation-gated`) beside the
change: a line that holds the phrase its code pointer names lies within 60 lines of a changed line; its pointer is
broken in a file the feature changed; it has no pointer and a file its evidence cites changed; or a `Rule now false:`
line in the feature's `implementation.md` or review files names it and is not settled — by a verdict or a ruling the row
got after the line. A changed register, `docs/backlog.md` or file under `docs/specs/` is no changed code here. The tool
prints why each row is listed, and its `notes` quote each `Rule now false:` line it could not place: one it could not
read, or that names no approved row, is corrected in its file before the next pass. A register with an
`-attestation.md` sibling is its merge ceremony's: its rows are not read here, and one that a quoted line names, like a
broken pointer of such a register, goes on the feature's backlog row for that ceremony. A row is never counted verified on spec text alone — a verdict reads the built code.

## The ruling

- **Owed** for every row a verifier found `fails` or `unclear`, and for the tool's `toRule` rows: every
  `pending-triage` row of a register the plan names or the change touched, whatever its origin, and every row a
  register captured since the base. A row an earlier close ruled `deferred` is among them, and is re-ruled, dated
  this close, even when it is `deferred` again. Never a row of an attested register, whose triage is its merge
  ceremony's.
- **Also ruled here:** an unruled row in a register that a mutation re-check's mark put under this close.
- **An approved row found `fails` or `unclear`** is ruled like any other, under the same four words, the rule restated
  on its row where the code is right and the sentence was not. A row that holds is never ruled.
- The rulings start only once `verified` has printed the rows owed, so a step another installed plugin runs before
  the rulings has its moment there; `toRule` rows may be ruled from `start` on — in the close,
  once the mutation re-check is in.
- **Who rules:** the ruling architect (`architect.md` § Ruling on a Rule). On the team lane, a fresh `nc:architect`
  on its resolved model; in the architect's own lanes, the lane's architect itself, coordinator and ruler at once —
  the self-review trade its file names, each ruling listed in the summary. On the team lane, with more rows owed than
  one ruler takes — about 8 — one ruling architect per register, all at once, never two on one register; in the
  architect's own lanes the lane's architect rules every row itself.
- **How:** this feature's failed rows first. Each ruling is written in two halves — on the register row by hand,
  the row's `ruling:` value carrying, after its word and date, the pass's token `rule check {slug} {pass}` that
  `start` and `rule` print, copied whole (it names the feature, so no other feature's ruling carries it), and in the
  record with `rule --pass {key} --rule {row} --ruling {r} --lands {l} --why {w}` — one row finished, both halves,
  before the next.
- **What `finish` still names is the ruling architect's too:** a pointer no reader could place, a code comment that
  cites an old revision, and a row ruled `code wrong` earlier that holds now — on that verdict it writes
  `status: verified`, `last_verified` and one changelog line, then the module's `## Owed` row.
- **Never asked of the owner**, save a ruling that would reverse a decision the owner made. **Owner away**, that row
  is ruled `deferred` — the open question written on the row, a `.claude/review-queue/` entry and a backlog row — and
  the close proceeds.

## The first pass and the re-check

- **Before every `start`**, the rule list's stamp check against the spec (load the `locate-miner` skill
  (`nightcrew-miner`), then read `mine-verify-cover/SKILL.md` § mine-from-spec mode beside it). Where the stamp still
  matches there is nothing to do. Where the spec changed since the list was mined, the list's re-check runs first —
  it also adds `kind` to an older list — and each row it added or changed is passed to `start` as `--also {ruleName}`.
  A list re-check that stalls or fails twice does not hold the close: the pass starts on the list as it stands, and
  `rule list re-check owed` goes on the feature's backlog row.
- **The first pass** (`--pass first`) starts with the done check and the code review, and does not re-run on a
  follow-up. It is finished before the close starts, so every `code wrong` it finds is known by then.
- **The re-check** (`--pass delta`) starts when the close's merge-in lands — at the close's start where nothing is
  merged in — beside the pre-merge runs, which never wait for it. It lists the rows whose code moved since it was
  last read, the rows ruled `code wrong`, the rows registers captured since, and once more what the first pass left
  unread. With nothing listed and no pointer newly broken it ends itself.
- After a pass that ends `re-check owed`, another re-check runs. And `start --pass delta` runs once more right before
  `summary.md`, whatever ran before it: a late fix or merge is read then, and it ends itself when
  nothing moved and no unsettled `Rule now false:` line names a row.
- **A refused `start`** names its cause; clear it and `start` again. A `rule-check.md` written by hand that the tool
  cannot read is named by heading and row, and that row is repaired by hand, once — the one hand edit the record ever
  takes. A base git cannot read is cleared with `--base {ref}`, the merge-base the close used. Where `notes` says no
  feature base was found, the same `start` with `--feature-base {ref}`, the merge-base the feature was built from,
  adds the approved rows to the open pass. Do it before any cut; after one, the finishing run's `start` takes it.

## The close waits

The first pass is finished before the close starts, and the last re-check before `summary.md`; `pipeline-gate.js`
refuses the summary until every pass has its footer and the last does not read `re-check owed`, and while code a rule
names has changed since that pass. The fix round still never waits.

- **A verifier that stalls** is replaced once. A second stall leaves only its own unread rows:
  `finish --pass {key} --without {row} --why "{why}"`, one `--without` per row. The tool takes no row a verifier last
  saw fail or unclear, nor one ruled `code wrong` and not read since: the ruling architect reads that one, hands its verdict in with `add` and rules it where one is owed.
- **A ruling architect that stalls** is replaced, and its rows are never left unruled. A second stall is put to the
  owner; with the owner away a fresh one rules those rows `deferred`, and nothing else.

## The cut

`close --pass {key} --why "{the owner's words}"` ends a pass with rows unread, settling from the registers a ruling
stopped half-way. It is for the owner's word alone, given at any time before the closing commit — never offered
unasked, never taken with the owner away. Either word does the same first: stop each verifier and ruling architect
still running, `close` each open pass, the first pass before the re-check, then start the re-check if none ran and
`close` it too, so the record names everything unread. A rule list re-check still running stops as well, and
`rule list re-check owed` goes on the feature's backlog row. Then:

- **"Merge now, finish the rules after":** the feature closes and merges, and the same session runs a finishing run
  (§ A finishing run) as the first duty after the close; its registers, record and backlog row ride the last commit
  and the second merge (`team-lead.md` § After the Close).
- **"Cut the rules":** the rows stay on the backlog row for a later finishing run.

Nothing writes a register for a pass after it ends, however it ended.

## The summaries during the review

- Once the first pass is finished, or a module has no row left owed a ruling, the coordinator starts that module's
  Distill run (load the `locate-miner` skill (`nightcrew-miner`), then read
  `mine-verify-cover/SKILL.md` § The Distill stage beside it) into a folder outside the tree — the session's
  scratch folder, never the tree — beside the review. The modules are those with an `## Owed` row (`team-lead.md` § Close Gate, item 4),
  save those a rule list's promotion will write (the plan's `{ruleName} → {area}/{unit}` lines), rebuilt after the
  close instead (§ After the close).
- At the close, once the last re-check is finished and before `summary.md`, the coordinator runs
  `distill-publish.mjs --repo {tree} --module {module} --draft {folder}`, beside `rule-check.mjs`, for each draft. It
  holds the registers' lock and writes only where every register the draft read is unchanged: `published` lands
  `digest.md` and `index.md` and clears the module's `## Owed` row. `stale` or `incomplete` (exit 3) drops the draft,
  and the `## Owed` row stays for the next feature that touches the module; a draft not finished by then is dropped
  the same way. `held` (exit 4): run it once more; still held, drop it the same way. Exit 2 (a bad argument or an
  input it cannot read): clear the cause it names and run it once more; still 2, drop it the same way.
- A fix round needs nothing more: the publish catches a changed register. The coordinator may draft again beside
  the pre-merge runs.

## What a result owes

- **A `code wrong` ruling while a round is open** is an always-in row of that round's fix list, under the bold line
  naming the rule check.
- **With no round open** — after the last fix, after a merge with no round, or from the re-check — the row goes to one
  solo on the solo dispatch, its `Failure:` the rule and its ruling. It is outside the round count and takes no
  follow-up review: the next re-check reads it. A rule still failing after the second such fix is ruled `deferred` on a
  backlog row whose status cell opens `Open — blocking`, which settles it as an always-in item.
- **What a pass left** — by `--without` or by a cut — is listed in `summary.md` Notes, the rows a verifier saw fail
  first, and the close writes one backlog row with the `backlogRow` text the command printed, by the carry-over row's
  rules (`team-lead.md` § Close Gate, item 9). A finished pass prints that text too where a broken pointer is its
  merge ceremony's. With no backlog file, the summary is the record; a campaign unit hands the row as a change note.

## After the close

The close is reported to the owner before any of this starts, and nothing waits on it. Only a feature with a rule
list, or one the owner's word merged first (§ The cut), has work here. That finishing run comes first, under no limit.

1. After the timeout solo, where one runs, `start --pass after` gives the after-merge rule work its 10-minute clock;
   that pass reads no row, and `close` ends it.
2. **The promotion** —
   `promote-rows.mjs --repo {tree} --slug {slug} --folder docs/specs/{slug} --rules {path} --write --deadline {iso}`,
   `{path}` the `specRules` path and `{iso}` that pass's deadline. A row lands as its verdict and ruling
   say: `verified` with `last_verified` the verify date, `pending-triage` carrying its ruling, or `rejected`. A row
   that restates an earlier row gives that row `status: superseded`, never a duplicate. The promoted row carries
   `spec-row:` and, from the developer's disposition, `test:`; the changelog entry names the slug after its date. A
   row a pass did not finish is written nowhere until a pass finishes it.
3. **Its exits.** 0: all written. 3: one helper agent writes only the rows it flagged, under the registers' lock —
   `--lock take --deadline {deadline}` before its first write, `--lock release --holder {holder}` after its last.
   4: another writer holds the lock — run it again; still 4, name the holder in the communication log and never
   write without the lock. 5: failed after some registers were written — run it again; it skips what it wrote. 2: an
   input it cannot read — the agent promotion, the whole of it, under the same lock, named in the communication log.
   6: stopped at its deadline — the rows it printed as `left` stay owed, and its printed backlog text starts or joins
   the feature's backlog row.
4. **The distill** — each module the promotion wrote, its run starting once its rows are written.
5. **The limit stops new work, never a write in flight**, and a write is one writer's run: the one register the
   script is writing, a helper's whole batch under the lock it took, one module's distill. After the deadline the
   script starts no further register, `--lock take` refuses, and no module's distill is started. A writer that began before the deadline
   finishes what it began; one that never returns is a stalled agent.
6. What was not started stays owed — the module's `## Owed` row and the feature's backlog row — and `after-close.md`
   reads `**After the close:** left — time limit`, with no deferral ask.

## A finishing run

The session that merged first on the owner's word, or any main session asked to finish a feature's rule work from its
backlog row:

1. Where the row says `rule list re-check owed`: the rule list's stamp re-check first, then `start --pass delta`
   with `--also {ruleName}` for each row it added or changed.
2. Where rows or pointers are unfinished: `start --pass unfinished`. Both passes run as § A pass says, to `finish`.
3. The promotion again, where the feature has a rule list — it skips what it wrote. Where only a promotion was cut,
   this is the whole run.
4. The distill, where still owed.
5. One commit of the registers and the record; the backlog row closed.

Nobody waits on a finishing run, so it runs under no limit — the tool keeps no clock for it. A code fault it finds
lies outside the feature, whose code is merged: it is ruled `deferred` with a backlog bug row whose `Cause:` is the
feature (`architect.md` § Ruling on a Rule).

## Resume

`status` says where each pass stands. An open pass is taken up where it stands: the groups `status` shows with no
verdict are dispatched again, a lost ruling is started again for the rows still owed, and `finish` names the rest.
Wherever the tool has `finish`, the re-check runs before the summary, whatever wrote the first pass — a record an
older tool ended is not enough. An after-merge pass whose deadline passed while the session was down is
closed with `close`. A command that fails naming a lock whose holder no longer runs, or one older
than 5 minutes: the coordinator runs `unlock` — its own command, never a verifier's or a ruling architect's — then
the command again. A younger lock whose holder runs is refused, its age and the time it may be removed named.

## An older mining plugin

Its tool has no `finish` and no `repoint`, and reads no approved row. A pass starts only for a feature with a rule list,
or where `rule-delta.mjs --repo {tree} --folder docs/specs/{slug} --first`, which writes nothing, lists a `toRule`
row — asked at handover, and again when the merge-in lands where no record exists. Each pass runs as above to its
rulings and ends with `close --pass {key}`. A feature with no pass gets a hand-written `rule-check.md`: one line saying
so and the footer `*Status: COMPLETE — not run, the mining plugin is older than this check*`. Either way one summary.md
line says the rules beside the change were not read and that `nightcrew-miner` needs its update.

## The record

`docs/specs/{slug}/delivery/rule-check.md` is written only by the tool; its form is the header of `rule-record.mjs`.
Nobody edits a table by hand, save the one repair of an older record that § The first pass and the re-check names and
the not-run records above.
