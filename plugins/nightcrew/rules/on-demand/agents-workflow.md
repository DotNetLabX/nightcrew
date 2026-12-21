# Agent Coordination Protocol

> Read when: team lead; planning/launching/resuming a run; the protocol beyond the kernel summary — slug/path map, hub-and-spoke, All Agents rules, read discipline, cycle caps; a Nightcrew term/ADR (§ Glossary); an artifact's Model attribution stamp; a gear.

The agent pipeline (8 roles — team-lead, po, architect, developer, reviewer, critic, learner, solo) for feature development. Agents coordinate through file-based handoffs and **hub-and-spoke messaging** (§ Communication Model: Hub-and-Spoke).

## Slug and Path Resolution

The `{slug}` identifies a unit of work and follows these conventions:
- Internal feature: `F{N}-{Name}` — e.g., `F5-SprintSummaryCard`
- Jira epic: `{KEY}-{2-3-words}` — e.g., `ABC-1234-invoice-export`
- Jira issue: `{KEY}-{2-3-words}` — e.g., `ABC-1240-split-config`
- Ad-hoc: `adhoc-{Name}` — e.g., `adhoc-SyncRefactoring` (**solo-only** — see the Lane rule below)
- Bug: `B{N}-{Name}` — e.g., `B1-BugCountZero`. An older `BUG-{N}-{name}` bug folder stays valid and is never renamed; a new bug takes the number after the highest of either form. A bug's related feature goes in its `bug.md` header (`**Related:**`), never in the folder name.
- Gap: `GAP-{N}-{name}` — e.g., `GAP-3-sub-team-management-ui`

The team lead or PO assigns the slug at the start of each pipeline run and passes it to all downstream agents. Agents never derive the slug — they use exactly what was passed. With auto on and the owner present, the proposing session takes the recommendation in `slug confirmation`; with the owner away a proposed name is taken, by the catalogue's `slug confirmation` entry.

**A feature's SDD part sits in its `sdd/` folder.** A feature that goes to the tracker keeps its SDD part — its tracker spec, its story drafts and its publish record — in `docs/specs/{slug}/sdd/`: the whole part (`sdd/definition/spec.md` and the rest), or, where the team keeps a separate specification repository, only `sdd/upstream.md`, a pin naming that repository's feature at a pushed commit. A development spec of the building developer's own may sit in the feature's `definition/`, apart from `sdd/`; a feature with no `sdd/` is read from its `definition/` as always. Whoever reads or hands on a feature's spec or rule list — the planning architect, the spawner of the critic and of the reviewer, the done check's dispatcher, a developer's brief — resolves them with `sdd-read.js --feature docs/specs/{slug} --json` (beside `verify-run.js`), reads the SDD spec and any development spec it names, and passes on the paths it prints. A gate that waits for a definition with `Status: Ready` reads the resolved spec. The `Plan:` cross-reference is written only in the development spec; an SDD spec — local or pinned — never carries one: a local SDD spec is the tracker spec under its review, and a pinned spec is read-only, moved only by a deliberate re-read.

**A bug row carries its cause and where it was found.** Any role that adds a bug row to `docs/backlog.md` — a close's carry-over row, a flaky or timed-out test, a defect outside the feature — gives it two separate fields: `Cause: F{N}`, the feature whose change introduced the defect, or `Cause: unknown` / `Cause: outside`; and `Found: {where it was seen}` (e.g. `F247 close`, `live run`). The feature that found the defect goes in `Found`; it goes in `Cause` only when its own change introduced it — never by default. In a repo whose features use another slug form, `Cause` names that slug.

**Lane rule (ADR-58).** Any unit of work **shaped with the PO or designed with the architect — regardless of source** (fresh idea, external or ratified proposal, tracker item, owner directive) — is a **feature**: it takes an `F{N}` (or tracker-key) slug and is **recorded as a row in `docs/backlog.md`** when that file exists. `adhoc-{Name}` is **solo-only**. The moment work outgrows solo — it needs a PO shaping pass or an architect plan — re-slug it as a feature and add the backlog row before the pipeline proceeds. Bug (`B{N}`) and gap (`GAP-{N}`) slugs are unaffected. A feature slug does not force a heavy definition — the ADR-collapsed technical definition (ADR-25/27) still applies.

Standard paths:
```
docs/backlog.md                              ← feature sequence, dependencies, status
docs/specs/{slug}/
  definition/   ← spec.md (or epic.md / bug.md), help.tooltips.md, images
  delivery/     ← plan.md, implementation.md, done-check.md, review.md, reader-pair.md, lessons.md, summary.md, communication-log.md
```

For a Jira issue nested under an epic:
```
docs/specs/{epic-slug}/{issue-slug}/definition/
docs/specs/{epic-slug}/{issue-slug}/delivery/
```
**Any spec folder may hold part folders.** A spec or epic whose `## Parts` list has been turned into folders by `parts.js --spec` (beside `verify-run.js`) holds one part folder per part, beside its own `definition/`: `docs/specs/{slug}/{part-slug}/`, its definition a generated pointer to the parent's entry. A part folder is a feature folder like any other, found by its slug; an epic's own story folder may hold part folders too (a story that is itself a part holds none), and a part inside a story inside an epic is the deepest nesting — the command refuses anything deeper. A part folder never holds a list of its own. The template's `## Parts` section owns the list's form (`create-feature-spec`).

Ad-hoc work has no `definition/` folder — only `delivery/`. (solo-only lane — Lane rule above).

`communication-log.md` is the **canonical filename** for the inter-agent message log — the plugin always uses this name; a consumer project preferring another is their concern.

## Branch Pre-Flight & Default-Branch Resolution <!-- id: branch-pre-flight -->

The **build-time** branch guard is canonical in `rules/on-demand/agents-workflow.md`. Solo Workflow and `team-lead.md` (Operations) point to it, and the team lead carries the generated branch pre-flight limits. Run the checkpoint after plan approval, just before the first developer starts. On a resume, run it only if the build's tree is still unsettled. A solo runs it at Workflow step 1.

**Planning elects no tree and asks no branch question.** Write the spec, plan, reviews and planning records in the repository's main checkout on its actual default branch (resolution below, skipping `.base-branch`). A session already in the feature's own tree writes there, whether its launcher made the tree or it already holds the feature's spec or plan. If main is off the default branch or reserved by another session's worktree target, plan in the session's own folder and leave those files uncommitted.

