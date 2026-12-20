# Knowledge Base Navigation

> Read when: deciding removals or replacements, or for domain, analytics or feature questions or behavior changes with KB, rules or maps.

## Reading order

For any question about how the code behaves:

1. **Where the repo has maps or rules, they may come first.** They can show where to look and what to expect.
   They are a start, never the answer. With none, start at the code.
2. **Reading the code is mandatory.** Before you answer, open the code and configuration the answer rests on,
   as fully as if the documents did not exist.
3. **Look for what the documents leave out.** A rule or a map states the general case: search the code and
   configuration for the exceptions, conditions and settings that change it. Where they disagree, the code wins.

One map has a switch: the flow atlas is `docs/flow-atlas/`, only where it exists and `.claude/nightcrew-agents.json` sets `features.flowAtlas` to `true`; otherwise skip it.

## Parts being removed

Write one line per part in the tracked module notes agents read first for it. If those notes are missing,
untracked or under `docs/specs/`, use the tracked architecture doc outside that folder, then the tracked root
`CLAUDE.md` if no such doc exists.

`Being removed: {part} — why: {where the decision is} — removal: {id}`

Name the part in words. The two pointers lead to the decision's lasting home and the removal's backlog row or
tracker key. If the decision moves, update the pointer in the same commit.
Follow them and read the code as it stands when judging what builds on the part. Keep file lists out of the tag.

The writer names the decision, exact tag edit and any local removal row in the hand-back. The coordinator keeps
them together in the planning commit and transfer (→ agents-workflow.md § Branch Pre-Flight & Default-Branch Resolution).
Reuse an existing removal row or tracker key. For new backlog work, propose the next free id through `slug confirmation` with the
owner present and take it as proposed with the owner away. Where the repo keeps no backlog, use the tracker key
the owner gives.
The removal feature deletes every tag naming it. Its plan lists each tag file in the cleanup step's `Files:`
and declares `Delete the tag for {part}` in a standalone paragraph or list item outside code. Match the whole part
name ignoring case. Treat trailing punctuation as sentence punctuation only if there is no exact match and
ignoring it identifies one part in the file. A recorded reversal deletes its tag too.

Run the tag search from the repository root over tracked and unignored untracked files. Search at the start of
each line, allowing indentation and list or quote markers. Use this search for each plan or code review.

```sh
tag_pattern='^[[:blank:]]*((>|[-+*][[:blank:]]+|[0-9]+[.)][[:blank:]]+)[[:blank:]]*)*Being removed:'
git -c submodule.recurse=false grep --full-name --no-color --no-heading --no-column -n -I -E -e "$tag_pattern" -- . ':(exclude)docs/specs/**'
git -c submodule.recurse=false grep --untracked --exclude-standard --full-name --no-color --no-heading --no-column -n -I -E -e "$tag_pattern" -- . ':(exclude)docs/specs/**'
```

Combine both passes, counting each matching line once. Ignore the template with three bare placeholder fields.

For code review, resolve the actual default branch from the remote's HEAD, then the configured `defaultBranch`,
then `main` (→ agents-workflow.md § Branch Pre-Flight & Default-Branch Resolution). Skip the stack base in
`.claude/.base-branch`. Before each code review, the coordinator fetches that branch when the repo has a remote
and gives every reader the fetched tip's commit SHA in the brief, or reports that the fetch failed. In a repo
without a remote, give the local default-branch tip's SHA if it exists. Search the named SHA and the local
default-branch tip if it differs. A failed fetch, missing SHA in a repo with a remote, or unreachable named
commit makes the scan incomplete even if a cached ref can be searched.

```sh
git -c submodule.recurse=false grep --full-name --no-color --no-heading --no-column -n -I -E -e "$tag_pattern" '{default branch tip SHA}' -- . ':(exclude)docs/specs/**'
```

Read the original text of any tag the feature diff deletes or changes, including in deleted or renamed files.
Use those tags and tags from the default branch alongside the worktree search to check the changed code.
Verify that a disappearing tag's part was removed by its removal feature, that the tag moved with the part,
or that the change records a reversal.

