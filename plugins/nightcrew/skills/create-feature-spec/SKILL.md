---
name: create-feature-spec
description: Creates a feature specification in docs/specs/{slug}/definition/ — the product definition that precedes implementation planning. Used by the PO agent (primary) or architect. Run this before writing a plan.
user-invocable: true
---

# Create Feature Spec (PO Reference)

This skill is for the **PO agent** (primary owner; the architect may consume it when reviewing). It produces `docs/specs/{slug}/definition/spec.md` — the product definition that the implementation plan is built against. The plan in `docs/specs/{slug}/delivery/plan.md` references this spec but does not replace it.

## Audience & voice

This document is read by the **PO, architect, and the human stakeholder**. The Developer reads the plan and, of this file, only its `## Decisions and why` section — the why behind the owner's rulings, which every build agent reads.

Write in **domain / product language**. Describe what the user does and what the system guarantees — not how the code implements it. A reader with no codebase access should understand every section — bar one: the optional `## Technical part`, which the architect may write for its own team, a few high-level points from its own code repository, with no class-level detail, no step list and no plan. That section is the only place a code fact may appear; the rest of the spec carries none.

### Do not include

These belong in the implementation plan, not the feature spec:

- **Class or method names** — `{Entity}CommandValidator`, `ExistsBy{Field}Async`, `{Concern}AuthenticationHandler`
- **Framework internals** — handler overrides, framework flag assignments, framework policy enum values
- **Persistence details** — collation strategies, cascade behavior, FK column names, migration names, index types
- **Constructor / instantiation patterns** — private constructors, required-member syntax, factory method signatures
- **Interface or base class names** — `I{DomainEvent}`, `{EventHandler}<T>`, aggregate base classes
- **Config key paths** — `{Section}:{Key}` paths (say "email allowlist configured per-environment" instead)

**Rule of thumb:** if it would change during a refactor but the product behavior stays the same, it's plan material, not spec material.

## When to use

Before writing an implementation plan. Every feature needs a spec in `docs/specs/{slug}/definition/spec.md` before `docs/specs/{slug}/delivery/plan.md` is created.

## Reading protocol

Before writing, ensure you have:

1. **Product spec** — read `docs/product/index.md` if present (the PO's source of truth; nothing is auto-loaded)
2. **Architecture reference** — read `docs/architecture/index.md` if present, for feasibility context (read it yourself — no `@` auto-loading exists)
3. **Existing feature specs** — read `docs/specs/*/definition/spec.md` (and `docs/specs/*/*/definition/spec.md` for nested issues) for format consistency, overlaps, dependencies
4. **What exists today** — ground criteria in the source material, the conversation or a document
   already open. For a fact that needs code, the main-session PO follows its agent's § Current product behaviour
   and uses the read-only helper's answer with file references. Put facts still missing in Open Questions.

## Steps

1. **Pre-fill from conversation context.** The Architect has typically been discussing the feature before invoking this skill. Pull every answer you can from the existing conversation. Do not re-ask what the user already said.

2. **Walk through the reading protocol.** Read existing feature specs and the product spec. Identify which sections of the product spec this feature traces to.

3. **Ask clarifying questions in one batch.** For anything ambiguous or unspecified in the business spec for this feature — ask once, all together. For missing facts about today's behaviour, use the reading protocol before asking about the criterion. Do not write the file yet. **For any feature with UI elements, help/tooltip content is a default deliverable — confirm-or-skip it *here*, in this upfront interview**, not as a trailing opt-in after the spec already exists (a help deliverable that arrives as a tail-end line gets skipped; it was user-reported as a plugin regression, a consuming repo's plugin-feedback).

4. **Write the spec** — follow `workflows/Template.md`. Use its optional feedback-point flow shape when the source is a list of feedback points on an existing feature and the shape fits. Output path: `docs/specs/{slug}/definition/spec.md` (or `epic.md` for epics, `bug.md` for bugs). Every business rule ends with its source marker, in the template's Business Rules grammar; before the spec goes Ready, the check `spec-sources.js` (beside the plugin's `verify-run.js`) lists any rule without one and any `added` rule the owner has not kept. A spec too big for one plan may carry the template's optional `## Parts` list, written only where the owner took the split, or, with the owner away, where your recommendation stood.

