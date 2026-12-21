#!/usr/bin/env node
/**
 * Nightcrew PreToolUse pipeline gate (SYNCHRONOUS — can block).
 *
 * Backstops the pipeline invariants that prose instructions alone failed to enforce
 * (a faithful agent can still violate them and believe it complied):
 *
 *   1) Two-phase spawn. While the session's phase token (lib/round-token.js) ends in ":analyze", the active
 *      agent is in its analyze-and-stop phase. Writing application source then means the analyze
 *      checkpoint was skipped — the single-spawn collapse. Blocked under any ":analyze" token.
 *      plan.md is Blocked only under "architect:analyze": under "developer:analyze" the architect
 *      answering the developer's Phase-1 questions may amend the plan.
 *   2) Verdict integrity. A review.md written with an APPROVED verdict while it still lists
 *      an unresolved CRITICAL or HIGH finding is an invalid verdict. Blocked.
 *   4) Test evidence before the merge (F81, ADR-96). The closing commit carrying summary.md records completion. When the repo DECLARED a full suite (.claude/verify.json → roles.full), that suite runs
 *      once on the default branch after the merge where the repo's switch `features.fullSuite` is on and
 *      the catalogue answer at the close is to run it. CI and publish cover a skipped run. Either way the close owes the
 *      evidence a merge needs: every
 *      file the change holds against its base covered by a green fast run of the feature at its current
 *      content, and a green run of the whole-repo checks (`roles.premerge`) at the current tree hash where
 *      the repo declares them (lib/gear-close.js `premergeEvidence`). Writing summary.md without it is
 *      Blocked. A complete record at the current content that counts as passing (lib/run-verdict.js: a
 *      pass, or a run whose only failures are timed-out tests the change did not touch) still discharges
 *      it, whatever its slug. The feature's own newest complete record that does not count as passing —
 *      one naming the ROUND KEY, the folder holding delivery/ in the summary.md path at any depth under
 *      docs/specs/, and the round's token or session — is read for its failures at any content
 *      (lib/gear-close.js `closeEvidence`): each owes a green run by name, and one whose failures cannot
 *      all be named owes a complete run. A campaign unit whose marker does not accept pre-merge evidence
 *      keeps the complete record its campaign finishes it on. The deny names what is missing and the runs
 *      that supply it — where a close-run.js close is running for the slug (its round state at the session
 *      root), its next `before` call instead. A close whose pass record at the session root
 *      (`close-run/{slug}.passes.json`) reads `capped` has spent its 2 test passes: the denial is waived and
 *      the allow prints one line naming the waiver, for summary.md's Notes.
 *      Numbered 4 because 3 is retired below and is never reused.
 *   5) Lessons evidence (F99, ADR-100 K5). "Write lessons before you close" was the one affirmative
 *      duty the always-on prohibitions envelope carried, and the W4 subagent probes measured it at
 *      0.000 — the prose was carrying nothing. The duty leaves the envelope and becomes observed:
 *      lessons-tracker.js records every lessons write, and a summary.md write with no record for
 *      this round is Blocked. A record names the whole path under docs/specs/, that log's form.
 *      BOUNDS, stated so the blast radius is not guessed at: only summary.md,
 *      only foreground, and — unlike (4) — **no opt-in**. (5) fires in every consuming repo because
 *      the owner ruled the duty gate-observed at every close, and the remedy is one write. Two
 *      further facts the deny reason carries: the round token changes at every phase transition, so
 *      by close the match is usually by session; and the record is written by an `async` PostToolUse
 *      hook, so a summary.md write issued in the same turn as the lessons write can race it — the
 *      deny is self-correcting on retry.
 *   6) Critic-record measurability (F139, ADR-106). A critic round whose record `derive-ruler.mjs
 *      metrics` cannot read is a round nobody can ever measure, and five days of ADR-106 measurement
 *      found exactly that: five of fifteen records unreadable, the tool never run, the corpus never
 *      grown. So a summary.md write is Blocked when the slug's delivery folder holds a CANONICAL
 *      `review-critic.md` that has adopted the round layout AND `metrics --slug` then fails on it.
 *      Three narrowings, each of them a close this check must NOT break: a feature that chose
 *      self-review has no such file; a feature whose only record is a sanctioned sibling
 *      (`review-critic-codex.md`) has one the calibration toolchain cannot address at all, which is
 *      a gap to close there rather than a close to break here; and a LEGACY record, written before
 *      the layout existed, is a historical fact rather than a defect — this invariant is about the
 *      NEXT record. The deny quotes the tool's own line, which already names the file, the line and
 *      the cause. The record is read in the session's declared tree (lib/worktree-target.js), as (4)
 *      and (7) read theirs.
 *
 *      (6) is the FIRST check here to spawn a child process, and it needs NO fail-open exception:
 *      its deny is a POSITIVE signal (the tool read the record and refused it), so it denies only on
 *      `fail()`'s signature — THREE factors: exit 1, a line reading `derive-ruler: {message}`, and
 *      that line naming this record — and allows on every other shape. Each factor is load-bearing:
 *      `usage()` prints the same prefix but exits 2; `node {missing script}` exits 1 with a
 *      MODULE_NOT_FOUND stack trace; and a corrupt calibration corpus is read before this mode runs
 *      and reported with the same prefix and exit code, about a different file entirely. Drop any
 *      one and the check denies something that is itself failing rather than the record, handing an
 *      operator a remediation they cannot act on. And the narrowness itself is load-bearing:
 *      `execFileSync` throws on ANY non-zero
 *      exit, so the intended deny and a genuine spawn failure arrive in the same `catch`, and a bare
 *      `try { … } catch { allow }` would ship this gate as a permanent no-op — the exact "looked
 *      fine, measured nothing" failure it exists to end.
 *   7) Unruled registry rows (F161, ADR-115). Every `pending-triage` row in a touched unit's
 *      business-rule registry is ruled before a feature closes — the close procedure's rule, and this
 *      is its backstop. A summary.md write is Blocked while a registry under docs/business-rules/
 *      that git reports modified or untracked, or that the feature's commits since its base changed, so a
 *      feature that commits each step still has its own rows seen (the base (4) reads, lib/gear-close.js
 *      `changeBase`: the merge-base with the default branch; on that branch its upstream, else the plan's
 *      `**Base:**`; with no readable base the dirty set stands alone), AND whose text names this close's slug (the
 *      promotion's and each ruling's changelog entry name it, after the entry's date), holds a row
 *      whose `status:` field is `pending-triage` and that carries no `ruling:` field. Both keys are
 *      read only where the registry grammar puts a field — at a continuation line's start, a
 *      sub-bullet's or not, or after a ` · ` separator, never past an `anchor:` or a `why:` — so a key mentioned
 *      in a note, a free-text value or the rule sentence is prose: it neither discharges a row nor
 *      marks one. Rows open on the prefix the header's `Row-prefix:` declares (`BR` by default); a
 *      top-level bullet that opens none is not a row, and it ends the row above.
 *      The check is KEY-PRESENCE: the four ruling words are the close procedure's vocabulary, and
 *      parsing them here would give the grammar a second home. So a `deferred` ruling from an earlier
 *      close satisfies it; the close procedure re-rules that row, and this gate reads no dates.
 *      BOUNDS, so the blast radius is not guessed at: it sees only registries this feature wrote — a
 *      touched unit's registry it did not write is the close procedure's to cover; a changed
 *      registry that does not name the slug is another session's work and allows; a unit with an
 *      `-attestation.md` sibling is a code-mined, attested set whose triage is the merge ceremony's,
 *      and allows. The git read runs in (4)'s tree — the registries are evidence the round wrote in
 *      its own working tree — bounded by a timeout, and every uncertainty allows (no git, not a
 *      repository, a timeout, an unreadable file, no `## Rules` section): the deny needs a positively
 *      parsed unruled row, never a bare `catch`. Two known allows follow from the field grammar above:
 *      a field bullet written at column 0 ends its row (every shipped example indents its fields), and
 *      a key glued to a `·` is not read — so a `status:` in either place is never seen and the row
 *      allows, while a `ruling:` there leaves the deny standing until it is re-written; the close
 *      procedure is the rule, this gate its backstop. The slug searched for is the folder holding delivery/, as in (4), the
 *      form a changelog line carries. The deny names each file and row id and the tree it read.
 *      TWO EXEMPTIONS, both read from the `rule-check.md` beside the summary alone. (a) A row a closed
 *      pass cut: the newest verify row naming that exact register row (`{area}/{unit} {PREFIX}-n`) reads
 *      `not checked — time limit` and sits in a pass block — the head, or a `## Delta` block — that
 *      carries its footer. A pass the coordinator cut early qualifies, since no pass file or deadline is
 *      read, and an open later pass never borrows an earlier pass's close. (b) The close without the
 *      mining skills: the record's footer reads `*Status: COMPLETE — not run, mining skills not
 *      installed*` and its not-run line names the row. The record is read by a line scan, newest wins,
 *      and no ruling word is parsed — never through the mining plugin's code. Each uncertainty here
 *      keeps the deny: a newer row of another kind, a row in a block with no footer, a record that never
 *      names the row, or no readable record. Both are backstops for a coordinator that forgot the
 *      ruling, not defences against one that forges the record's lines.
 *   8) Fix-list follow-up (F221, ADR-144). A `## Step 2 — Fix list, cycle {N}` section whose follow-up
 *      line reads `due` while its rows hold no CRITICAL/HIGH (a contested range reaching HIGH counts),
 *      no missing or failed step and no skill slip is Blocked: such a round is never re-read
 *      (review-format § Fix list, ADR-131). Unlike (2), an edit is judged on the file as it will be
 *      after the edit, and only a section the write adds or changes is judged — a committed file with
 *      a past violation stays editable. The deny needs a positive parse: a follow-up line, at least one
 *      row, and every list or table line above the follow-up line read as a leveled row (a `[LEVEL]`
 *      bracket, or a table cell holding a bare level), a step or a slip; any other shape, a missing file or an absent `old_string` allows. Hand-up lists are
 *      outside it.
 *   9) Summary mode line (ADR-148). Every summary.md names the lane that built it, so a later
 *      reader can tell a team run from the architect's lane, and the level and definition it ran on. A
 *      `Write` of a docs/specs/{slug}/delivery/summary.md (a nested issue's included) whose content
 *      holds no line beginning `Mode: ` is Blocked; the deny names the summary-format grammar. Only a
 *      `Write` is judged: an `Edit` or `MultiEdit` carries part of the file, and every close writes the
 *      summary whole. It runs last among the summary invariants — (9) after (4)–(7) and (11)–(13) — so a
 *      write another one refuses keeps that refusal. Foreground writers only, as (4)–(7).
 *  10) Spec sources (ADR-161). Every business rule of a spec names its source, and a rule a writer or a
 *      reviewer added keeps the spec from Ready until the owner keeps it. A `Write`, `Edit` or
 *      `MultiEdit` of a docs/specs/{slug}/definition/spec.md (a nested issue's included) is Blocked
 *      when the file after the write has a status line reading Ready (`Status:` or `**Status:**` at a
 *      line's start, its value starting `Ready`, a suffix allowed), the file before it did not (a
 *      missing file reads not Ready), and lib/spec-sources.js reports a rule `missing` or `pending`.
 *      The base is the committed version (`git show HEAD:`), read with (7)'s bound: where it reads
 *      Ready or Done, only rules new or changed against it are judged, so an approved spec's old
 *      rules are never re-judged; a path HEAD does not hold has no base and every rule is judged. The
 *      deny names each rule id and its fix. Fail-open edges: an unreadable file, an `Edit` whose
 *      `old_string` is absent, a git read that cannot answer (no git, not a repository, no commit, a
 *      timeout, a committed path it cannot read) and a library error all allow.
 *      REACH: foreground writers only, as (4)–(9) — a spawned PO or architect is covered by the
 *      same check, spec-sources.js, which the team lead runs before it spawns the architect for
 *      the plan. Only spec.md: an epic, a bug or a tech-spec is not judged here.
 *  11) Mutation re-check. At the close, the mining plugin's rule re-check lists, per group, the mutants a
 *      change to their killing tests made due, and records each group's result in
 *      `mutation-recheck.json` in the feature's delivery folder (the close gate's item 10). A foreground
 *      `Write`, `Edit` or `MultiEdit` of a `docs/specs/{slug}/delivery/summary.md` (a nested issue's
 *      included) is Blocked while that record, read beside the summary.md being written, holds a group
 *      whose `result` is `null` (not yet re-checked) or `failed` (a mutant its tests killed before now
 *      survives). `passed` and `stale` pass. The file is read from the folder of the write's own path, so
 *      this check picks no tree: a worktree's summary.md is judged on that worktree's record. No record
 *      allows — a repo without the mining plugin writes none. A record that cannot be read or parsed allows,
 *      with one stderr line; the close's own item still lists its groups. The deny names each open group
 *      and its file, the commands that fill it, and the hand disposition a record left without the plugin
 *      takes (`"result": "stale"` with a `why`). It runs after (7) and before (12).
 *  12) Rule check. A feature closes only once the last pass of its rule check has ended (the close gate's
 *      item 1). A foreground `Write`, `Edit` or `MultiEdit` of a `docs/specs/{slug}/delivery/summary.md`
 *      (a nested issue's included) is Blocked while `rule-check.md` beside it does not show that, for
 *      WHO OWES the record: a feature in a tree (check (4)'s) holding at least one rule register — a file
 *      under docs/business-rules/ with a rule row under its `## Rules` — and a feature with a rule list,
 *      the `specRules` that sdd-read.js `resolveFeature` returns, so an `sdd/` feature and a pinned one are
 *      read as the close reads them. An `adhoc-*` slug never owes one.
 *      WHAT IT MUST SHOW, read from the last block — the last `## Delta` block, or the whole record
 *      where there is none: a line starting `*Status: COMPLETE — `, and no `**Result:**` line reading
 *      `re-check owed`. An earlier block with a `**Pass:**` line and no such footer is a pass still open, and
 *      refuses too. A record with a `**Result:**` line, which the mining plugin's tool writes, must also
 *      hold a `## Delta` block — the re-check — unless it reads `cut`; one with no such line was written by
 *      an older tool, and its last block's footer is enough. `cut` passes: it says what it is, and when a cut
 *      is allowed is the rule check's own rule. A close without the mining plugin, or with one older than this
 *      check, writes the file with a `not run, …` footer, so this check reads no install state.
 *      CODE CHANGED SINCE: where the last block reads `complete`, the content it names (`**Verified tree:**`) is
 *      compared with the files now, and a code file that changed since and that a register or the record names
 *      refuses, the remedy a re-check, which ends itself when no rule is beside the change. A register, a
 *      feature record and the backlog are no code here (`countsAsCode`). A block naming no content, a
 *      `cut`, an older tool's record, a summary already committed (a closed feature's), and a git that cannot answer all allow.
 *      The record is read first, the registers next and the rule list last: a pinned feature's may fetch the
 *      pinned commit (bounded by sdd-read.js). Every error, an unreadable register and an unresolvable pin in
 *      a tree with no register allow. It runs after (11) and before (13).
 *  13) Purpose result. A foreground `Write` of a `docs/specs/{slug}/delivery/summary.md` (including
 *      a nested issue) for a purpose-bearing plan must match the newest purpose-check.md block beside it.
 *      An unreadable plan blocks the write. When the session is marked owner-away, a miss needs the
 *      owner's explicit acceptance in the questions.md entry named by that block. The same validator
 *      runs before the record and backlog stages and at the closing commit in `close-run.js after`.
 *      It runs after (12)
 *      and before (9).
 *
 * REMOVED — invariant (3), state-file integrity (blocking a pipeline subagent's write to
 * the phase token): the only callers it could ATTRIBUTE (data.agent_id is present
 * solely on spawned agents' tool calls) are background subagents, whose PreToolUse deny the platform
 * drops (ADR-13). There was no caller both attributable AND blockable — unreachable code.
 * State-file ownership ("team lead is the sole writer") is enforced by ADR-18 agent hard rules
 * + the team lead's verify-and-intervene, not by this gate.
 *
 * Scope honesty: this gate is effective for FOREGROUND writers only — the main session and
 * persona-command runs. Background pipeline subagents are governed by their own hard-stop
 * rules + team-lead checkpoints (ADR-13..15), not by this gate.
 *
 * Deliberate fail-open edges (do not "fix" without reading ADR-7's posture):
 *   - For Edit, only `new_string` is inspected — an Edit that flips a verdict line to APPROVED
 *     without touching the findings table is not caught (conservative by design).
 *   - Path matches require a directory separator before the filename (`/plan.md`, `/review.md`) —
 *     a bare relative filename in the project root is not matched.
 *   - The verdict scan anchors POSITIVELY on a finding HEADING (`### [SEVERITY] …`, the review-format
 *     shape) — a CRITICAL/HIGH written outside that heading shape (e.g. severity-last, or in a plain
 *     paragraph) is not read as a finding. This is the deliberate inversion of the old token-blocklist
 *     (which kept false-blocking benign prose — a narrative "no CRITICAL or HIGH findings", a
 *     "critic HIGH-2" reference, the Confidence field — and corroded the artifact as reviewers
 *     contorted prose to dodge it; plugin-feedback nightcrew-1.13.0 item 1). The team lead's Verdict
 *     Validation + the reviewer's own Verdict Gate are the backstops for an off-format finding.
 *
 * Design rules (so it never wedges a run, including unattended -p):
 *   - Fail open on ANY uncertainty (bad JSON, missing state file, ambiguous content).
 *     ONE SANCTIONED EXCEPTION — invariant (4), ADR-96. For every other invariant a missing signal
 *     means the gate cannot tell whether a violation happened, so silence is the honest answer.
 *     For (4) the missing signal IS the violation: "no record of the run exists" is precisely the
 *     state "the tests never ran", which is the only thing the invariant is for; a change git cannot
 *     read refuses too, never passing empty. Treating absence as
 *     uncertainty there would make the invariant unreachable in its main case. The exception is
 *     bounded three ways and does not generalize — it applies only to summary.md, only when the repo
 *     itself DECLARED roles.full (a repo that opted out is byte-unchanged), and only to foreground
 *     writers. Do not extend this reasoning to invariants (1) or (2).
 *   - Deny reasons are self-correcting, so an unattended agent fixes itself with no human.
 *   - It only ever DENIES or stays silent; it never auto-approves.
 *
 * Every refusal is logged. Each one appends one JSON line to `{root}/.claude/audit/violations.log`:
 * `{ts, agent, tool, path, rule: "pipeline-gate", check, session, spawned, blocked: true, reason}` —
 * `check` the invariant's number, `agent` the last segment of `agent_type` (else `main`), `spawned`
 * from lib/is-spawned.js, `reason` the deny text cut to 300 characters — so the gate's blocks can be
 * counted beside the other hooks' rows. The append is wrapped and its failure swallowed: a refusal
 * stays a refusal when the log cannot be written.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { isCodeFile } = require('./lib/is-code-file');
const { resolveDeclaredTree } = require('./lib/worktree-target');
const { treeHash, sameTree } = require('./lib/tree-hash');
const { closeGear, closeEvidence, premergeEvidence, labelsOnly, changeBase } = require('./lib/gear-close');
const { countsAsPassing } = require('./lib/run-verdict');
const { fullSuiteOn } = require('./lib/full-suite');
const { isNonRegistry, registryIndex } = require('./lib/registry-stamp');
const { checkSpec, readCommitted, isReady } = require('./lib/spec-sources');
const { resolveFeature } = require('./sdd-read');
const { isSpawned } = require('./lib/is-spawned');
const { purposeDenial } = require('./lib/summary-purpose');
const { readRoundToken } = require('./lib/round-token');

// The calibration script, addressed from this file. `hooks/` and `skills/` are siblings under the
// plugin root in the source repo AND under the version root of a consuming repo's version-keyed
// cache, so the two-up-then-down form resolves in both. Check (4)'s same-directory
// `path.join(__dirname, 'verify-run.js')` does not transfer.
const DERIVE_RULER = path.join(__dirname, '..', '..', 'skills', 'critic-calibration', 'scripts', 'derive-ruler.mjs');
// `findRecordFiles` walks the whole docs/specs tree per invocation and this hook runs in every
// consuming repo, so the spawn is bounded. Past the bound the check allows.
const METRICS_TIMEOUT_MS = 20000;
// Invariant (7)'s git read runs on every foreground summary.md write in every consuming repo, so it
// is bounded like (6)'s spawn. Past the bound the check allows.
const GIT_STATUS_TIMEOUT_MS = 5000;
const RULE_CHECK_FOOTER = /^\*Status: COMPLETE — .+\*[ \t]*$/m;
const RULE_CHECK_RESULT = /^\*\*Result:\*\*[ \t]*(.+)$/gm;
const REGISTRY_ROOT = 'docs/business-rules';

// Run as the hook only: close-run.js requires this file for check (4), and a require must read no
// stdin and never exit.
if (require.main === module) {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', d => (input += d));
  process.stdin.on('end', () => gate(input));
}

function gate(input) {
  let data;
  try { data = JSON.parse(input || '{}'); } catch { return allow(); }

  const tool = data.tool_name || '';
  const ti = data.tool_input || {};

  // Spawns (Task/Agent) are background by design (ADR-12); all non-edit tools pass —
  // this gate only guards edits.
  if (!/^(Write|Edit|MultiEdit)$/.test(tool)) return allow();

  const fp = String(ti.file_path || ti.path || '').replace(/\\/g, '/');
  if (!fp) return allow();

  const root = process.env.CLAUDE_PROJECT_DIR || data.cwd || process.cwd();
  refusal = { root, data, tool, fp };
  let waiver = null;

  // (1) Analyze-phase collapse: source written during any analyze phase, plan.md during the architect's.
  const phase = readRoundToken(root, data.session_id).toLowerCase();
  if (/analyze\s*$/.test(phase)) {
    if (/\/plan\.md$/.test(fp) && phase === 'architect:analyze') {
      return deny('1',
        'plan.md written during the architect\'s analyze phase. Phase 1 is analyze-and-stop: surface questions and let ' +
        'the team lead resume you for Phase 2 ("Write the plan") before writing the plan.'
      );
    }
    if (isCodeFile(fp, root)) {
      return deny('1',
        `source file written during an analyze phase (${fp}). Phase 1 is analyze-and-stop: report your ` +
        'findings and let the team lead resume you for Phase 2 ("Implement") before writing code.'
      );
    }
  }

  // (2) review.md verdict integrity: APPROVED while a CRITICAL/HIGH is still open.
  if (/\/review\.md$/.test(fp) && approvedWithOpenHighSev(writtenContent(tool, ti))) {
    return deny('2',
      'review.md marks APPROVED while an unresolved CRITICAL or HIGH finding is present. A CRITICAL/HIGH ' +
      'forces REQUEST CHANGES and a developer fix cycle — change the verdict, or only mark the finding ' +
      'resolved after the fix is verified.'
    );
  }

  // (8) Fix-list follow-up: a `due` follow-up line over a list that holds nothing that makes it due.
  if (/\/review\.md$/.test(fp) && dueFollowUpWithoutCause(root, fp, tool, ti)) {
    return deny('8',
      'the fix list\'s follow-up is due only for a CRITICAL/HIGH, a missing or failed step, or a skill slip — ' +
      'write `Follow-up review: none due`. Where the list does hold one of those in a form this check did not ' +
      'read, write it as a numbered `{n}. [HIGH] …` row.'
    );
  }

  // (10) Spec sources: a write that flips a spec to Ready with an unsourced or unkept rule.
  const specMatch = fp.match(/(?:^|\/)docs\/specs\/([^/]+(?:\/[^/]+){0,2})\/definition\/spec\.md$/);
  if (specMatch && !isSpawned(data)) {
    const reason = unsourcedSpecRules(root, fp, tool, ti, specMatch[1]);
    if (reason) return deny('10', reason);
  }

  // (4) Test evidence before the merge: summary.md needs it for THIS feature at the tree's content now.
  // The declaration is read from the tree verify-run.js would MEASURE (F51's session-matching
  // redirect), not blindly from the session root. Reading it from another tree makes the deny
  // undischargeable: if the root declares roles.full and the worktree does not, verify-run records
  // `undeclared` forever while this gate keeps demanding a pass. The round token is the session's, at
  // the root, where verify-run reads it too.
  // The feature is taken from the path being written, never from configuration: that path is the one
  // place that unambiguously names which feature this close belongs to. `feature` is the whole path under
  // docs/specs/, `slug` the folder holding delivery/; each check takes its own log's form. [pipeline-gate BR-1] [pipeline-gate BR-4]
  const summaryMatch = fp.match(/(?:^|\/)docs\/specs\/(.+)\/delivery\/summary\.md$/);
  const feature = summaryMatch ? summaryMatch[1] : '';
  const slug = feature.split('/').pop();
  if (summaryMatch && !isSpawned(data)) {
    const tree = resolveDeclaredTree(root, data.session_id);
    const planBase = planBaseOf(path.join(tree, 'docs', 'specs', ...feature.split('/'), 'delivery', 'plan.md'));
    const denial = fullSuiteDeclared(tree) ? fullSuiteDenial(tree, root, data, slug, {}, { planBase }) : null;
    if (denial && closeCapped(root, slug)) {
      waiver = `summary.md for ${slug} goes through: the close's 2 test passes are spent (close-run.js), so its test evidence stands not verified — copy this into summary.md's Notes, with the blocking backlog row of each failure still red.`;
    } else if (denial) {
      const runs = remedyRuns(denial, slug, data.session_id, { closing: closeRunning(root, slug) });
      return deny('4',
        `summary.md needs passing test evidence for ${slug} before the merge (cause: ${denial.cause} — ${denialGloss(denial)}). ` +
        `This repo declares .claude/verify.json → roles.full, which runs ${fullSuiteOn(root) ? 'on the default branch after the merge when the catalogue answer at the close is to run it' : 'in CI and at publish (features.fullSuite is off)'}. ` +
        (runs.length ? `Run, each as a background call (a heavy run may wait its turn on the machine):\n${runs.map((r) => `  ${r}\n`).join('')}then write summary.md. ` : 'Fix what git names, then write summary.md. ') +
        '(A red run is a fix, not a re-run; an undeclared role is recorded and disclosed, never a pass.)'
      );
    }
  }

  // (5) Lessons evidence: summary.md needs a lessons write on record for THIS round.
  // DELIBERATELY UNCONDITIONAL — there is NO opt-in key, unlike (4). The owner ruled the duty
  // gate-observed at every close, so (5) fires in every consuming repo, and the remedy is one write.
  // The lessons log is written by an always-root-resolved PostToolUse hook, so it is read at the root.
  if (summaryMatch && !isSpawned(data) && !hasLessonsThisRound(root, data, feature)) {
    return deny('5',
      `summary.md needs a lessons write this round for ${feature} — append your ` +
      `\`## {Role} Lessons\` to docs/specs/${feature}/delivery/lessons.md (the lessons-format ` +
      'skill), then write summary.md. A `MultiEdit` append leaves no record — re-append with `Edit`. ' +
      'If you wrote lessons.md this turn, retry — the record lands asynchronously.'
    );
  }

  // (6) Critic-record measurability, read in (4)'s tree: a main checkout's carried-over copy of the
  // record is not the round's. By the whole path: `metrics` addresses a nested issue's record as
  // `{epic}/{issue}` — the addressing it already documents.
  if (summaryMatch && !isSpawned(data)) {
    const reason = unmeasurableCriticRecord(resolveDeclaredTree(root, data.session_id), feature);
    if (reason) return deny('6', reason);
  }

  // (7) Unruled registry rows, read in (4)'s tree. `lib/worktree-target.js` is the only which-tree
  // rule a hook may use, so the tree is never derived from the summary.md path.
  if (summaryMatch && !isSpawned(data)) {
    const tree = resolveDeclaredTree(root, data.session_id);
    const reason = unruledRegistryRows(tree, slug, {
      record: path.join(path.dirname(path.resolve(root, fp)), 'rule-check.md'),
      planBase: planBaseOf(path.join(tree, 'docs', 'specs', ...feature.split('/'), 'delivery', 'plan.md')),
    });
    if (reason) return deny('7', reason);
  }

  // (11) Mutation re-check: the record beside this summary.md holds no open or failed group.
  if (summaryMatch && !isSpawned(data)) {
    const reason = openRecheckGroups(path.resolve(root, fp), feature);
    if (reason) return deny('11', reason);
  }

  // (12) Rule check: the record beside this summary.md shows its last pass ended, where a rule list or a register is. [pipeline-gate BR-16]
  if (summaryMatch && !isSpawned(data)) {
    const reason = missingRuleCheck(path.resolve(root, fp), feature, resolveDeclaredTree(root, data.session_id));
    if (reason) return deny('12', reason);
  }

  if (summaryMatch && !isSpawned(data) && tool === 'Write') {
    const delivery = path.dirname(path.resolve(root, fp));
    const reason = purposeDenial({ delivery, summary: ti.content, root, session: data.session_id });
    if (reason) return deny('13', `summary.md for ${feature}: ${reason}.`);
  }

  // (9) Summary mode line: a whole-file Write of summary.md carries a line beginning `Mode: `.
  if (summaryMatch && !isSpawned(data) && tool === 'Write' && !/^Mode: /m.test(String(ti.content || ''))) {
    return deny('9',
      `summary.md for ${feature} has no mode line. Put one right under its title, in the ` +
      'summary-format grammar (its Producers paragraph): `Mode: team pipeline ({definition})` from the ' +
      'team lead, or `Mode: architect-led fast lane ({level}, {definition})` from the architect — ' +
      '{level} is light or full, {definition} is spec, bug, epic, ADR or plan only — then write summary.md again.'
    );
  }

  return allow(waiver);
}

/**
 * The deny reason for a write that flips a spec to Ready while a rule is unsourced or an added rule
 * unkept, or null to allow. Every uncertainty allows (header, invariant (10)).
 */
