# Your first TAP team

> [!TIP]
> **The easiest way to get started is to ask the agent you already use.**
> Paste this into your usual chat.
>
> ```text
> Hey, would TAP be useful in my workflow?
> Read https://github.com/TedYav/tap/blob/main/docs/IS-TAP-FOR-ME.md
> and look through the repo. Tell me what TAP can do and where you'd
> use it in my work. If it's just more stuff to manage, say so.
> Don't install anything yet.
> ```
>
> See [Is TAP for me?](IS-TAP-FOR-ME.md), or if you’re in the mood
> for some “acoustic coding,” RTFM below :)

Ask Codex to check something with Claude Code and get Claude’s reply
without leaving Codex. Two copies of the same CLI work too.

[Install](#1-install-once) · [Set up a project](#2-initialize-your-project) ·
[Launch](#3-launch-both-harnesses) or [join](#join-selectively) ·
[Ask](#4-ask-for-the-first-exchange) · [Troubleshoot](#if-something-stops-you)

## 1. Install once

Sign in to the CLIs you want to use. Read the [requirements and settings
warnings](../README.md#install) before installing.

**By hand.** Follow [Install by hand](../README.md#install-by-hand).
Keep the TAP clone outside your project. The installed command and hooks
point into that clone.

**With an agent.** Open your project in your usual CLI and paste the
[setup prompt](https://tedyav.github.io/tap/#agent-install). The agent
follows the [install runbook](AGENT-SETUP.md) through the first reply.
If you've already seen it, [skip ahead](#after-the-first-answer).

**Trust prompts are yours.** Check the folder and hook paths before
accepting. If Codex shows [Hooks need review](#when-codex-asks-to-review-hooks),
check each TAP command against the clone you just installed.

## 2. Initialize your project

Choose a small project you trust. **Check its full path first.** A team
root containing whitespace or `]` allows agents to join but prevents
sending. Spaces in subfolders and filenames passed to `tap send -f`
are fine.

Inside Git, TAP uses the repo or worktree root. Launch Codex there too.
In auto mode, starting in a subfolder can leave Codex unable to write
a reply at the root.

In a regular terminal at the project root, run `tap init --dry-run`
if you want a preview. When you're ready, run

```bash
tap init
```

| If TAP asks about… | What you’re agreeing to |
| --- | --- |
| A folder outside Git | Make that folder the team root. |
| `AGENTS.md` | Add TAP instructions alongside the existing ones. |
| Folder trust | Grant the listed CLIs their usual trust for this project, including its settings and hooks. Decline if you're unsure. |

The receipt lists the paths TAP touched and explains how to undo project edits.

<details>
<summary>What init writes, unattended use and undo</summary>

TAP creates `.tap/` with a team registry, adds `.tap/` to the Git root's
`.gitignore` if needed and enrolls the team in the machine index
(default `~/.tap/global-registry.json`). The receipt also lists persistent
locks and any trust settings changed.

**Instructions.** The terminal asks before creating `AGENTS.md` or adding
a missing TAP block. An existing complete block stays intact. With
redirected input or `--json`, TAP writes the block automatically.
`--no-instructions` skips it.

**Trust.** At `Trust current directory in installed harnesses Y/n`,
check the listed CLIs, config paths and settings. Enter accepts.
No leaves trust unchanged, so a CLI may ask later. Automatic onboarding
and setup don't grant folder trust.

| CLI | Trust setting |
| --- | --- |
| Codex | `trust_level` |
| Claude Code | `hasTrustDialogAccepted` |
| Antigravity | `trustedWorkspaces` |
| Cursor | `.workspace-trusted` |

`tap init --yes` accepts all applicable offers, including folder trust without
a terminal. Use `--no-trust-folders` to skip that offer. Separate approval
dialogs still apply.

**Preview.** The dry run takes no locks and writes nothing. It assumes
yes to interactive offers and enrollment outside Git. Without a terminal,
add `--yes` to include folder trust. Concurrent edits or a later lock or
write failure can change the outcome.

**Undo.** Remove only the additions listed on your receipt. These may
include the block between `<!-- TAP:BEGIN -->` and `<!-- TAP:END -->`
and the `.tap/` ignore line. `tap uninstall` leaves those project edits
in place.

</details>

### Join selectively

Already working in tmux? Ask each agent you want to include to run
`tap in` in its own pane. Or use its skill.

| Claude Code | Codex | Flat skill names |
| --- | --- | --- |
| `/tap:in` | `$tap:in` | `/tap-in` |

If two panes share a session, use distinct names such as `tap in writer`
and `tap in reviewer`. A manually joined pane can have [its draft
cleared](#mail-while-you-type). You can set `tap config set injection.behavior wait`
before joining.

Run `tap team` in the project. If both names appear, [ask your
question](#4-ask-for-the-first-exchange). You can launch just the missing
teammate. To leave, have that agent finish its outstanding work and run
`tap out`.

<details>
<summary>If an existing chat won’t join</summary>

Older chats may need a restart to pick up skills and hooks. If Codex's
sandbox blocks tmux or TAP files, [launch Codex with TAP](#3-launch-both-harnesses).
For OpenCode, use a 2.x session started with `opencode --standalone`.

</details>

## 3. Launch both harnesses

A **team** is the group working in this project. Each named agent is a
**seat**. Each seat you start with `tap launch` gets its own tmux session, such as
`tiny-cafe/claude` or `tiny-cafe/codex`.

Start in a terminal outside tmux, at the project root. If there's no
tmux server, run `tmux new-session -d` first. Your saved [permission
choice](#choose-bypass-mode) applies on launch.

1. Run `tap launch claude`. Answer any startup prompts in Claude.
2. Press **Ctrl-b**, then **d** to leave Claude running and return to
   your shell. Use your own tmux prefix if you changed it.
3. Run `tap launch codex`. Finish any [hook review](#when-codex-asks-to-review-hooks)
   before asking your question.

**Only one CLI?** For two Claude seats, use `tap launch claude` and
`tap launch claude reviewer`. Repeating the first command opens a menu
for the existing seat.

**Already inside tmux?** Both launches run in the background. Use
`tap attach claude` to visit Claude, then your prefix and **L** to switch
back. **Ctrl-b**, then **d** detaches the whole client. Launching from
an agent or without a terminal also leaves the seat in the background.

## 4. Ask for the first exchange

Type this into either chat.

> Run `tap team`. Ask the other agent which file it would read first to
> understand this project and why. Show me its actual reply.

**Success** means you see the other agent's answer where you asked.
If all you see is “queued,” give the other agent a chance to answer.

| What you see | What to do |
| --- | --- |
| The other agent needs you | Detach with **Ctrl-b**, then **d**. Run `tap team` and use `tap attach` with the other seat’s name. Answer its prompt and return. |
| A red flash while you type | [Check how TAP handles drafts](#mail-while-you-type). |
| Delivery unconfirmed | Ask the sender to check `tap show <id>` before resending. The message may still arrive. |
| Still no answer | Run `tap team doctor` and [check the symptoms below](#if-something-stops-you). |

## When Codex asks to review hooks

Use `tap team` to find the seat. Attach to it and choose **Review hooks**.
Check both commands against your install. After an update you may see
only the one that changed.

Both paths must point into your permanent clone or, for a local archive,
the bootstrap's `current` directory (usually `~/.local/share/tap/current`).

| Hook | File to check |
| --- | --- |
| SessionStart | `hooks/tap-codex-session-start.sh` |
| PreToolUse (clone) | `hooks/tap-shell-body-guard.ts` |
| PreToolUse (archive) | `hooks/tap-shell-body-guard.sh` |

**Trust each verified TAP hook individually.** Stop on a different path
or unfamiliar command. Trusted hooks can run outside the sandbox.
**Trust all and continue** can include unrelated hooks.

If you skip review, the shell guard stays inactive and Codex misses TAP's
startup instructions. You can register a new seat manually with `tap in`.
Return to hook review to enable both hooks. Labels and skip keys vary
by Codex version.

**If Codex reports `identity unobservable`**, leave the registration
alone. Have Codex retry the same authorized command once with approved
sandbox escalation.

Installation doesn't pre-trust hooks. The courier leaves trust decisions
to you. An installing agent may accept the two verified hooks only if
you approved them for the [automatic test](AGENT-SETUP.md#3-verify-the-command-and-first-reply).

Return to the original chat and check for the answer.

## After the first answer

Try a real task. Ask one agent to make the change and the other to
find one case that would break it. You can keep talking to the first
agent in plain language.

| You want to… | Start here |
| --- | --- |
| See who's here | `tap team` in this project |
| Visit a teammate | `tap attach <seat>` using a name from the roster |
| Leave the agent running | **Ctrl-b**, then **d** |
| Pick a teammate’s name | **Ctrl-b**, then **Ctrl-g** after `tap keybinding install` |
| Scroll back | **Ctrl-b**, then **[** and the arrow keys or Page Up. Press **q** to exit. |
| Get a tour | `$tap:walkthrough` in Codex, `/tap:walkthrough` in Claude Code, `tap-walkthrough` on flat hosts |
| Try another arrangement | [Divide up the work](https://tedyav.github.io/tap/cheatsheet-collaboration.html) or [explore the five levels](TAP-LEVELS.md) |

<details>
<summary>Pick a model or save a preset</summary>

`tap presets` lists launch recipes. `tap team` lists actual teammates.

For a model your account can access, try a named seat with a specific
model and effort.

```sh
tap launch claude model-reviewer --model fable --effort high
```

Check `tap help launch` for valid effort levels. Cursor takes a model
without `--effort`. OpenCode uses effort to select a model variant.
Available combinations depend on the CLI, service mode and environment.

Save a combination with `$tap:setup` in Codex, `/tap:setup` in Claude Code
or the `tap setup --machine` wizard. Detection confirms a CLI is present.
It doesn't verify access to a model.

See [Easy Mode](EASY-MODE.md#after-the-first-answer) for shell shortcuts
and [notification setup](AGENT-SETUP.md#human-notification-setup) to get
a message when a seat needs you.

</details>

## Mail while you type

**Want TAP to wait for you to finish typing?** Run this once.

```bash
tap config set injection.behavior wait
```

The courier types into a tmux pane. If a permission dialog has focus,
Enter could answer it. TAP holds mail at recognized dialogs in every
mode. For seats launched in auto mode it also waits for positive evidence
that the input box is empty.

| How the seat joined | What happens while you type |
| --- | --- |
| TAP launched Claude Code, Codex, Cursor or Antigravity in **auto** (the default) | TAP waits for an empty box. Urgent mail becomes ordinary mail and won’t interrupt the agent. |
| **Bypass**, OpenCode, Hermes or a pane joined with `tap in` | Your draft setting applies. **Cautious** (`wait`) waits even for urgent mail. **Aggressive** (`clobber`) can back up and clear a draft after a grace period. |

The wizard saves the draft setting as `injection.behavior`.
It defaults to **cautious** for new interactive setups and
keeps existing choices. **No saved setting** means aggressive, including
when a fresh `--answers` patch omits it. A forgotten draft can block
cautious delivery indefinitely.

**A red flash means mail is waiting.** Where the draft setting applies,
ordinary mail starts green with 30 seconds of grace. Urgent mail starts
red and caps the remaining grace at 10 seconds. TAP tries to flash red
in the final 10 seconds. You can miss a flash.

**Lost some text?** Run `tap draft list` to find and copy a backup.
OpenCode drafts and Codex drafts spanning multiple screen rows need
manual recovery. Check line breaks. Long input can be cut off or
submitted accidentally. Images and pasted content may be missing even
if their labels survive.

<details>
<summary>Pause mail or keep a Claude feedback card open</summary>

| Type in the input box | Effect |
| --- | --- |
| `WAIT` anywhere in your draft | Where TAP can clear drafts, snooze all mail once for up to two minutes, or until you submit or clear the draft. Repeating it won’t extend the snooze. |
| `STOP` alone | In any mode, hold all pending mail, including urgent mail. Wait for acknowledgment before switching views. With no pending mail this does nothing. |
| `START` alone | Release the hold. It expires after ten minutes anyway. |

When a Claude feedback card hides the input box, TAP normally dismisses
the card with one Escape. The draft stays in `/feedback`. To leave the
card open and wait instead, run `tap config set injection.feedback_card hold`.

</details>

## Configure message previews

```bash
tap config path
tap config get sentinel.preview
tap config set sentinel.preview true
```

On the next delivery the notification includes the first nonempty line
of the message. The default limit is 120 UTF-8 bytes (`preview_chars`),
cut at a word boundary. An explicit `--preview` overrides that text.

Agents should still read the full message. Run
`tap config set sentinel.preview false` to switch previews off.
In the config file this is `preview` under `[sentinel]`.

## Stop and return later

| What you want | What to do |
| --- | --- |
| Leave the agents running | **Ctrl-b**, then **d**. Come back with `tap attach claude`. |
| Stop one team and keep its roster | Finish current work. Run `tap team down` in the project. |
| Bring it back | Run `tap team up`, attach to each seat and check its context. |
| Recover after an unexpected restart | `tap team up --last` previews that team's most recent group of durable seats and asks before resuming. Seats you stopped on purpose stay stopped. |

If you try to launch a name that’s already running, press **r** in the
menu to attach to it.

<details>
<summary>Restart tmux across several teams</summary>

Use a terminal outside the seats. Save drafts and finish active work.
TAP won’t restore unsent input or your terminal layout.

1. Run `tap admin down --dry-run` to see which conversations can return.
2. Run `tap admin down` and confirm the list. Wait for every stop to
   succeed. If one fails, fix it and retry on the same server. Individual
   seat or team stops can remove crew entries.
3. Restart tmux yourself. Run `tap admin up` to review the list and
   resume parent conversations in detached panes. Seats already stopped
   before shutdown stay stopped.
4. Crews stay paused. Run `tap crew resume` from each parent pane.

If a seat fails to resume, inspect it and retry `tap admin up`. A retired
or replaced seat can't resume under its old identity.

Once you've recovered every seat you want, use `tap admin down --dry-run`
to locate the restart list. You can move the remaining list aside for
reference without affecting running seats or rosters.

</details>

## Bring an existing conversation into a named seat

From the same project directory, use the original CLI. For a Claude
conversation you want to call `writer`, run

```bash
tap launch claude writer --resume
```

Pick the conversation in the CLI's own history. If you know its ID,
use `--resume=<id>` instead. Claude Code and Codex support the picker.
For other CLIs, launch fresh, resume inside the app and run `tap in`.

**Verify the name with `tap whoami`.** It should say `writer`. If it
shows a different name, resolve the mismatch before assigning work.
The tmux label can still show the original launch name.

<details>
<summary>If the seat doesn’t bind to the conversation</summary>

The SessionStart hook records the chosen conversation. Codex needs
[trusted hooks](#when-codex-asks-to-review-hooks). If nothing binds,
run `tap in` from the seat. Where supported, `!tap in` runs the command
directly. Later, `tap session resume writer` reopens that conversation.

If you launch without `--resume` and switch conversations inside the
app, TAP can quarantine the seat. Verify the new identity before using
`tap in <seat> --accept-observed-identity`.

</details>

## Choose bypass mode

**Bypass lets an agent run commands and edit files with your permissions
without asking.** It takes effect on the next launch. To change how
TAP handles your drafts, see [Mail while you type](#mail-while-you-type).

| CLI | Default for a TAP launch |
| --- | --- |
| Claude Code | `--permission-mode auto` lets its classifier approve routine actions and ask about the rest. |
| Codex | `--approve-for-me` can approve a tool automatically. The file sandbox stays on. |
| Cursor | `--auto-review` runs safe calls and asks about the rest. |
| Antigravity | You answer each permission request in the attached session. |
| OpenCode and Hermes | They control their own permissions through `permission` and `approvals.mode` respectively. |

For Claude Code, choose bypass with `tap config set harness.claude.permissions bypass`.
To switch back, use `tap config set harness.claude.permissions auto`.
Substitute `codex`, `cursor` or `agy` for the other supported CLIs.
Remove conflicting bypass flags from `params` before an auto launch.

**If a seat needs approval**, `tap team doctor` explains the block and
gives you the attach command. Visit the seat and answer the prompt.
The courier waits even for urgent messages.

<details>
<summary>How Codex connects to tmux in auto mode</summary>

The default Codex sandbox blocks the tmux socket. TAP enables the network
proxy with no allowed domains and permits the tmux socket. Other network
destinations stay blocked for sandboxed commands under this profile.
Codex's own model traffic is separate. Your existing Codex config also
applies.

TAP permits writes to its index (`~/.tap` or `TAP_INDEX_HOME`) and the
receipt directories of team mailboxes enrolled at launch. Missing or
symlinked receipt directories stop the launch.

Other cross-team writes, such as recovering parked mail, still need
approved sandbox escalation. For teams enrolled later, you may need
escalation or a relaunch. See [launcher permissions](../runtime/bun/src/launcher/permissions.ts).

</details>

<details>
<summary>How to spot a blocked seat</summary>

Claude Code, Codex and Antigravity can ask you to trust a project at
first launch. `tap init` records folder trust only if you accept the offer.

When the [prompt detector](../runtime/bun/src/agent-state.ts) recognizes a
dialog, `tap team` shows `blocked`. [The dashboard](../runtime/bun/src/verbs/admin.ts)
lists blocked seats first under attention. [`tap team --stalled`](../runtime/bun/src/roster-stalled.ts)
excludes them and [`tap watch`](../runtime/bun/src/watch-evaluator.ts)
skips them by default. The [courier](../runtime/bun/src/courier.ts) waits for you.

</details>

## TAP and tmux

TAP runs seats inside tmux. Start a server with `tmux new-session -d`
if needed. TAP only starts one for you if you configure a command.

We develop and test on macOS. **Linux support is best effort.**
The optional keybinding and defaults require tmux 3.2 or newer.

| If you want… | Use |
| --- | --- |
| A teammate picker on your prefix and **Ctrl-g** | `tap keybinding install` |
| Mouse, scrollback and clipboard defaults | `tap tmux-defaults install --dry-run`, then `tap tmux-defaults install` |
| A newline when Shift+Enter submits | **Ctrl+J** or Claude Code’s `/terminal-setup` |

<details>
<summary>Linux, SSH and surviving logout</summary>

Public CI on Ubuntu covers smoke tests, typechecking and installation.
An Ubuntu 24.04 container reached Claude Code and Codex sign-in.
We haven't verified an authenticated exchange there, or tested Linux
desktop notifications and `wl-copy`/`xclip` end to end. `notify-send`
needs a desktop session and notification service.

Before relying on unattended seats, detach, log out, reconnect and
run `tmux ls`. Some systemd hosts stop login-session processes on logout.

`loginctl enable-linger "$USER"` keeps your user service manager running
and may need admin approval. With `KillUserProcesses=yes`, tmux inside
the login session can still stop. See [systemd's tmux logout guidance](https://www.freedesktop.org/software/systemd/man/latest/logind.conf.html#KillUserProcesses=)
to run it outside that session. Linger only applies to systemd hosts.
We haven't tested this path in the container.

</details>

<details>
<summary>Start tmux automatically or use a macOS LaunchAgent</summary>

Run `tap config path` and edit the existing `[tmux]` section if present.
This example starts the default server from your home directory at the
caller's priority and keeps it alive when empty.

```toml
[tmux]
launch_command = ["tmux", "start-server", ";", "set-option", "-s", "exit-empty", "off"]
launch_wait_seconds = 15
```

- Use literal arguments. TAP reports the command and stderr on failure,
  so keep secrets out. Shell expressions won't expand.
- The command must return after requesting startup and target the same
  socket as TAP. Give the explicit path for a private socket.
- The timeout (1–300 seconds) applies separately to the command and the
  wait for tmux to answer. Running servers keep their settings.
- Remove `bootstrap = false` to enable the command. The old
  `bootstrap = true` by itself no longer starts tmux.

On macOS, a separate LaunchAgent can avoid inheriting a background
caller's priority cap. If you already have a loaded job running `tmux -D`
with `ProcessType` set to `Interactive` and your chosen `WorkingDirectory`,
replace the command with

```toml
launch_command = ["/bin/launchctl", "kickstart", "gui/501/com.example.tmux-server"]
```

Substitute your numeric user ID and job label. TAP doesn't install jobs.

</details>

<details>
<summary>What the optional tmux settings change and how to remove them</summary>

First-run setup offers the picker and defaults separately. A plain sync
installs neither. Both installers follow a symlinked tmux config and
show the actual target in previews and receipts.

The defaults live in `~/.config/tap/tmux-defaults.conf`. TAP adds one
marked `source-file` line before your settings in `~/.tmux.conf` so
your choices win.

| Setting | Default |
| --- | --- |
| Display | `tmux-256color` with RGB/Tc and focus reporting |
| Mouse | Ten lines per wheel notch in both copy modes. Middle click exits copy mode. |
| History | 10,000 lines. A larger live limit stays in place. |
| Clipboard | `pbcopy` on macOS, `wl-copy` or `xclip` on Linux, OSC 52 fallback over SSH. Selected at install time. |
| Status bar | Team/session, window names and time. Included with a new config. With an existing config, add `--status-bar` to opt in. Use `--no-status-bar` to omit it. |

TAP leaves `escape-time` and `extended-keys` alone. On a running server
it loads the defaults and reapplies your config only if the config parses
cleanly and contains plain options and bindings.

If you use plugins, sourced files or other commands, TAP leaves live
settings alone. Review the effects before running the printed
`tmux source-file` command.

`tap tmux-defaults status --json` compares the installation with the
running server. `tap tmux-defaults remove` deletes the managed file and
marked line. Already loaded options last until tmux restarts.

</details>

<details>
<summary>Keyboard, scrolling and clipboard fixes</summary>

**Shift+Enter submits.** Map it to a newline in your terminal, or use
**Ctrl+J**. Advanced tmux settings `set -g extended-keys always` and
`set -as terminal-features 'xterm*:extkeys'` forward encoded keys to
every pane, which can confuse older programs.

**Two scrollbars move.** In iTerm2, keep mouse reporting on and set
*Scrollback in Alternate Screen* to 0 so tmux handles scrolling.

**Esc feels slow.** Before tmux 3.5, the default delay was 500 ms.
On those versions try `set -sg escape-time 10`. Recent releases already
use 10 ms.

**Copy only reaches the tmux buffer.** After an SSH attach, a stale
`SSH_CONNECTION` can make Claude Code skip the local clipboard. For an
affected local session, run `tmux set-environment -t <session> -r SSH_CONNECTION`
and restart its seats to refresh their environment. The managed defaults
prevent this issue.

In iTerm2, OSC 52 also needs *Applications in terminal may access clipboard*
enabled in the profile.

</details>

## If something stops you

Start with `tap team doctor` in the project. If a message is missing,
[check the original before sending it again](COMMUNITY-FEATURES.md#when-a-message-seems-lost).

| Symptom | Next step |
| --- | --- |
| Wrong `brew` or `bash` | Check [prerequisites](AGENT-SETUP.md#requirements-for-both-routes), then check versions in a new terminal. |
| `tap: command not found` | Use the installer’s printed bin directory. The default is `export PATH="$HOME/.local/bin:$PATH"`. |
| Missing config or unknown preset | Launch the CLI by name. [Save settings](EASY-MODE.md#2-save-simple-machine-settings) if needed. |
| Enrollment refused | Read the refusal. For a linked worktree, run `tap init` in that worktree. |
| Missing instructions | `tap setup --repo` repairs the project instructions. [Review what init changes](#2-initialize-your-project) before scripting it. |
| `Hooks need review` | [Check the commands in Codex](#when-codex-asks-to-review-hooks). |
| Permission or sign-in prompt | Attach, answer it yourself, then ask the sender to check for the reply. |
| TAP reports delivery but there’s no reply | Visit the receiving agent. Check whether it already started the task before sending it again. |
| `tap team` shows `error` | Run `tap team doctor --only seat-state`. If a usage limit or outage interrupted the last turn, wait until it clears before using the suggested `tap nudge` or `tap attach` command. |

<details>
<summary>Codex rejects a launch flag, account changes didn’t stick, or Claude entered agent view</summary>

**Codex rejects `--approve-for-me` or `--no-daemon`.** Update to a build
that lists both in `codex --help`. TAP uses `--no-daemon` to give each
local seat its own process. It omits the flag for `-- --remote <ADDR>`
because Codex rejects the pair and remote tools run on that server.

**A running seat still uses an old account or environment.** Preview
`tap session relaunch --harness claude --nudge --dry-run` (or use `codex`).
Remove `--dry-run` to restart with existing conversations. `--nudge`
asks each seat that wasn't idle to continue working.

**Claude stopped answering after left arrow or `/bg`.** New Claude seats
set `CLAUDE_CODE_DISABLE_AGENT_VIEW=1`. For an older seat, prepare the
[full recovery command](../skills/tap/protocol/harness/README.md#claude-agent-view-prevention-and-recovery)
before stopping the worker. The order matters.

</details>

### Update later

Run `./install.sh --sync` from your permanent TAP clone. Codex may ask
you to [review changed hooks](#when-codex-asks-to-review-hooks) at startup.

If local changes block the update, resolve them before retrying.
`tap help skill extend` explains how to carry local changes forward in a
separate worktree or keep a published fork up to date.
