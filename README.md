# Nightcrew

**Nightcrew turns [Claude Code](https://docs.anthropic.com/en/docs/claude-code) into a full engineering team: a product owner, an architect, a developer and reviewers — each a separate agent.**

![Claude Code plugins](https://img.shields.io/badge/Claude_Code-plugins-D97757) ![Optional reviewer: Codex](https://img.shields.io/badge/optional_reviewer-Codex-10A37F) ![Stacks: .NET, Vue, Flutter, C++, PHP](https://img.shields.io/badge/stacks-.NET_·_Vue_·_Flutter_·_C++_·_PHP-512BD4) ![License: MIT](https://img.shields.io/badge/license-MIT-green)

![How Nightcrew takes a feature from request to review. The product owner writes the spec, the architect plans it, the developer builds it, and reviewers check it. Codex is optional.](images/team.png)

## Install

```
/plugin marketplace add DotNetLabX/nightcrew
/plugin install nightcrew@nightcrew
/reload-plugins
```

Start with `/nc:nightcrew` to see the main commands. Ask for a feature with `/nc:team-lead` or make a small change with `/nc:solo`. Install a stack extension the same way, for example `/plugin install nightcrew-dotnet@nightcrew`.

## Why Nightcrew

- **Every feature gets a spec, a plan, the code and an independent review.** Not one long chat that forgets where it started.
- **Two AI families can review the work.** If you allow Codex, an OpenAI model can review your specs, plans and code alongside Claude.
- **It asks you instead of guessing.** An open question comes to you with a recommendation, never as a hidden assumption.

| If you want... | You get... |
|---|---|
| **A team, not a chat** | Eight roles that hand work to each other through files you can read. Start at [How a feature moves](#how-a-feature-moves). |
| **To see what it builds** | Three public apps and nine private projects its agents built, the public ones with every spec, plan and review kept next to the code. See [Built with Nightcrew](#built-with-nightcrew). |
| **Your stack** | Free packs for .NET, Vue, Flutter, C++ and PHP — or the language of your choice. See [Free plugins](#free-plugins). |
| **More than the pipeline** | Paid plugins for rule mining, data analysis, a product owner's lane and whole products built while you are away. See [Go pro](#want-the-end-to-end-experience-go-pro-paid). |

## Built with Nightcrew

![Screens from the three public apps, cycling: Sprint Rituals' sprint health dashboard, its planning poker room and its retro with the sprint's figures; Reflekt's live retro board and its discussion phase; Fokus's scope change, cycle time and epic views](images/built-with-nightcrew.webp)

The pictures cycle by themselves. The people, tickets and figures in them are invented.

### Public — open the code, the specs and the reviews

| App | What it is | How Nightcrew built it |
|---|---|---|
| [**Sprint Rituals**](https://github.com/DotNetLabX/sprint-rituals) | One application for a Scrum team: sprint analytics, planning poker and retrospectives on the same sprints, with one sign-in. .NET 10 modular monolith, gRPC between modules, three Vue 3 apps. | Built on Nightcrew throughout: Fokus and Reflekt were brought in as modules, and Poker was built here. 32 feature folders, plus the 74 records carried over from the two apps. |
| [**Reflekt**](https://github.com/DotNetLabX/reflekt) | A real-time retrospective board: the team writes, groups and votes in one live room and leaves with assigned action items. .NET, Vue 3, SignalR. | Built by the agent team Nightcrew grew out of; its last six features ran as one Nightcrew campaign. |
| [**Fokus**](https://github.com/DotNetLabX/fokus) | Sprint analytics over Jira: sprint health, scope change, carry-over, cycle time and epics. .NET, Vue 3. | Where the agent team started — Nightcrew grew out of its setup. Its later features, from F37 on, ran on Nightcrew. 69 feature folders. |

### Private — no link, but built the same way

| Project | What it is | Feature folders |
|---|---|---|
| **Nightcrew itself** | These plugins, built and changed through their own pipeline; the development repository is private | 570 |
| An AI assistant for company data | A .NET service with a Vue front end that answers from a knowledge base and from analytics data through checked SQL | 410 |
| A mobile field app | A Flutter app with an on-device computer-vision library | 190 |
| A backend platform | A multi-tenant PHP platform for analytics and reporting | 168 |
| A product owner's workspace | Feature specs, their delivery records and the lane that turns them into tracker tickets | 128 |
| A notes pipeline | Turns meetings and chat activity into structured notes several times a day, with nobody driving it | 24 |
| A computer-vision library | The C++ library inside the mobile app | 20 |
| An analytics workspace | Business questions and guided exports, answered inside Claude Code through a shared data model | 11 |
| A documentation hub | The knowledge base, product documentation and feature specs of a product team | about 90 specs |

## And there is more

- **Several reviewers at the same time, for faster delivery.** All checks run side by side, not one after another.
- **Several review rounds, for code quality.** Findings are fixed and reviewed again before anything is called done.
- **The developer builds only what is in the spec.** Nothing extra slips in, nothing is skipped.
- **The spec and the plan are reviewed too** — before a line of code is written.
- **It auto-learns.** What the team learns on every feature becomes your conventions and your skills.
- **Leave it working while you are away.** It keeps going without asking, and hands you the list of what it decided.
- **Your session closed or crashed? Don't worry.** You resume it from where it was.
- **Automatic checks.** 30 checks enforce the team's working rules.
- **Small fix? One command.** `/nc:solo` agrees the approach with you, then makes the change.
- **A stuck test fails in seconds.** Every test has its own stop — 3 seconds, or 30 for a test marked slow — and a timeout is reported apart from a real failure. Each test a step adds or changes is timed as it is built and marked slow when it is.

## How a feature moves

The picture at the top shows the path. Around it:

- Eight roles: product owner, architect, developer, reviewer, critic, learner, team lead and solo.
- The team lead routes every message, so each change of scope passes one place where you can step in.
- A fix goes back to the developer at most three times before it is escalated.
- Run the whole pipeline with `/nc:team-lead`, or take one role yourself — `/nc:po`, `/nc:architect`, `/nc:developer`, `/nc:reviewer`.

## The proof

- **Scored against another agent.** Three AI judges scored how Nightcrew's agents are instructed, equipped, policed and coordinated against another open-source coding agent, on a scoring sheet fixed in advance: **4.2 out of 5 for Nightcrew, 2.6 for the other** — and **5 out of 5 on enforcement** from all three.
- **Enforcement you can inspect.** The 42 hook commands run on 7 Claude Code events. They load the team's working rules and record test results at agent hand-back.
- **Permissions.** Claude Code's permission settings supply the general safety checks. Nightcrew asks before a push to main or a file-tool write outside the session's folders. The write prompt explains how to link a folder through Claude Code's added directories or the product plugin's setup. When nobody can answer, Nightcrew refuses the action. Its role checks keep each pipeline role within its file scope. To protect password files, add `Read(./.env)` and `Read(./secrets/**)` to Claude Code's deny rules.

## Free plugins

| Plugin | For | Install id |
|--------|-----|------------|
| [**nightcrew**](plugins/nightcrew) | Every project — the core | `nightcrew@nightcrew` |
| [**nightcrew-dotnet**](plugins/nightcrew-dotnet) | .NET projects — your agents build services the way a senior team does | `nightcrew-dotnet@nightcrew` |
| [**nightcrew-flutter**](plugins/nightcrew-flutter) | Flutter projects — from a Figma design to a pixel-accurate widget | `nightcrew-flutter@nightcrew` |
| [**nightcrew-cpp**](plugins/nightcrew-cpp) | C and C++ projects — 95%+ test coverage, in Docker | `nightcrew-cpp@nightcrew` |
| [**nightcrew-php**](plugins/nightcrew-php) | PHP and Laravel projects — 95%+ test coverage, in Docker | `nightcrew-php@nightcrew` |
| [**nightcrew-vue**](plugins/nightcrew-vue) | Vue 3 front ends on any back end — Vue, Pinia and Tailwind on settled patterns | `nightcrew-vue@nightcrew` |
| [**nightcrew-channels**](plugins/nightcrew-channels) | Projects with more than one source of knowledge — every answer from the right one | `nightcrew-channels@nightcrew` |

Every extension depends on `nightcrew`, so installing one installs the core with it. Click a plugin to see what it does.

## Update and remove

From a terminal, update the marketplace and the plugins you use.

```
claude plugin marketplace update nightcrew
claude plugin update nightcrew@nightcrew
```

In Claude Code, you can also choose **Update now** on the Installed tab of `/plugin`.
After updating, run `/reload-plugins` in your session.

To remove one plugin, use `/plugin uninstall nightcrew@nightcrew` (substitute its install id).
Then reload the plugins. To remove the whole marketplace and every plugin installed from it, use
`/plugin marketplace remove nightcrew`.

## Model presets

Nightcrew has three model presets. Choose one for your Claude Code profile.

- **Speed (default).** Uses Opus, Sonnet and, if you allow it, Codex. On Windows, Codex may also write the code.
- **Standard.** Uses Opus for writing and Sonnet for reading and helping, with optional Codex reviews.
- **Fable.** For plans that include Fable. Fable plans and reviews, Opus builds and Sonnet helps. Codex can also review if you allow it.

Switch with `/nc:model-preset speed`, `/nc:model-preset standard` or `/nc:model-preset fable`.
A session you open yourself, like `/nc:architect`, keeps the model and effort you chose.

## What you need

- **Claude Code**, with Node.js and Git available for the plugin's scripts.
- **Codex (optional).** To use Codex reviews, install OpenAI's plugin as shown below. You need a ChatGPT plan (the free plan is enough) or an OpenAI API key.
- **`nightcrew-miner`** (paid), for the test coverage on any stack. nightcrew-cpp and nightcrew-php are its toolchains and are installed for it.
- **Docker**, for the C++ and PHP toolchains only.
- **Figma's connector for Claude Code**, for the Figma-to-Flutter skill only.

Set up Codex in Claude Code with these commands.

```
/plugin marketplace add openai/codex-plugin-cc
/plugin install codex@openai-codex
/reload-plugins
/codex:setup
```

The free plugins ask once per Claude Code profile, before they first use your Codex. They ask when Codex is installed and you are present. Until you say yes, Claude models review and build. Without Codex, two-reader reviews use two Claude models. The one that did not write the work reads first. If you say yes, your work's specs, plans, code and research questions may be sent to OpenAI using your own Codex account. Paid Nightcrew plugins can also send article drafts, pictures and notes on past sessions, including while you are away. On Windows, Codex may also write the code. Use `/nc:codex` to see or change your answer at any time.

## Want the end-to-end experience? Go pro (paid)

| Plugin | What you get | Repository |
|--------|--------------|------------|
| [**nightcrew-pro**](#nightcrew-pro) | Fourteen extras that get more out of every feature | `DotNetLabX/nightcrew-pro` |
| [**nightcrew-miner**](#nightcrew-miner) | Tests, rules, maps and rewrites mined from the code you already have | `DotNetLabX/nightcrew-miner` |
| [**nightcrew-analytics**](#nightcrew-analytics) | Business questions in plain words, numbers you can defend | `DotNetLabX/nightcrew-analytics` |
| [**nightcrew-notes**](#nightcrew-notes) | Every meeting decision in front of whoever writes the spec | `DotNetLabX/nightcrew-notes` |
| [**nightcrew-product**](#nightcrew-product) | A product owner's lane, from meeting notes to tracker tickets | `DotNetLabX/nightcrew-product` |
| [**nightcrew-product-jira**](#nightcrew-product-jira) | That lane on Jira Cloud | `DotNetLabX/nightcrew-product-jira` |
| [**nightcrew-factory**](#nightcrew-factory) | A whole product built while you are away — as many features as you give it | `DotNetLabX/nightcrew-factory` |
| [**nightcrew-digital-you**](#nightcrew-digital-you) | A digital you that learns how you decide | `DotNetLabX/nightcrew-digital-you` |
| [**nightcrew-writer**](#nightcrew-writer) | Articles with outside readers, original pictures and a campaign calendar | `DotNetLabX/nightcrew-writer` |
| [**nightcrew-video**](#nightcrew-video) | Chaptered clips from meeting recordings, with approval before Slack posting | `DotNetLabX/nightcrew-video` |

Each paid plugin lives in its own private repository, which is its own marketplace and carries its install lines.

**Get access:** ask the owner through the [DotNetLabX organisation on GitHub](https://github.com/DotNetLabX).

### nightcrew-pro

**Fourteen extras for the Nightcrew pipeline — for when you already like the core and want more from every feature.**

- **Brainstorm mode — ideas, then straight into the critique.** Short rounds of ideas you pick from, then every idea you chose is challenged before anything reaches the spec.
- **Panel mode — a second mind on a design question.** A model from another family drafts its own position; you get one merged answer and every remaining disagreement written down.
- **Research — find it out once, reuse it.** A fact nobody knows is researched on the web or through Codex, saved with its sources, and reused by the next agent that needs it.
- **Conventions review — a change read against your own rules.** Every comment cites the rule it rests on, or it is dropped.
- **Skill evaluation — your skills, graded.** Scored against a fixed rubric, findings written down by severity, ready to fix.
- **Slow-test tagging — a quick test run that stays quick.** Your whole suite is timed and its slow tests are tagged, so the quick run leaves them out.
- **Token report — where the tokens went.** Which agent costs the most, and why.
- **Usage record — what every feature cost, on record.** Tokens, times, models and versions, committed at every close. No conversation text, no file contents.
- **Custom gears — your own pipeline gear.** A new name, a base gear, and only the settings it changes.
- **Flow atlas — which classes run for each entry point.** One page per endpoint, route, job or consumer, down to storage, marked stale the moment the code moves.
- **Draw mockup — the screens your design left out, drawn before anyone builds them.** One clickable page in your app's own look, every piece marked as from the design, asked for by the spec, or new — and a check refuses the page while any piece points at nothing real.
- **Live agent view — see what every agent is doing.** Agent rows and the band above the prompt show the role and model, followed by the job, current activity and elapsed minutes when available. The band lists running agents and this session's Codex jobs on their own lines, such as `dev-s1 (Opus) · step 3/7 · Reading files · 4m` and `critic (Astra) · plan review r1 · 3m`. Checked on Claude Code 2.1.330.
- **Suite methods for app agents.** When your app's own agents run on a model's API, their prompts start from a tested method instead of a blank page.
- **Slice review — a big plan read as closely as a small one.** Each build slice gets its own readers, then one merged list of findings. You choose it per repository.

### nightcrew-miner

**Mine the code you already have. Walk away with tests that catch bugs, rules your agents can read, a map of your system — and old code rewritten your way.**

- **95%+ test coverage, backed by rule behaviours mined from your code.** Measured the hard way: the share of deliberately injected bugs your tests catch. On .NET, Flutter, C++ and PHP.
- **Rewrite your old code with modern patterns, in the architecture you choose.** Rebuilt from its mined rules, every verified behaviour kept, each run ending in a clear go or no-go.
- **A technical skills package.** The patterns worth teaching — from a project you admire, your conventions, your own code — become skills your agents follow.
- **A code map of your architecture.** Its modules, what each does for the business, who owns which data, where the seams are.
- **A registry of every business rule your code enforces**, tied to the code behind it — your agents read it before they change that code.
- **Also in the box:** a ranked technical-debt backlog, conventions mined from your code and voted by you, an honest audit of your existing tests, the bugs already hiding in your old code, and on-device tests for your app's user flows.
- **The proof:** 100% on .NET, 100% on Flutter, 97.8% on C++ — injected bugs caught, on record. A class with 141 mined rules was regenerated and passed 97 of 97 tests on the first run.

### nightcrew-analytics

**Ask a business question in plain words. Get a number you can defend.**

- **It mines your database and builds your semantic model for you.** No model written by hand — and it asks you only what the data cannot tell it.
- **Answers from your live data, through your own definitions.** Never a guessed query.
- **Same question, same number — whoever asks.**
- **No silent assumptions.** Missing a date range or a market? It asks before it runs anything.
- **Every number shows its working, and is run again before you see it.**
- **It tells you what to watch.** Outliers, turning points, trends and who drives the total — ranked, and proven on later data.
- **Charts on request, and saved questions you run again by name.**

### nightcrew-notes

**Every decision from your meetings, in front of whoever writes the spec.**

- **Find what was decided, in plain words.** "What did we decide about imports last week?" — and you get a ranked list of notes.
- **Know where every requirement came from.** Each note a feature is built on is recorded against that feature.
- **Nothing decided is forgotten.** One view shows the notes no feature has picked up yet.
- **Spot notes that changed after they were used.**
- **Your notes stay untouched**, and nothing is claimed without your yes.

### nightcrew-product

**A product owner's lane, from meeting notes to tracker tickets.**

- **Specs from what was decided.** From your meeting notes, a Google Doc or a Word file.
- **Stories your team can build.** One sub-task per team, every acceptance criterion checkable pass or fail.
- **Estimates from your own history.** Points from your team's own closed tickets, with the reference used and how sure the estimate is.
- **Reviewed before it ships.** An independent reviewer reads the spec and the stories together.
- **Nothing written without your yes.** Every publish checks for duplicates and shows a preview first.
- **Shared with your team, no git needed.**

### nightcrew-product-jira

**The product owner's lane on Jira Cloud.**

- **Every ticket it needs, through one extension.** Projects, sprints, estimates, the duplicate search, and every create, edit and read-back.
- **Your token stays yours.** Read only to sign in, never shown in a session.
- **Nothing lost on an edit.** A ticket is read before it changes and again after, and nothing it already carries is removed.

### nightcrew-factory

**Hand it the specs for a whole product. Come back to it built, merged and tested on one branch.**

- **A whole product, not a feature.** Give it 5 features or 50 — there is no limit.
- **As many at once as your machine can carry.** Features that don't depend on each other build at the same time — five by default, more on a bigger machine.
- **A full team for every feature** — plan, code and reviews, each in its own worktree, on its own branch.
- **Built in the right order.** A feature that builds on another starts only once that one is finished and merged.
- **Merged and tested as it goes.** Each finished feature is merged into the campaign's own branch and tested there.
- **It paces itself.** Near your usage limit nothing new starts, and the campaign carries on by itself after the reset.
- **One stuck feature never stops the rest.**
- **One report at the end**: each feature's final state, every open point, and every decision taken without you, ready for your review.
- **A campaign pushes nothing.** The merge into your main branch is yours.

### nightcrew-digital-you

**A digital you: it learns how you decide, guesses your answers unseen, and tells you honestly how often it is right.**

- **Learns from your own history.** A short profile of how you decide, every line pointing to the moments it came from.
- **Every agent starts knowing you.** Each is handed the parts of the profile its job needs; what you say in the session always wins.
- **Nothing to review.** It learns from what you answer, correct and change your mind about.
- **A hidden guess for every question**, and an honest weekly score of how often it matched.
- **Your data stays with you.** One folder in your home directory, outside every repository.

### nightcrew-writer

Drafts articles in your repo's voice, brings in two outside readers and checks the final text before handing it back. The campaign manager plans pieces around your channel limits and tracks what is ready to send.

### nightcrew-video

Turns a meeting recording into one chaptered video per area. You can review what stays in the cut and approve the Slack post before sending it.

## License

[MIT](LICENSE)