function unsourcedSpecRules(root, fp, tool, ti, slug) {
  try {
    const after = contentAfterWrite(root, fp, tool, ti);
    if (after === null || !isReady(after)) return null;
    const file = path.resolve(root, fp);
    const before = readLf(file);
    if (before !== null && isReady(before)) return null;
    const base = readCommitted(file, 'HEAD', { timeoutMs: GIT_STATUS_TIMEOUT_MS });
    if (base.status === 'error') return null;
    const { missing, pending } = checkSpec(after, base.status === 'text' ? base.text : null);
    if (!missing.length && !pending.length) return null;
    const found = [
      missing.length ? `no source: ${missing.join(', ')}` : '',
      pending.length ? `added, not kept by the owner: ${pending.join(', ')}` : '',
    ].filter(Boolean).join('; ');
    return `spec.md for ${slug} cannot go Ready while a business rule is unsourced (${found}). ` +
      'End each rule with its source marker, `*(Source: {kind} {reference})*`, the kind one of ticket, ' +
      'contract, owner, document, pattern or added (the spec template\'s Business Rules grammar); split a ' +
      'rule its source covers only in part, the rest written `added`; put the added rules to the owner as the catalogue\'s ' +
      '`spec additions` entry, marking each kept one `added — kept by owner {YYYY-MM-DD}` (with the owner away, its author ' +
      'marks it `added — kept, owner away {YYYY-MM-DD}`) and moving each dropped one to Out of Scope — then mark the spec Ready.';
  } catch { return null; }
}