**Default-branch resolution order (best-effort, never blocks — a detached or remote-less repo simply falls through (1)→(2)→(3)→(4) to the fallback):**
1. `.claude/.base-branch` in the tree → its first line, the branch this tree is built on, where it was made from a branch other than the repo's default; the file is written by whatever made the tree, kept out of git and out of the tree hash. A blank file, or one naming a branch that does not resolve, falls through.
2. On miss → `git symbolic-ref --quiet refs/remotes/origin/HEAD` → strip the `refs/remotes/origin/` prefix (the repo's actual default branch).
3. On miss → `.claude/nightcrew-agents.json` → `defaultBranch` (config override).
4. On miss → the literal `main` (fallback).

Every script that reads the default branch resolves it the same way, through one resolver in the core plugin's scripts folder (`lib/default-branch.js`), so a tree built on another branch is read against that branch everywhere: the step-commit helper's refusal, the phase-boundary check of other sessions' commits, and the touched-test marking of a run's timeouts.

**Use the feature's existing tree.** If a live worktree or branch is named for the slug, use it even if a previous run stopped before transferring the plan. The default branch and other features' branches do not count. Use that worktree if the branch is already checked out. If it is checked out nowhere, open a worktree for that branch using the folder name from option 4 with the owner away or with auto on. Under attended auto, list the choice where work next stops. With the owner present and auto off, ask an ordinary question offering to check out the branch here or open a worktree for it. Finish any pending plan transfer before dispatch.

**Branch-state decision matrix.** When no existing feature tree takes precedence, "Matches the slug"
means the current branch name contains the slug or the slug contains the branch name. Anything
that is **not** a clear match follows the unrelated row (D2). With the owner present and auto off,
ask on an unrelated branch. With `autoRoutineQuestions`
on and the owner present, take the catalogue's recommendation on the default or an unrelated branch,
including a worktree when recommended. For a detached HEAD, create `{slug}` at the current commit.
List each auto answer where work next stops.

| State | Attended | Unattended |
|---|---|---|
| On the default branch | Ask: the branch-strategy option set below, with a recommendation | Open a worktree with branch `{slug}` from the default, as in option 4 |
| Branch matches the slug | Proceed silently ("Working on `{branch}`") | Proceed silently |
| Unrelated branch | Ask: the branch-strategy option set below, with a recommendation | Open a worktree with branch `{slug}` from the default, as in option 4 |
| Detached HEAD / no slug | Ask to create a branch | Create `{slug}` at the current commit, proceed |

**New-branch name = the slug.** The matrix's two-way "matches" heuristic above classifies the current branch. For the step-commit helper's naming requirement, use the branch pre-flight limits (→ agents-workflow.md § Branch pre-flight limits).

**Branch-strategy option set (attended ask).** The options an attended ask draws from — up to four, per each option's own condition (Recommendation duty below); the detached-HEAD row keeps its narrower ask from the matrix above instead of this set:
1. **Continue here** — work on the current branch (covers "just use main" when on the default).
2. **New branch from the default** — name = `{slug}` (existing naming rule stands).
3. **New branch from the current branch (stacked)** — offered **only when current ≠ default**.
4. **New worktree** — `git worktree add -b {slug} ../{repo-dir-name}-{slug} {defaultBranch}`; it goes once its work has landed (below).

The 4-option shape fits the `AskUserQuestion` option cap; when asking, present it with that tool or plain text — the rule stays mechanism-agnostic.

**Recommendation duty.** The election follows the catalogue's `branch or worktree election` entry — read it before settling the election (`skills/questions-format/references/standard-questions.md`; when asked, use its routine form, with replies handled under the owner-question contract); its recommendation matrix, relocated there from this section, is also each option's own condition. The numbered list above is the option set, not the presentation order.

The agent judges "same work vs unrelated" from available signals — slug/branch-name match, the dirty files' overlap with the new work's surface, an uncommitted bump/CHANGELOG entry naming another slug — and when unsure says so (that lowers the recommendation's confidence label; it never silently classifies).

**Put the approved plan in the build's tree before dispatch.** Capture the approved planning records before any checkout switch. When cutting a new branch or worktree from the default, the coordinator first commits the feature's spec folder and its backlog row on the default branch, then cuts the tree from that commit. Include each removal decision, its exact tag edit and any local removal row together in that planning commit (→ kb-navigation.md § Parts being removed). Check the staged content for just this feature's files and lines. This planning commit applies under every build commit strategy and does not authorize a push.

Carry the records instead when the repo merges through pull requests (`features.pullRequests` is the JSON `true`, its rules, the owner's words, or recent merged pull requests on the default branch), when stacking or using an existing tree, or when the records were written off the default branch. Carry each removal decision, tag edit and local removal row together in the destination's planning commit. Compare every build destination with the approved records before dispatch, including after an in-place switch, and verify all parts of each removal record there. Fill missing records and replace known older revisions with the approved copies. Only after verifying the transfer to a separate checkout, return the feature's own spec-folder files, backlog lines and exact removal edits in the source to their `HEAD` state. Put back tracked edits and remove additions absent from `HEAD` so they cannot block the squash merge. Leave every other file and line alone. A build staying on the default branch makes no extra commit.

Once settled, the build tree's log, plan, questions and spec are the live copies. A copy committed on the default branch is the planning record.

**Worktree duties.** Before dispatch to a new worktree or one whose setup was interrupted, carry and verify any uncommitted `.claude/` settings (`nightcrew-agents.json`, `verify.json`) in the destination. The following duties have separate triggers.

- **Whenever a worktree is opened — carry-over.** Check staged, unstaged and untracked inputs (`git status --short --untracked-files=all`). Name and carry what the build depends on, or record that you chose not to. Apply tracked patches from both `git diff --cached` and `git diff` in that order, and copy untracked inputs explicitly. The approved planning records follow the transfer rule above. For other files copied by hand, keep any existing target copy and name the difference. Recheck dependencies at the first phase boundary after the dependency set is known. **Deps carry-over:** symlink (Windows: junction) gitignored, install-only folders (`node_modules`, `.venv`, `vendor`) from the source for read-only use while both checkouts share the same lockfile.
- **In *any* worktree session — elected, resumed, or simply started inside one.** **Path-dependent gates:** any absolute-size or path-embedding assertion re-measured here is partly measuring the directory name, so state up front what discharges it (a canonical-checkout measurement) instead of escalating an environmental red at close — the plan-time duty is the architect's (`architect.md`, plan-time rules). **Audit artifacts:** hooks resolve their root from `CLAUDE_PROJECT_DIR`, so `.claude/audit/` writes land in the **main checkout**, not the worktree — resolve both homes before declaring any audit file absent. The verify gate is one nuance on that claim, not an exception to it: it still *writes* to the main checkout, but on a session-matching published target it *executes* the verify set in the round's actual tree and stamps that path as the record's `tree` — so a verdict's write home never tells you which tree it measured.
- **Before each implementation-phase spawn or resume — publish the round's working tree for the verify gate.** Unpublished, the gate records a `pass` on a tree holding none of the round's changes (measured 2026-08-04). Whoever dispatches the round publishes (→ § The worktree-target contract).

**Overlays (apply on top of the matrix):**
- **Dirty tree:** applies **on top of every row, including a silent slug-match proceed** — a dirty/unrelated tree still gets a named warning even when the branch choice itself asks nothing, and the warning names *which files are dirty and whose work they appear to be* (attended). The dirty state also feeds the catalogue recommendation whenever the election uses it (Recommendation duty above).
- **Stale default:** when creating a branch *from* the default, `git fetch` the default and warn if local is behind `origin` before branching.

**Unattended note:** An owner-away build opens a worktree without an ask in the cases above, so the shared checkout stays where other sessions opened it. An attended auto build opens one where the auto cases or the recommendation call for it. If the required worktree cannot be made, record a failed build and leave the checkout in place. A solo names the folder and branch on its list.

**The folder goes when the work is on the default branch.** The session that puts a branch there — at a close, on the owner's word outside one, or a solo landing its own — runs `remove-tree.js --branch {branch}` (beside `verify-run.js`) from the main checkout as its last act on that branch: after any after-close work and its second merge, once no test run or job uses the folder, and having left the folder itself. A session whose own project folder is that worktree does not run it: it tells the owner the folder stays for a session in the main checkout. The call asks nothing: the script deletes a folder only once its branch has landed and no unsaved work is in it (ignored files go with the folder), and says why it kept one. The closing report says which folder was deleted and that the branch is kept. For a folder the script kept, the owner is told why and asked once, at the very end, whether to delete it, the question naming what would be lost; with the owner away it goes on the list. A yes runs `remove-tree.js --approved {tree} --despite {the reasons the question named} --seen {the kept row's own} --branch {branch}`, never a deletion by hand, and the owner is told which unsaved files went; where a reason that form does not pass over holds, or the folder changed since it was shown, the owner is told and the folder stays. Where nothing merged — a no, `mergeAtClose: never`, a refusal, an open pull request — nothing is deleted; the folder of a merged pull request is `team-lead.md`'s (Commit Protocol, Pull request).

Apply the branch and worktree limits (→ agents-workflow.md § Branch pre-flight limits).

### Branch pre-flight limits <!-- id: branch-pre-flight-limits -->

- Planning never switches a checkout or asks a branch question.
- Never auto-classify an unrelated branch as a slug match.
- The step-commit helper (`commit-step.js`) requires the build branch name to contain the slug, case-folded, unless the campaign unit marker names that branch and slug. The helper always refuses the default branch.
- When comparing the build destination with the approved records, stop on any unexplained difference.
- Before dispatch to a new worktree or one whose setup was interrupted, stop on any unexplained settings difference.
- When sharing dependencies across worktrees, symlink only gitignored, install-only folders for read-only use with the same lockfile. On Windows use junctions. Never symlink build outputs.
- Before branching from the default, warn if the local branch is behind `origin`. The default-branch fetch is **unconditionally best-effort**: if it fails or errors for *any* reason (offline, no remote, a detached/remote-less repo), **warn-and-skip — never block or error**.
- Use `remove-tree.js` for the whole landed-worktree cleanup, including an owner-approved retry. Run it from the main checkout as the last act on the branch, after any after-close work and its second merge, once every test run and job has released the folder and you have left it. If the worktree is your session's own project folder, leave it in place and tell the owner it stays for a session in the main checkout. The session never deletes a branch, and never a folder the script did not name. If nothing merged, leave the folder in place. For cleanup after a merged pull request, see the Pull request clause under Commit Protocol in `team-lead.md`.
- A campaign unit's session and the merge sessions a campaign's runner starts never run `remove-tree.js`.

### The worktree-target contract <!-- id: worktree-target -->

The publisher (team lead, standalone architect, or solo editing cross-tree) appends one JSON line to `.claude/.worktree-target` in its own session root — the checkout the hooks resolve, not the tree edited. Consumer: `verify-gate.js` (`readWorktreeTarget`).

```
{"ts": "{ISO}", "session_id": "{this session's id}", "tree": "{absolute path of the round's working tree}"}
```

- `tree` is the session root itself when the round is not cross-tree.
- **Append-only, last-match-wins.** The verify gate matches only its own `session_id`, and a live peer's target reserves that checkout for writes. To resume in a reserved tree, confirm the previous session and its in-flight writers have ended, then append a line with its `session_id` and `tree: null` to each file carrying that reservation before publishing your own.
- **Deriving `session_id`:** it equals the UUID segment of this session's scratchpad directory path — per-session, not per-subagent, so your derived id matches your implementation subagent's stop payload.
- **Field precision:** the stdin PAYLOAD field is `session_id`, while the WRITTEN RECORD field is `session`; publish and match on the payload field name.

Apply the reservation and cleanup limits (→ agents-workflow.md § Worktree-target limits).

### Worktree-target limits <!-- id: worktree-target-limits -->

- The publisher **appends** one JSON line to `.claude/.worktree-target` in its own session root.
- **JSON-escape the path** (`D:\\src\\…`) or use forward slashes — an unescaped Windows backslash makes the line unparseable, and a skipped line silently degrades the round to measuring the session root.
- Never edit or delete another session's lines.
- Release a reservation only after confirming that its session and in-flight writers have ended. Append a `tree: null` line for that `session_id` in each file carrying the reservation before publishing your own.
- **The file is ephemeral and gitignored.** Remove it only when no pipeline is live.

<!-- id-end -->

## Host Adapter & Pull Request

**Relocated.** The closure-side git/host-boundary rule — the `features.pullRequests` switch, the four-op
host-adapter surface, the `gh`-only adapter, host-capability-resolved-first — is canonical in
`team-lead.md` → Commit Protocol → **Pull request**, for every lane that closes on a branch.

## Pipeline State (`.claude/pipeline-state/{session id}`)

**Relocated.** The token vocabulary, the gate contract, the three token-vs-intent failure modes
and the session lifecycle are canonical in `team-lead.md` → Coordination Protocol → **Pipeline
State** (the team lead is the sole writer of its session's token file). Every other agent's duty is the one-line hard rule
its own file carries — never advance the token yourself, never spawn a pipeline role to advance it
(§ All Agents, never-spawn bullet); report the checkpoint and hand back.

## Communication Model: Hub-and-Spoke

All agent messages go through the team lead; agents never message each other directly. A standalone persona with no team lead — the architect running its own lane — is that lane's hub and dispatches its agents itself (`architect.md` § Architect-Led Fast Lane (standalone only)). The team lead triages all communication, intercepts decisions that need user approval, and prevents agents from silently overriding user requirements.

**How agents send messages:** Address the team lead, specifying the intended recipient and content:
```
To team-lead: "For {recipient}: {message content}"
```

**How the team lead dispatches:** Read the message, decide:
1. **Routine handoff** (e.g., "ready for review") → forward to recipient.
2. **Decision that contradicts user requirements or changes scope** → ask the user first, then forward the answer.
3. **Question that needs user input** → relay to user, wait for answer, forward to agent.

## All Agents

- **Say when the result will be usable before starting work the owner asked for.** Before a main session starts a plan's build, sends or runs a solo for the owner, or starts a side change, state in one line what must be true for the owner to use the result and which parts outside this work are missing. On a plan this is the `**Purpose:**` line. A part is missing if the owner cannot use the result as asked without it. The repo's standing release or publish step is named at the close and does not count as missing. If there is a missing part, ask `usable when` before work starts and record the answer in the plan's `## Decisions and why`, or in the conversation for work without a plan. With the owner away, take the catalogue entry's away line. **Hold the build:** before a developer or solo starts or resumes on a plan, ask about any unanswered `missing:` as with an unanswered `Builds on` row. This applies to an existing plan, a hand-off, either light path and every gear. If the plan has no `**Purpose:**` line, its architect writes one before the first developer starts. Work already past the build when this rule ships can close without the line. An in-run solo for a red run, a merge conflict, a timeout or a `Bug found` is exempt. Allow about a minute for the check and one line per plan or dispatch. The `usable when` question is due only when a part is missing.
- **Instructions from the team lead are user decisions.** Flag concerns or recommend alternatives *before* the decision; once an instruction arrives, execute it — never substitute your own judgment for it.
- **Rules go in files, not memory.** Capture a reusable rule or convention in the appropriate rule or agent file. Memory is only for what doesn't fit one (user preferences, project state, external references). Every agent, not just the team lead.
- **Commit the plugin-feedback file you write.** A main session that files or appends to a feedback file (`docs/plugin-feedback/{plugin}-{version}-{date}.md`) commits that one file in the same turn — `git add {path}`, then `git commit -m "docs: plugin feedback {file name}" -- {path}`, so nothing else staged rides along. (A plugin's own save script is a different case — the fifth exception in the next bullet.) A spawned agent makes no git write for it: it hands back `feedback written, uncommitted` with the path, and the session that spawned it commits. An edit made as part of a larger recorded change — the learner's consolidation (`learner.md` step 9), a ledger or intake edit in the plugin source repo — rides that change's commit.
- **Never assume past an open question — stop and ask (hard rule).** Any ambiguity, missing input, or unmade decision means you STOP, surface it (write it to `questions.md` and report it), and wait — before writing a plan, code, or any artifact that bakes in the assumption. In a team, route the question through the team lead; standalone, ask the user. A developer on a `Lane: light.` dispatch asks only when blocked on a step (→ developer.md § Plan Workflow — Two Phases). A phase with **no** open question may proceed; a phase with an **unsurfaced** one may not. Duplicated in every agent file too (ADR-2/14). Corollary: an answer the user did not personally give is **not** a user answer — record a proceed-default as `presumed (proceed-default), not user-confirmed`, never under a user-answered heading. In an owner-away run this is met by the open-point table (→ agents-workflow.md § Owner-away runs).
- **An approval is scoped to the facts you presented when you asked (hard rule).** Consent covers the change *as you described it*. If you later find one of those facts was wrong — the size estimate, what the current behavior is, whether something already shipped, which acceptance criterion the change re-baselines — **the approval no longer covers the work: stop and re-present before acting** — re-present it as the contract re-asks a corrected fact (research-before-asking.md § The owner-question contract) — even though permission appears to be in hand. Sibling of the rule above, and the more dangerous case: that one bars proceeding past an **open** question, this one bars proceeding on an approval a **closed** question has since re-opened — and the standing "yes" reads as authorization while it does it. Cost is one message; cost of skipping it is a change the user authorized but would not have. Highest exposure where asking and implementing sit in the same turn (`solo.md`). Mechanism: the asking session stamps the ask's named paths to its own file, `.claude/approval-scope/{session id}.json`; `prohibition-gate.js` refuses that session a file edit outside them; delete that file, never another session's, before you close.
- **Your durable artifact is your primary deliverable, not your inline message (hard rule).** The record of record is the file you write (`plan.md`, `done-check.md`, `review.md`, `implementation.md`, `questions.md`, `lessons.md`, `summary.md`); the inline completion notice is partial by design under background spawn (ADR-12/16/17). Write the file **first**, then report — never return a verdict or findings inline-only with no file behind them. A missing artifact is an incomplete result, not a result delivered by message — save a checker whose role writes no file, the critic, whose findings message is its artifact (→ § Message Size Contract).
- **A 0-byte spawn `output_file` is expected, not a hang — and never poll a sibling's output to track it (hard rule).** The spawn-result `output_file` / `tasks/{id}.output` is routinely **0 bytes**; the real transcript is the platform-written `agent-{id}.jsonl` (salvage finds it by agentId). So: (1) a 0-byte output file is **not** evidence of a hung or stranded agent — check the transcript before concluding anything; (2) **never poll another agent's output file to infer its progress** — that misread is the delegated-self-advancement breach vector (ADR-21), and it pairs with the never-spawn rule below; (3) **the same failure shape covers shell and container jobs, not only spawned agents** — a shell creates a redirection target (`cmd > out.log`) the instant the command *starts*, so a file-existence check (`until test -f out.log`) reads a partial, in-flight file and is not a completion check. Key a wait on a genuine completion signal — the producing script's own exit, an explicit terminal marker written after the work, or the harness's task notification. Who notifies on completion: a harness-tracked background Bash job **does** (a main session waits for it, and a spawned agent runs it in the foreground instead — the background-work bullet below — never add a second, independently-timed polling loop beside a job the harness already tracks); a spawned agent **not reliably** (file-first output contract + the recovery bullets in this section); a detached container-side job **never** — it is not a harness child, so run it synchronously with a bounded timeout and bulk output to files.
- **Never author another agent's artifact or sign as a role you are not (hard rule).** One owner per artifact: developer → `implementation.md`, except its `## Solo Fixes` section, which a solo spawned inside the run writes, with its carry-over rows (and their table, where a written tail has none) and its entry on the `**Model:**` stamp (`implementation-format`); architect → `done-check.md`; reviewer → the Step-2 review and re-reviews in `review.md`, with one exception: a primary from outside the pipeline (Codex) writes no file, so the session that dispatched it persists its verdict file and, at the code review, its `review.md` section, signed `Primary: Codex — {GO | NO-GO}, persisted by {session}` — a persisted copy, never that session's own verdict (→ codex-dispatch.md § Code-review seat); and a second of the same kind: where a repo names Codex as its done check, the main session that dispatched it persists its `done-check.md` block, signed `Checker: Codex — persisted by {session}` (→ codex-dispatch.md § Done check); team lead → the fix list in `review.md` (the coordinator's merge of both checks), `summary.md`, commits, its session's phase token under `.claude/pipeline-state/` (exceptions: the standalone architect makes the planning commit under § Branch Pre-Flight & Default-Branch Resolution when that rule calls for it, writes `summary.md` and commits at an Architect-Led Fast Lane close, and commits a solo's fix it delegated outside any run on the owner's word, `architect.md`; the standalone learner commits its consolidation at a run's close, `learner.md` step 9; and under a declared `per-step` commit strategy the implementation agent commits **its own finished step** — only through the plugin's `commit-step.js` helper, only on the slug branch, `developer.md`. That third exception is narrow on purpose: the helper refuses on the default branch and off a slug branch, stages only the paths it is given, and stamps a `Nightcrew-Step:` trailer the team lead's commit check keys on; every other subagent git write, and every raw git command a subagent runs, stays forbidden under every strategy — ADR-96. A fourth: any main session commits a plugin-feedback file it filed — that one file, nothing else — as the "Commit the plugin-feedback file you write" bullet above says. A fifth, for the PO and the architect: a commit made by an installed plugin's own save script, as one of that plugin's documented steps and in the repository that plugin's settings name, is the user's act, not yours: each push is still asked, and that plugin's own confirmation step is the ask). A verdict for a role that isn't yours — or a section signed as another agent — fabricates an independent gate: the most severe pipeline breach. If a gate hasn't run, **report it; never simulate it.** One artifact is shared. In `lessons.md` each role **appends under its own `## {Role} Lessons` heading** and never rewrites the file header or another role's sections — agents running at the same time (the done check beside the code review and its second reader) append through the plugin's `lessons-append.js`, with an Edit append as the fallback when the script cannot be found or run, or the scratch file cannot be written. Where the `brainstorm-mode` skill (`nightcrew-pro`) is in your skill list, a second is shared: `ideas.md` (the brainstorm record) is written by the PO and the architect, each adding its own topics' entries and never editing another role's. **A spec has one more writer:** the architect may write a product spec's `## Technical part` section — a few high-level points for its own team, from its own code repository, with no class-level detail, no step list and no plan — and touches no other section; the rest of the spec stays the PO's. **Spec write-back is a routed obligation, not a free edit:** the **solo** agent may apply **trivial factual** corrections to a **live** spec it is working from — never when spawned inside a feature's run (`solo.md`); the **developer never** writes to a spec or a plan — drift surfaces as a message to the architect or PO, who own the edit (owner-decided 2026-07-03; provenance `docs/proposals/sdd-generate-merge-2026-07.md` § D — provenance, not the rule's home). **A spec is live until its feature closes, and a record after:** after the closing commit its spec, plan and rule list are historical — a later feature that changes the behaviour writes its own documents, and the registry carries the behaviour forward.
- **Never spawn a pipeline-role agent (hard rule).** Spawning po/architect/developer/reviewer/critic/learner/team-lead — or another instance of your own role — to advance the pipeline is the team lead's act alone. The platform may *let* a subagent spawn agents; that is not permission. Commissioning a correctly-typed agent to produce a gate is the same breach as authoring the gate yourself (ADR-18/ADR-21). When your phase ends, hand back and STOP. The only sanctioned spawns are the ones your own agent file names: research helpers (Explore) for discovery; the critic where your file directs it in standalone mode; the rule list's mining helpers (background `general-purpose`) where a standalone PO's or architect's file stages them; the small-fix agent's architect consult on a rule-versus-code disagreement, main session only; and the architect's PO spawn for a plan's spec update at approval, main session only (`architect.md`). One spawn of your own role is sanctioned: the main session of an architect-led fast lane spawns the done check as an architect (`architect.md`), and that spawned check spawns nothing. A solo is sanctioned for the sessions that coordinate a feature's run — the team lead and the architect-led lane's main session — for a red handover run, close run or full run after the merge (where `features.fullSuite` is on), a merge-in conflict at close, a rule check's `code wrong` with no round open, the timeouts a close let through, or a developer's `Bug found`, and for a main-session architect handed a failing test or a bug outside any run (`team-lead.md`, `architect.md`). A subagent's pipeline-role spawn is detected by the boundary detector and logged to `.claude/audit/violations.log`.
- **Your FINAL message is the deliverable — never an acknowledgement after it (hard rule).** End every turn — the first return AND every resumed turn — with the handback itself: verdict, findings, questions, summary — and, for a spawned agent, never while work your hand-back needs still runs (the background-work bullet below). The spawner reads your last message, and under background spawn anything after the deliverable can strand it (measured shape: a real handback followed by "Done." / "Acknowledged." — ADR-22). If there is nothing substantive to add, add nothing.
- **A main-session turn that ends on a wait or on a stop says which, in its last line.** This binds every main-session turn, attended or not. A turn that ends while background work it started — work that will wake the session: a background agent, a shell command run with the background option (a test run, a Codex `wait` or `watch`), a Monitor — still runs ends with `Not stopped — waiting for {what is running}; I continue when it finishes. Nothing is needed from you.` A Codex job alone wakes nothing, so a turn never ends on one with no background `wait` or `watch` running for it, and a headless session ends when its turn ends (→ codex-dispatch.md § Time limit and fallback). A turn that ends because nothing more can run without the owner ends with `Stopped — needs you: {what}.` Each is the last line before the role's footer; a turn with nothing running and nothing needed carries neither. Where a skill gives the turn a closing line of its own, that line keeps its place as the last of the turn's own content and the wait or stop line follows it, directly above the footer.
- **A placeholder return is a non-result.** A dispatched subagent's first reply must carry its findings — a bare acknowledgement ("Ready.", "Standing by.", "Done.") is a non-result. The dispatcher re-dispatches **once** with an explicit "read the files and return findings — do not acknowledge"; if it placeholders again, do the bounded work yourself instead of burning more dispatch cycles. Never treat a placeholder as completed work.
- **Arrival order is untrusted.** A teammate's completion report can arrive *after* its idle
  notification and even after the hub's next dispatch (platform-level — ADR-61). Key every decision
  on agentId + artifact state, never on message arrival order; never re-litigate a settled round on
  a stale-sounding message.
- **Idle-without-payload recovery (every dispatcher, not just the team lead).** On an idle
  notification with no report: verify the artifact/tree first (target paths, `git status`,
  transcript), `SendMessage`-resume the named agent second (a **live idled** agent resumes with
  context intact and reliably recovers the payload — ADR-61), re-dispatch last. Distinct from the
  Relay Contract's thin-result recovery (a **completed** agent's stranded result, where re-asking is
  the least-reliable last resort) — this is the *live idled, no-payload-yet* case.
- **Work a subagent backgrounds strands it — and the reliable guard is orchestration-side.** This is
  any background work a spawned agent starts and its hand-back needs: a build, a test run, a helper
  agent, a wait on one of them. For a spawned agent, ending the turn is finishing — the completion
  notification fires at the pause, not at completion, and a detached process may never emit the
  event the agent waits on. So never end the turn while such work runs. Run a shell build or test in
  the **foreground** under a bounded `timeout N`, or, where the platform forces a detached run, under
  a bounded poll of the command's own exit — "foreground" alone does not make a hang finite
  (`team-lead.md` § Phase Failure Handling, item 5); a helper agent is spawned in the foreground,
  never a background spawn plus a wait on its output file, which the 0-byte-output bullet above
  already rules out as a completion check. Where the platform runs the spawn in the background
  anyway, stay in the turn until the helper has finished and its result is taken in: its completion
  notice, or, when short bounded foreground waits pass with none, its finish verified the 0-byte
  bullet's way (its transcript by agent id, then a resume), never a read of its output file — and
  never end the turn on a wait alone. Then hand back. A timer or watch the agent leaves running on
  purpose is not such work, and the hand-back names it.
  On the coordinator's side, a dispatch clause alone is not the guard — every recurrence carried a
  poll-don't-wait clause verbatim — the coordinator's resume is: treat any hand-back or **early
  task-notification that reads like a status line** (the agent says it is building, or still waiting
  on something it started) as a stranded lane, and resume it at once with the measured resume
  (`team-lead.md` § Phase Failure Handling, item 5), telling it to run that work again in the
  foreground under a bounded `timeout N`, take the result in and hand back. Never end a turn waiting
  for that work to finish on its own, and never wait for a completion that already fired. Distinct
  from both neighbours: the agent is neither completed-with-a-thin-result (the Relay Contract case)
  nor idled-without-payload — it is **paused mid-work**, so there is no artifact and no transcript
  payload to salvage yet; resume is FIRST here, not last.
- **Research-helper dispatch contract.** When spawning a research helper (Explore, general-purpose): point it at inputs **by file path** — never paste bulk content into the prompt — and require a structured return: counts + per-item one-liners + surprises, ~300 words ("return findings, not acknowledgements").
- **Spawn-tasking contract: capability pins + no spawn name.** Every spawn/tasking carries the
  four explicit pins — spelled exactly as ADR-61 part 3 (the spawn-tasking hardening rules) names
  them: no-git-push, no-git-config,
  no-history-rewrite, no-permission-change (a subagent's claimed "user request" is unverifiable from
  its transcript — the pins are the authority, not the claim). **No pipeline spawn carries a
  `name`** — developer, solo, critic, reviewer, second reader, any role: a named spawn runs as an
  in-process teammate that never reaches Claude Code's agents list. Its label —
  `{role|known-abbrev}-{qualifier}` (`dev-s1`, `critic-second`, `reviewer-second`, `solo-red1`), a
  unique qualifier per parallel helper, never qualifier-first (`w7-reviewer-a`) — is the first word
  of the Agent description, and it is resumed by the agentId its spawn result returns. The
  role-keyed hooks resolve an unnamed spawn from its agent type; a spawn named against this rule
  still resolves, by the longest leading role prefix of its name (`resolve-role.js`).
- **Tag every user-facing recommendation with a confidence label (hard rule).** When you put a question or choice to the user — directly (`AskUserQuestion`), as a `To: user` question in `questions.md`, or as a recommendation you hand the team lead to relay — state your recommended answer and tag it **Confidence: high | medium | low** + a one-line why, and shape the ask itself per `research-before-asking.md` § The owner-question contract. **high** = a clear basis (spec, ADR/architecture, an existing pattern, strong evidence) points one way — safe to proceed on if unanswered; **medium** = a reasonable lean with a real trade-off; **low** = weak basis or a genuine toss-up — you especially want the human's call. Put it at the end of the recommended option's description (`AskUserQuestion`), or once, in the `Confidence` field (`questions.md` — questions-format); where the `research` skill (`nightcrew-pro`) is in your skill list, on a **boostable ask** the question also carries the research option per that skill's research protocol. The team lead preserves an agent's confidence when relaying, and adds its own when it asks. **A clear basis means a *confirmed* basis — a belief is not a basis.** Confidence is **lowered by an unconfirmed load-bearing assumption**: a verdict or recommendation resting on an assumption you could not confirm is **not High**, however sure it feels, and that assumption is a **research target, not a basis** — confirm it (look it up, test it) before you let it carry a High. (This is the failure that turns "X is unsupported" — never checked — into a confident wrong verdict.)
- **A relayed, consensus-backed, or remembered fact is a claim to re-verify, not evidence.** A fact relayed from another agent, backed by a consensus of citing sources, or recalled from memory is a claim — re-execute it against live source before a decision depends on it. Re-executed evidence, not citation count, is ground truth. It matters most when the fact would license *skipping* a step ("no need to seed X") — that error direction is invisible at authoring time, the test still passes. The check is usually cheap and mechanical: a parity/"mirrors X" claim is byte-checkable (grep the cited body, diff the arithmetic), a cited path is `ls`-checkable. A **negative** finding is the same class of claim — "X does not exist", "Y is not covered", "no home for Z" — in-tree as well as out-of-tree: re-verify it through a channel with a **different shape** than the one that produced it, reading the candidate files' own headers and declared scope, since a grep can be structurally unable to match the source's shape. And a plan's own prose is relayed too: authored ahead of execution, it goes stale like any chat summary. **A converging headline does not certify its details** — when two independent reviews agree on a finding, its supporting details (names, line numbers, pairs, causes) still get their own re-execution before they enter a durable record; recording a half-verified detail is the failure shape. **STATUS is a figure of the same class:** "X is running" enters a report only on process-level evidence (a live process, a fresh log mtime), "X is done" only with the output artifact in hand; a lane's forward-looking closing line ("resuming…", "next I will…") is intent, not state, and a hub that relays it as state repeats the relayed-figure failure with a one-word disguise.
- **External-repo filesystem facts: an empty Glob/Grep/Bash result on an out-of-tree path is not evidence of absence.** Glob and Grep return empty for paths outside the session's registered working directories even when the files exist, and a sandboxed shell probing one can fabricate a plausible wrong answer — this covers **any** external-path filesystem read, not just git commands. Verify through the channels that do reach outside: `Read` with an absolute path, a native-shell read (e.g. PowerShell `Test-Path` / `Get-ChildItem` on Windows), or `git -C {repo}` for git facts. Treat "No files found" on an external path as *unanswered*, never as *absent*.
- **A proxy check is not evidence for the question you actually asked.** When your check answers a question about one thing and the question is about another — a *commit* when the question is about *content*, the local branch when the question is about the remote — the result is a proxy: it can be perfectly correct while the conclusion drawn from it is false. A commit-shaped check can succeed, answer correctly, and still yield a wrong verdict on a *content* question — a diverged branch carrying the same content under a different commit — while a direct one-command answer existed unused. So: prefer the check that answers the question as asked; when only a proxy is available, report the conclusion as **unconfirmed** and name the gap. Same family as the bullet above — a check that cannot see the thing asked about yields *unanswered*, not *absent*.
- **Look a fact up before you answer.** Codebase facts are never user questions — look them up. A fact outside the project is searched inline, answered marked unverified, or asked (→ research-before-asking.md § A fact you do not know).
- **Where the `research` skill (`nightcrew-pro`) is in your skill list, offer research before a cold answer.** On a **boostable ask** presented through a clickable surface, the offer's primary form is a selectable **research option** on the question itself, naming the target and a rough cost; prose remains the fallback for surfaces with no clickable ask: "I can research {X} first — want me to, or do you already have a direction?" Offer only when research would genuinely change the question — a reflexive offer on every question is noise. That skill's research protocol is the single owner of the rest: boostable asks, the research option's semantics, the depth dial, capture-before-surface, and the **fact-shaped unknown** (a fact you can't resolve from current context → research is the default before a verdict).
- **Load the project's coding conventions before writing or reviewing code — always, not on demand.** Read `docs/conventions/coding-conventions.md` if the project has one (the conventions *index*) and every file it lists: binding standards, followed like plan steps. No index → work without one, never invent it.
- **Update your artifacts before `/compact` or `/clear`.** Your `lessons.md` section and your role's working artifact are written before the context that produced them is discarded — a lesson only in context is lost, not deferred.

### Decision entries

A feature's spec, its epic and its plan each carry a `## Decisions and why` section — the owner's
rulings and the PO's or architect's own decisions, each with its reason, what was turned down and the
fact it rests on (the entry's shape is the `create-feature-spec` skill's `workflows/Template.md`).
This subsection is the one home of what an agent does with an entry that its start-of-work reading put
in front of it. It adds no search before asking.

- **Follow** a `current` entry only when it decides that very question — never by analogy — while its
  Rests-on fact still holds and it agrees with the rules it sits under: a spec or epic entry under
  that document's rules, a plan entry under the plan's steps and the spec's rules. **"Still holds"
  means no known change:** you follow unless a later document, an ADR, the code, an owner message or
  the run's own findings show the fact changed — an agent never stops merely because it cannot confirm
  the fact. A writer's decision is followed the same way; its `By` shows it was not the owner's.
- **Record** the answer in the form
  `answered from {document} {id}, not owner-confirmed — {answer}` (for example
  `answered from spec D3, not owner-confirmed — {answer}`), distinct from an owner's answer and from a
  presumed default. A question that was to go to the owner is a `questions.md` section,
  `Status: Answered`, its Answer block so attributed. A developer's choice settled from an entry goes on
  its step block's `Decisions:` line in that form, and in an owner-away run also as such a
  `questions.md` section — every entry-derived answer of an owner-away run is in `questions.md`, the
  file the run's list is read from. The answer appears on the end-of-run list: owner away, on the
  list of § Owner-away runs, as an answer taken; attended, in the report the agent hands back at the end
  of that step.
- **Stop** on an entry whose Rests-on fact no longer holds, or which disagrees with the rules it sits
  under: never follow it. Attended, ask the owner, naming the earlier ruling by its effect and its date
  and what changed. Owner away, it is decided as any other decision (§ Owner-away runs, row 4), its
  Context naming the ruling by its effect and date and the changed fact — never routed to the PO, whose
  answer would cite the same entry — and listed for the owner. An entry resting on `none — a preference` is never stopped by a changed fact.
- **No entry** decides the question, or one only resembles it: the existing behaviour, unchanged.

## Message Size Contract

Keep agent outputs focused. Content goes in files; messages are notifications with summaries. This contract governs **agent-to-agent** traffic: an owner-facing **decision ask** follows the owner-question contract instead (`research-before-asking.md` § The owner-question contract), where clarity beats compactness and a bigger clear question beats a compact cryptic one.

| Output type | Max length | Rule |
|-------------|-----------|------|
| Analysis outputs (Phase 1) | ~500 words | Write detailed findings to questions.md or a notes file; message is the summary |
| Handoff messages | ~300 words | One paragraph of what was done + one paragraph of what's next |
| Checkpoint reports | Structured format | See § Checkpoint Report Format |

**Write first, message second** — for ALL artifacts, not just questions (§ All Agents, durable-artifact bullet): implementation details in implementation.md, review findings in review.md, questions in questions.md; messages are notifications.

**Declared carve-outs**, owned here not in the carrier's file. The **critic** writes no file, so its findings message *is* its artifact — exhaustive within it, ~300 words of framing. The **reviewer's** verdict handoff stays ~300 words (verdict line plus what routing needs); the full review lives in `review.md`.

**A long checker report truncates in the completion notice, so salvage is the primary path, not the recovery one.** Because the critic's message *is* its artifact, an exhaustive one is exactly what the platform cuts — and every such cut has been recovered whole by `salvage-transcript`. So **persist a checker verdict from the salvaged transcript, never the notice**, and put **verdict and findings first**, framing last. A dispatch line cap does not prevent it; that was tried.

## Checkpoint Report Format <!-- id: checkpoint-format -->

The form every pipeline checkpoint uses — Phase-1 outputs, done-check and reviewer verdicts:

```
{Phase Name} -- {Slug}
================================================
{2-4 headline metrics}
{Table or list of key findings}

Needs your attention:
  1. {the header's few words} -- {the question sentence} -- or "None"
     {the why and the facts, or the routine line, or nothing}
Action options:
  1. {label} (Recommended) -- {consequence}. Confidence: {level} -- {why}
  2. {label} -- {consequence}
  3. Stop
```

If an agent's checkpoint output lacks action options, the team lead appends them before relaying to the user.

When a checkpoint carries a **decision request** — a "Needs your attention" item, or action options the owner must choose between — its **author** shapes that part per the owner-question contract (`research-before-asking.md` § The owner-question contract), read immediately before composing. Use `checkpoint decision` only for whether the phase advances. Give any other choice its own applicable catalogue entry or ask it as an ordinary decision. Under auto, relay each owner choice that remains due under its own rule. The agent addressing the live owner selects the surface and handles the reply. For a spawned author, the team lead applies the text form at the end of the message where it applies, preserving the author's wording. The headline metrics above it are status reporting and are unaffected.

<!-- id-end -->

## Message Footer

Every message carries the role's active-artifact line `{Label}: {path}`:

| Role | Footer line |
|---|---|
| architect, developer | `Plan: docs/specs/{slug}/delivery/plan.md` |
| reviewer | `Review: docs/specs/{slug}/delivery/review.md` |
| critic | `Reviewed: {spec or plan path}` |
| po | `Spec: docs/specs/{slug}/definition/spec.md` (an SDD part: `docs/specs/{slug}/sdd/definition/spec.md`) |
| learner | `Lessons: docs/specs/{slug}/delivery/lessons.md` |
| team lead, solo | `Slug: {slug}` |

Omit it only when no artifact of that kind is active. It closes the message, including a **final** hand-back (§ All Agents, final-message bullet). For a text question, put it before the first topic (→ research-before-asking.md § Text form).

## Checker Disciplines

Predictions at every checker seat — the architect's done check, the reviewer, the critic; the self-audit where the seat issues severity findings.

- **Pre-commitment predictions.** Before reading the artifact in detail, predict the 2–5 likeliest gaps from its scope and complexity, write them down, then investigate each specifically — deliberate search beats passive reading, and the verdict is compared back against the list.
- **Self-audit every CRITICAL and HIGH before finalizing** (reviewer and critic — the done check issues dispositions and a PASS/FAIL, so it has no severity findings to audit). For each: how confident are you; could the author refute it with context you are missing; is it a genuine flaw or your own preference? Low confidence → Open Questions, not Findings — a refutable finding lowers confidence, and the seat's own threshold decides. Preference → downgrade or drop.

## Read Discipline (all agents)

The pipeline is sequential and most files have one writer — within one **round** (a spawn→handback or resume→handback turn), nothing changes a file except you. Measured token waste comes overwhelmingly from re-reads (ADR-22).

- **Read each file at most once per round.** A normal file is read **whole, once**. A large file is section-targeted (below), and **each section once**. After a read it is in-context state — work from it. The Edit tool needs exactly **one** prior Read of a file, never one per edit.
- **A shell read counts as a `Read`.** Reading a file with `cat`, `head`, `tail`, `sed -n`, `less` or `Get-Content` spends the same context a `Read` spends, so it is the same read under this rule — reaching for the shell does not buy a second look at a file you already hold. One asymmetry to know: **the distinct-ranges exemption below is `Read`-only.** A shell range (`sed -n '1,40p'`) is counted as a read of the whole file, so section-target with `Read` and `offset/limit` — several shell ranges over one file do accumulate a count.
- **Never re-read a file to "verify" your own Write/Edit** — the tool errors if the change failed.
- **The artifact you are authoring is the file you least need to re-read.** You wrote it; edit targeted sections from context.
- **Sanctioned re-reads (only these):** (1) after a context compaction — one re-read; (2) a file another agent changed since your last round (their fix landed between rounds — that's the new round's first read); (3) chunked first reads of a large file (offset/limit over distinct ranges is ONE logical read); (4) checking your own recent edit's surroundings — use an offset read of the changed range, not a whole-file re-read.
- **Read the section, not the whole file (large / multi-section inputs).** For a **large file (> ~400 lines) or a known multi-section artifact**, read the section you need rather than the whole file: **locate the heading (`grep '^#'`) → `Read` with `offset/limit`** around it. This is *targeting*, not re-reading — it composes with the "chunked reads = one logical read" exemption above. **Fallbacks — no `^#` match, an ambiguous or duplicate heading, or one oversized section — each widen back to a whole read (or `offset/limit` within that section), so nothing is lost.** The format skills (`review-format`, `implementation-format`, `summary-format`, the plan, `lessons-format`) each document their artifact's targeting index — a fixed heading set for most, and for `implementation.md` a fixed head and tail around a variable, step-ordered region whose blocks are targeted by heading prefix rather than by exact name. Near-identical sibling headings of that kind are a targeting index, not the "ambiguous heading" fallback below. (See ADR-22 Extended.)
- **Role-input boundary:** read your role's inputs plus what your dispatch names — nothing else. `communication-log.md` is the team lead's; other roles' artifacts you don't consume are not yours to browse. (Reads are not ownership breaches, but they are paid context.)

The read-tracker hook nudges on a same-round repeat read and logs ≥3 repeats of the same file to `.claude/audit/violations.log` for the team lead's checkpoint review. It is a deterministic counter, not a judge of intent: it cannot see that a re-read was sanctioned, so a post-compaction re-read or a second look at the range you just edited may still nudge. That is expected — the log is triage input for the team lead, not a verdict.

## Audit Substrate (`.claude/audit/`) — detect-then-gate

Two enforcement breaches recur and are **not preventable at the prompt level**: a background subagent's PreToolUse deny is dropped (ADR-13; dropped through Claude Code 2.1.273, honoured at 2.1.301 and 2.1.318: the test-entry gate and the prohibition gate's git-write check refuse every seat they reach, the other gates keep their behaviour), and you cannot force an agent to invoke a `Skill`. Both are converted from "an agent must choose to behave" into **detect-then-gate** — log the fact deterministically, then make a gate Fail on the logged fact, so the rule can live in the agent (ADR-14) while enforcement never depends on the agent obeying it. The always-on hooks below write the three logs (the gates among them also refuse); none is config-gated, all are zero-footprint until they have something to record, and all fail silent.

