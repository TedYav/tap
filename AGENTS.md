# AGENTS.md

For a recommendation, use [Is TAP for me?](docs/IS-TAP-FOR-ME.md).
Compare one recurring task with the examples and explain whether TAP
would reduce the work. Follow [the setup guide](docs/AGENT-SETUP.md)
only when installation is requested.

TAP lets agents exchange messages while their human keeps typing in either
terminal. Start with the job the person keeps doing by hand. Try a brief,
a setting or a script before changing the courier. See [examples for your
fork](docs/COMMUNITY-FEATURES.md) and [where to change the code](docs/ARCHITECTURE.md#where-to-change-things).

- Run the tests that cover your change with the supported runners: `bash scripts/smoke-all.sh --only <file>`
  for shell tests, `bash runtime/bun/test/run.sh <file>` for Bun tests. Never run test files bare:
  the runners supply sandbox HOME, state paths and a private tmux server that bare runs lack.
- For a setting, skill, command, harness or fork update, follow the
  [extension guide](skills/extend/SKILL.md). Edit in a separate checkout
  so unfinished changes stay out of the live install. A second checkout
  still sees the person's real teams. For one-off experiments, save a script
  under `tmp/<name>/` and use [the sandbox](docs/COMMUNITY-FEATURES.md#play-both-parts).
- For Bun runtime changes, run `bun install --frozen-lockfile` once from
  `runtime/bun` in a fresh checkout, then run `bun run typecheck` there.
- Before a manual product check, run `tap help skill extend`. Confirm the returned
  `skills/extend/SKILL.md` belongs to the checkout you mean to exercise. If the
  installed command points elsewhere, use this checkout’s test runners to verify
  your edits before switching the installation.

## Contributing (PR flow)

[CONTRIBUTING.md](CONTRIBUTING.md) lists the prerequisites, the checks CI runs on every pull
request, and what a pull request needs. Follow that page before opening one.
