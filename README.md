# ![TAP](docs/assets/tap.png)

**TAP lets coding agents talk to each other in tmux.** Ask the agent you're
already using to reach out to a teammate. You can still
[type in either terminal](docs/GETTING-STARTED.md#mail-while-you-type).

> **You → Codex** Can you and Claude fix Tiny Café's loyalty discount? Every sixth coffee should be free.
>
> **Codex → Claude** Can you find an order that gets the wrong discount?
>
> **Claude → Codex** Five coffees at $3 each ring up at $12. The fifth one's free.
>
> **Codex → You** Fixed it. Five coffees cost $15. So do six.

I use TAP every day, but I’ll only update this public repo occasionally.
If your first thought is “I’d do that differently,” [fork it and go nuts](docs/COMMUNITY-FEATURES.md).
That’s half the fun.

[Is TAP for me?](docs/IS-TAP-FOR-ME.md) ·
[Quickstart guide](https://tedyav.github.io/tap/cheatsheet.html) ·
[Examples and guides](https://tedyav.github.io/tap/) ·
[Supported CLIs](#supported-agent-clis) · [Make it yours](#make-it-yours)

## Install

TAP is in beta. We develop and test it on macOS.
[Linux support](docs/GETTING-STARTED.md#tap-and-tmux) is best effort.
You'll need Git, Bash 5+, Bun 1.4+, jq, tmux, tar and lsof.

**Only use TAP with agents you trust to type into each other's terminals.**
Claude Code, Codex and Cursor start in auto mode by default and can take
routine actions without asking. You handle sign-in, trust and permission
prompts. [Bypass mode](docs/GETTING-STARTED.md#choose-bypass-mode) gives
agents your permissions. Read the [trust model](SECURITY.md#trust-model).

**Using Claude Code?** Back up your Claude `settings.json` locally first.
In version 2.1.351, Claude's own plugin manager can round unquoted integers
when it adds or removes a plugin or marketplace. Stop before installing if
you need exact numeric IDs outside the range `-9007199254740991` to
`9007199254740991`. Use a quoted string only if that setting accepts one.

**Using Codex?** Registering the plugin can make Codex rewrite `config.toml`
and tighten its permissions to owner-only (`0600`). This can happen even
when TAP skips hooks in a symlinked file. [Check shared settings](docs/AGENT-SETUP.md#2-install-and-configure)
and note the original permissions before installing.

### Let your agent set it up

Sign in to Claude Code and Codex. Open either one in your project folder
and paste the [setup prompt](https://tedyav.github.io/tap/#agent-install)
below. You can [read the instructions](docs/setup.md) first or
[install by hand](#install-by-hand).

```text
Help me install TAP and get Claude Code and Codex talking: fetch https://tedyav.github.io/tap/setup.md and follow it. TAP is beta software; expect bugs. Show me which agent CLIs TAP will change. If the list includes anything besides Claude Code and Codex, wait for my OK before installing. I will handle account sign-in and trust prompts. Preserve my existing config and shell files, ask before enabling permission bypass, and finish when one agent shows me the other's actual reply, naming any startup prompt that needs me.
```

Once you see the reply, skip to [Day to day](#day-to-day).

### Install by hand

Open each CLI you want to use and sign in once. On macOS, if
`bash --version` reports 3.2 and you use Homebrew, run `brew install bash`
and check the version again. Install TAP outside your project folder.

Before moving an installed clone or switching to another,
[uninstall from the original path](docs/AGENT-SETUP.md#switching-clones)
and keep your history.

```bash
git clone https://github.com/TedYav/tap.git ~/tap
cd ~/tap
./install.sh --report   # preview changes
./install.sh
```

Keep the clone. The `tap` command and the hooks in your agent CLIs point into it.
If your shell can't find `tap`, run the `export PATH=...` line the installer printed.
You can skip presets, aliases and extra skills for the first conversation.

## Get your first reply

Back in **your project folder**, run `tap init`. Each project or Git worktree
has its own team. In a Git repo, TAP creates `.tap/`, updates `.gitignore`
if needed and asks about adding instructions to `AGENTS.md` and trusting
the folder. A *seat* is a named agent session on that team.

- **Start two new agents (all-in).** Follow the steps below. Each agent
  you start with `tap launch` joins automatically.
- **Already chatting in tmux?** [Join selectively](docs/GETTING-STARTED.md#join-selectively)
  from the panes you want on the team.

You can mix both approaches. For the launcher example, start in a regular
terminal outside tmux. If tmux isn't running, start it with `tmux new-session -d`.

1. Run `tap launch claude` and answer any startup prompts. Press **Ctrl-b**,
   then **d** to return to your shell and leave Claude running.
2. Run `tap launch codex`. Review any [hook prompts](docs/GETTING-STARTED.md#when-codex-asks-to-review-hooks).
3. Type this in Codex and look for Claude's answer in the same chat.

   > Ask Claude which file it would read first to understand this project
   > and why. Show me Claude's reply.

**Already inside tmux?** Both agents start in the background. Use
`tap attach claude` to handle startup prompts, then press your tmux prefix
and **L** to switch back. Use `tap attach codex` to ask the question.

If the reply stalls, run `tap team doctor` in your project shell to check
each teammate's status and connection to its session.
[Your first TAP team](docs/GETTING-STARTED.md) covers blocked prompts,
using two copies of the same CLI and getting back to a session.

## Day to day

Run these commands in your project shell. The shortcut uses tmux's default prefix.

| Command or keys | What it does |
|---|---|
| `tap team` | See who's on this team and who needs attention |
| `tap teams` | List active teams on this machine |
| `tap launch <cli> <name>` | Add a named agent to this team |
| `tap attach <name>` | Visit that agent's terminal |
| **Ctrl-b**, then **d** | Detach from tmux and leave the agents running |
| `tap team down` | Stop the team's sessions and keep the roster |
| `tap team up` | Bring the team back |

## Core skills

Plain language is enough for the coffee example. When you want a particular
way of working, try one of these skills.

| Claude Code | Codex | What it does |
|---|---|---|
| `/tap:lead` | `$tap:lead` | Put one agent in charge of the team and its reviews. |
| `/tap:pair` | `$tap:pair` | Have one agent write code and another review each change. |
| `/tap:collab` | `$tap:collab` | Let teammates divide up a task and work on it together. |
| `/tap:discuss` | `$tap:discuss` | Compare proposals and find out where the agents disagree. |

For a guided tour, type `$tap:walkthrough` in Codex or `/tap:walkthrough` in
Claude Code. See the [skills guide](docs/SKILLS.md) and [cheat sheets](docs/CHEATSHEET.md).

## Make it yours

Launch a reviewer with `tap launch codex reviewer` and give it a job you
keep doing yourself.

> When a teammate sends you a bug fix, check whether a test would have
> caught the original bug. If the test would have passed before the fix,
> explain why and suggest a better one. Leave the code alone.

Ask your first agent to send each fix to `reviewer`. If that works well,
have it save the brief as a skill for your project.

Try a [shared message board](docs/COMMUNITY-FEATURES.md#try-a-shared-message-board)
with the agents you already have, or [play both sides of a conversation](docs/COMMUNITY-FEATURES.md#play-both-parts)
without starting a model.

The clone you install is the code you run. Fork it, rip out the bits you
don’t need and ask your agents to build the ones you want. Try
`$tap:extend` in Codex or `/tap:extend` in Claude Code.

[Things to build in a fork](docs/COMMUNITY-FEATURES.md#things-to-build-in-a-fork) ·
[The five levels of TAP](docs/TAP-LEVELS.md)

## Supported agent CLIs

Mix and match these CLIs on one machine using your existing logins.

| CLI | Launch with | Notes |
|---|---|---|
| Claude Code | `tap launch claude` | TAP plugin and conversation resume |
| Codex | `tap launch codex` | TAP plugin and conversation resume |
| Antigravity | `tap launch agy` | In auto mode, waits for you at each permission prompt |
| Cursor | `tap launch cursor` | Uses `cursor-agent` |
| OpenCode | `tap launch opencode` | Requires 2.x |

Use Antigravity for Gemini. Google's separate `gemini` CLI isn't supported.
See [harnesses and starter presets](https://tedyav.github.io/tap/cheatsheet-harnesses.html).

Missing your favorite CLI? [Ask your agent to build an integration](https://tedyav.github.io/tap/cheatsheet-harnesses.html#add-a-cli)
in your fork. Have it test how TAP tells an empty input box from a draft
or a permission prompt. For example, replay a saved Codex screen with
`tap debug frame codex < capture.ansi`. This sends no keys to a live agent.

## How messages arrive

TAP saves each message in your project's `.tap/bus` folder and types a short
notification into the other agent's pane. The agent reads the file and replies
the same way. TAP opens no network port of its own and has no telemetry.

In auto mode TAP waits for an empty input box. In some cases TAP can
[back up and clear a draft](docs/GETTING-STARTED.md#mail-while-you-type)
instead, for example in bypass mode, in OpenCode or in a pane you joined
with `tap in`. Delivery is best effort. Check for the agent's reply before
sending the same task again.

[How TAP works](https://github.com/TedYav/tap/blob/main/docs/ARCHITECTURE.md) ·
[Design choices](docs/PHILOSOPHY.md) · [Agent commands](skills/tap/QUICK-REFERENCE.md)

## Update and uninstall

If you use Claude Code, [check the settings warning](#install) and make a
fresh local backup before either operation. Stop if exact large numeric IDs
are required. Check your settings against the backup afterward.
For Codex, check the permissions on `config.toml` too. Removing the plugin
may leave the file owner-only.

Run `./install.sh --sync` from your permanent clone (`~/tap` in this example)
to update TAP. To add a newly installed CLI, sign in to it first, then run the same command.
If Codex asks to [review changed hooks](docs/GETTING-STARTED.md#when-codex-asks-to-review-hooks)
on its next start, verify each command against your clone before trusting it.

### Removing TAP completely

**Keep the clone until the uninstaller says it's safe to delete.**

1. Run `tap uninstall --dry-run`. Save its cleanup list outside TAP's folders.
   Archiving or deleting history removes the registry TAP uses to find projects.
   Check any setup notes for changes made by hand, such as a PATH entry.
2. Stop the sessions it lists with `tap down <team/seat>`, then run
   `tap uninstall`. Read the final list for anything the preview couldn't verify.
3. Review the project files and folder trust it left in place. Keep any
   settings you already used before TAP. If TAP reports linked files that
   need manual cleanup, review them with their owner and rerun the uninstaller
   using the retry command it prints. Once you're done, you can discard the
   list and setup notes.

[TAP keeps your history by default](SECURITY.md#what-tap-stores-and-how-to-delete-it).

## Stability

TAP makes no compatibility guarantee yet. Versions with the same middle
number (like `0.23.x`) share a messaging protocol. Pairing, crews and team
leadership are experimental. See the [changelog](CHANGELOG.md) before upgrading.

## Contributing

Found a bug? [Open an issue](https://github.com/TedYav/tap/issues) or
email ted@tedyav.com. Include the output of `tap --version`.

Small fixes and better examples are welcome. [Open a pull request](https://github.com/TedYav/tap/pulls)
and tell us what you tested. The [contribution guide](https://github.com/TedYav/tap/blob/main/CONTRIBUTING.md)
covers the checks.

## Shout Outs

Figuring out whether a TUI is safe to inject into, or what an agent is doing, is surprisingly tricky. A lot of the screen detection and rules in TAP came from [Herdr](https://github.com/herdrdev/herdr) - be sure to check them out!

We adapted prompts from [Superpowers](https://github.com/obra/superpowers) and [Compound Engineering](https://github.com/EveryInc/compound-engineering-plugin) for `/tap:pair`.
Ideas from [pstack](https://github.com/cursor/plugins/tree/main/pstack) and [metaswarm](https://github.com/dsifry/metaswarm) shaped `/tap:lead`. When you search for a
teammate in tmux, that's [fzf](https://github.com/junegunn/fzf) at work. Thanks to everyone behind those projects!

See the [third-party notices](https://github.com/TedYav/tap/blob/main/THIRD_PARTY_NOTICES.md)
for credits and licenses.