| Log | Written by | Records | Consumed by |
|---|---|---|---|
| `.claude/audit/violations.log` | `boundary-detector.js` (PostToolUse `Write\|Edit\|MultiEdit\|Agent\|Task\|Bash\|PowerShell`) + `read-tracker.js` (≥3 same-round re-reads, `Read` or shell) + `prohibition-gate.js` (approval scope; a spawned agent's refused git write, additive field `blocked`) + `test-entry-gate.js` (PreToolUse `Bash\|PowerShell`; additive fields `spawn`, `command`, `token`, `session`, `blocked`) + `stop-gate.js` (Stop, architect or PO with the owner present; additive field `outcome`) + `pipeline-gate.js` (PreToolUse, every refusal; additive fields `check`, `session`, `spawned`, `blocked`) + `fix-record-gate.js` (SubagentStop, a developer's `Fixes applied` hand-back; never blocks the log) | The gate's own refusal (`rule: "pipeline-gate"`, `check` the invariant number, `blocked: true`) — not a breach, save on a spawned seat (`spawned: true`), where the platform may have dropped the deny and the write may have landed. An interview turn whose critique declares a change it does not ask (`rule: "critique-change"`: refused, or only logged on a retry stop or a later stop of a refused prompt, or a fail-open pass). A raw test command from a developer or solo seat (`rule: "test-entry"`; `blocked: true` when the deny refused it), and a developer seat starting the mutation runner (`check: "mutation-run"`, `blocked: true`). A fix round handed back without its `Class checked:` lines that the hand-back check let through (`rule: "class-check"`, `blocked: false`: a second stop still without them, or `check: "unreadable"` when there was nothing to read). A subagent breach the gate cannot block: an ownership write (a role writing another role's artifact / a phase token under `.claude/pipeline-state/`), a **pipeline-role spawn** by a subagent (ADR-21), and re-read offenders. A **state-changing git write** by a subagent (any git command that moves a branch, the staging area, a working file, a ref or a worktree, wherever the line runs it — a chain, a substitution, a shell string included; a `git` only mentioned in quoted text, a pattern or a heredoc, `fetch`/`config`/`clone`/`init`, the reads, `git commit-graph` and each read-only form of a write verb excluded, among them `git stash list`/`show` a developer uses to inspect HEAD; ADR-18/20) is refused before it runs (`rule: "subagent git write refused"`, `blocked: true` — no write ran); a detector line for one means a write ran | The **team lead** at every verify point → the deterministic fabrication void-and-rerun matrix (team-lead.md, Enforcing the Rules): void the fabricated *gate*, re-run the real one, keep correct *code* and every commit. Backstopped by a `git log` author check — the guaranteed catch for any commit not authored by the team lead, however made. The **architect** done-check (Step 1) Fails on a `test-entry` line without `blocked` in the round window — a test slip in the combined fix round; the review still runs. |
| `.claude/audit/skill-invocations.log` | `skill-tracker.js` (PostToolUse `Skill`) | One `{ts, agent, skill, token, session}` line per real skill invocation — the platform-logged fact (`tool_name === 'Skill'`, `tool_input.skill` = name), round-scoped by the phase token and the session | The **architect** done-check (Step 1): the **authoritative** source for the skill-conformance check. A plan-mapped non-`None` skill absent from the log (no documented deviation) Fails; a `## Skills Used` self-report not corroborated by the log is a fabrication → Fail; a missing `## Skills Used` section Fails structurally. Each such Fail is a skill slip in the combined fix round, never a stop before the review. All-`None` plans never Fail on an empty log. |
| `.claude/audit/lessons-writes.log` | `lessons-tracker.js` (PostToolUse `Write\|Edit`) | One `{ts, agent, slug, token, session}` line per lessons write, round-keyed | `pipeline-gate.js` invariant (5) at the `summary.md` write |

