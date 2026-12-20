# nightcrew-cpp

**95%+ test coverage on C and C++.**

- **Tests that catch injected bugs in your C and C++** — functions, classes and header-only templates.
- **Runs wherever Docker runs, Windows included.** No compiler setup on your machine.
- **The toolchain ships ready to run.**

nightcrew-cpp is a free plugin for [Claude Code](https://docs.anthropic.com/en/docs/claude-code), part of [Nightcrew](../../README.md). It is the C and C++ toolchain of the paid `nightcrew-miner`, which writes the tests; it needs Docker.

## Install

```
/plugin marketplace add DotNetLabX/nightcrew
/plugin install nightcrew-cpp@nightcrew
```

It depends on `nightcrew`, so installing it installs the core with it. Then run `/reload-plugins` (or restart Claude Code) to activate.