5. **Voice check.** Before telling the user, scan every section but the optional `## Technical part` (the architect's, above) for:
   - Code-formatted identifiers in backticks — for each one, ask: domain term or code artifact? Code artifacts move to the plan.
   - Type-suffix patterns: `Handler`, `Validator`, `Repository`, `Service`, `Command`, `Query`.
   - Code-formatted method invocations (backticks containing `()`).
   - Framework flag literals: `= true`, `= false`, `Policy.X`.
   - Config section paths (e.g. `Auth:AllowedEmails`, `Foo:Bar`).

   Domain concepts that happen to share names with classes (e.g. "ScrumMaster policy" as a concept) can stay — the rule targets code references, not vocabulary overlap.

6. **Offer final choices** (writing-time decisions — see the PO agent's Spec review gate for who answers them in standalone vs spawned mode):
   - **Verification method:** self cross-check (quick, same-context) or critic review (Mode 1 — thorough, independent)?
   - **Help content:** for a UI feature this was already confirmed in the upfront interview (step 3) and is produced **by default** — produce `docs/specs/{slug}/definition/help.tooltips.md` unless the interview explicitly skipped it: one section per UI element, tooltip text only (under 150 chars), user-facing language. Sync-check it against the spec after any review fixes. (Only re-ask here if step 3 left it genuinely open.)

## Slug Resolution

The `{slug}` is determined by the PO before invoking this skill, following the naming convention in `rules/on-demand/agents-workflow.md` § Slug and Path Resolution (also summarized in the always-on kernel, `rules/workflow-core.md`):
- Internal feature: `F{N}-{Name}` (e.g., `F5-SprintSummaryCard`)
- Jira issue: `{KEY}-{2-3-words}` (e.g., `ABC-1240-split-config`)
- Jira epic: `{KEY}-{2-3-words}` (e.g., `ABC-1234-invoice-export`) — writes `epic.md`, not `spec.md`
- Bug: `B{N}-{Name}` (e.g., `B1-BugCountZero`) — writes `bug.md`, not `spec.md`. An older `BUG-{N}-{name}` bug folder stays valid and is never renamed; a new bug takes the number after the highest of either form. A bug's related feature goes in its `bug.md` header (`**Related:**`), never in the folder name.
- Gap: `GAP-{N}-{name}` (e.g., `GAP-3-sub-team-management-ui`)

For an issue nested under an epic, the path becomes `docs/specs/{epic-slug}/{issue-slug}/definition/spec.md`. A part of a spec's `## Parts` list gets its folder, and its slug, from the command the template names — never written by hand.

## Arguments

Pass the feature name: `create-feature-spec Sprint`

## Downstream Consumers

| Agent | What they use | Impact if spec is incomplete |
|-------|--------------|------------------------------|
| Architect | All sections (plans against the spec); `## Decisions and why` also settles a question it would put to the owner | Plan steps miss requirements; gaps discovered only during implementation |
| Critic (Mode 1) | All sections (validates spec vs `docs/product/index.md`) | Critic can't find gaps in an incomplete spec; architectural misalignments reach the plan stage |
| Developer | The plan, plus this file's `## Decisions and why` only | Spec gaps become plan gaps; a missing entry leaves a build-time question answered from the outcome alone |
| Reviewer | `## Decisions and why` (with the plan's) | Reviews a build choice without the owner's reason behind it |
| Team Lead | `## Decisions and why`, when settling an owner-away run's open points | An open point the owner already ruled on is presumed |

## What this skill does NOT do

- Does not write implementation plans — that is the Architect's plan workflow.
- Does not create code, project files, or any implementation artifact.
- Does not make architecture decisions — those live in the architecture reference doc.
- Does not duplicate the business spec — it references sections and adds specificity (exact API shapes, acceptance criteria, resolved ambiguities).
