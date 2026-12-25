---
name: extend
description: "Customize how TAP works. Check settings first, then edit your local copy if needed."
argument-hint: '[what the person wants TAP to do]'
allowed-tools: 'Bash, Read, Grep, Edit, Write'
---

# Customize TAP for a person

Find the smallest change that will survive the person's next TAP update.
Ask for one example of what they do by hand and what a good result looks
like. If they already told you, start there.

## 1. Try it once

**Different job for an agent?** Check `tap team` before launching anyone.
Ask an existing teammate in plain language. Give it an input, a boundary
and an answer you can check. For example, “Try to break the discount on
this commit. Reply with a failing order. Leave the files alone.”

If that works, save the brief in the project and tell the next agent when
to use it. For a personal skill, put `SKILL.md` in a uniquely named folder
under `~/.agents/skills/` and verify the path with `tap help skill <name>`.
Shipped names win. A project file needs an explicit pointer. See
[roles to try](../../docs/COMMUNITY-FEATURES.md#give-a-teammate-a-job).

**Different launch?** `tap launch` takes `--env KEY=VALUE`,
`--unset-env KEY`, and literal harness arguments after `--`. `tap help launch`
and `tap help crew` list what each accepts. Use them to try something before
making it a default.

## 2. The person's config

Durable defaults belong in the person's config,
`${XDG_CONFIG_HOME:-$HOME/.config}/tap/config.toml`. It lives outside the TAP
source, so updates never touch it. Hand config edits to the config wizard
(`tap help skill setup`), which backs the file up, edits it, validates
it and shows the diff. Its "Custom presets" section has the full preset schema.

- `[harness.<name>]` applies to every seat of that harness: `env`, `params`
  and `permissions`. It is reread at each launch and resume.
- `[presets.<name>]` is one saved launch recipe: `harness`, `params`, `env`,
  `description`. Only new launches read it; a seat keeps its stored recipe.
- `params` become CLI flags: `true` emits `--flag`, a string emits
  `--flag value`, and an array repeats the flag. There is no free-form
  argument list.

For example, "my Codex seats always run in fast mode". A preset's own
`params.config` assignment beats harness policy for the same key, and most
shipped Codex presets pin `service_tier=default`. So change that entry to
`service_tier=fast` in each Codex preset the person launches (the shipped
`astra-fast` and `luna-fast` presets already have it), and cover bare
`tap launch codex` and presets that do not pin the key with harness policy:

```toml
[harness.codex]
params.config = ["service_tier=fast"]
```

Check the result with `tap presets` and a test launch. Neither tier changes a
process that is already running.

**Mail interrupts typing?** TAP can clear a draft after a grace period
in bypass mode, in OpenCode or Hermes, or in a pane joined with `tap in`.
Check `tap config path` and `tap config get injection.behavior`.
For a new config, start with
`tap help skill setup`. In an existing config, with permission, use
`tap config set injection.behavior wait` to wait for an empty input box.
This affects other teams using that config. Record the old value and
whether it was a default so you can restore it. See [drafts and
previews](../../docs/GETTING-STARTED.md#mail-while-you-type).

**Need a report or alert?** Try a script over `tap team --json` or
[configure a notifier](../../docs/AGENT-SETUP.md#human-notification-setup).
Check the exit code before interpreting an empty result. Use TAP commands
to send, read and reply. Writing a file into the bus skips delivery.

## 3. Change the source

**Find the source.** `tap help skill extend` prints
`<source>/skills/extend/SKILL.md`; the source root is two directories up. A
release-archive install has `tap-release.json` and no `.git`. Its router is
compiled, so editing its source changes nothing. Move the person to a clone
install first ([AGENT-SETUP](../../docs/AGENT-SETUP.md)).

**Keep experiments away from live teams.** Agents run code from the
installed clone. A half-written edit there can break their next command.
Use a separate checkout for development. It still sees the real team's
mailboxes. For a one-off check, save a script in `tmp/<name>/`, invoke
`"$TAP_PROBE_CHECKOUT/bin/tap"` in it and run it through
`bash scripts/probe.sh tmp/<name>/try.sh`. See the
[mailbox exercise](../../docs/COMMUNITY-FEATURES.md#play-both-parts).

Read the clone’s `AGENTS.md` and the relevant row in
[the code map](https://github.com/TedYav/tap/blob/main/docs/ARCHITECTURE.md#where-to-change-things).
Search `CONCEPTS.md` for unfamiliar terms, `skills/tap/protocol/` for
behavior the change must preserve and `docs/solutions/` for earlier fixes.

**Test the change.** Use `bash runtime/bun/test/run.sh <test-file>...`
or `bash scripts/smoke-all.sh --only <shell-test>`. A bare test can touch
live state. Include the nearest caller and a case that must still fail.
Run the command through this checkout's `bin/tap` in the sandbox as well.
For Bun changes, run `bun install --frozen-lockfile` once in `runtime/bun`
and `bun run typecheck` there. Public CI runs a subset of the tests.

**Add a setting.** Start at the code that reads the setting. For a fixed
default, keep the reader and `DEFAULTS` in `runtime/bun/src/verbs/config.ts`
in agreement. Run `runtime/bun/test/config.test.ts` through the Bun runner,
along with the test for the behavior the setting changes.

**Add a command.** Trace a similar verb such as `outstanding` through
`runtime/bun/`. Check `nativeLoaders` in `main.ts`, `PAGES` in
`src/help.ts`, and `FLAGS` in `src/completion.ts`. Test the new command,
its help and its completions. For an intentional catalog change, run
`TAP_UPDATE_FIXTURES=1 bash runtime/bun/test/run.sh runtime/bun/test/help.test.ts`
from the repo root. It updates the fixture and fails on purpose. Review
the diff, check the page counts in `help.test.ts`, then rerun without
the variable and include `runtime/bun/test/completion.test.ts`.

**Ship a skill in your fork.** Edit the canonical file in `skills/`.
For a new name, check `runtime/bun/src/skill-policy.ts`. From `runtime/bun`
run `bun run skills:generate`, inspect the diff and run `bun run skills:check`.
The files under `plugins/tap/skills/` point back to the originals.

**Add a harness.** TAP supports a closed list of harnesses and refuses any
other program at launch and at delivery, so a new one is a source change. TAP
must start it, recognize a ready composer, and submit typed text.
First [capture and replay](https://github.com/TedYav/tap/blob/main/docs/ARCHITECTURE.md#replay-a-terminal-screen)
an empty prompt, a draft and a dialog in a supported CLI. For a new CLI,
save equivalent synthetic fixtures before writing its reader.
Add the name to both root lists, `HARNESSES` in
`runtime/bun/src/launcher/catalog.ts` and `AGENT_FAMILIES` in
`runtime/bun/src/harness-families.ts`. Then follow a recent harness:
`grep -rn '"agy"' runtime/bun/src hooks install.sh` lists most of the places
that name a harness; a few lists spell the same harness `antigravity` or
`gemini`, so search for those too. These include the launch arguments in `launcher/adapters.ts`,
prompt detection in `agent-state.ts`, executable detection in
`verbs/machine.ts`, and session-start wiring in `hooks/`. Typecheck catches
the typed tables; the rest are plain lists. Resume, fork and permission
support are optional and can come later. Run
`runtime/bun/test/session-context-harness-enum.test.ts` through the Bun runner.
It checks for a startup hook or a documented limitation for each family, and
that the observer recognizes the same families. Also exercise launch, prompt
detection and submission for the new harness. Use `tap debug frame` to compare
the activity rule with the input reader on a saved screen. For example, run
`tap debug frame codex < capture.ansi` for a Codex capture.

**Keep a local change.** For unpublished edits, keep the permanent clone
on a clean `main`. From that clone, create a separate worktree at an unused
path. For example, if `origin` is where you get updates, run

```bash
git fetch origin
git worktree add -b local-tweaks ../tap-dev main
git -C ../tap-dev merge origin/main
```

On the next update, reuse the worktree and omit the `git worktree add`
line. Resolve conflicts, commit the edits and run the affected tests in
`../tap-dev`. With the person's go-ahead, run the following in the
permanent clone. If the fast-forward fails, reconcile in the worktree.

```bash
git merge --ff-only local-tweaks && ./install.sh
```

`./install.sh --sync` refuses unpublished source commits.

**Run their own fork.** If the person wants to publish their changes,
confirm the destination and get permission first. In the permanent clone,
check `git remote -v`. Get the fork’s URL and verify it before changing
any remotes. Keep the original repository as `upstream` and the fork as
`origin`. Reuse existing remotes when they already point to the right place.

Check `git remote -v` again. Only when both URLs for `origin` point to
the intended fork, use `git push -u origin main` to publish the approved
commits and set the tracking branch.

Once other machines follow the fork’s `main`, preserve its published
history so each installation can fast-forward. To take in upstream changes,
fetch the fork and start an update branch from `origin/main` in a separate
worktree. Run `git fetch upstream` and `git merge upstream/main` there,
resolve any conflicts and test the result.
Merge that branch into the fork through a pull request using a merge commit.
Each machine can then run `./install.sh --sync` from its permanent clone.

## 4. Share it back

When the change would help other people, offer to open an issue or a pull
request at <https://github.com/TedYav/tap>. Publish nothing without the
person's yes.

Finish by telling the person what changed, where it lives (config keys or
commits in the clone), how to undo it (the wizard's backup or `git revert`),
and how to update.