/**
 * The deny reason while the feature above `summaryFile` owes a rule check — a register in `tree`, or a rule list —
 * and the `rule-check.md` beside it does not show its last pass ended, or null to allow. Every uncertainty
 * allows (header, invariant (12)).
 */
function missingRuleCheck(summaryFile, slug, tree) {
  try {
    if (/^adhoc-/.test(slug.split('/').pop())) return null;
    const delivery = path.dirname(summaryFile);
    const record = readLf(path.join(delivery, 'rule-check.md'));
    const open = openRuleCheck(record) || changedSinceRead(record, summaryFile, slug);
    if (!open) return null;
    let owes = holdsRegister(tree) ? 'the tree holds rule registers' : null;
    if (!owes) {
      const resolved = resolveFeature(path.dirname(delivery));
      if (!resolved || resolved.error || !resolved.specRules) return null;
      owes = 'the feature has a rule list';
    }
    return `summary.md for ${slug} — ${owes} and delivery/rule-check.md ${open}. That is the rule check (the close ` +
      'gate\'s item 1), run with the mining plugin\'s `rule-check.mjs`; without that plugin, write the file with one ' +
      'line saying so and the footer `*Status: COMPLETE — not run, mining skills not installed*`, or, where its tool has ' +
      'no `finish` command and no pass to run, `*Status: COMPLETE — not run, the mining plugin is older than this check*` ' +
      '— then write summary.md.';
  } catch { return null; }
}

