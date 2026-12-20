---
name: create-module-claude-md
description: Architect-only. Captures axes for a new module and writes src/Modules/{Name}/CLAUDE.md. Branches on archetype (Component vs Domain). Use when an architect planning a feature has decided a new module - run while planning, before the plan is written, so the build starts from the create-module Developer skill.
user-invocable: true
---

# Create Module CLAUDE.md (Architect)

Walks the Architect through the axis checklist for a new module and writes `src/Modules/{Name}/CLAUDE.md`. The file is the single source of truth the Developer's `create-module` skill reads to scaffold the skeleton.

Modules come in two archetypes, and the captured axes differ per archetype:

- **Component** — the generic module: no business rules, a `.Contracts` interface + one or more implementation projects (e.g., `FileService`, `EmailService`)
- **Domain** — the business module: owns its business rules, domain model and tables, with an optional application layer and an optional class-library API layer; it depends on other services and runs inside a service or a host

A unit that could stand alone as a product is a service, captured by `create-service-claude-md` instead:

<!-- nightcrew-gen coding-conventions sections="unit-kinds" BEGIN -->
#### Kinds of Reusable Unit

A unit's kind comes from whether it could stand alone. Neither having endpoints nor being shared by two apps decides it.

| Kind | What it holds | The test |
|---|---|---|
| Generic module | a capability usable anywhere, often a contract with swappable implementations | it holds no business rules |
| Business module | business rules and its own tables, with endpoints or without | it depends on other services, so it lives inside a service or a host and never stands alone |
| Service | its own data, endpoints, integration events and gRPC calls — everything it needs | it is self-contained, so it could ship as a product of its own |

A service runs on its own by default. In a repo that has a host, a service may instead run inside one host or several
(`create-host`). In the module skills, the Component archetype is the generic module and the Domain archetype the
business module; a generic module that keeps its own tables takes the Domain scaffold.

A module gets a contracts project only where it has several implementations or a second is planned (a generic
module's swappable ones), never because it has several consumers: a business module is referenced directly by the
service or host that composes it. The contracts of integration events and gRPC are always shared projects, whatever
the count, because they cross deployables.
<!-- nightcrew-gen coding-conventions END -->

## Assumes

- **A design conversation or plan** that decided the module; the axes come from it first.
- **The module rules `create-module` scaffolds against** — a contracts project only for several implementations or a
  planned second (never for several consumers), no reference to another module except the orchestrating case named
  here, its own schema where it owns tables.
- No shared library: the template names none.

## Precondition

The Architect is planning the feature that adds the module — in the design conversation, or with the module's shape already sketched in `docs/specs/{slug}/delivery/`. The guide is part of that planning: written before the plan, so the plan's build starts at `create-module` with no step that waits for it. Pull everything you can from the conversation and the design before asking anything new.

## Steps

1. **Capture common axes** — follow `workflows/CaptureCommonAxes.md`. The archetype decision (Component vs Domain) happens here.

2. **Capture archetype-specific axes:**
   - If archetype = Component → follow `workflows/CaptureComponentAxes.md`
   - If archetype = Domain → follow `workflows/CaptureDomainAxes.md` (includes the mandatory framework-host-compatibility warning)

3. **Confirm with the owner.** Present the full axis list and ask: "Here's what I captured — any changes?" — one of your planning questions, asked before the plan is written. Do not proceed until the owner confirms or corrects. In a run the owner has left (→ `agents-workflow.md` § Owner-away runs), neither this question nor any question the workflows ask is put: take each axis from the plan or the design, else your own recommendation, write the file, and put the values on the run's list for the owner to check.

4. **Write the CLAUDE.md file** — follow `workflows/WriteClaudeMd.md`. Two templates, one per archetype.

5. **Report** — the plan names `src/Modules/{Name}/CLAUDE.md`, and its first build step for the module runs `create-module {Name}`.

## What this skill does NOT do

- Does not scaffold any folders or files. Only writes the CLAUDE.md.
- Does not update the solution file (`.slnx`).
- Does not run `dotnet` commands.
- Does not make architectural decisions silently — every axis is confirmed with the owner, or, with the owner away, listed on the run's list.

## Arguments

Pass the module name: `create-module-claude-md Audit`
