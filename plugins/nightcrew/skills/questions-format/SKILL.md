---
name: questions-format
description: Format spec for docs/specs/{slug}/delivery/questions.md — one blocker per section and the To-field routing chain. Load when blocked, raising, or answering pipeline questions; its references/ folder holds the routine-questions catalogue every fixed owner ask is composed from, plus the plain-words list every ask is checked against.
---

# Questions File Format

Written by any agent when blocked or needing clarification. The recipient answers inline. All questions go in one file — `docs/specs/{slug}/delivery/questions.md`.

**Write first, message second.** Every agent must write its questions to the file before sending them as a message. The file is the log; the message is the notification.

**No section map — variable headings (ADR-22 Extended).** `questions.md` has **no fixed heading set** to document: its sections are runtime-numbered (`## Q1`, `## Q2`, …) and grow per blocker. A section read here targets by the **grep step alone** (`grep '^## Q'` for the live numbers), not a documented index. (`communication-log.md` is likewise excluded — it has one growing `## Messages` catch-all and no format skill to annotate; both rely on the grep step plus the size trigger.)

```
# {Feature Name} — Questions

## Q1: [Short title — on this surface the section title carries the ask's header]
**From:** [agent role]
**To:** [agent role, "PO", or "user" — see routing below]
**Status:** Open | Answered | Resolved
**Step:** [Plan step number and name, or "Phase 1 analysis" if pre-plan]
**File:** [File being worked on, if relevant]
**Kind:** business | product | technical — [business: what the customers or the company get or pay; product: what the user sees or can do; technical: how it is built; an entry without it reads untagged]

**Context:** [what the answering agent needs, in the form that serves it best]

**Question:** [the question; in a `To: user` entry bound for a live owner, the question sentence, then its
paragraph]

**Recommendation:** [the options, the recommended one first with `(Recommended)`, one option per line,
each with its consequence and **without** the confidence clause]
**Confidence:** high | medium | low — [one-line why: the basis for the recommendation; this field is
the clause's sole home on this surface]
**Research offer:** [optional, and only where the `research` skill (`nightcrew-pro`) is in your skill list —
{named target} (~{rough cost}); present only when the asking agent judges this question boostable
per that skill's research protocol; this field is that offer's sole home on this surface, never
repeated inside Recommendation. After a research round runs, the asking agent rewrites this line to
`consumed ({ISO date}) — {one-line what the round found}` so a re-relay never re-renders it.]

### Answer
[Recipient fills this in, sets Status → Answered]
```

**Answer attribution (hard rule).** The Answer block records **who actually answered**. A `To: user`
question is answered only by the user's verbatim reply (relayed by the team lead). If work proceeds
on the Recommendation without a user reply (unattended mode, or the user explicitly delegated), the
Answer block reads `presumed (proceed-default), not user-confirmed — {recommendation}` — **never**
under a "user answered" attribution or an `Answers (user)` heading. A presumed default a later
interview can flip must be findable as presumed; a false "user answered" record once forced a plan
step to be rebuilt when the real interview reversed it. Where a current entry of the feature's
`## Decisions and why` sections decides the question, the Answer block reads
`answered from {document} {id}, not owner-confirmed — {answer}` instead — neither the owner's answer
nor a presumed one (→ agents-workflow.md § Decision entries). A question a run answered by itself, as
its record stands:

```
## Q7: Action rows
**From:** solo
**To:** user
**Status:** Answered

**Context:** No rule yet decides which commitments get a row, and the table already holds 87 to 100 rows.

**Question:** Which commitments should get a row in the action table?

**Recommendation:** Due date or someone waiting (Recommended) — About a third fewer rows, and the rest stay in the notes.
Due date only — Undated commitments stay in the notes, even when someone waits on them.
Every owned commitment — No filter, so the table keeps about as many rows as today.
**Confidence:** medium — you have not yet given examples of what you call noise.

### Answer
presumed (proceed-default), not user-confirmed — due date or someone waiting
```

**Rules:**
- One question per section. Multiple blockers = multiple sections.
- Include enough context that the recipient can answer without reading the sender's work.
- If the answer changes the plan, architect updates the plan. Plan stays source of truth.
- Questions are numbered sequentially across the entire file (Q1, Q2, Q3...) regardless of sender.
- **To field routing:** Set `To: PO` for spec/product questions (the team lead routes through the PO escalation chain: PO answers from spec → user only if PO can't cite a section). Set `To: architect` for technical/plan questions from the developer. Set `To: user` only for pure preference questions with no spec or technical basis.
- **Every `To: user` question carries a Recommendation + Confidence.** **high** = clear basis (spec/ADR/existing pattern/evidence), safe to proceed if unanswered; **medium** = reasonable lean with a real trade-off; **low** = weak basis or toss-up — wants the human's call. The label tells the user which defaults to rubber-stamp and which need real thought. Agent-to-agent questions (`To: PO`/`architect`) still carry the Recommendation; the Confidence label matters most on user-facing ones.
- **A `To: user` entry bound for a live owner keeps its `Question` and `Recommendation` ready for the screen**, by the contract's surfaces paragraph (`research-before-asking.md` § The owner-question contract). The team lead selects the live surface under `research-before-asking.md` § Text form and preserves the author's wording. Everything else in the file is written for agents, apart from the offer below.
- **Research offer (relayed path)** — where the `research` skill (`nightcrew-pro`) is in your skill list: the field is written **only by the asking agent** — boostability is the asker's own judgment (spec BR10), never the team lead's. The team lead renders it verbatim on the surface selected by `research-before-asking.md` § Text form and the research skill's protocol. The team lead **never re-judges, re-prices, or researches on the asker's behalf**. The owner's selection travels back as a normal message-handoff to the asking agent ("research requested on Q{n}"); the asking agent runs the round, updates the Recommendation and Confidence fields in the same Q section, rewrites `Research offer` to `consumed (...)`, and the team lead re-surfaces the boosted question.

## Anti-patterns

- **Asking without context (agent-to-agent).** The recipient should be able to answer without reading your work. If the question omits what you tried, what you found, and why it's ambiguous — the recipient will spend time re-investigating what you already know.
- **Bundling unrelated questions.** Each Q section covers one blocker. If you have three unrelated questions, write Q1, Q2, Q3 as separate sections. Bundling forces the recipient to untangle them and makes it hard to mark individual questions Answered.
- **Wrong To: field.** Sending a spec/product question to the architect wastes a round-trip — the architect will route it to PO anyway. Sending a technical plan question to the user wastes their time on something the architect should decide. Use the routing rules above.

## References

- `references/standard-questions.md` — the routine-questions catalogue, single owner of every fixed
  question's wording, option set, recommendation rule, away line and long form.
  The contract's (§ Routine questions) points here.
- `references/ask-words.md` — the plugin words an owner ask may not use and the pointer phrases it
  may not use, in one document; the ask gate checks every ask against both.

## Consumers

| Agent | Role | Routing chain |
|-------|------|--------------|
| Team Lead | Reads questions.md to triage routing | Routes to PO (product), architect (technical), or user (preference); where the `research` skill (`nightcrew-pro`) is in your skill list, renders a `Research offer` field on the selected surface and routes the owner's selection back to the asking agent; relays a mis-shaped `To: user` question unchanged but flags it and asks the writer to re-ask in plain English (team-lead.md) |
| Architect | Answers technical/plan questions | Updates plan if answer changes it, sets Status → Answered |
| PO | Answers spec/product questions | Cites spec section; escalates to user if no citation exists |
| Developer | Reads answers before resuming | Resumes from the first unanswered step |