For every reader, exit 1 with no diagnostic about unreadable files or an incomplete scan means no matches.
A timeout, another nonzero exit, or a diagnostic that a directory could not be opened or files were skipped or
unreadable means the scan is incomplete. A warning about access to an ignore file alone does not count.
Retry the incomplete part once. If it still cannot finish, report a finding and retain any complete results.

The plan check lists each tag on every plan write and reports a missing
cleanup declaration in the removal's own plan. Account for each inventory line in the plan's `## Plan check` by
writing `no step builds on it` or naming the step with the `Builds on` row. With the owner present, each step
that builds on a tagged part gets that row. With the owner away or when the owner drops the row, plan the
intended path and build it where needed, in build slices where large. In either case, if the plan builds part
of the removal, add `**Overlaps removal:** {id} — {what this plan builds of it}` to its header for the close.

## Known sources

A known source is a design, document, picture or knowledge-base page named in the feature's documents, the repo's
documentation or knowledge base, or by the user in the conversation. Every agent, before it gives an answer, an
explanation or a decision that rests on a known source, opens that source:

- **Open the copy on disk where there is one, else the original in its tool** — Figma, Google Docs or similar.
  Before saying a tool is missing, search the tool list you have at that moment: a tool that connected after the
  session started shows up there. A summary is not the source — a write-up of a design or a screen inventory points
  to the original and never stands in for it.
- **Never ask the user which source to use, and show nothing about sources on the screen but in two cases.** A known
  source cannot be opened: say so in one short sentence, and treat what rests on it as unconfirmed. Two known sources
  cover the same thing: use the one you judge most important, and show one short warning naming both and the one you
  used. A spawned agent has no screen, so it puts that sentence or that warning in its hand-back.
- **Before saying something in the product is a mock or not built, check the repo's knowledge base**, where it has one,
  for an existing implementation. This sits beside § Reading order, not in place of it. An agent that reads code
  still reads the code, and the code wins. The knowledge-base check is the floor every agent meets.

A corpus the repo declares as a knowledge channel keeps the channels plugin's own rules, and a published copy keeps
§ Repo Grounding Contract, its "may be behind" note included; every other known source follows this section.

## Business-Rules Registries

For a behavior question about a specific class/unit, read `docs/business-rules/<area>/<unit>.md` if it exists
(→ § Reading order). It holds the unit's verified rules and their reasons, with per-row provenance
(`source: code | spec | both`), status, and criticality (ADR-45).

The module digest (`docs/business-rules/{module}/digest.md`) states a module's business concepts in plain language
and cites its rules by tag. Read it if it exists when the question is about a concept, or before editing or reviewing
behaviour in that module (→ § Reading order). Read registry rows per tag, never front to back.

## Glossary-First Naming

When naming new types, properties, or UI labels, read `docs/kb/glossary.md` first. Use the canonical term exactly. If the glossary says "Avoid" a synonym, don't use it in code or specs. Update the glossary when a new domain concept is introduced.

## Repo Grounding Contract

A consumer repo is agent-ready when it provides the three thin indexes — `docs/architecture/index.md`, `docs/conventions/coding-conventions.md`, `docs/product/index.md` — each an index over existing docs, not a rewrite — plus the knowledge a question needs, reachable by its kind. Two kinds ground differently. A **repo-private corpus** is the repo's own knowledge, content nothing outside it publishes: it is always local, read as § Reading order says. A **published copy** is a copy of a corpus whose authoritative source lives elsewhere: ground from the copy **while current**, and from that source otherwise — and where the repo declares no channel to that source, ground from the copy and say it may be behind. Current means the copy's version matches the source's — a comparison, never an age and never a date.

If the repo declares its corpora in `.claude/access.yaml` (the `nightcrew-channels` extension), that declaration decides how each corpus is reached — its local copy, its declared remote, or a check the session runs first to choose between the two — and the session-start table names the outcome per corpus; without the declaration every corpus is local, as today.

When a grounding file is missing, surface it **once per session** — note it and offer to create the index; never nag, never block.
