# ![TAP](docs/assets/tap.png)

**TAP lets coding agents talk to each other in tmux. You can still type in either terminal.**

Say you're working in Codex and want a second opinion from Claude Code. With
both on the same TAP team, you can ask Codex directly.

> Ask Claude to review my last commit. Check each finding against the code
> and tell me where you disagree. Leave the files alone.

TAP saves the request in a file and types a short notification into Claude's
tmux pane. Claude reads the request and replies the same way. Both agents run
on your machine under your existing CLI logins.

Mix and match [six supported CLIs](#supported-agent-clis). Codex and Claude Code
have the fullest integration, so we use them for the walkthrough. You can also
add Antigravity (`agy`), Cursor (`cursor-agent`), OpenCode 2.x and Hermes.
Hermes has had the least testing.

TAP is in beta and built for tinkering. [Give a teammate a job](#make-it-yours),
add a command, or fork the whole thing. [Pull requests are welcome](#contributing).

**[Copy the setup prompt](https://tedyav.github.io/tap/#agent-install)** and paste it into
Codex or Claude Code in your project folder. Your agent shows which CLIs the installer
will change and asks before including any CLI beyond Claude Code and Codex. It then installs TAP,
previews your settings for approval and helps you get the first reply.

[Install by hand](#install) · [Get your first reply](#get-your-first-reply) ·
[Commands and shortcuts](#day-to-day) · [Skills](#give-agents-a-job) ·
[Supported CLIs](#supported-agent-clis) · [Customize TAP](#make-it-yours)

## Before you install

Only use TAP with agents you trust to type into each other's terminals.
Read the [trust model](SECURITY.md) before adding a teammate.

If you use a single vendor, its built-in team feature may be all you need. See
[when another tool fits](docs/TAP-LEVELS.md#when-another-tool-fits).

- **Permissions.** TAP starts Claude Code, Codex and Cursor in their own *auto*
  modes by default. They can run routine actions without asking you. Antigravity
  asks every time. Opting into *bypass* grants agents your permissions.
  OpenCode and Hermes use their own permission settings.
  [What auto means per CLI](docs/GETTING-STARTED.md#choose-bypass-mode).
- **While you type.** In auto mode TAP waits for an empty input box. Even urgent
  mail won't interrupt the agent. In bypass mode TAP can save your draft, clear
  the box and deliver after 30 seconds (10 for urgent mail). OpenCode, Hermes
  and panes you join manually
  with `tap in` use that same [draft-saving behavior](docs/GETTING-STARTED.md#mail-while-you-type).
- **Prompts stay yours.** Message delivery waits while a sign-in, folder-trust or permission prompt
  is on screen; it does not answer one.
- **Beta: expect bugs.** Linux support is best effort
  ([platform notes](#platforms-and-versions)). Report bugs and requests at
  [GitHub Issues](https://github.com/TedYav/tap/issues), or email ted@tedyav.com if you cannot use
  Issues. Include `tap --version`.

## Install

If the setup prompt already got you a reply, skip to [Day to day](#day-to-day).
You can also read the [setup guide](https://tedyav.github.io/tap/setup.md)
and [installation runbook](docs/AGENT-SETUP.md) your agent follows.

To install by hand you need Git, Bash 5+, Bun 1.4+, jq, tmux, tar and lsof.
On macOS, check `bash --version`. If it reports 3.2 and you use Homebrew,
run `brew install bash` and check that your shell now finds Bash 5 or newer.
Open each [agent CLI](#supported-agent-clis) you want to use and sign in once
so the installer can find its configuration folder. The example below uses
Claude Code and Codex.

On first install, TAP downloads its own pinned copy of `fzf` from GitHub
Releases and verifies its checksum. Your existing `fzf` stays in place.

```bash
git clone https://github.com/TedYav/tap.git ~/tap
cd ~/tap
./install.sh --report   # preview which agent CLIs the installer would wire
./install.sh
```

Keep the clone: the `tap` command is a link into it, and the hooks the installer adds to your
agent CLIs point into it too. On a first run in a terminal the installer asks setup questions, including two
optional tmux integrations (a keybinding and tmux defaults); answer `n` to skip either. If your
shell then cannot find `tap`, run the `export PATH=...` line the installer printed.

## Get your first reply

Each project folder or Git worktree has its own team. A *seat* is a named
agent session on that team.

1. **Initialize your project:**

   ```bash
   cd /path/to/your/project
   tap init
   ```

   In a Git repository this creates `.tap/`, adds `.tap/` to `.gitignore` if
   it is not already ignored, and enrolls the project in TAP's index under
   `~/.tap/`. In a terminal it asks before adding a short, delimited TAP section
   to `AGENTS.md`; `--no-instructions` skips that file. It then offers to mark
   the folder trusted in your installed agent CLIs: answer `n`, or pass
   `--no-trust-folders`, to skip that. `tap init --dry-run` previews the paths
   without writing, and every run lists what it changed. Outside Git it asks
   before initializing.

2. **Launch two seats.** Each seat runs in its own tmux session:

   ```bash
   tap launch claude
   ```

   If Claude opens, handle any sign-in or folder-trust prompt before you detach.
   Press **Ctrl-b**, then **d** to return to your project shell. Run the next
   command there.

   ```bash
   tap launch codex
   ```

   Only have one of them? Launch it twice, giving the second seat a name:
   `tap launch claude`, then `tap launch claude reviewer`.

   **Already inside tmux?** Both agents start in the background. Run
   `tap attach claude` to answer any startup prompts, then press your tmux
   prefix followed by **L** to switch back. Launches from an agent or without
   a terminal also start in the background.

   If you added a CLI after installing TAP, open it directly, sign in, then
   run `./install.sh --sync` from your permanent clone before launching its seat.
   Finish any folder-trust or
   [hook-review prompt](docs/GETTING-STARTED.md#when-codex-asks-to-review-hooks)
   yourself. Launch uses your saved permission choice, or auto mode by
   default; [choose bypass mode](docs/GETTING-STARTED.md#choose-bypass-mode)
   before launching if you prefer it.

3. **Ask one to talk to the other.** If you're at a shell prompt, run
   `tap attach codex` first (or `tap attach claude` if you only launched Claude).
   Type this in the agent's chat.

   > Run tap team to see the roster, then ask the other agent: should our
   > first tiny project start with a README or a test? One sentence of
   > reasoning. Show me its actual reply.

   If your agent asks to run a TAP command, answer in its pane. If the reply
   stalls, the other seat may be waiting on a prompt in the background.
   Detach with **Ctrl-b**, then **d** to return to your project shell. Run
   `tap team`, then use
   `tap attach <seat>` to inspect any seat marked `blocked`. Answer the prompt
   there. Return to the asking seat to see the other agent's actual reply.

[Your first TAP team](docs/GETTING-STARTED.md) is the full walkthrough, with prompts, recovery and
returning to seats. Once the reply arrives, type `$tap:walkthrough` in Codex or
`/tap:walkthrough` in Claude Code for a guided tour.
[The five levels of TAP](docs/TAP-LEVELS.md) shows what you can do with two
agents and when a larger team helps.

## Day to day

Run the commands in your project shell. The shortcuts use tmux's default **Ctrl-b** prefix.

| What you want | Command or keys |
|---|---|
| See this team's seats and who needs attention | `tap team` |
| List active teams on this machine | `tap teams` or `tap teams --seats` to include their agents |
| Include dormant teams | `tap teams --all` |
| Add a named reviewer to this team | `tap launch codex reviewer` |
| Launch a different agent | `tap launch <harness-or-preset> [name]` (see [CLI names](#supported-agent-clis) or run `tap presets`) |
| Visit a seat | `tap attach <seat>` |
| Leave an agent running | **Ctrl-b**, then **d** (your tmux prefix, if you remapped it) |
| Scroll in a terminal | **Ctrl-b**, then **[**; **q** to leave scroll mode |
| Insert a teammate's name into a prompt | **Ctrl-b**, then **Ctrl-g** after `tap keybinding install` |
| Stop the team's sessions, keeping the roster | `tap team down` |
| Bring the team back | `tap team up`, or `tap team up --last` after a reboot |

**Try the picker.** With the optional binding installed, type “Ask ” in an agent's
pane, then press your tmux prefix followed by **Ctrl-g**. Search for the reviewer and press
**Enter** to insert the full `team/seat` name. Finish the prompt and send it yourself.

`tap team` shows each seat's state (working, idle, blocked or error), its
context use and, for Claude, an estimate of when its prompt cache expires.
A **blocked** seat is waiting on a prompt: visit it with `tap attach <seat>` and
answer the prompt yourself. Then return to the pane where you asked and have it
check the original question before sending it again. An **error** seat's last turn
failed (an API error or a usage limit) but its input box still works.
`tap team doctor` explains each blocked or error seat and names the command that helps it.

## Give agents a job

In the agent's chat, plain language is enough. Try “Make this change, have the
other agent check it, and show me what you agreed to fix.” The agents run the TAP
commands. For a specific way of working, use a skill. In Codex, replace the
leading `/` with `$`. For example, type `$tap:pair` in Codex or `/tap:pair` in Claude Code.
On other CLIs, ask the agent to load the skill by name.

Pairing, discussions, crews and team leadership are [experimental](#stability).
You can start with plain requests and replies, then try a role when you need it.

| What you want | Claude Code skill (use `$` in Codex) |
|---|---|
| Get help with setup or a missing reply | `/tap:help` |
| Take a guided tour and try something live | `/tap:walkthrough` |
| Have one agent write and another review each change | `/tap:pair` |
| Ask teammates to work out who does what | `/tap:collab` |
| Compare proposals and record unresolved questions | `/tap:discuss` |
| Bring in a temporary reviewer for follow-up questions | `/tap:crew` |
| Have one agent lead the team and arrange independent review | `/tap:lead` |
| Hand off to a fresh conversation on a supported CLI | `/tap:self rebrief` |
| Change how TAP works for your team | `/tap:extend` |

See the [skills guide](docs/SKILLS.md) for examples and harness differences,
the [cheat sheets](docs/CHEATSHEET.md) for commands, and the
[collaboration guide](https://tedyav.github.io/tap/cheatsheet-collaboration.html)
for ways to divide work.

## Supported agent CLIs

TAP calls an agent CLI a *harness*. TAP supports these six CLIs.

| Harness | `tap launch` name | Notes |
|---|---|---|
| Claude Code | `claude` | Most complete: TAP plugin, `--resume` picker, conversation fork |
| Codex | `codex` | TAP plugin, `--resume` picker, conversation fork |
| OpenCode | `opencode` | Requires OpenCode 2.x; TAP turns its [session tabs](docs/attach-launch-reference.md#opencode-session-tabs) off by default |
| Cursor | `cursor` | Runs the `cursor-agent` CLI; `--model` only, no `--effort` |
| Antigravity | `agy` | Auto mode stops on every permission request until you answer |
| Hermes | `hermes` | The least tested of the six |

Google's `gemini` CLI is separate from Antigravity and isn't supported.
Run `tap help launch` for options or `tap presets` for saved launch recipes.

### Add a CLI

Missing your favorite CLI? Ask your agent to build an integration in your fork.
A preset alone won't do it. TAP only launches and delivers messages to programs
it knows how to handle. Try this in Codex with `$tap:extend` or in Claude Code
with `/tap:extend`, replacing `my-cli` with the command you use.

> Add support for `my-cli` to TAP. Show me how you'll start it in tmux, tell
> an empty prompt from a draft or permission dialog, and verify that a message
> went through. Test it in a throwaway project before using it on my team.

The [extension skill](https://github.com/TedYav/tap/blob/main/skills/extend/SKILL.md)
lists the files to change. If you get it working, [send a PR](#contributing).

## Update and uninstall

Update from your clone:

```bash
cd ~/tap && ./install.sh --sync
```

### Removing TAP completely

Keep the clone until `tap uninstall` finishes because it contains the uninstaller and the files that TAP's hooks call.

1. Run `tap uninstall --dry-run`. Read the removal list, the **Would keep** section and the last line about the clone or release. Use the same `--history keep|archive|delete` choice in the preview and the removal.
2. If you plan to delete TAP's files, stop the named sessions first with `tap down <team/seat>`. Run `tap uninstall` and choose whether to keep, archive, or delete history. The default keeps it. Use `tap uninstall --yes --history <choice>` if you already chose and want to run without prompts.
3. Follow the **Kept items** instructions for each path you want cleaned up. In project files, remove the marked TAP block and the named `.tap/` ignore line while preserving other content. For native folder trust, revoke only the named project's setting or marker. Review a retained archive before deleting it. Delete empty legacy files or directories only after checking that you no longer need them. The Bun transpiler cache, dependencies, and optional plugins are shared with other tools. Remove an optional plugin through its harness and a dependency through the package manager that installed it.
4. Delete the clone or release files once the last line confirms it is safe. If the receipt reports a slow or unreadable inventory, edited integration, unrecorded artifact, or a live session, follow that item's action and verify the result before deleting the source.

[What TAP stores and how to delete it](SECURITY.md#what-tap-stores-and-how-to-delete-it).

## Make it yours

Start with a job you keep doing yourself. For example, launch a second agent
with `tap launch codex reviewer` and give it a standing brief.

> When a teammate sends you a bug fix, check whether a test would have caught
> the original bug. If the test would have passed before the fix, explain why
> and suggest a better one. Leave the code alone.

Now you can ask your first agent to send each fix to `reviewer`. If you like
the arrangement, ask your agent to save the brief as a skill for your project.

Want to change TAP itself? Try `$tap:extend` in Codex or `/tap:extend` in Claude
Code. Your agent checks whether a setting will do the job first. If you need
new behavior, the Git clone you installed is the code you run. Fork it, add
a command or take out a feature you don't want. Ask your agent to show you
the diff and how to keep your changes across updates.

For a look under the hood, start with the [architecture](https://github.com/TedYav/tap/blob/main/docs/ARCHITECTURE.md)
and [design choices](docs/PHILOSOPHY.md). Want to share a change? See [Contributing](#contributing).

## How messages arrive

TAP writes each message to a file in your project under `.tap/bus` and types one
short line, such as `[[TAP v0.23 ask <id>]]`, into the recipient's pane. That agent runs
`tap read <id>` to get the message and `tap reply` to answer. TAP opens no network port
of its own and has no telemetry. The security page lists
[what TAP stores and how to delete it](SECURITY.md#what-tap-stores-and-how-to-delete-it).

The receiving agent reads the message and decides what to do; TAP's delivery receipt does not
prove the agent processed it. Delivery is best effort and at-least-once in intent: a message can
fail visibly and can arrive twice. It is never a guarantee.

[Push, not poll](docs/PHILOSOPHY.md#push-not-poll): after sending, an agent keeps
doing useful work that does not depend on the reply. When it needs the answer,
it yields and lets the reply wake its pane. This avoids repeated model turns
spent checking for mail; it does not make coordination token-free. The
[command reference](skills/tap/QUICK-REFERENCE.md) lists the messaging commands agents use, and the
[protocol guide](skills/tap/protocol/README.md) documents delivery, drafts,
identity checks and reply obligations.

## Platforms and versions

TAP is developed and tested on macOS, where the full test suite runs. The public
repository's CI runs a smaller set on Ubuntu: fast smoke tests, a typecheck and
an install smoke. Linux support is best effort. An Ubuntu 24.04 container smoke
reached Claude Code and Codex sign-in, but an authenticated exchange on Linux has
not been tested. The optional tmux keybinding and defaults installers require
tmux 3.2 or newer.

Versions read `0.<protocol>.<release>`: installs that share the middle number speak the same
wire protocol and can work on one team, and the last number counts releases within it.
[CHANGELOG.md](CHANGELOG.md) has release notes. Release archives that bundle Bun are a future
option; the [release artifact guide](docs/RELEASE-ARTIFACTS.md) has the procedure.

## Stability

TAP is beta and makes no compatibility guarantee yet. The protocol version is the middle number
of the release, the one printed in every wake line (`[[TAP v0.23 ...]]`).

- **Intended to hold within 0.23.x:** the wake-line format, and the everyday commands that
  `tap help` lists under "Start here" and "Communicate" (`launch`, `attach`, `team`, `send`,
  `assign`, `read`, `reply`, `ask`, `escalate`).
- **Experimental; may change or be removed in any release:** `tap watch`, `tap goalie`,
  `tap calibrate`, the recovery commands (`unwedge`, `operate`, `detective`), crews, and the
  team-leading skills (`tap:lead`, `tap:conduct`, `tap:drive`, `tap:pair`, `tap:discuss`).
- **Internal; no promise:** the names and formats of files under `.tap/` and `~/.tap/`, the
  wording of human-readable output, and the pages under `skills/tap/protocol/`.
- **Upgrades:** TAP never converts an old team registry. When a release changes that format,
  `tap` refuses the old file with the error `old_store` and names the next step.
- **Renames:** a renamed command keeps a stub that refuses and names its replacement; `tap help`
  lists the current ones.

## Contributing

If you build something other teams might like, [open a pull request](https://github.com/TedYav/tap/pulls).
Small fixes and better examples are welcome too. AI-assisted PRs follow the same
testing rules. Tell us what you changed,
why and how you tested it. The [contribution guide](https://github.com/TedYav/tap/blob/main/CONTRIBUTING.md)
covers the test commands. Read `AGENTS.md` in your checkout if you're working with an agent.

Features we have scoped but are holding until users ask for them, such as tunable security
levels, are listed in [community features](docs/COMMUNITY-FEATURES.md). Open an issue or add a 👍
to vote.