/** What keeps a rule check's record open and what ends it, or null where its last pass has ended. */
function openRuleCheck(record) {
  if (record === null) return 'does not exist: run `start --pass first`, then the re-check, `start --pass delta`, each to its `finish`';
  const blocks = record.split(/^(?=## Delta\b)/m);
  const last = blocks.at(-1);
  const delta = blocks.length > 1 ? last.match(/^.*/) : null;
  const keyOf = (block) => block.match(/^\*\*Pass:\*\*[ \t]*`?([a-z]+-\d+)/m)?.[1];
  const left = blocks.slice(0, -1).find((block) => keyOf(block) && !RULE_CHECK_FOOTER.test(block));
  if (left) {
    return `still has its pass ${keyOf(left)} open under a later one, with no completion footer: end it with ` +
      `\`finish --pass ${keyOf(left)}\`, which names what is still owed, then run another re-check, \`start --pass delta\``;
  }
  if (!RULE_CHECK_FOOTER.test(last)) {
    const key = keyOf(last) || '{key}';
    return `still has ${delta ? `its last re-check open (\`${delta[0].trim()}\`)` : 'its first pass open'}, with no completion footer: ` +
      `end it with \`finish --pass ${key}\`, which names what is still owed`;
  }
  const result = [...last.matchAll(RULE_CHECK_RESULT)].at(-1)?.[1].trim() || '';
  if (/^re-check owed\b/.test(result)) return `ends \`${result}\`: run another, \`start --pass delta\`, to its \`finish\``;
  if (!delta && result && !/^cut\b/.test(result)) return 'holds a finished first pass and no re-check: run it, `start --pass delta`, to its `finish`';
  return null;
}

/**
 * Whether a changed file is code a rule may rest on: anything but a register, a feature record and the backlog. A
 * copy of the mining plugin's `countsAsCode` (`br-map-export.mjs`), which this plugin cannot import.
 */
const countsAsCode = (rel) => !/^docs\/(?:(?:business-rules|specs)\/|backlog\.md$)/.test(rel);

/**
 * What the last pass of a rule check has not read: the code files changed since the content it names that a
 * register or the record names by file name — a wider net than the re-check's own listing, which ends itself
 * where no rule is beside the change. Null where there is none, or where the record or git cannot say.
 */
function changedSinceRead(record, summaryFile, slug) {
  if (record === null) return null;
  const last = record.split(/^(?=## Delta\b)/m).at(-1);
  const tree = last.match(/^\*\*Verified tree:\*\*[ \t]*`?([0-9a-f]{40,64})\b/m)?.[1];
  const result = [...last.matchAll(RULE_CHECK_RESULT)].at(-1)?.[1] || '';
  if (!tree || !/^complete\b/.test(result)) return null;
  const repo = path.resolve(path.dirname(summaryFile), ...Array(slug.split('/').length + 3).fill('..'));
  const git = (...args) => execFileSync('git', ['--no-optional-locks', ...args], {
    cwd: repo, timeout: GIT_STATUS_TIMEOUT_MS, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
  });
  const ok = (...args) => { try { return git(...args).trim(); } catch { return null; } };
  const untracked = new Set(git('ls-files', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean));
  const moved = git('diff', '--name-only', '-z', '--no-renames', '--relative', '--ignore-submodules=dirty', tree, '--').split('\0').filter(Boolean)
    // Git reads a file it does not track as gone, though the pass may have read it as it stands.
    .filter((rel) => !untracked.has(rel) || ok('rev-parse', '--verify', '--quiet', `${tree}:./${rel}`) !== ok('hash-object', '--', rel));
  const code = moved.filter(countsAsCode);
  if (!code.length) return null;
  const texts = [record];
  for (const rels of registryIndex(repo).values()) for (const rel of rels) texts.push(readLf(path.join(repo, ...rel.split('/'))) || '');
  const named = code.filter((rel) => texts.some((text) => text.includes(rel.split('/').pop())));
  if (!named.length || ok('cat-file', '-e', `HEAD:./docs/specs/${slug}/delivery/summary.md`) !== null) return null;
  return `ended before code a rule may rest on changed (${named.slice(0, 5).join(', ')}${named.length > 5 ? ` and ${named.length - 5} more` : ''}): ` +
    'run another re-check, `start --pass delta`, which ends itself where no rule is beside the change';
}

/** Whether a file under `tree`'s registry folder holds a rule row under its `## Rules`. */
function holdsRegister(tree) {
  for (const rels of registryIndex(tree).values()) {
    for (const rel of rels) {
      const lines = (readLf(path.join(tree, ...rel.split('/'))) || '').split('\n');
      const start = lines.findIndex((l) => /^## Rules\s*$/.test(l));
      if (start < 0) continue;
      const opener = rowOpener(lines);
      for (let k = start + 1; k < lines.length && !/^## /.test(lines[k]); k++) if (opener.test(lines[k])) return true;
    }
  }
  return false;
}

/**
 * The deny reason while the mutation re-check record beside `summaryFile` holds a group whose result is
 * `null` or `failed`, or null to allow. No record, an unreadable one, or one with no group list allows.
 */
function openRecheckGroups(summaryFile, slug) {
  const record = path.join(path.dirname(summaryFile), 'mutation-recheck.json');
  let rec;
  try {
    rec = JSON.parse(fs.readFileSync(record, 'utf8'));
  } catch (e) {
    if (e && e.code === 'ENOENT') return null;
    const why = String(e && e.message).replace(/\s+/g, ' ');
    process.stderr.write(`pipeline-gate: ${record} could not be read (${why}) — the mutation re-check is not checked\n`);
    return null;
  }
  const groups = rec && Array.isArray(rec.groups) ? rec.groups.filter((g) => g && typeof g === 'object') : [];
  const open = groups.filter((g) => g.result === null);
  const failed = groups.filter((g) => g.result === 'failed');
  if (!open.length && !failed.length) return null;
  const name = (g) => `${g.id} (${g.file})`;
  const tree = path.resolve(path.dirname(summaryFile), ...Array(slug.split('/').length + 3).fill('..'));
  const args = `--repo "${tree}" --slug ${slug}`;
  const lines = [`summary.md for ${slug} — the mutation re-check is not finished (${record}):`];
  if (open.length) {
    lines.push(`  ${open.map(name).join(', ')} ${open.length === 1 ? 'has' : 'have'} no result. Fill each: run the stack ` +
      `adapter's recipe (\`recheck-args.mjs ${args}\` on .NET) and then \`rule-recheck.mjs record ${args} --group {id} ` +
      `--report {its json}\`, or \`rule-recheck.mjs stale ${args} --group {id} --why "{reason}"\` when no run can check it ` +
      '(the close gate\'s item 10). Where the mining plugin (`nightcrew-miner`) is not installed, set the group\'s `result` to ' +
      '`"stale"` by hand, with a `why`.');
  }
  if (failed.length) {
    lines.push(`  ${failed.map(name).join(', ')} failed: a mutant its tests killed before now survives — fix it before the ` +
      `close, as a red test is fixed, then re-run that group and record it again with \`rule-recheck.mjs record ${args}\`.`);
  }
  lines.push('Then write summary.md.');
  return lines.join('\n');
}

/**
 * Registries this close wrote that still hold a `pending-triage` row with no `ruling:` key. Returns
 * the deny reason, or null to allow.
 */
function unruledRegistryRows(tree, slug, cut = {}) {
  const dirty = dirtyRegistryPaths(tree);
  if (!dirty) return null;
  const rels = [...new Set([...dirty, ...committedRegistryPaths(tree, cut.planBase || '')])];
  const namesSlug = new RegExp(`(?:^|[^\\w-])${escapeRe(slug)}(?![\\w-])`);
  const found = [];
  let exempt = null;
  for (const rel of rels) {
    if (!rel.endsWith('.md') || isNonRegistry(rel)) continue;
    const file = path.join(tree, ...rel.split('/'));
    if (fs.existsSync(`${file.slice(0, -'.md'.length)}-attestation.md`)) continue;
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    if (!namesSlug.test(text)) continue;
    const unit = rel.slice(`${REGISTRY_ROOT}/`.length, -'.md'.length);
    for (const id of unruledRowIds(text)) {
      if (exempt === null) exempt = cutRows(cut.record);
      if (!exempt(`${unit} ${id}`)) found.push(`${rel} ${id}`);
    }
  }
  if (!found.length) return null;
  return `summary.md for ${slug} — a registry this close wrote still holds an unruled pending-triage ` +
    `row (read in ${tree}):\n${found.map((f) => `  ${f}`).join('\n')}\n` +
    'Write a `ruling:` on each row — `code wrong`, `spec wrong or stale`, `accepted deviation` or ' +
    '`deferred` (the architect rules; the close gate\'s item 1) — and its line in the rule check\'s record with ' +
    'the tool\'s `rule` command (`rule-check.mjs rule`, the mining plugin\'s), then write summary.md. `deferred` is ' +
    'the ruling for a fix outside this feature and for an unattended run\'s open owner question, ' +
    'with the question on the row, a review-queue entry and a backlog row.';
}

const NOT_CHECKED_VERDICT = 'not checked — time limit';
const NOT_RUN_FOOTER = 'not run, mining skills not installed';
const RECORD_FOOTER_RE = /^\*Status: COMPLETE — (.+)\*[ \t]*$/;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A predicate over register rows (`{area}/{unit} {PREFIX}-n`) the rule check's record lets through: a row
 * whose newest verify row reads `not checked — time limit` inside a pass block — the head, or a `## Delta`
 * block — that carries its footer, so a pass the coordinator closed qualifies however early it closed and an
 * open later pass never borrows an earlier pass's close; or, where the record's footer is the not-run one, a
 * row the record names. False for every row on any read it cannot make.
 */
function cutRows(record) {
  const none = () => false;
  if (!record) return none;
  const text = readLf(record);
  if (text === null) return none;
  const lines = text.split('\n');
  const footers = lines.map((l) => l.match(RECORD_FOOTER_RE)).filter(Boolean).map((m) => m[1].trim());
  if (footers.includes(NOT_RUN_FOOTER)) {
    const body = lines.filter((l) => !RECORD_FOOTER_RE.test(l)).join('\n');
    return (row) => new RegExp(`(?:^|[^\\w/-])${escapeRe(row)}(?![\\w-])`).test(body);
  }
  const closed = [];
  let block = 0;
  const newest = new Map();
  let verdictAt = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^## Delta\b/.test(line)) { block += 1; verdictAt = -1; continue; }
    if (RECORD_FOOTER_RE.test(line)) closed[block] = true;
    if (!line.trim().startsWith('|')) { verdictAt = -1; continue; }
    const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
    if (/^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] || '')) {
      const header = cells.map((c) => c.toLowerCase());
      verdictAt = header.includes('evidence') && !header.includes('ruling') ? header.indexOf('verdict') : -1;
      i++;
      continue;
    }
    if (verdictAt < 0) continue;
    for (const name of cells[0].replace(/`/g, '').split(/\s*(?:,|;|<br\s*\/?>)\s*/i)) {
      if (name) newest.set(name.trim(), { verdict: cells[verdictAt] || '', block });
    }
  }
  const cut = new Set([...newest].filter(([, v]) => v.verdict === NOT_CHECKED_VERDICT && closed[v.block]).map(([k]) => k));
  return (row) => cut.has(row);
}

/**
 * Registry paths (repo-relative, `docs/business-rules/…`) changed in the commits since the feature's base —
 * check (4)'s base (`changeBase`), the plan's `**Base:**` where no default-branch ref resolves. Empty when no
 * base can be read, so the dirty set stands alone.
 */
function committedRegistryPaths(tree, planBase) {
  try {
    const from = changeBase(tree, planBase);
    if (!from || !from.base) return [];
    const out = execFileSync('git', ['--no-optional-locks', 'diff', '--name-only', '-z', '--no-renames', '--diff-filter=d',
      from.base, 'HEAD', '--', REGISTRY_ROOT], {
      cwd: tree,
      timeout: GIT_STATUS_TIMEOUT_MS,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const rels = [];
    for (const p of out.split('\0').filter(Boolean)) {
      const at = p.indexOf(`${REGISTRY_ROOT}/`);
      if (at >= 0) rels.push(p.slice(at));
    }
    return rels;
  } catch { return []; }
}

/**
 * Registry paths (repo-relative, `docs/business-rules/…`) git reports modified or untracked in
 * `tree`, or null when git cannot answer — no git, not a repository, or past the bound.
 */
function dirtyRegistryPaths(tree) {
  let out;
  try {
    out = execFileSync('git', ['--no-optional-locks', 'status', '--porcelain', '-z', '--untracked-files=all',
      '--', REGISTRY_ROOT], {
      cwd: tree,
      timeout: GIT_STATUS_TIMEOUT_MS,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch { return null; }
  // Porcelain is positional: an entry's first two characters are its status, and a leading space is
  // one of them — so the output is split on NUL and never trimmed.
  const rels = [];
  const fields = out.split('\0');
  for (let i = 0; i < fields.length; i++) {
    const entry = fields[i];
    // A rename or copy entry is followed by a field holding its source path.
    if (/[RC]/.test(entry.slice(0, 2))) i++;
    const p = entry.slice(3);
    // Porcelain paths are repo-root-relative; from a project nested inside a larger repository they
    // carry that project's own prefix, which the tree path already contains.
    const at = p.indexOf(`${REGISTRY_ROOT}/`);
    if (at >= 0) rels.push(p.slice(at));
  }
  return rels;
}

/**
 * Ids of the rows under `## Rules` whose `status:` field is `pending-triage` and that carry no
 * `ruling:` field. Both are read by the registry grammar (mine-verify-cover/SKILL.md § The rule
 * registry), never as text anywhere in the row: a key mentioned in a note, a free-text value, a
 * wrapped line or the rule sentence is prose, and prose must neither discharge a row nor mark one.
 */
function unruledRowIds(text) {
  // A registry checked out or edited under `core.autocrlf=true` carries CRLF, and the row opener's
  // `.` and `$` never match across a `\r` — every row would read as absent and the close would pass.
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const start = lines.findIndex((l) => /^## Rules\s*$/.test(l));
  if (start < 0) return [];
  const prefix = declaredRowPrefix(lines);
  const opener = rowOpener(lines);
  const ids = [];
  let row = null;
  const settle = () => {
    if (row && row.pending && !row.ruled) ids.push(row.id);
  };
  for (let k = start + 1; k < lines.length; k++) {
    const line = lines[k];
    if (/^## /.test(line)) break;
    if (/^-[ \t]/.test(line)) {
      // A top-level bullet is a rule; its fields go on the sub-bullets beneath it. One that opens no
      // row in the declared prefix is not a row, and nothing under it is read into the row above.
      settle();
      const m = opener.exec(line);
      row = m ? { id: `${prefix}-${m[1]}`, pending: false, ruled: false } : null;
    } else if (row) {
      readRowFields(line, row);
    }
  }
  settle();
  return ids;
}

/** Matches a line that opens a rule row in the prefix the registry's header declares; group 1 is the row's number. */
const rowOpener = (lines) => new RegExp(`^-[ \\t]+${declaredRowPrefix(lines)}-(\\d+[a-z]?):[ \\t]*(.*)$`);

/**
 * The row-id prefix the header declares — `Row-prefix: FL` or `**Row-prefix:** FL`, a backtick wrap
 * accepted, the first line above the first `##` heading — or `BR` when it declares none or an invalid
 * token (the registry grammar's own fallback).
 */
function declaredRowPrefix(lines) {
  for (const line of lines) {
    if (/^##/.test(line)) break;
    const m = /^(?:\*\*Row-prefix:\*\*|Row-prefix:)[ \t]*(\S*)/.exec(line);
    if (!m) continue;
    const token = m[1].replace(/^`(.*)`$/, (_, t) => t);
    return /^[A-Z]{1,8}$/.test(token) ? token : 'BR';
  }
  return 'BR';
}

/**
 * One continuation line of a row, read where the grammar puts a field: at the start of the line (a
 * sub-bullet's dash stripped) and after each ` · ` separator. `anchor:` and `why:` consume the rest of
 * their line; a repeated `status:` reads last-wins; `ruling:` counts by presence, whatever its value.
 */
function readRowFields(line, row) {
  for (const segment of line.replace(/^[ \t]*-[ \t]*/, '').split(/[ \t]+·[ \t]+/)) {
    const field = /^[ \t]*([A-Za-z_][\w-]*):[ \t]*(.*)$/.exec(segment);
    if (!field) continue;
    if (field[1] === 'anchor' || field[1] === 'why') break;
    if (field[1] === 'status') row.pending = /^pending-triage(?![\w-])/.test(field[2]);
    if (field[1] === 'ruling') row.ruled = true;
  }
}

/**
 * Is there a critic record for this slug that the calibration tool refuses to read?
 *
 * Returns the deny reason, or null to allow. Every uncertainty allows — see invariant (6) in the
 * header for why this one needs no fail-open exception, and why the deny condition is written as the
 * narrow shape it is rather than as a bare catch.
 */
function unmeasurableCriticRecord(root, slug) {
  // The CANONICAL name, and only it: `metrics` reads exactly this file, so arming on anything wider
  // makes the check's own two matchers disagree. A folder holding only a sanctioned SIBLING record
  // (`review-critic-codex.md`, `review-critic-second.md`) would then arm the check and be denied
  // with "no review record for slug" — blocking the Codex-critic lane the plugin itself mandates,
  // with a remediation the operator cannot act on. Those siblings are unreachable by the whole
  // calibration toolchain, which is a gap to close there, never a close to break here.
  const rel = ['docs', 'specs', ...slug.split('/'), 'delivery', 'review-critic.md'].join('/');
  const record = path.join(root, ...rel.split('/'));
  let text;
  try {
    text = fs.readFileSync(record, 'utf8');
  } catch { return null; } // no canonical record -> self-review, or nothing this tool can read
  // A LEGACY record — one written before the round layout existed — carries neither round table.
  // `metrics` refuses it, but refusing to measure a pre-contract record is not a defect in it: this
  // invariant is about the NEXT record, and denying every close whose record predates the contract
  // would turn a historical fact into a permanent block. Same adoption test the extractor uses.
  if (!/^### (Merge|Fold) — round \d/m.test(text)) return null;

  try {
    // `process.execPath` rather than a bare `node` (not guaranteed on PATH), and an argv array
    // rather than a shell string, so no quoting surface exists. `--repo` as well as `cwd`: the root
    // is the tree whose path this check just matched, and letting the tool re-derive it by walking
    // to the nearest `.git` resolves the OUTER repo for a project nested inside one.
    execFileSync(process.execPath, [DERIVE_RULER, 'metrics', '--slug', slug, '--repo', root], {
      cwd: root,
      timeout: METRICS_TIMEOUT_MS,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return null; // exit 0 -> the round is measurable
  } catch (e) {
    // DENY ONLY on `fail()`'s signature, and that signature is THREE factors: exit 1, a line reading
    // `derive-ruler: {message}`, and that line naming THIS record. Everything else is the check
    // failing rather than the record, and allows:
    //   - a timeout (`status` null, SIGTERM) or no `.status` at all;
    //   - `usage()`, which prints the same prefix but exits 2;
    //   - `node {missing script}`, which exits 1 with a MODULE_NOT_FOUND stack trace and no such
    //     line — status alone would hand an operator local absolute paths as their remediation;
    //   - a corrupt `corpus.jsonl`, which the tool reads BEFORE this mode runs and reports with the
    //     same prefix and exit code — a broken calibration corpus is not a broken critic record, and
    //     denying on it would blame the wrong file in a message carrying an absolute local path.
    // Every parse message this mode can raise opens with the record's own path, so requiring it is
    // exact rather than heuristic. The gate exists to catch an unreadable record, never to become a
    // new way for a close to break.
    const line = String((e && e.stderr) || '').split('\n')
      .map((l) => l.trim())
      .find((l) => l.startsWith('derive-ruler: ') && l.includes(rel));
    if (!e || e.status !== 1 || !line) return null;
    return `summary.md for ${slug} — its critic record ${rel} cannot be measured, so this round's ` +
      'figures can never be read and the next unreadable record stays invisible too. ' +
      'derive-ruler said:\n' +
      `  ${line}\n` +
      'Fix the record (that line names the file, the line and the cause), then write summary.md. ' +
      'Re-check with:\n' +
      `  node "${DERIVE_RULER}" metrics --slug ${slug}`;
  }
}

/**
 * Which run of a round does this record belong to? Shared by (4) and (5) so the two can never drift
 * apart on the question. Both comparisons are against a NON-EMPTY value: an empty token must not
 * match an empty token, or one unkeyed record would discharge every unkeyed close.
 */
function inThisRound(rec, token, session) {
  return (token !== '' && String(rec.token || '') === token)
    || (session !== '' && String(rec.session || '') === session);
}

/**
 * Is a lessons write on record for this feature and this round? `feature` is the whole path under docs/specs/.
 *
 * A missing, empty or unparseable log yields no records and therefore denies — the same reasoning
 * (4) uses and for the same reason: "no record exists" IS the state the invariant is about, not
 * uncertainty about it. The record is written by an ASYNC PostToolUse hook, so a summary.md write
 * issued in the same turn as the lessons write can lose the race; the deny is self-correcting on
 * retry and says so.
 */
function hasLessonsThisRound(root, data, feature) {
  const token = readRoundToken(root, data.session_id);
  const session = String(data.session_id || '');

  let lines = [];
  try {
    lines = fs.readFileSync(path.join(root, '.claude', 'audit', 'lessons-writes.log'), 'utf8').split('\n');
  } catch { return false; }

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let rec;
    try { rec = JSON.parse(trimmed); } catch { continue; } // per-line tolerance, as every reader here has
    if (!rec || String(rec.slug || '') !== feature) continue;
    if (inThisRound(rec, token, session)) return true;
  }
  return false;
}

/** Did the repo opt in? Only a DECLARED roles.full arms invariant (4); everything else fails open. */
function fullSuiteDeclared(tree) {
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(tree, '.claude', 'verify.json'), 'utf8'));
    const full = cfg && cfg.roles && cfg.roles.full;
    return typeof full === 'string' && full.trim() !== '';
  } catch { return false; } // absent or malformed CONFIG -> not opted in -> fail open, as everywhere else
}

/**
 * A campaign unit whose marker (`.claude/.campaign-unit`) does not say pre-merge evidence is accepted: a campaign
 * plugin that still finishes a unit only on a complete record, so the close keeps that run. A marker that holds no
 * JSON says nothing, and keeps it too.
 */
function completeRunKept(tree) {
  let text;
  try { text = fs.readFileSync(path.join(tree, '.claude', '.campaign-unit'), 'utf8'); } catch { return false; }
  try {
    const marker = JSON.parse(text);
    return !(marker && marker.premergeEvidence === true);
  } catch { return true; }
}

// A complete record of this feature fell short; the files are named after the gloss.
const EVIDENCE_CAUSES = {
  'not-completed': 'this feature\'s newest complete record was cut or crashed, or its failures cannot all be named, so only a complete run can stand for it',
  'complete-kept': 'this campaign unit\'s marker does not accept pre-merge evidence, so its campaign finishes it only on a complete record that passes at this content',
  unrepaired: 'no green, unfiltered run by name of the feature\'s slug stands for the content these hold now since the latest record failed them',
};

// The pre-merge evidence fell short (lib/gear-close.js `premergeEvidence`).
const PREMERGE_CAUSES = {
  unreadable: 'git cannot read the change',
  'whole-unit': 'no base to measure the change from (no default-branch ref and no plan base), so only a green whole-unit fast run at the current tree hash stands',
  uncovered: 'no green tied run holds these files at their current hash',
  unrepaired: 'a tied run failed these test files at the current content, and no green run of them by name followed',
  premerge: 'the whole-repo checks (roles.premerge) have no green record at the current tree hash',
};

/** The one-clause gloss a refusal of invariant (4) names its cause with; close-run.js stops with the same words. */
function denialGloss(denial) {
  const { gear, complete, unreadable, whole, uncovered = [], unrepaired = [], premerge, evidence } = denial;
  const list = (files) => (files.length ? `: ${files.join(', ')}` : '');
  const geared = gear ? `under the ${gear} gear, ` : '';
  if (complete) return `${geared}${EVIDENCE_CAUSES[denial.cause === 'complete-kept' ? 'complete-kept' : 'not-completed']}`;
  if (evidence) return `${geared}${EVIDENCE_CAUSES.unrepaired}${list(unrepaired)}`;
  const parts = [];
  if (unreadable) parts.push(`${PREMERGE_CAUSES.unreadable}: ${unreadable}`);
  if (whole) parts.push(PREMERGE_CAUSES['whole-unit']);
  if (uncovered.length) parts.push(`${PREMERGE_CAUSES.uncovered}${list(uncovered)}`);
  if (unrepaired.length) parts.push(`${PREMERGE_CAUSES.unrepaired}${list(unrepaired)}`);
  if (premerge) parts.push(`${PREMERGE_CAUSES.premerge} (${premerge})`);
  return parts.join('; ');
}

// The close-run files of a slug at the session root: its round state while a close runs, and its pass record.
const closeRunFile = (root, name) => path.join(root, '.claude', 'audit', 'close-run', name);
const closeRunning = (root, slug) => fs.existsSync(closeRunFile(root, `${slug}.json`));
function closeCapped(root, slug) {
  try { return JSON.parse(fs.readFileSync(closeRunFile(root, `${slug}.passes.json`), 'utf8')).capped === true; } catch { return false; }
}

// The runs a refusal asks for, one command line each: what close-run.js runs, and what the deny prints. Where a close
// is running for the slug, the remedy is its next `before` call, so a run made by hand never stands in for a pass;
// the gate cannot see that call's other arguments, so the line asks for them by name.
function remedyRuns(denial, slug, session, { closing = false } = {}) {
  if (closing) {
    return [`node "${path.join(__dirname, 'close-run.js')}" before --slug ${slug}${session ? ` --session ${session}` : ''}`
      + ' — repeating every other argument the close\'s own before call carried (--message-file, --tree, --paths-file, --exclude, --record-cmd)'];
  }
  const runner = `node "${path.join(__dirname, 'verify-run.js')}"`;
  const tail = `--slug ${slug}${session ? ` --session ${session}` : ''} --wait`;
  const quoted = (files) => files.map((f) => `"${f}"`).join(' ');
  if (denial.complete) return [`${runner} --profile complete ${tail}`];
  const runs = [];
  if (denial.whole) runs.push(`${runner} --profile fast ${tail}`);
  if (denial.uncovered.length) runs.push(`${runner} --profile fast --tied --changed ${quoted(denial.uncovered)} ${tail}`);
  if (denial.unrepaired.length) runs.push(`${runner} --profile fast --files ${quoted(denial.unrepaired)} ${tail}`);
  if (denial.premerge) runs.push(`${runner} --role premerge ${tail}`);
  return runs;
}

const denialOf = (fields) => ({
  cause: '', gear: null, files: [], uncovered: [], unrepaired: [], premerge: null, whole: false, complete: false, unreadable: null, evidence: false, ...fields,
});

/**
 * Why may this close not write `summary.md` yet? `null` when it may, else a denial: `cause`, and what is
 * missing by name — `uncovered` (changed files no green tied run holds), `unrepaired` (failed test files owed a
 * run by name), `premerge` (`missing`, `stale` or `red`), `whole` (a whole-unit fast run owed), `complete` (a
 * complete run owed), `unreadable` (a change git cannot read) — plus `gear` and `files`. `seen` tells a caller
 * that asks (close-run.js) which record decided and how: `record` (a passing complete record), `evidence` (this
 * feature's red complete record repaired, then the pre-merge evidence) or `premerge` (the pre-merge evidence).
 *
 * In order (the full suite never runs here):
 *
 * (a) A complete record at this content that counts as passing discharges it, whatever its slug or session:
 *     content makes a record valid, so a gear's handover run or a solo's run is never paid twice. "At this
 *     content" is the newest slug-stamped `full` record of this tree at the current tree hash; this feature's
 *     newest one in this round also counts when the only changes since it are labels label-tests.js wrote
 *     (lib/gear-close.js labelsOnly), or when the tree has no hash (git cannot list it).
 *
 * (b) This feature's newest complete record — in this round (the ROUND KEY: the slug, the folder holding
 *     delivery/ in the summary.md path, and the round's token or session, both compared only when non-empty),
 *     or at this content from any session — where it does not count as passing is read with
 *     lib/gear-close.js `closeEvidence` WHATEVER its content, for its failures only: `not-completed` (a cut
 *     run, or failures it cannot all name) owes a complete run, and `unrepaired` a run of each failure by name.
 *     Its `uncovered` is not used; (c) decides coverage. A gear's red handover run is held to its failures
 *     this way even after a fix moved the content. Judging the newest, never the newest pass, keeps an older
 *     green from hiding a newer red. Another feature's red at this content does not refuse.
 *
 * (c) Otherwise the pre-merge evidence decides (lib/gear-close.js `premergeEvidence`): every file the change
 *     holds against its base covered by a green fast record of this feature, and a green `premerge` record at
 *     the current tree hash where the tree declares one; the plan's `**Base:**` commit (`planBase`) is its base
 *     where no default-branch ref resolves.
 *
 * In a campaign unit whose marker does not accept pre-merge evidence (`completeRunKept`), (c) is not read: this
 * feature's own complete record stands on the close evidence, as before the full suite moved after the merge — a
 * gear's uncovered files owe tied runs — and anything else owes a complete run (`complete-kept`).
 *
 * With the repo's full suite off (`features.fullSuite`, lib/full-suite.js, read at the root) no denial asks for a
 * complete run: in (b) a `not-completed` record goes on to (c), and the campaign-unit exception is not read.
 * A passing complete record still discharges, and a red one's named failures still owe their runs by name.
 *
 * An unreadable or missing verdict file yields no records: (c) then names everything as missing.
 */
function fullSuiteDenial(tree, root, data, slug, seen = {}, { planBase = '' } = {}) {
  const token = readRoundToken(root, data.session_id);
  const session = String(data.session_id || '');
  const fullOn = fullSuiteOn(root);

  let lines = [];
  try {
    // The audit file stays the RESOLVED ROOT's even when the declaration came from a redirected
    // tree — verify-run.js makes the same measure-there/write-here split, so one log home holds
    // every record and the token-scoped queries keep working.
    lines = fs.readFileSync(path.join(root, '.claude', 'audit', 'verify-verdict.json'), 'utf8').split('\n');
  } catch { lines = []; }

  const hash = treeHash(tree);
  const records = [];
  let atContent = -1;
  let own = -1;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let rec;
    try { rec = JSON.parse(trimmed); } catch { continue; } // per-line tolerance, as every reader of this file has
    if (rec) records.push(rec);
    if (!rec || rec.role !== 'full' || !rec.slug || !sameTree(rec.tree, tree)) continue;
    const here = hash !== null && rec.tree_hash === hash;
    if (here) atContent = records.length - 1;
    // An absent or empty slug never matches: '' === '' would make every unsigned record match every close.
    if (String(rec.slug) === slug && (here || inThisRound(rec, token, session))) own = records.length - 1;
  }

  if (atContent >= 0 && countsAsPassing(records[atContent])) return judged(seen, records[atContent], null, 'record');
  const ownRecord = own >= 0 ? records[own] : null;
  if (ownRecord && countsAsPassing(ownRecord)
    && (hash === null || ownRecord.tree_hash === hash || labelsOnly({ records, index: own, tree }))) {
    return judged(seen, ownRecord, null, 'record');
  }
  let unread = false;
  if (ownRecord && !countsAsPassing(ownRecord)) {
    const evidence = closeEvidence({ records, index: own, tree, slug });
    unread = !evidence.ok && evidence.cause === 'not-completed' && !fullOn;
    if (!evidence.ok && evidence.cause !== 'uncovered' && !unread) {
      const gear = closeGear(slug, { tree, root });
      const denial = evidence.cause === 'not-completed'
        ? denialOf({ cause: 'not-completed', gear, complete: true })
        : denialOf({ cause: 'unrepaired', gear, evidence: true, unrepaired: evidence.files, files: evidence.files });
      return judged(seen, ownRecord, denial, 'evidence');
    }
  }

  if (fullOn && completeRunKept(tree)) {
    const kept = ownRecord ? closeEvidence({ records, index: own, tree, slug }) : null;
    if (kept && kept.ok) return judged(seen, ownRecord, null, 'evidence');
    const gear = closeGear(slug, { tree, root });
    const denial = gear && kept && kept.cause === 'uncovered'
      ? denialOf({ cause: 'uncovered', gear, uncovered: kept.files, files: kept.files })
      : denialOf({ cause: 'complete-kept', gear, complete: true });
    return judged(seen, ownRecord, denial, 'evidence');
  }

  const ev = premergeEvidence({ records, tree, slug, planBase });
  const by = ownRecord && !countsAsPassing(ownRecord) && !unread ? 'evidence' : 'premerge';
  if (ev.ok) return judged(seen, by === 'evidence' ? ownRecord : null, null, by);
  const cause = ev.unreadable ? 'unreadable' : ev.whole ? 'whole-unit' : ev.uncovered.length ? 'uncovered'
    : ev.unrepaired.length ? 'unrepaired' : 'premerge';
  return judged(seen, null, denialOf({
    cause, uncovered: ev.uncovered, unrepaired: ev.unrepaired, premerge: ev.premerge, whole: ev.whole,
    unreadable: ev.unreadable, files: [...ev.uncovered, ...ev.unrepaired],
  }), 'premerge');
}

// What decided, for a caller that asks (close-run.js): the record judged, and what discharged it — `record`,
// `evidence` or `premerge` — when nothing denies.
function judged(seen, record, denial, by) {
  seen.record = record;
  seen.by = denial ? null : by;
  return denial;
}

// The plan's `**Base:**` commit, the base of the change where no default-branch ref resolves.
function planBaseOf(file) {
  const m = (readLf(file) || '').match(/^\*\*Base:\*\*\s*`?([0-9a-f]{7,40})\b/m);
  return m ? m[1] : '';
}

function writtenContent(tool, ti) {
  if (tool === 'Write') return String(ti.content || '');
  if (tool === 'Edit') return String(ti.new_string || '');
  if (tool === 'MultiEdit' && Array.isArray(ti.edits)) {
    return ti.edits.map(e => (e && e.new_string) || '').join('\n');
  }
  return '';
}

// Conservative heuristic: fires only when an APPROVED verdict sits beside a finding HEADING
// (`### [SEVERITY] …`) for a CRITICAL/HIGH that carries no resolution marker; else allows.
//
// Anchored POSITIVELY on the finding heading — NOT on bare token adjacency. The old approach scanned
// every line for a `CRITICAL|HIGH` token and then tried to subtract benign shapes (line-initial
// negation, a Confidence field, legend/table rows) with an exemption blocklist; that list kept
// missing new benign shapes — a narrative "the reviewer found no CRITICAL or HIGH findings", a
// "critic HIGH-2" cross-reference, a legend row phrased outside the known tokens — and false-blocked
// clean APPROVED reviews (4 features; plugin-feedback nightcrew-1.13.0 item 1). review-format mandates
// that real findings are `### [SEVERITY] title` headings (File/Issue/Fix lines below), so a token
// that does NOT head such a heading is, by the format, not a finding: prose, a Confidence qualifier,
// a legend, a table row, or a section heading like "### Summary: no CRITICAL issues" never trips.
function approvedWithOpenHighSev(text) {
  if (!text) return false;
  const t = text.replace(/\r/g, '');
  const i = t.search(/\bAPPROVED\b/i);
  if (i < 0) return false;
  // not an approval if the verdict region says REQUEST CHANGES
  if (/\bREQUEST\s+CHANGES\b/i.test(t.slice(Math.max(0, i - 120), i + 120))) return false;

  const RESOLVED = /\b(resolved|fixed|dismissed|false alarm|false[- ]positive|not an issue|won'?t ?fix|deferred|n\/?a)\b/i;
  // A finding is a markdown heading whose title LEADS with the severity, optionally bracketed:
  // "### [HIGH] SQL injection", "### [CRITICAL] …", "### HIGH: …" (review-format `### [SEVERITY]`).
  // The leading anchor is what excludes "### Summary: no CRITICAL …" (severity not first → not a
  // finding) while still catching "### [HIGH] No input validation …" (severity first; the "no" is
  // mid-title, not a negation summary).
  const FINDING_HEADING = /^\s{0,3}#{2,6}\s+\[?\s*(critical|high)\b/i;

  const lines = t.split('\n');
  for (let k = 0; k < lines.length; k++) {
    if (!FINDING_HEADING.test(lines[k])) continue;
    // examine the finding heading plus the next few lines for a resolution marker
    const window = lines.slice(k, k + 4).join(' ');
    if (!RESOLVED.test(window)) return true;
  }
  return false;
}

const FOLLOW_UP = /\bFollow-up(?: review)?:/;
const FIX_LIST_HEADING = /^## Step 2 — Fix list, cycle \d+\s*$/;

function dueFollowUpWithoutCause(root, fp, tool, ti) {
  const after = contentAfterWrite(root, fp, tool, ti);
  if (after === null) return false;
  const prior = fixListSections(readLf(path.resolve(root, fp)) || '');
  for (const [key, section] of fixListSections(after)) {
    if (prior.get(key) === section) continue;
    if (dueWithoutCause(section)) return true;
  }
  return false;
}

function readLf(file) {
  try { return fs.readFileSync(file, 'utf8').replace(/\r/g, ''); } catch { return null; }
}

// The file as it will read after this write. An edit whose `old_string` is absent would fail at the
// tool, so it allows; the function form of `replace` keeps `$&` and its kin literal.
function contentAfterWrite(root, fp, tool, ti) {
  const lf = (s) => String(s == null ? '' : s).replace(/\r/g, '');
  if (tool === 'Write') return lf(ti.content);
  const edits = tool === 'Edit' ? [ti] : (Array.isArray(ti.edits) ? ti.edits : null);
  let text = readLf(path.resolve(root, fp));
  if (!edits || text === null) return null;
  for (const e of edits) {
    const oldS = lf(e && e.old_string);
    const newS = lf(e && e.new_string);
    if (!oldS || !text.includes(oldS)) return null;
    text = e.replace_all ? text.split(oldS).join(newS) : text.replace(oldS, () => newS);
  }
  return text;
}

// `## Step 2 — Fix list, cycle {N}` sections, keyed by heading and occurrence; a section ends at the
// next `## ` heading.
function fixListSections(text) {
  const out = new Map();
  const seen = new Map();
  let key = null;
  let buf = [];
  const flush = () => { if (key) out.set(key, buf.join('\n')); };
  for (const line of text.split('\n')) {
    if (/^## /.test(line)) {
      flush();
      key = null;
      buf = [];
      if (FIX_LIST_HEADING.test(line)) {
        const h = line.trim();
        seen.set(h, (seen.get(h) || 0) + 1);
        key = `${h}#${seen.get(h)}`;
      }
    }
    if (key) buf.push(line);
  }
  flush();
  return out;
}

// Denies only on a positive parse: a due follow-up line, at least one row above it, every list or
// table line above it recognised, and no row that makes the follow-up due.
function dueWithoutCause(section) {
  const lines = section.split('\n').slice(1);
  const at = lines.findIndex((l) => FOLLOW_UP.test(l));
  if (at < 0) return false;
  const rest = lines[at].slice(lines[at].search(FOLLOW_UP)).replace(FOLLOW_UP, '').replace(/^[*\s]+/, '');
  if (!/^due\b/i.test(rest)) return false;
  const TABLE_RULE = /^\s*\|[\s:|-]+\|?\s*$/;
  let rows = 0;
  for (let k = 0; k < at; k++) {
    const line = lines[k];
    let content = null;
    if (/^\s*\|/.test(line)) {
      if (TABLE_RULE.test(line) || (k + 1 < at && TABLE_RULE.test(lines[k + 1]))) continue;
      content = line;
    } else {
      const item = /^\s*(?:\d+[.)]|[-*+])\s+(.*)$/.exec(line);
      if (item) content = item[1];
    }
    if (content === null) continue;
    const kind = fixRowKind(content);
    if (kind === null || kind === 'qualifies') return false;
    rows++;
  }
  return rows > 0;
}

// 'qualifies' — a CRITICAL/HIGH level (or a contested range reaching one), a missing or failed step, a
// skill slip; 'row' — any other level, or a test slip; null — a shape this check does not read. Each
// cause is read on its own, so a level in the row never hides a slip or a step beside it.
function fixRowKind(text) {
  const t = text.replace(/\*\*/g, '');
  const severe = (l) => l === 'CRITICAL' || l === 'HIGH';
  const levels = rowLevels(t);
  if (levels.some(({ level, range }) => severe(level) || (range && (severe(range[1]) || severe(range[2]))))) return 'qualifies';
  if (/\bstep\s+\d+[a-z]?\s*[—–-]+\s*(?:missing|failed)\b/i.test(t) || /\bskill slip\b/i.test(t)) return 'qualifies';
  if (levels.length || /\btest slips?\b/i.test(t)) return 'row';
  return null;
}

// The leftmost `[LEVEL…]` bracket, and in a table row every cell holding a bare level, with any
// contested range beside it.
function rowLevels(t) {
  const contested = (s) => /contested\s+([A-Z]+)\s*\/\s*([A-Z]+)/.exec(s || '');
  const out = [];
  const bracket = /\[\s*(CRITICAL|HIGH|MEDIUM|LOW)\b([^\]]*)\]/.exec(t);
  if (bracket) out.push({ level: bracket[1], range: contested(bracket[2]) });
  if (/^\s*\|/.test(t)) {
    for (const cell of t.split('|')) {
      const bare = /^\s*(CRITICAL|HIGH|MEDIUM|LOW)(?:\s*\((.*)\))?\s*$/.exec(cell);
      if (bare) out.push({ level: bare[1], range: contested(bare[2]) });
    }
  }
  return out;
}

// The write being judged, set once it is known; every refusal's audit row is built from it.
let refusal = null;

function logRefusal(check, reason) {
  try {
    if (!refusal) return;
    const { root, data, tool, fp } = refusal;
    const agent = data.agent_type ? String(data.agent_type).toLowerCase().split(/[:/]/).pop() : 'main';
    const dir = path.join(root, '.claude', 'audit');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'violations.log'), JSON.stringify({
      ts: new Date().toISOString(), agent, tool, path: fp, rule: 'pipeline-gate', check,
      session: String(data.session_id || ''), spawned: isSpawned(data), blocked: true,
      reason: String(reason).slice(0, 300),
    }) + '\n');
  } catch { /* a failed append never changes the decision */ }
}

function deny(check, reason) {
  logRefusal(check, reason);
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: `Nightcrew pipeline gate blocked: ${reason}`
    }
  }));
  process.exit(0);
}

function allow(line) {
  if (line) process.stdout.write(JSON.stringify({ systemMessage: `Nightcrew pipeline gate: ${line}` }));
  process.exit(0);
}

module.exports = { countsAsCode, fullSuiteDeclared, fullSuiteDenial, denialGloss, remedyRuns, unruledRegistryRows, planBaseOf };