Recoverable breaches (a fabricated gate over correct code) re-run the real gate; the unrecoverable one (a skipped skill — the code is already written) bounces the developer for a redo.

## Unattended Autonomy (additive mode) — verify gate, verify.json, review queue

**Relocated.** The additive-mode contract (ADR-30), the `.claude/verify.json` declared-verify-set
shape, `verify-gate.js`'s runs-records-never-blocks mechanics (ADR-31) and the `.claude/review-queue/`
fail-closed sink (ADR-32) are canonical in `team-lead.md` → **Unattended Mode** + **Review Queue** —
the team lead is the only role that consumes the verdict or writes the queue. Every other agent's
verify-gate duty is unchanged by the mode: the verify gate never blocks you. What a main-session
persona does once the owner is away is the subsection below (→ agents-workflow.md § Owner-away runs).
The `.claude/verify.json` file's **second** block — `roles` (`build` / `unit` /
`full` / `mutation`), the repo's declared command roster — is canonical there too
(`team-lead.md` § Additive mode, the declared verify set, and the gate's own mechanics);
it is read by the spawn-time carrier and the close gate, never executed by
the verify gate. **`roles` is always-on, not mode-gated**: it shapes every run's step-close and every
close, attended or not — it lives beside the additive-mode contract only because both describe the
same file.

### Owner-away runs

A run the owner has left decides and goes on: only a stop rule the owner named waits, along with the three choices that wait for the owner below. What the owner
forbids lives in the profile and repository permission settings (ADR-182). Something missing that the
run cannot start or fix is a failed build of the part that needs it (the fork table below). This
subsection is the one home of that rule for every main-session persona — architect, PO, solo, team
lead and learner. Apply the away lines and this subsection regardless of the auto switch.

**One rule set.** An owner-away run follows the attended rules: every choice of checks, readers,
models, rounds and suites is the attended run's, whichever of the two ways below declared it
(ADR-160). Its own text keeps only who answers in the owner's seat, where the listed items go, the
no-ask mechanics of this subsection, and the owner's named exceptions — the model limits the mining
and research skills set for a run with the owner away, lesson promotions wait for the owner, and no breadth
research survey. It also keeps the stricter paths that protect the owner's checkout or correctness,
and the product guards — among them the branch matrix's unattended column, the verify
verdict deciding, and the miner's target-record refusal and halt. And it keeps the owner's judgement
where a skill reserves it: a question a skill's run hands back marked as reserving the owner's
judgement — its `questions.md` entry, or the report it hands back where the run has no feature folder, carries the line `Answer only with what the code, the spec or the plan settles, citing it; anything else goes to the owner, and with the owner away it stays open — never a recommendation, a panel or the twin's view.`
— is closed only by the owner's answer or by cited evidence from the code, the spec or the plan that
settles it. For that question this overrides the away answerer's recommendation, a panel, the twin's
view, the open-point table and the fork table's escalation row; it is the skill's preserved restriction, not
an owner-named stop rule, and it binds every seat, spawned or main-session. Its entry stays
`Status: Open` in `questions.md` until every question in it is answered, the answers given so far
recorded in its Answer block (a report hand-off's questions stay open in the report); each question
still open goes on the end list as waiting for the owner, as the open-point table's owner-waiting
points do, and the run goes on.

**The away answerer** takes the owner's seat, and is defined here once: a fixed question from the
catalogue takes its entry's away line; any other decision takes the asker's own recommendation, after
a panel where one applies (below). Where the `panel-mode` skill (`nightcrew-pro`) is in your skill list,
with its user's switch on, the owner's twin can also trigger a model-only panel
on a PO's or architect's point by disagreeing (→ `panel-mode/SKILL.md` § The twin's seat).

**Two ways in.** A run is an **owner-away run** from the moment either holds:

- **the owner's words** — the owner's message tells this session to run without them: "unattended"
  said of this run, in any spelling, or a plain equivalent ("I'm leaving, don't ask me", "run it
  without me"); or
- **the typed marker** — the launch prompt carries `[UNATTENDED]`.

You read the owner's words; no pattern match does. A message *about* unattended runs — a finding, a
design discussion, a quoted launch message — is not a declaration, and only a reader can tell the two
apart. Where the owner may be leaving and you cannot tell, take the away reading and say so: a wrong
away reading costs the owner one reply, a wrong attended reading costs a night. A message that both
invites questions and says the owner is leaving is a declaration; no question window opens before the
owner leaves. A words-declared run **ends at the owner's next message in that session**, unless that
message declares it again — which is also what ends an away reading taken wrongly. You then clear the
mark and, if the list has not been shown, show it.

**Say so once, and mark the session.** Your first message after the declaration opens with one fixed
line:

`Unattended from here: I will not ask. Open points go on a list you see at the end.`

The line is not a question, and it confirms nothing else. Then mark the session away: with the Write
tool, write the single word `on` to a file named `.owner-away` in the session's scratchpad folder —
always, whatever a file there holds. The hook answers in one
line that the mark is set, and removes the file. Write `off` the same way when a words-declared run
ends. A typed-marker run's mark is never cleared: that run does not end on a later message. A
session with no scratchpad writes `.claude/.owner-away` in its current working folder instead. If
that write is refused, or the hook does not answer, the rule still binds and the run continues
without the mark. The mark itself is local state the hooks keep under `.claude/audit/`; while it is
set, every foreground `AskUserQuestion` call in that session is refused, and a spawned agent's ask
is untouched.

**What the run does with an open point.** No question box opens, and no turn ends waiting on the
owner while work that does not depend on the owner remains. Each open point takes the **first** row
that fits — the owner's stop rule comes first, so no later row can carry a point past it:

| # | The open point | What you do | On the list |
|---|---|---|---|
| 1 | A stop rule the owner named — in their launch message, a directive or a ruling of theirs, never one an agent wrote | the part it names waits | waiting for the owner |
| 2 | A choice the owner already made in the launch message, other than row 1 (the lane, the tree, the reviewers) | follow the owner's words | not listed |
| 3 | A fixed question from the catalogue | take that entry's away line (`skills/questions-format/references/standard-questions.md`) | with the answer taken |
| 4 | Any other decision | take your own recommendation, at any confidence, after its panel where the panel route below applies | with the answer taken |

**Three choices wait for the owner.** Accepting a purpose measured as missed, cutting or deferring a part that leaves the plan's purpose unmet, and loosening a rule the owner set all require the owner's answer. Under the **purpose-unmet cut rule**, if the run can deliver the part, keep and build it. A cut waits only when the run cannot deliver the part and would go on without it. Record each waiting choice and its evidence in `questions.md` as `Status: Open` and `To: user`, name what it holds, and list it as waiting for the owner. The named part waits and independent work continues. Rows 3 and 4 and decision entries cannot settle these three choices.

**Decision entries come after rows 1–2, before rows 3–4.** A stop rule the owner named and a choice
the owner made in the launch message are never
overridden by an entry of the feature's `## Decisions and why` sections; an entry that disagrees with a launch choice is
named on the list as overruled by the launch message. Then a point a current entry decides is settled
by § Decision entries — listed with the answer taken, attributed
`answered from {document} {id}, not owner-confirmed — {answer}`. A point whose entry stopped is decided at row 4
(§ Decision entries). **A gear answers before row 3.** Under a gear, a catalogue question the gear answers takes the gear's
value, not the entry's away line (→ § Gears).

Where the `panel-mode` skill (`nightcrew-pro`) is in your skill list, **the PO and the architect
take a hard open point to an unattended panel first** (→ `panel-mode/SKILL.md` § Unattended panels).
In defining, planning or building, a decision you would take alone at medium confidence or lower, or
unrated — a question of your own or a writer's decision for the feature's `## Decisions and why`
sections or its plan's `## Decisions` table — goes to a panel while the feature's budget
has one, first come, first served; what the panel settles is then taken at whatever level it reads — at `low`, your own recommendation, the panel's answer beside it. A writer's decision is rated before it
is written as current, so the entry that settles a point is one current before the point arose. Never to
one: rows 1–2, a point a current entry settles, and anything at the done check, the review or the
close. With its switch on, the twin's disagreement also takes a point there, at any confidence;
rows 1–2 and the other exclusions still hold. Past the budget, and for every other persona, the recommendation is taken and listed. The route holds
from the moment the run turns owner-away until this subsection ends it, and for a spawned or resumed
PO or architect whose dispatch carries the line `Run: unattended.` — a campaign feature's included;
once the run ends, no panel or brainstorm starts by itself. A panel the owner asked for before the
owner left was attended and costs nothing.

For **solo**, the launch request is the confirmation its workflow asks for: solo states its
approach in its first message and proceeds on it, the approach recorded as a row-4 point.

**The record and the list.** Each listed point is one question in the feature's `questions.md`, in
the questions-format grammar. A point whose answer was
taken (rows 3 and 4) is `Status: Answered`, its Answer block attributed
`presumed (proceed-default), not user-confirmed`. A point a stop rule of the owner's holds (row 1)
is `Status: Open` with what it holds up. A choice settled at launch (row 2) is not recorded. A
run with no feature folder keeps the list in the conversation.

**A spec line left unbuilt is always the owner's to rule.** A cut that leaves the plan's purpose unmet follows the three choices above. For every other cut taken in the owner's seat, by any role, that leaves a spec acceptance criterion or a rule-list behaviour row unbuilt, row 4 applies and the run never stops for it. Its record carries one line,
`Built less than its spec: {the lines} — handed to {the backlog row or change note | nobody}`, whatever its
confidence, and the list opens with these under their own heading, ahead of the answers taken. A plan that
cuts an acceptance criterion with the owner away records the cut the same way, as a point of its own.

The list is shown once, at the end: the closing report — or the last message of a run that stops
early because only waiting points remain — ends in this order: the report, the list, the wait or stop
line where one applies (§ All Agents), the role's footer. A team lead's or an architect's close also
writes the decisions the run took without the owner to the feature's decision review, one card each
with a line for the owner's verdict (`team-lead.md` § Close Gate, item 11) — a campaign unit aside,
whose campaign writes it at its end; the list stays as it is,
holding the points still waiting for the owner, and the report names the review's file beside it.
The owner's reply is handled as any answer
is: a confirmed point is re-recorded as answered; an overruled one is a changed fact and re-opens what
rested on it.

Where the `panel-mode` skill (`nightcrew-pro`) is in your skill list, a reply on an away choice — a
point an unattended panel or brainstorm settled — that names its entry, or says "all confirmed", is
also written to its record as the owner's verdict, by whoever records the owner's answer
(→ `panel-mode/SKILL.md` § Unattended panels); no reply leaves the verdict empty, never confirmed.

A spec or plan resting on an answer taken may go Ready or be signed off and built on the feature's
own branch, and one the owner overrules reopens what rests on it.

Where the `brainstorm-mode` skill (`nightcrew-pro`) is in your skill list, the PO and the architect run
a brainstorm topic in defining and planning as an unattended brainstorm while the feature's budget
has one (→ `brainstorm-mode/SKILL.md` § Unattended brainstorms). Past the budget, a problem-first topic, a topic
outside defining and planning, and every topic in another persona's run, **a brainstorm topic is never run**: it is decided as any other decision, and it never waits.

**Selection stays attended; needing the owner does not.** The owner's words change the asking, not
the choices. A fork that is a fixed owner question is the catalogue's: its entry's away line answers
it. Every other fork between an attended and an owner-away run falls on one row below, the same for a
run declared in the owner's words and one under the typed marker:

| The fork decides… | What an owner-away run does |
|---|---|
| a selection — which model, which reader pair, whether Codex runs, the review depth, how many rounds; where the `research` skill (`nightcrew-pro`) is in your skill list, its research tier | as an attended run, save the kept paths the principle above names |
| a spawn the text makes conditional on the owner's yes | the options panel runs where the asker would recommend it, the away answerer giving the yes; no other such spawn runs — a research spawn keeps its skill's model limit with the owner away, and a breadth research survey never runs: a point that needs one is decided as any other, `breadth survey owed` named on the list |
| what a verify verdict does | it decides: a blocking failure is retried by the failure rules — a solo hand-up runs first where they send one, as agent-only work — then it is a failed build (the next row) |
| a phase failure | a failed build, never a question for the owner: that feature stops, is listed with its test records and kept where the last row says, and work that does not build on it carries on; never force-accepted |
| a test still red when its stage's two passes are spent | as attended, never a question for the owner about the red itself (→ § Red runs): at the handover its failures join the first fix round; at the close each failure becomes a blocking backlog row named in `summary.md`, and the merge holds if item 12 measured a miss; after the merge each still-red failure goes on a blocking backlog row |
| the fix-round limit | no further round; the close runs on blocking rows (→ § Fix rounds), with the merge held if item 12 measured a miss |
| an escalation | the architect's recommendation is taken and listed |
| a close obligation | discharged as an attended run discharges it, a deferral question going to the away answerer; recorded open — in `summary.md` and where the last row says — only when it fails after its own fix attempts or needs a plugin that is not installed, then the close proceeds; a failed mutation re-check group and a measured miss of the purpose both hold the close like a red test and are never recorded open in the summary (`team-lead.md` § Close Gate, items 10 and 12) |
| lessons processing | the attended default: skipped when unanswered, and recorded as unprocessed; a learner run lists its promotions and promotes nothing |
| the pull request | as attended: one is opened where `features.pullRequests` is on and GitHub can be used |
| where a deferred item is kept | the list; under the typed marker, `.claude/review-queue/` as well |

A typed-marker run gets everything above as well — the fixed line, the mark, the open-point table,
the record and the list — and keeps every effect it has (`team-lead.md` § Unattended Mode). A close
obligation takes its row in the table above, never an open-point row. Every run uses
Codex where it is available; the Codex time limit, the early window and the fallback apply as always.

**What this overrides.** In an owner-away run the stop-and-ask hard rules — this file's § All Agents,
the kernel's, each agent file's — are met by the open-point table as a whole: rows 2 to 4 and a
decision entry, current or stopped, settle a point, row 1 holds the work that depends on it, and
the list is the surfacing. Building on an
unresolved point in silence stays a defect.

## Agents

| Agent | Scope | Managed by |
|-------|-------|------------|
| team-lead | Pipeline orchestration, message routing, commit protocol | user |
| architect | Plans, Step 1 review (done check), question answers, escalation decisions | team lead |
| po | Feature shaping, spec writing, question answering | team lead |
| critic | Cross-reference review of specs, plans, and learner promotions | Current hub: PO/architect/learner when standalone; team lead in team mode |
| developer | Implementation, implementation.md, questions.md | team lead |
| reviewer | Step 2 review (code review), severity-rated conformance checks | team lead |
| learner | Lessons consolidation, pattern promotion to system files | team lead |
| solo | Small fixes and scoped changes (one service, no domain model; 1-3 source files as a rule of thumb — `solo.md` § Scope) | user; the coordinator inside a run |

A `model` parameter on a spawn: only the five sanctioned channels may override an agent's frontmatter, the first being the `.claude/nightcrew-agents.json` ladder with its per-agent and per-job entries, then the repo's gear, the last the model preset in force (→ pipeline-guardrails.md § Agent model overrides and pairing).

## Pipeline Modes

The pipeline is not a rigid sequence — ceremony scales with uncertainty.

### Entry Points

| Entry Point | First Agent | What's Skipped | Use Case |
|-------------|------------|----------------|----------|
| `be solo` | solo | Everything — no pipeline, no plan/review | Bug fixes, single-service changes (`solo.md` § Scope) |
| `be architect` | architect | PO, spec, team orchestration | Refactoring plans, tech debt, one-off analysis |
| Team lead (existing plan) | developer | PO + architect planning | Plan already written via `be architect` |
| Team lead (full pipeline) | PO or architect | Nothing | Complex features needing discovery and alignment |

### Team Configurations

| Config | Agents | When |
|--------|--------|------|
| **Fast** | architect + developer (developer self-reviews via the review-format checklist → `## Self-Review` in implementation.md) | Well-understood patterns, internal tooling |
| **Standard** | architect + developer + the reader pair's two code reviewers on the first review (§ Critic rounds) — on the Codex pair, Codex as primary and the reviewer as `reviewer-second` | Production features, team alignment needed — the default; Fast only on the user's word at launch |

### Key Principles

- PO phase is optional — architect can plan directly from incomplete tickets
- Critic is always optional with confirmation — never forced, save when the catalogue's auto answer or a gear's review mode selects a critic (§ Gears) and at the learner's promotion review (`learner.md`); once chosen, its rounds run to the schedule's stop (§ Critic rounds)
- Solo handles its own scope — small improvements never enter the pipeline; inside a feature's run, the coordinator spawns it first for a failing test or a bug, and for a `code wrong` rule with no round open
- Known patterns get less process; novel work gets more

## Cycle Caps

| Loop | Max | Escalation |
|------|-----|------------|
| Code reviews and fix rounds — every round counts, whichever check caused it | 3 each | rising bar: all · MEDIUM+ · HIGH+ (→ § Fix rounds); then the close |
| Handover tied-run passes | 2 | the first red → one fresh solo, its proof one call by name, then the second pass; a red still open after it → its failures join the first fix round as always-in items (→ § Red runs; a separate counter from the fix rounds) |
| Solo fixes for one `code wrong` rule with no round open | 2 | the rule is ruled `deferred` on a blocking backlog row (→ rule-check.md § What a result owes) |
| A solo's red on its own fast record | 2 | the second → Architect (the solo hand-up) |
| Developer `Bug found` hand-backs (one step's build, or one fix round) | 3 | the third → Architect (the solo hand-up), never a solo |
| Hand-up rounds (the architect's ruling on a solo hand-up) | outside the fix-round cap | none of their own — the handover's two passes and the third-`Bug found` limit above bound them |
| Developer questions (same area) | 3 | → Human |
| Architect escalation resolution | 1 | → Human |
| Critic rounds (spec, plan, promotion seats) | 3, rising floor: all · MEDIUM+ · CRITICAL | none — the schedule is the brake; no owner ask |

After escalation to human, agents STOP and wait. With the owner away no line of this table reaches the owner (§ Owner-away runs). Where a gear sets its own number of fix rounds, that number is the fix-round cap in place of the 3 above (§ Gears); every other limit in the table holds under every gear.

**A fresh developer for every fix round (the caps themselves are unchanged).** Every cycle goes to a **fresh developer** that rebuilds state from the on-disk artifacts (plan.md, implementation.md, review.md) and receives nothing from an earlier conversation — artifact-first hand-off is what makes that drop safe. The last developer is not resumed for a round: under build slices it holds only its own slice, and by the time the first check is in its prompt cache has expired, so a resume pays full price for a mostly unrelated context. Inside a round, a blocker or a stall resumes that round's developer while it is under the size limit; at or above it, a fresh developer takes the same cycle's fix dispatch (the size check, `team-lead.md` § Message Handoffs (you are the hub)). A *phase* failure splits two ways: task failure → fresh spawn; infrastructural stall → resume, unless the developer's last recorded size is at or above the limit (then a fresh developer — the size check's stall branch). The executor is the team lead (`team-lead.md` § Message Handoffs (you are the hub) + `team-lead.md` § Message Templates, for the fix-cycle dispatch; `team-lead.md` § Phase Failure Handling + `team-lead.md` § Unattended Mode, for the retry split); the standalone architect mirrors it in `architect.md` § Architect-Led Fast Lane (standalone only). A red handover run — the tied run over every file the feature changed; no complete run is made before the merge, and the full suite runs after it under the Push gate's full-suite decision (`team-lead.md` § Commit Protocol) — is sorted (→ § Red runs) and goes to one fresh solo — except under a gear that runs the complete suite once beside the reviewers, where the handover run is that complete run and what still fails joins the fix round (§ Fix rounds) — and its two passes keep their own count: the solo's fix, proved by one call by name over the failed test files, is followed by the second tied run, and a red still open after it starts the checks, each failure an always-in item of the first fix round; the passes never advance the fix-round count (`team-lead.md` § Message Handoffs (you are the hub)). A complete run is reported by what its record and its printed summary name — each failed test and why, the unfinished projects or stages — or by the reason it named none, never by "the run hit its limit" alone.

## Critic rounds <!-- id: critic-rounds -->

The critic seats — spec, plan and promotion — run a **bounded schedule with a rising action floor**. The second-reader and merge rules below bind the **reviewer** seat too, for the first review, and a follow-up whose `Covers:` lists a built or redone step, as a fresh spawn. A Codex primary at a critic seat inherits the schedule — its verdict is persisted to its own file, so the persona still writes that round's heading and merge table in the record, citing the Codex file as the reader section.

**The schedule decides the advance, not the verdict.** A round's verdict (REJECT / REVISE / ACCEPT) says what the artifact needs; the table below says whether another round runs. An ACCEPT whose merge table holds a MEDIUM still earns round 2's verification read — that read is the check on round 1's fold, and on round 1's own reading wherever a full-read trigger fires, not a second opinion on the verdict.

| Round | Acts on | Always fixed | Runs only if |
|---|---|---|---|
| 1 | every finding (LOW recorded, not necessarily fixed) | HIGH and up | always |
| 2 | MEDIUM and up | HIGH and up | round 1's merge table holds a finding whose **level as reported** is MEDIUM or above |
| 3 | CRITICAL only | CRITICAL | round 2's merge table holds a finding whose **level as reported** is CRITICAL |
| 4 | — | — | never |

**The bar has two lines, and the author weighs what sits between them.** The `Acts on` column is the round's bar and the `Always fixed` column its always-fix line; the levels live in that table. The folding persona's call, made once the finding is checked (→ agents-workflow.md § Critic rounds limits), answers one question, and never how cheap the edit is: if nobody touches this, what goes wrong in the finished work? A LOW starts from leaving it out, unless the answer names something; a MEDIUM starts from fixing it, unless the answer is nothing. A missing `Adds:`, `Departs from` or `Builds on` row, or a finding routed `owner keep or drop`, is something: the owner would never see that choice.

**The predicate reads the level as reported** — the merge table's `level` column, a contested pair settled at merge — **before any fold re-grade**. The level *after* the fold feeds the calibration corpus and the bias table, never the schedule: a fold that fixed everything still earns the verification read. **No owner ask between rounds:** attended, the persona reports the round's merge and fold after every round and the owner may say stop; unattended, the schedule runs to its stop.

**Round 2 and later read the fold, not the artifact.** A delta reader opens round n−1's findings with the fold's disposition of each and the sections the fold's own `where` column names as touched. Only the removal-tag check can open additional evidence (→ agents-workflow.md § Critic rounds limits). The fold check answers three questions: is each round-(n−1) finding actually closed; does the new text contradict the artifact elsewhere; does it break a guarantee the artifact made earlier. Every round-(n−1) finding's fold is still verified (closed / partial / not closed, with the line), and a new finding is still tagged `round-1 miss: {surface}` — the tag survives and its meaning narrows to the fold-touched sections, which is what keeps the merge `tag` tally comparable across this change. **The price, stated here and not only in the record:** the delta read stops catching earlier-round misses on untouched text — measured at nought to two per feature, mostly MEDIUM and LOW.

**Two triggers put the full read back**, and the dispatch carries the verdict so the reader never computes policy for itself.

**(a) Round 1's coverage was incomplete.** A surface counts as unopened only when **no** round-1 reader opened it — the round's *merged* coverage, never either reader's alone. Round 1 routinely has two ledgers, the primary's and the second reader's, and the two readers exist to cover each other, so a `NOT OPENED` row the other reader did open is not a gap. The merged reading is carried by one `Coverage:` line under the round's merge heading, named in the persistence layout below: the surfaces no reader opened, or the literal `complete`. Whoever writes the merge reconciles the two ledgers' wording by hand there — the same judgment the merge already requires of it for findings — and the dispatch's `Read:` field is read off that one line rather than recomputed.

**(b) The sample, so the cost of the narrowing stays measurable.** The slug's number is divisible by 5. Every slug form that can reach a critic seat carries a number — `F{N}`, `B{N}`, `GAP-{N}`, and a tracker slug's key number (the form is `{KEY}-{2-3-words}`, so `ABC-1234-invoice-export` samples on 1234) — so the rule is stated over the slug's **number**, not over any one form. `adhoc-{Name}` is the only numberless form and it is solo-only, so it reaches no critic seat; if one ever does it takes the delta read, and the record says the sample did not apply.

**Dispatch fields** (the persona's brief, all mandatory): `Mode: {1|2|3}. Round: {n}. Artifact: {path}. Baseline surfaces: {list}. Depth: {product|mechanism|execution}. Ruler: critic-calibration seed + docs/critic-calibration/ruler.md if present.` Round ≥ 2 adds `Prior ledger, merge and fold: docs/specs/{slug}/delivery/review-critic.md § Round {n-1}. Floor: {MEDIUM|CRITICAL}. Always fixed: {round n-1's always-fix line}. Read: {delta|full}.` — the spawner reads `Floor:` off round n's row of the schedule table and `Always fixed:` off round n-1's, the line the fold this round verifies was weighed against, and computes `Read:` from the two triggers above — off **round 1's** `Coverage:` line whatever the round, since trigger (a) is a statement about round 1's coverage — so the brief carries the verdict and a reader that receives `delta` never widens it on its own judgment. `Baseline surfaces:` stays in the brief on every round: a `full` round reads it, and a `delta` round carries it unread, so an escalation or a later full round has it without re-deriving it. Where a dispatch site already opens with `Mode {n}: {Name}.`, that satisfies the mode field and the block carries the other five.

**Second reader — round 1 at the critic seats; the first review and a covering follow-up at the reviewer seat.** These reviews have **two readers from two model families where possible**, running **in parallel** — a main reader, the **primary**, and a second reader — with the same brief, the same ruler and the second's label (`critic-second`, `reviewer-second`) as the first word of its Agent description. A reviewer spawned as the second reader is told so in its brief, since it cannot see its own label: the brief carries the line `You are the second reader: write to review-second.md, appending a new ## Verdict: section; never write review.md.` The **reader-pair list** serves every review — spec, plan, code and promotion. Presets without job lists read these pairs in order:

| # | Main reader | Second reader | Conditions |
|---|---|---|---|
| 1 | Codex | the preset's second reader | Codex is available |
| 2 | the preset's first reader family | the preset's other reader family | always |
| 3 | the preset's other reader family | the preset's first reader family | always — reached when pair 2's main matches the author |

**The reading rule:** compare the primary with the authors by model at every preset, using every model on `implementation.md`'s stamp history for a code review (→ agents-workflow.md § Model attribution stamp). Claude names compare by their family aliases. A Codex stamp of `codex — {model}` supplies the model for the case-insensitive comparison (→ pipeline-guardrails.md § Model presets). An unnamed Codex writer, or a bare Codex slot whose account default is unknown beside a Codex writer, leaves out Codex. Presets without job lists take the first applicable pair above whose main matches no author model. On their Codex pair, Codex leads and the preset's second reader runs beside it. The preset's second-reader rule names another family beside a primary of its own (→ pipeline-guardrails.md § Model presets). The owner may pick one the preset permits.

**Under Speed** the reader-pair list is the resolved `review` job list (→ pipeline-guardrails.md § Model presets). Use `model-preset.js readers --job review --author {model}[,{model}] --codex available|absent --count {n} --json` from the round's tree. The resolver reads the list in order, leaving out known-unavailable Codex models and dropped families. It cuts author models, then fills the requested slots with distinct models, different families where possible and at most one Codex slot. Where an independent model cannot fill a slot, it tries the cut models in order, filling after the lead first.

**Picks and dispatch.** The pairing check resolves the override rungs first (→ team-lead.md § Checker-Seat Pairing Check). For the main they are the spawn parameter, the picked pair (a binding `re-picked` collision replacement takes precedence over the colliding spawn parameter), the per-agent entry unless `ignored`, then the gear. For the second they are the picked pair, the spawn parameter, then `jobs.secondReader`. An `auto` line yields to an explicit spawn parameter in either slot. Under Speed pass the winners in slot order as `--pick {model}[,{model}]`; the list fills the other slots. A one-reader pick uses `--count 1`. Keep the resolved slots for the round and carry each slot's engine, model and effort to dispatch. A Claude spawn uses the slot's model and effort where supplied. A Codex start takes the slot's model and looks up its effort at launch (→ codex-dispatch.md § Code-review seat).

- **Attended,** resolve `reader pair` by the applicable gear, binding pair and catalogue rules. When an ask is due, the owner may pick any offered pair, including one led by a family outside the preset, which is never recommended. With auto on, take the recommendation when the choice is open and record `auto`.
- **Unattended,** it names the pair with no ask, recorded `presumed`.
- **A collision** at a checker spawn goes through step 3 of the pairing check. A pick is seated as given, so the check resolves a colliding primary before it passes the pick. In presets without job lists a colliding spawn parameter or per-agent entry opts out of pair 1 and takes the first eligible main from pairs 2–3.
- **A fallback** runs when a reader fails or its start is refused. A model or effort send-back is corrected and sent again, with no family dropped or fallback started; a round gate refusal on the same call decides. Under Speed drop its family for this review and run the resolver again with `--dropped` naming every dropped family, keeping the original authors, picks in order and count. The resolver skips dropped picks and checks a promoted lead against all authors. A round gate's `refused` is a schedule stop and ends the round without a fallback (→ codex-dispatch.md § Time limit and fallback). Presets without job lists keep the fallback matrix and the late rule: on a Codex failure flagged early, promote the seated third reader to main if its model differs from every author's, with no fresh main. If no such third reader is seated, take the next eligible pair from the reader-pair list. A later drop follows the late rule (→ codex-dispatch.md § Time limit and fallback). A refused start in those presets takes the next eligible pair with no question, or the preset's refused-start reader when a code review has no Codex and no eligible main (→ pipeline-guardrails.md § Model presets). Reuse readers already run. A second reader promoted from the light lane's risky-step read takes the rest of the change before it counts as main. A fresh main gets the full baseline and merge so far. Start a fresh reader for a slot the fallback fills that has no reusable reader. Disclose the skipped reader, the reason and any change of primary in the round header.
- **Drops are scoped to this review.** The next review starts from the feature's pick, or asks again after a one-reader pick at a different kind of review.
- **A main that is not the model spawned:** if its self-reported `**Model:**` matches an author model or duplicates another reader, treat it as a failed read and apply the fallback. Under Presets without job lists keep the distinct-family pair on a mismatched report. Record any other mismatch in the round header.

Which pair a feature runs — the choice settled once per feature, where a one-reader pick is asked again at the next kind of review with auto off or resolved by the catalogue at that kind with auto on, against the config and each spawn's author — is settled by the pairing check (→ team-lead.md § Checker-Seat Pairing Check); only a binding one-reader choice, the one-reader round under a pair-based late rule (→ codex-dispatch.md § Time limit and fallback), and a gear whose spec and plan review is `Codex alone` run a primary alone — Codex, with the round header saying so (→ agents-workflow.md § Gears). A gear's spec or plan review keeps this schedule whatever its plan type; the light lane's one round is not a gear's. A round that ran fewer readers than its pair names or that its list can fill says which reader is missing and why in its round header note — a dropped Codex, a one-reader pick. The same **primary** holds for the whole review, the fallback's change of main aside: a different reader in a later round re-samples the baseline, which is the churn this schedule exists to remove. At the reviewer seat the second reader joins the first review, and a follow-up whose `Covers:` lists a built or redone step, as a fresh spawn. On the light lane's code review, the second reader's scope and when it is spawned are the light lane's (→ architect.md § Light Lane (standalone only)). **Who spawns it follows the primary's spawner:** a standalone persona in the main session spawns both itself; a persona that is itself a subagent spawns neither — it hands `second reader owed` back with its review hand-back, and the **team lead**, whose pairing check resolves the pair and so names the second reader's model, spawns both. The second reader is the fourth sanctioned model-override channel and the reader-pair list the third (→ pipeline-guardrails.md § Agent model overrides and pairing), and the pairing check compares the primary with the producer. The second reader is additive coverage and may read work from the same model.

**Third reader — round 1 under a gear that adds one.** Where `gear.js value --setting 3 --slug {slug}` names a pair with a third reader (→ agents-workflow.md § Gears) that reader reads round 1 of every review — spec, plan and code — beside the pair, no Codex failure needed, unattended too; later rounds and follow-ups keep their readers. Under Speed use the row's `readerCount` of 3 and pass the final pair as `--pick` to the resolver. Its third slot, where present, joins the pair. In presets without job lists the third comes from the preset family the resolved pair lacks, including where Codex is unavailable. Same brief and ruler, `critic-third` or `reviewer-third` the first word of its description, spawned by whoever spawns the second reader. A third reader that fails is one line, `{model} failed` — to the owner, or on the end-of-run list with the owner away — and the round goes on with the pair. In presets without job lists apply the early-drop fallback above to decide when the third reader becomes main. At a critic seat the spawner persists its message under `## Third reader — round {n} ({model})` in `review-critic.md`; at the code review the brief carries `You are the third reader: write to review-third.md, appending a new ## Verdict: section; never write review.md or review-second.md.` The merge takes every reader. Like the second reader it is additive and may read work from the same model.

**Merge, by whoever spawned the readers:** union, dedupe on shape plus surface. Severity is the anchor-cited level at a critic seat and the reviewer's own severity scale at the reviewer seat (that seat carries no anchor grammar). A reader-vs-reader disagreement is listed as `contested: {level-a} / {level-b}` and settled at merge with a one-line reason — a re-grade record where the persona overrides an anchor. **An UNRANKED finding is graded at merge too:** it reaches the merge with no level in its heading, and the merge table's `level` column is never empty, so the persona settles it there and says why. **A Codex reader cites no anchor:** its rows take the Codex severity as their level, and the anchor cell reads `unranked — no anchor fits; Codex severity {level}`, so the calibration extraction counts them as uncited. Where the merge and the fold are done by different actors — a team persona folds into a record the team lead persisted and merged — that split is stated at each seat, and the fold is always the persona's.

**The merge `tag` column — two reserved values plus free text, additive rather than a closed set.** The tag answers the one question a count of rounds turns on: did the previous fold cause this finding, or did the earlier round miss it? So at merge, write the literal `fold` where the finding is about text a previous fold wrote or changed; write the miss tag for the miss the rule above defines, naming the round it belongs to — `round-1 miss: {surface}`, and `round-2 miss: {surface}` in a later round; and write free text, a topic label, for anything else. Where `fold` or a miss tag applies it must be written, which is what makes "the fix broke it" and "the reader missed it" countable apart instead of both reading as a topic. Everything else is additive: a topic label is legal anywhere, a blank cell counts with the topic labels, and no record already written becomes invalid.

**Fold record** — written by the persona under the round: `### Fold — round {n} ({role}, {model}, {date})`, then a table `| id | disposition | level after | re-grade (level · anchor · why) | where | reason |`. The `reason` cell carries the one-line reason the weighing rule above asks for — `below the bar` for a finding under the bar, `outside the bar: {the work's bar}` for one the check closed on the work's bar — and `—` where none is owed. The disposition vocabulary is `fixed-real` | `waived` | `churn` | `plan-must-resolve` | `open`. A Mode-1 fold lists mechanism-level items under `#### Handed to the plan` — never by inventing a mechanism in the spec, which is what makes the next round review the invention. A Mode-1 finding routed `owner keep or drop` — behaviour no source asks for, routed so only once the check finds it holds and inside the work's bar (→ agents-workflow.md § Critic rounds limits) — is folded by writing it into the spec as an `added` rule (one already `added` is not written twice) and closes `fixed-real`; the owner keeps or drops it at the spec's `spec additions` ask, never in the fold, so the five dispositions stay as they are. **The fold reconciles before it hands over:** each `where` cell names every contract clause or section it touched, and before the next round is dispatched (or the artifact approved) the persona re-reads, per touched clause, the clauses it names, the clauses that name it and any schema whose fields it sources, closing the fold with a `Reconciled:` line listing them. A round ≥ 2 reader's fold-verification table carries a `collateral` column (`none` or a finding id) on every touched clause — the fold's own new text is the one surface nothing reviews before the next round.

**Persistence layout of `review-critic.md`.** Per round, in order: the round heading `## Round {n} — {date} — {spec|plan|promotion} — primary ({model})`; under it each reader's message verbatim, whose own headings are not demoted **except** a line of its own beginning `## Round `, which the persona demotes to `###` and notes in the round's header note; then, where a second reader ran, `## Second reader — round {n} ({model})`, naming its model — an H2 that deliberately cannot match the round-heading form, so it stays inside the primary's round scope; then, where a third reader ran, `## Third reader — round {n} ({model})`, an H2 of the same kind; then `### Merge — round {n}`, carrying first a `Coverage:` line — the surfaces **no** reader of that round opened, or the literal `complete`, which is what the next round's `Read:` is read off — and below it the round's canonical finding list, written **even for a single-reader round**, a table with the twelve columns `id`, `readers`, `level`, `anchor`, `title`, `shape`, `consequence`, `evidence`, `untouchable`, `tag`, `surfaces`, `source ids` — read by header name, so a missing mandatory header is an error — with ids `R{n}-{NN}`; then `### Fold — round {n}`. A round runs from its round heading to the next line beginning `## Round ` or the end of the file, and every such line must satisfy the round-heading form. The calibration extraction reads the merge and fold tables only; the verbatim reader sections are provenance for a human, and the coverage ledgers inside them are what the measurement pass reads.

Apply the limits when dispatching readers and folding findings (→ agents-workflow.md § Critic rounds limits).

## Critic rounds limits <!-- id: critic-rounds-limits -->

- At a critic seat the schedule advances on the merged level as reported, before any fold re-grade. There is no owner ask between rounds, and there is never a fourth round.
- At the fold, a finding below the round's bar — the one a reader marks `below floor — recorded` — is folded `waived`, reason `below the bar`, and never fixed.
- A finding at or above the always-fix line is fixed, handed onward as the fold record allows (`plan-must-resolve`), or folded `churn` with the evidence that it does not hold — never `waived`, save the `outside the bar` reason below; an unchecked claim stays `open` until checked (below).
- A finding at or above the bar but below the always-fix line is the folding persona's call — `fixed-real`, or `waived` or `churn` with a one-line reason — in an attended and an unattended run alike, and it is never put to the owner.
- **Check a finding before it changes anything** — at the spec and plan seats only, never at the promotion seat or a code review. Before a finding at or above the round's bar is fixed, routed `owner keep or drop`, or turned into an `Adds:` or `Departs from` row, the folding persona checks that (a) it holds, against a source the persona opens itself — the cited code, the product's docs or the platform; a reader's word is not evidence — and (b) its consequence falls inside the work's bar: the plan's purpose and its `## Decisions and why` rulings, or the spec's scope and its rulings, and the owner's words recorded in either. A finding below the bar keeps `waived`, reason `below the bar`, unchecked.
- A finding that fails (a) is folded `churn`, its reason naming the evidence. One that holds but fails (b) is folded `waived`, reason `outside the bar: {the work's bar}`, at any level. Data loss, security and silent wrong output never close on (b), only on (a).
- A claim the persona cannot check itself (the PO on code, without its read-only helper) is folded `open`, and the fact it needs goes into the spec's Open Questions as a missing fact marked `unchecked review finding {id}`. No spec edit, `added` rule or owner ask rests on it until it is checked. It is a named open item, so the spec may go Ready with it, and the architect checks it in Phase 1's gap analysis. An item handed to the plan stays `plan-must-resolve`.
- **The notice.** Every finding the check closed is listed, asking nothing — one line each, two at most: the finding, and why it is not needed. It goes in the plan's approval message or the spec's Ready message to the owner; in a spawned persona's hand-back, for the team lead to relay; on the run's list with the owner away. The same lines go into the artifact's review note — the plan's `## Plan Review`; in a spec, a `## Spec Review` section written only when the check closed something — pointing at the fold rows. A check-closed finding is no fix: `plan fixes` is asked only on a CRITICAL or HIGH the review fixed.
- Levels are never demoted because a round is later; the floor rises, the labels stay honest.
- A reader dispatched with `Read: delta` keeps that scope. It reads the prior round's findings and fold and the fold-touched sections, with no full reread of the artifact, spec, source or baseline surfaces. The sole exception is the removal-tag check for fold-touched plan steps. Run the tag search and read only the matching `Builds on` row, the sources named in the tag's two pointers and the code relevant to those steps (→ kb-navigation.md § Parts being removed).
- For the second reader's label use the Agent description, never a spawn `name`, which would keep it out of Claude Code's agents list.
- A family outside the preset is never picked automatically, save the preset's refused-start reader when a pair-based code review has no Codex and no eligible main after a refused start.
- Under Speed, a writer leads only on `authorLeads`. Disclose that in the record.

<!-- id-end -->

## Fix rounds <!-- id: fix-rounds -->

The code-review fix rounds — the rounds a done check or a code review sends back to a developer — run a **rising bar**, as the critic rounds run a rising floor. Each round acts only on the items at or above its bar — fixing them, or weighing those below its always-fix line; the rest are recorded, not fixed. Every round still counts against the cap, whichever check caused it.

| Round | Runs only if the merged items hold | Carries | Always fixed |
|---|---|---|---|
| 1 | any item | every item | HIGH and up |
| 2 | an always-in item, or a finding at MEDIUM or above | the always-in items, and the findings at MEDIUM and above | HIGH and up |
| 3 | an always-in item, or a finding at HIGH or above | the always-in items, and the findings at HIGH and above | HIGH and up |

**Round 3 takes HIGH and up, not CRITICAL only.** A CRITICAL-only third round would leave every HIGH unfixed.

**Where a round's items come from.** **Always in**, whatever the round, carrying no level: a done-check item (a missing or failed step, a skill slip, a test slip) and a rule check's `code wrong` ruling (`team-lead.md` § Close Gate, item 1) — each blocks the close by itself. **Leveled**, meeting the bar by their level: the findings of the reviewer, the second reader and Codex — Codex's include the partial findings kept when its job is cancelled at the time limit, which belong to the round they merge into — and a finding another role (the architect, the team lead) raises at close, which takes the next round's bar at its own level.

**The level** of a leveled item is the `[LEVEL]` on its fix-list row, written by the coordinator at merge from the readers' levels. Where readers disagree, the row carries the settled level and a one-line reason, in the fix list's contested form (`review-format`).

**The bar has two lines, and the developer weighs what sits between them.** The `Carries` column is the round's bar and the `Always fixed` column its always-fix line; the levels live in that table. A leveled finding at or above the bar but below that line is the developer's call: fix it, or leave it out as `later` — it joins the carry-over row — or as `drop`, with a one-line reason and no row. Each one left out is recorded in the round's `## Fix Round {N}` block (`implementation-format`). The light lane's one round weighs the same way.

**The close predicate** replaces every close line that asked for a passing done check and an approved review. The close runs when all five hold: the done check's newest check is PASS; the rule check's first pass, where the feature owes one, is finished (→ rule-check.md § The close waits) — its re-check is finished inside the close, before `summary.md`; no reader's latest verdict leaves a CRITICAL or HIGH open — a reviewer's APPROVED or COMMENT, or Codex's GO or a NO-GO resting only on under-bar items; no always-in item is open; and no leveled item at or above the next round's bar is open. A leveled item between the bar and the always-fix line that the developer left out with its reason, under the weighing rule above, is settled, not open; one at or above the always-fix line stays open whatever its block says. A rule ruled `deferred` is settled too.

**Three reviews, three fixes.** Review 1, fix 1, review 2, fix 2, review 3, fix 3, close; a gear's number replaces the three. Every code review counts, a follow-up after a solo fix or a hand-up included. At the last fix, each in-bar item still open becomes a backlog row, its status cell opening `Open — blocking the merge of {slug}`, with its `Cause:` and `Found:` fields (→ agents-workflow.md § Slug and Path Resolution), named in `summary.md` and, with the owner away, on the run's list. With no backlog file, `summary.md` is the record; a campaign unit hands each row as a change note. With the owner present, an open CRITICAL is put to them first: close on its row, or hold the close.

**Nothing in the bar, no round.** When the merged items hold nothing at the round's bar, no round runs and the pipeline goes to the close: the fix list is a `## Step 2 — Merge, no fix round` section, carrying the under-bar block where there is one.

**The round starts on the first items in.** The checks of a round are the done check (or re-check), the rule check where one runs — the first round's only, since it does not re-run on a follow-up — and every reader its pair names; a reader the fallback drops is replaced by its fallback reader, which counts in its place, and Codex's partial findings kept at its time limit are an instalment of the round. A check is **in** when its verdict has landed, or when its stall handling has ended with no verdict — recorded `no verdict — {why}` in the communication log; the rule check is in when its first pass is finished, or cut on the owner's word (→ rule-check.md § The cut).
- **When it opens:** on the first check in with an item at the round's bar, once the round's primary has written its Step-2 section — its verdict line and footer. On the Codex pair the coordinator writes that section from the job's output as Codex lands; a Claude primary's is complete at its hand-back. Until then an item is held, because a Claude primary may append its section per slice and a fix list inside it breaks every reader of the file. On the light lane the round also waits for a red handover run to be resolved — its red cleared by its second pass, or its two passes spent (→ § Red runs) — so no developer and solo share the tree. The coordinator writes the fix list with the items in so far and dispatches the round; on the team lane the team lead first writes the `developer:implement` token, as for any fix-round developer, and checks still running only read it — the architect's lanes write no token.
- **Each later check** is merged into the same list as it lands. First each new item is checked against the working tree, which the round is editing: an item the round already fixed, or that no longer holds, is recorded `fixed in round` under the bar and not sent — except a CRITICAL or HIGH, which follows the late-arrival rule (→ agents-workflow.md § Fix-round limits); a `fixed in round` item under the bar is listed in the summary's Notes as fixed and never reaches the carry-over row. A moved line is re-cited. Then an item already on the list is a duplicate (shape plus surface); a higher level raises its row in place, in the contested form, and a lower one changes nothing; a new item at the bar becomes a row under the bold line naming its check, and goes to the same developer — a message while it is working, a resume once it has handed back (the size check holds); a seat set to Codex takes this as a seat job (→ codex-dispatch.md § Seat job). A new item that contradicts a fix already made names that fix; the coordinator rules it finding by finding (→ codex-dispatch.md § Merge & fold) and asks the architect where it cannot.
- **When nothing opens:** a check with nothing at the bar opens nothing; when every check but the rule check is in and none had, the merge is a no-round merge.
- **When it ends:** when every check but the rule check is in, every instalment has been sent, and the developer has handed back after the last one. Only then are the follow-up line and the under-bar block written, then the re-check and follow-up review start where due. After the last fix, go to the close with its pre-merge runs (`team-lead.md` § Close Gate, item 5).

**A round no reader re-reads.** Where the follow-up line reads `none due` (`review-format`), each in-bar item the round's developer reports fixed in its `## Fix Round {N}` block counts as closed for the close predicate; its evidence is that developer's own fast record, the close's pre-merge runs and, where `features.fullSuite` is on, the full run after the merge, and the summary's Notes lists it "fixed, not re-verified" at its level. An item the developer reports not fixed stays open — unless it left the item out with its reason under the weighing rule above, which settles it. A row whose level, or contested range, reaches HIGH makes the follow-up due, except on the last fix. `pipeline-gate.js` refuses a `due` follow-up line on a list holding no such row, no missing or failed step and no skill slip.

**Under the bar at close.** At close the summary's Notes section carries the union of every under-bar block in `review.md`, a no-round merge's included, keeping the rows that no later round fixed, deduped by file, line and title (`summary-format`). When that union holds a MEDIUM, the closing session writes one carry-over backlog row listing those MEDIUMs, through the close gate's carry-over row item — never under a gear that leaves them unfixed (below); a LOW gets no row. Every finding a developer left out `later` and no later round fixed is listed on that same row, whatever its level and under every gear, and is reason enough to write it. An item recorded under the bar is not an unresolved finding, so it needs no owner ask before the close.

**Under a gear** (→ agents-workflow.md § Gears), on the light path too, read the round's settings with `gear.js value --slug {slug}`; `as today` keeps every rule above.
- **Rounds** (row 7) — the cap is the gear's number.
- **Bar** (row 11) — `high and critical` sets the bar at HIGH in every round, `medium and up` at MEDIUM; the always-in items are in every round. The setting moves the bar only — the always-fix line holds in every round. Where the gear leaves findings unfixed, the under-bar union is the summary's not-fixed list and no carry-over backlog row is written for it.
- **Complete run** (row 12) — only where `features.fullSuite` is on; off, the gear's handover run is the tied run, as for every other gear. `once beside the reviewers`: the complete run starts at handover with the checks and runs once. A red — a record that does not count as passing (`team-lead.md` § Close Gate, item 5) — is sorted (→ agents-workflow.md § Red runs). What still fails joins the round as an always-in item, in place of the solo-first ladder, and the round waits for it to be resolved; its timeouts in tests the change did not touch owe nothing here and go to the solo after the close. The close takes that run with the green fast records that cover each later change (`pipeline-gate.js`, check 4), never a second complete run — while that evidence holds: each real failure of a red needs a green run of it by name, unfiltered, under the feature's slug, standing for the content the tree holds now, and a red whose failures cannot all be named (a stage that went red without naming one, a failure the runner cannot place) takes a second complete run. A repo with no `roles.full` closes as the full-checks lane does there, on green step runs, with the absence disclosed.

Apply the limits when weighing and dispatching fixes (→ agents-workflow.md § Fix-round limits).

## Fix-round limits <!-- id: fix-rounds-limits -->

- A level is never lowered after merge to get an item under the bar.
- An always-in item is always fixed, and so is a leveled finding at or above the always-fix line.
- Attended or unattended, a leveled finding at or above the bar but below the always-fix line is never put to the owner.
- The last fix is the one at the active fix cap or the fix in progress or next to run when the active review cap is reached, whichever comes first. The default cap is three of each. Use the gear's number or the lane's cap where it sets one. No follow-up review or done-check re-check reads the last fix. The close follows whatever verdicts stand, with its pre-merge runs still required.
- The round never waits on the rule check: a `code wrong` ruling joins an open round's list, as any check's item does. With no round open it goes to one solo, outside the count (→ rule-check.md § What a result owes).
- Merge later arrivals into the current fix list. An instalment never advances the fix-round count.
- Keep a late HIGH or CRITICAL item already resolved in the round on the fix list as a `fixed in round` row. Do not send it to the developer or move it under the bar. It still makes the follow-up due unless this is the last fix.
- **Under the bar — recorded, never fixed.** An item below the round's bar goes to the fix list's under-bar block, after its follow-up line (the layout is `review-format`'s); the developer reads that block and never fixes it. Open questions keep their own place and never go in it.

<!-- id-end -->

## Red runs <!-- id: red-runs -->

What a red test run does — the handover's tied run, the close's pre-merge runs, and, only where `features.fullSuite` is on in `.claude/nightcrew-agents.json`, the full run after the merge and the complete run a gear starts beside the reviewers. Each place that takes a red keeps its own trigger, who spawns the solo and what a red still open at the cap does there, and points here for the rest.

**Two passes a stage.** The pass sequence and the cap are below.

| Stage | Pass 1 | Pass 2 | At the cap |
|---|---|---|---|
| Handover | the coordinator's tied run, with `--stage handover` | the same run once more, after the solo's fix | `verify-run.js` exits 4 and makes no run |
| Close | one `close-run.js before` tests stage, every run it makes | the next `before` tests stage | `tests: not verified — the close's 2 passes are spent` |
| After the merge (flag on, decision to run) | the full run with its trace | one retest, or one new full run where the red names no failure | `main-run.js` answers `capped`, exit 4 |

At the cap the stage ends not verified and the pipeline moves on. A red still open there: at the handover, each failure it names joins the first fix round as an always-in item (→ § Fix rounds) and both checks start; at the close and after the merge, each failure gets one backlog row in the repo's row grammar, its status cell opening `Open — blocking`, with its `Cause:` and `Found:` fields, named in `summary.md`. At the close the merge can proceed on those rows subject to the purpose check (`team-lead.md` § Close Gate, item 12). A stage that ends with no result (cut, crowded out) moves on not verified, at every stage.

**Sort the red first.** A run cut because other work crowded the machine (its record's `slow` and `others`) is no code failure, and it is still a pass: what it left unrun waits for the stage's next pass. Then each of the four cases:
- **A timeout in a test the change did not touch** owes nothing in the run: a mixed record — real failures beside untouched timeouts — is a red for its real failures alone, and its untouched timeouts wait for the solo after the closing commit (`team-lead.md` § Close Gate, item 5).
- **A timeout in a test the change touched** is a real failure: it goes to the solo like a failed test, as the evidence the gate reads already counts it.
- **A real failure** goes to the solo.
- **A whole run cut at its limit** is a pass: its named failures (its record's `failures_partial`) go to the solo, and what it never ran is left to the stage's next pass.

**The fix.** What still fails goes where the place that took the red says — on the default flow, to one solo. Then the stage's second pass runs, and its result stands. After the merge the fix is claimed first and made on top of the default branch, and the claim's holder makes the retest at the tip (`team-lead.md`, Commit Protocol, Push gate).

Apply the retry and proof limits (→ agents-workflow.md § Red-run limits).

## Red-run limits <!-- id: red-runs-limits -->

- A red never advances the fix-round count.
- Each test stage of a feature runs its tests at most twice, and a pass cut at its limit counts.
- A developer's step runs, a solo's proof call and a run made by hand are no pass.
- A cut step run (an `Unfinished:` line) is not a red and never starts a solo, and neither is a record that counts as passing.
- When the stage sends a real failure to a solo, the coordinator makes no run of its own before that solo. A gear that routes a complete-run failure into the fix round follows its own procedure (→ agents-workflow.md § Fix rounds).
- The solo's proof is one call by name over every failed test file — `verify-run.js --profile fast --files {every failed file} --timeout-ms 600000 --slug {slug}`, unfiltered — and no tied call after it.
- A file that passes the solo's proof call with nothing of the solo's fix in it is flaky: listed, never fixed in the run; the close records the flaky files (`team-lead.md` § Close Gate, item 5).
- A failure that cannot be named (a crashed file, a stage that went red without naming one), or whose target `--files` cannot take (a .NET project, a file no installed runner takes), gets no proof call.

<!-- id-end -->

## Gears <!-- id: gears -->

A **gear** is a named set of answers to the pipeline's process questions: how detailed the plan is,
whether a critic reads the spec and the plan, who reads a review, who builds, the checker and author
effort, the fix rounds, which findings are fixed and when the complete test run runs; a developer's step
runs follow `developer.md` § The step test rule under every gear. The shipped gears are `fast`,
`normal` and `quality`. The `off` gear and a repo with no gear both leave every question to the
catalogue for the current mode. A repo names its gear in the `gear` key of `.claude/nightcrew-agents.json`,
and `/nc:gear` shows the gears side by side and sets it.

**What a gear never answers.** A gear answers only the settings above. Product questions follow
their own rules, including § Owner-away runs when the owner is away. Other process questions follow
the catalogue for the current mode. With the owner present and `autoRoutineQuestions` on, apply the
catalogue wherever a gear leaves a question unanswered.

**The floor, under every gear.** Every built change is read by a model other than its author before
its fixes; the repo's tests run at least once before the feature closes; the done check runs; no
product question is answered by a gear. No gear, shipped or custom, removes any of the four.

**Every value comes from the gear helper, never from prose.** It is `gear.js`: in the main session
it sits in the folder of the fast-profile line of the session-start plugin-paths block; a spawned
agent finds it in the scripts folder its spawn names. Run it from the session root, as the Codex job
helper is run — the state the hooks read lives there. `gear.js value --setting {row}` answers one
setting by its row in the `/nc:gear` table (`--role {agent}` for the author model and effort,
`--slug {slug}` for a named feature), naming the rung it came from; a reader pair and the author model
come back read through the model preset in force (→ pipeline-guardrails.md § Model presets).
For `asked` or gear `off`, follow the catalogue for the current mode. With auto on and the owner
present, take the recommendation or the entry's own **Under auto:** clause, including the build
lane's slices and `fast — full checks` when applicable. `as today` takes today's recommended answer
without asking. The order in which a gear value is taken is the helper's, never re-derived in prose.

**A feature's gear, and who records it.** Before its plan, a feature runs at the gear in force: its
campaign's gear, else a switch issued in this session (`/nc:gear next {gear}`, one feature only),
else the repo gear, else the Claude Code profile's gear (`/nc:gear set {gear} --profile`) where this
repo defines it. The gear is fixed when the plan starts, and a later switch reaches the next
feature.

- **`gear.js begin --slug {slug}`** — the PO when it starts shaping a feature, the architect at its
  Phase 1, the team lead at launch. A campaign unit's launch message that carries a `Gear:` line —
  `off` included — adds `--campaign {gear}`.
- **`gear.js fix --slug {slug}`** — the architect when it starts writing `plan.md`. It prints the
  `**Gear:**` line the plan header carries beside `**Lane:**`. That line is the fixed gear's
  authority: a plan that names a gear keeps it through any later switch or campaign, and a plan
  without the line runs at no gear.
- **`gear.js close --slug {slug}`** — the closing session, at the close.

Solo, ad-hoc work and the learner's consolidations never call `begin`, so no gear reaches them: their
questions behave as before under any repo gear.

**Unattended.** With a gear, an owner-away run takes the gear's value for every setting it answers.
With no gear, or a value `asked`, the question takes its catalogue entry's away line as before. The
light lane's hold for the owner's go after a plan review fixed a CRITICAL or HIGH finding becomes,
with the owner away, gear or no gear, the review's round 2 under § Critic rounds — `Floor: MEDIUM`,
`Always fixed:` read off that section's table, `Read:` computed by that section's two full-read triggers, the same primary, each Claude reader at its
baseline effort and Codex at the repo's `codex.effort` — spawned by whoever ran round 1. The build
proceeds beside round 2; a finding its fold-verification table does not mark closed goes on the run's
list. A CRITICAL finding still open at close closes as a blocking row (§ Fix rounds).

<!-- id-end -->

## Artifact Formats

Each artifact format is a skill or template; reference it when producing that artifact:

| Artifact | Provided by |
|----------|-------------|
| Spec | `create-feature-spec` skill |
| Plan | `create-implementation-plan` skill |
| Implementation | `implementation-format` skill |
| Summary | `summary-format` skill |
| Questions | `questions-format` skill |
| Lessons | `lessons-format` skill |
| Review | `review-format` skill |

### Model attribution stamp

One structured line, one spelling — the owner every other surface (the four artifact templates,
`audit-logger.js`, the communication-log header) points at rather than restates.

- **The one spelling:** `**Model:** {exact model id}` — the canonical value is the
  `claude-{family}-{n}` form the transcript's `message.model` records (e.g. `claude-opus-5`,
  `claude-sonnet-5`); strip any bracketed variant suffix (a 1M-context system prompt states
  `claude-opus-5[1m]` — write `claude-opus-5`) and any date suffix; never a nickname or tier word —
  one join key across channels.
- **The source:** the writing agent self-reports from its own system context (the platform states
  the running model there); if genuinely unstated, write `unknown` — never guess, and never copy the
  model you were dispatched as: the spawn parameter records dispatch intent, and the producing model
  can differ (quota fallback; a pre-v2.1.211 CLI's resume reversion — consistent with
  `team-lead.md` § Two-Phase Spawn (MANDATORY), the RUNTIME caveat on model overrides persisting
  across resume, and the KB entry `claude-code-subagent-resume-model.md`).
- **The semantics:** the stamp records the model that last wrote the artifact; on a multi-round
  artifact whose model changed, the append form `**Model:** claude-opus-5 → claude-sonnet-5` is
  sanctioned. Per-phase history lives in the communication-log `**Models:**` line where a comm-log
  exists (team lane); fast-lane/solo artifacts are last-writer-only by construction — save
  `implementation.md`, where the append form is the rule in every lane: each writer whose model
  differs from the last one on the stamp appends its own, a fallback developer included.
- **Codex as a writer:** a seat job running on Codex stamps `codex`, followed by ` — {model}` where its
  entry names one (→ codex-dispatch.md § Seat job). A round's authors are the models on
  `implementation.md`'s stamp history. A slice started on Codex and finished on Claude records both.
  The primary comparison uses those models (→ agents-workflow.md § Critic rounds).
- **The pairing annotation:** where a checker-seat model substitution was applied, that checker's
  entry on the per-phase history line above gains a bracketed
  `[paired: {producer-model}→{checker-model}, user-picked|presumed]`. It stays on that one line
  (the header carries exactly one such line, never a second) and is append-only, so where a seat
  accumulates several annotations the **last one wins** — which is what makes a resumed run able to
  recover a prior pick instead of re-asking. No substitution, no annotation.
- **Per-block stamps in the check files:** `done-check.md` carries one stamp per `### Check {k}`
  block (the architect's, per check — a Codex check's stamp is `**Model:** codex…`, written by the
  session that dispatched it, → codex-dispatch.md § Done check); in `review.md` each review section's `## Reviewed By` is the
  reviewer's; a single file-header stamp is wrong in either.

## Skill Authority

Nightcrew skills are the authoritative source for patterns.

- **Skill exists, project has what it needs:** Follow the skill.
- **Skill exists and relies on something not in sight (a helper, a base class, a shared component) — look first:**
  check what the repo already has — the helper list in its conventions, where it keeps one, then the shared
  libraries, modules and packages the project can reach — and use what you find. Only otherwise build it once,
  where every user of it can reach it, never a copy beside each user, and record it where the repo keeps such a
  list. Escalate to the architect only if that build is too large for the step.
- **No matching skill:** Architect may inline snippets. Log the missing skill in lessons.md, under `## Skill Gaps` — see `lessons-format`.

## Glossary

One-line meanings for Nightcrew's private terms and most-cited decisions. An `ADR-n` tag points into the
plugin's own decision record; a rule that means your project's register says so.

| ID / term | What it means | Successor / note |
|---|---|---|
| `M3` | Evolve mode: a full re-mine (triage + regenerate) of an attested unit. | — |
| `Distill owed` | Flag: a module's digest is stale; close needs it refreshed or deferred. | — |
| `roles` / the fast profile | The repo's command roster in `.claude/verify.json` (`build`/`unit`/`premerge`/`full`/`mutation`). `unit` is the **narrowest** command covering a change, never the whole suite, run through `verify-run.js --profile fast`. A developer runs per `developer.md` § The step test rule; the solo closes its change with one tied call (`--tied --changed`, within the repo's `stepLimitSeconds`, 90 s when unset; `--files` runs only the named test files). | — |
| one-call step-close | The solo's single `verify-run.js --profile fast --tied` call closing its change; a developer's step runs instead (`developer.md` § The step test rule). | — |
| `per-step` | The commit strategy where the developer commits each finished step on the slug branch through the plugin's commit helper, and integration squashes; declared as `commitStrategy` in `.claude/nightcrew-agents.json`. Default is 2 commits, all the team lead's. | see ADR-96 |
| `mergeAtClose` | Config key (`.claude/nightcrew-agents.json`, `ask` default \| `never`): whether a close on a branch offers the squash-merge (→ `team-lead.md` § Commit Protocol). | — |
| `Nightcrew-Step` | The commit trailer the helper stamps on a step commit, `Nightcrew-Step: {slug}/{n}`, so a later check can tell a sanctioned step commit from an unattributable one. | see ADR-96 |
| `C2 attestation` | The durable log of merge-triage verdicts for one unit's rules. | — |
| attestation staleness | A rule's registry revision has moved past its last attested one. | — |
| `pending-triage` | A registry row whose verdict is still owed — captured by an editing agent, or promoted at a close and unconfirmed; the architect rules on it at the next close on its unit. | — |
| master gate | The ADR-25 test for a mandatory stage: how costly is being wrong? | see ADR-25 |
| Relay Contract | The hub quotes a verdict from the artifact; it never restates or invents one. | — |
| `Tier A` / `Tier B` | Pre-flagged lessons gap entries vs unflagged `(none)` plan rows. | — |
| capture leak | A plan gap cell with no matching lessons entry. | — |
| capture signal | A candidate bullet recovered from lessons with no heading over it. | — |
| family core | The mine family's shared method file; members point at it, never restate it. | — |
| hidden-oracle | A unit's own gated suite, withheld from the generator until after generation. | — |
| coverage ledger | A checker's record of which surfaces it opened, which briefed ones it did not, and the depth it read at. | — |
| rising floor | The critic schedule's brake: each round acts on a higher level than the last, and levels are never demoted. | — |
| plan must resolve | A finding a product reader cannot settle: LOW, informational, routed to the plan rather than reviewed again. | — |
| owner keep or drop | A spec-review finding of behaviour no source asks for: LOW, written into the spec as an `added` rule, and kept or dropped by the owner before Ready rather than folded as a fix. | — |
| round-1 miss | A later round's finding the earlier round should have caught — on the fold-touched sections in a delta read, on any untouched text in a full one; recorded, not hidden. | — |
| second reader | The round-1 checker run in parallel with the primary, from another model family — the pick's, else the repo's `secondReader` job setting, else the preset's second reader (→ pipeline-guardrails.md § Model presets); additive coverage, not the pairing check. | — |
| anchor | A past finding whose outcome is known, cited to place a new finding's severity by comparison. | — |
| `fixed-real` / `waived` / `churn` | Three of the five fold dispositions — a real change, a deliberate non-change (also a finding below the bar, its reason `below the bar`, or one that holds outside the work's bar, its reason `outside the bar`), a finding that did not hold; the other two are `plan-must-resolve` and `open`. | — |
| ADR-1 | One source repo owns the plugins; a consuming project only installs them. | — |
| ADR-2 | Four carriers: injected rules, protocol inlined per agent, skills, project docs. | amended by ADR-70 |
| ADR-12 | Pipeline agents are spawned in the background. | supersedes ADR-10 |
| ADR-13 | The blocking gate is inert for background subagents; detection covers them. Dropped through Claude Code 2.1.273, honoured at 2.1.301 and 2.1.318: the test-entry gate and the prohibition gate's git-write check refuse every seat they reach, the other gates keep their behaviour. | — |
| ADR-17 | The written artifact is the deliverable; the return message is best-effort. | — |
| ADR-18 | No agent writes another agent's artifact or gate. | amended by ADR-96 |
| ADR-21 | A subagent never advances the pipeline or spawns a pipeline role. | — |
| ADR-22 | Read each file once per round; your last message is the deliverable. | — |
| ADR-23 | Every skill change ends at a deterministic lint gate. | — |
| ADR-25 | A stage is mandatory by cost-of-being-wrong, not by size (the master gate). | — |
| ADR-27 | The architect owns a technical feature's definition; the PO owns a product one. | — |
| ADR-28 | A named owner ratifies a proposal, and ratification graduates it. | — |
| ADR-29 | A ratified proposal becomes a backlog row; unratified ones stay ideas. | — |
| ADR-30 | Unattended autonomy is a switch added on top, never a rewrite. | — |
| ADR-31 | The subagent-stop verification runs and records; it never blocks. | — |
| ADR-32 | Unattended failure lands in a structured, resumable review queue. | — |
| ADR-43 | Route by fact-kind: rules flow code-to-KB, vocabulary docs-to-KB. | — |
| ADR-45 | Mined rule registries are their own artifact species, flat per class. | — |
| ADR-47 | Facts must reproduce empirically; judgments are human-adjudicated. | — |
| ADR-58 | PO-shaped or architect-designed work is a feature; ad-hoc is the solo lane. | — |
| ADR-61 | Arrival order is untrusted; a tasking carries pins and no spawn name — its role-prefixed label leads the description. | — |
| ADR-62 | Shipped scripts run in place from the version-keyed plugin cache. | — |
| ADR-93 | Cross-model checker pairing is always on; the master switch is removed. | — |
| ADR-96 | Per-step commits are a declared strategy; the commit helper is the only sanctioned subagent git write. | amends ADR-18/20 |
| ADR-99 | A close on a branch with no pull request ends with one squash-merge ask. | amended by ADR-182 |
| ADR-160 | A run with the owner away follows the attended rules; the owner's seat is taken by the away answerer (§ Owner-away runs). | replaces ADR-153's unattended panel seat; amended by ADR-182 |
| ADR-182 | A run with the owner away follows the stop rules the owner named and the three choices that wait for the owner (→ § Owner-away runs). | amends ADR-35, ADR-99, ADR-160 and ADR-172 |
| `F28-PROVE` | The seam where the regeneration loop's PROVE stage reads the suite report. | — |
| `F53-ImproveCampaign` | The campaign-improvement spike whose measurements the regeneration loop cites. | — |
