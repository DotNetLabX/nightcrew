# nightcrew-php

**95%+ test coverage on PHP and Laravel.**

- **Tests that catch injected bugs in your PHP and Laravel classes.**
- **Your repository is never touched.** The run works on a copy.
- **Pest-compatible tests**, from a toolchain that ships ready to run in Docker.

nightcrew-php is a free plugin for [Claude Code](https://docs.anthropic.com/en/docs/claude-code), part of [Nightcrew](../../README.md). It is the PHP toolchain of the paid `nightcrew-miner`, which writes the tests; it needs Docker.

## Install

```
/plugin marketplace add DotNetLabX/nightcrew
/plugin install nightcrew-php@nightcrew
```

It depends on `nightcrew`, so installing it installs the core with it. Then run `/reload-plugins` (or restart Claude Code) to activate.
