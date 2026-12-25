# Changelog

Release notes are curated when a release is prepared. A protocol bump adds the
next `0.<protocol>.0` release heading in the same change.

## 0.23.12 — 2026-12-25

[Is TAP for me?](https://github.com/TedYav/tap/blob/main/docs/IS-TAP-FOR-ME.md)
compares common workflows and suggests when to skip TAP.
The [fork guide](https://github.com/TedYav/tap/blob/main/docs/COMMUNITY-FEATURES.md)
shows how to give two agents a shared message board with a pair of Markdown
files. You can also try both sides of a TAP conversation without a model.

### Getting started

`tap init` warns before making your whole home directory a team.
If a project has moved, it stops before trusting the wrong folder.
`tap doctor` explains the mismatch. If two folders share a name,
setup shows how to give the second team its own name. The quickstart
gives you a launch command to try.

**Choose a project root with no whitespace or `]` in its full path.**
If the root contains either, agents can join the team but can’t send messages.
TAP now explains the restriction during setup and when you try to send.
Spaces in subfolders and quoted message filenames are fine.

The installer warns when Claude Code or Codex uses a different profile
from the install target. It checks the local Codex plugin catalog first
and verifies hook edits before writing them. Some Codex configurations
need a manual edit. If Cursor’s hooks or Claude’s settings are malformed,
TAP leaves the file alone, explains the problem and continues installing
the other CLIs.

New shell setup blocks put TAP on your PATH even if your current terminal
already has it. New config files include the version the launcher expects.
An error creating the installer lock now explains what went wrong.

### Messages and drafts

Messages that used to expire while you scrolled back in tmux can now
wait until you leave copy mode and the pane is ready. An overdue urgent
message keeps its label but no longer interrupts. The behavior of
`--polite` is unchanged.

Codex’s Persistent footer and wrapped status line could leave a message
or `/compact` sitting in the input box. TAP now recognizes both. If it
detects your typing alongside a notification inside the input borders,
it withholds Enter even when it doesn’t recognize the footer.

`tap nudge` now explains why it withheld Enter. Its dry run uses the same
check. It can submit a notification left alone in the input box after
the message was read or settled. It still refuses a cancelled or withdrawn
message.

If TAP recognizes an attachment or paste label in a draft, it marks
the backup incomplete. It won’t restore the label as plain text or
copy it to your clipboard.

If two teammates share a name, a backlog for one no longer hides
requests to the other in `tap outstanding`. If reminders are waiting
and the runner has stopped, `tap remind list` tells you how to restart it.

### Your agents

Codex forks can register their own conversation IDs. After updating,
review any changed TAP hooks in Codex. TAP now points you to the affected
seat and explains which commands to check.

For Claude Code, `tap session relaunch --context` now uses
`--autocompact` so you can resize the window again with `/autocompact`.
Use at least `100k` tokens and leave `--autocompact` off the same
command line. A seat resized before this update keeps its old setting
until you relaunch it with `--context`.

For Claude seats, the roster shows the window set at launch when TAP
can verify it. Otherwise it shows the token count alone. Relaunch checks skip
unrelated transcripts. `tap nudge` recognizes the weekly limit menu
in Claude Code 2.1.358 again.

`tap ask` sends OpenCode prompts once on stdin and supplies a title
so OpenCode doesn’t make a second request to name the conversation.
New OpenCode seats and crews get a team name, handle and local date in
their title, with a repeat number when available. Resumed conversations
keep their titles. Ordinary OpenCode windows outside TAP no longer wait
several seconds for the TAP plugin on each prompt.

`tap attach` can find seats from an unenrolled folder and uses the
registered team name even when the folder name differs. Clearing or
compacting a parent keeps its stopped crews available for resume.
If a stopped crew holds a name, `tap crew add` refuses to reuse it.
Use `tap crew resume` to continue its work. To free the name for a new
conversation, remove the old crew first.
Reminders, crews and the goalie can open windows in a tmux session
named `0`. Interactive `tap admin down` shows scan progress.

`tap presets --json` includes the saved effort or `null` when it is
absent or unrecognized. The glossary explains what a sidekick does.
The `tap watch` command keeps its name.

### For contributors

The test runner spends less time checking unrelated files on busy teams.
Archive tests now recognize a checkout at a release tag as well as
development builds.

## 0.23.11 — 2026-12-17

### Getting started

- The quickstart follows Codex and Claude Code through a coffee shop bug
  in two terminals. Start a teammate with `tap launch` or join an existing
  chat with `tap in`. A first join without `tap init` now adds a local
  `.tap/.gitignore`. TAP keeps an existing file and warns if it can't
  confirm that Git ignores the local state.
- **If tmux isn't running**, start it with `tmux new-session -d` or set
  `launch_command` under `[tmux]` in TAP's config. The old `bootstrap = true`
  setting alone no longer starts the server.
- Look for `setup` in the skill picker. The old `config-wizard` name still
  works for lookup. You can skip presets, correct a typo and cancel setup
  without another prompt about tmux. The guide covers folder trust, Codex
  hook review and adding another CLI later. Antigravity's slash menu hides
  helpers intended only for agents.
- `tap config set` keeps supported decimal timings numeric and leaves the
  file untouched if an edit would make the advanced settings invalid.
- Fixed a network rule that prevented Codex 0.177.3 and some earlier
  versions from starting in auto mode. Outbound destinations remain blocked.

### Messages and drafts

- **New interactive setups default to cautious delivery.** A forgotten draft
  can hold even urgent mail indefinitely. Existing choices stand. Without
  a saved setting, including when a fresh answers file omits it, TAP still
  uses aggressive delivery. `--polite` applies to one send.
- Aggressive delivery gives active typing a little more time before clearing
  a draft. If you resume typing after a clear, mail that hasn't been pasted
  can stay queued. Senders get a warning when an urgent delivery expires.
  Recipients can tell when TAP actually sent an interrupt.
- Codex draft backups and `/compact` checks recognize the prompt border and
  status line. TAP withholds Enter when it detects your edits alongside a
  notification. **Use `tap draft list` for OpenCode drafts and for Codex
  drafts spanning multiple screen rows.** Check line breaks before pasting.
  A wrapped path can look like two lines. Keep copies of images and pastes.
- TAP protects scrolled Claude drafts and drops previews that won't fit in a
  small input box. It leaves OpenCode searches alone and preserves literal
  prompt characters in drafts. `tap peek` hides search filters and
  Antigravity slash-command drafts.
- `tap team` shows held mail alongside activity. `tap outstanding` separates
  unread notes from replies owed and points to the right team's receipts.
  One unreadable message no longer stalls the inbox. Agents are asked to
  acknowledge a direct read that beats the on-screen notification.

### Running teams

- New commands help you restart tmux across teams. Save drafts first.
  Run `tap admin down --dry-run` outside your seats to see what can resume.
  `tap admin down` stops the selected panes and loses unsent input.
  `--skip-blocked` leaves blocked panes running. **With `--stop-blocked`,
  seats marked `would_stop_without_resume` can't return via `tap admin up`.**
  After restarting tmux, use `tap admin up` for the parents, then
  `tap crew resume` in each parent that needs its crews back.
- `tap team up --last` remembers which seats stopped together. TAP checks
  for reused pane numbers and stale watch updates. Crew shutdown recognizes
  an already closed pane. Antigravity crew launches reject resume aliases.
- `tap debug frame codex < capture.ansi` explains how TAP reads a saved
  screen without sending keys. TAP recognizes active Codex turns behind
  queued questions and Claude sessions that have run out of context.
  Large rosters and inboxes need fewer scans.
- Pairing partners challenge design choices and hunt for failure cases.
  Discussions can open with a proposal or start with independent answers.

### Installation and removal

- The installer checks for hook paths the shell would split and for commands
  another tool owns. Checkout hooks and workers can find Bun outside the
  shell's search path. The guides explain how to switch clones.
- **Check shared settings before installing.** TAP skips session and shell
  hooks in symlinked Claude settings, Cursor hooks and Codex `config.toml`.
  Codex can still rewrite `config.toml` when registering the plugin.
  This can tighten permissions to owner-only (`0600`) on a regular file
  or a symlink's target. Check permissions after removal too.
- TAP can also write through symlinks for Claude's permission observer,
  Codex `AGENTS.md` and Antigravity hooks. These targets can become
  owner-only too. Uninstall can leave TAP entries for manual removal.
- Back up Claude's `settings.json` locally before installing, updating or
  removing TAP. Claude Code 2.1.351 can round unquoted integers when adding
  or removing plugins or marketplaces. Stop if you need exact numeric IDs
  outside the range `-9007199254740991` to `9007199254740991`. Use a string
  only where the setting accepts one.
- When TAP removes its own hooks, it now keeps empty lists and objects you
  added to settings files it created. Uninstall leaves folder trust in
  place. If an unrecorded integration remains, both
  `--history archive` and `--history delete` keep the history and manifest
  and exit with code 2.
  Keep the clone until cleanup succeeds. A partial uninstall gives a retry
  command that works even after the `tap` shortcut is gone and a prompt for
  read-only troubleshooting.
- For contributors, the starter preset guide now draws from the setup
  wizard's choices. The test runners handle temporary sockets, fixtures
  and cleanup more reliably.

## 0.23.9 — 2026-12-13

### Changed

- The README opens with a pixel art banner, a Codex and Claude Code review example
  and a link to the setup prompt. It shows how to launch a named teammate, use the
  tmux picker and invoke skills in each CLI. The guides trace a real request and explain
  how to customize TAP or contribute a change.
- The website separates guided and manual installation, shows a coffee shop
  debugging example and puts the copy button beside the setup prompt.
- For contributors, the Pages workflow includes the banner in its site assets.
  The timeout fixture for `tap out --last` now releases its test directory when stopped.
  Terminal test captures use same-width stand-ins for team and agent names.

## 0.23.8 — 2026-12-03

### Added

- `tap out [source] --forward-to team/handle` hands a retiring seat's mail to
  a seat on another team. It is for a side project that started on one team
  and became its own. In the same pane: `tap register <old> --offline` on the
  first team, `tap in <new>` from the new project, then
  `tap out A/<old> --forward-to B/<new>`.
  - Both teams must be enrolled on this machine, and the successor must be an
    active, pane-backed seat. A bare successor still means the source's own
    team.
  - New mail to the old address goes to the successor until someone registers
    the old handle again.
  - The forwarding record lives in the source team's registry, and writing the
    first one raises that registry to schema `0.21`. Following the record to
    another team needs TAP 0.23.8. TAP 0.23.6 and 0.23.7 read the registry but
    refuse to follow the record, and hold the mail; an older TAP refuses the
    registry. None of them misroutes mail, so update every TAP that uses these
    teams before forwarding across them.
  - Mail and receipts stay on the sender's bus. The successor sees the
    predecessor's pending mail in `tap poll` and its open sends in
    `tap outstanding`; only the sender can cancel.
- `tap escalate --full` sends the whole decision, not only the question. An
  escalation still carries just the first non-empty line of its body by
  default. With `--full` the rest follows after a blank line, so the person can
  read the recommendation, the alternatives and the default without attaching
  to the seat.
  - TAP limits the text it sends after the question to 4000 UTF-8 bytes. If
    that text exceeds the limit, TAP returns `body_too_long` without calling
    the notifier.
  - A command notifier receives the whole text as `{body}`. A system
    notification shows what its banner fits, so the first line should still
    carry the question.

### Changed

- `tap poll` and `tap outstanding` look for forwarding records on every
  enrolled team. If forwarding discovery is incomplete, they print the rows
  they found, report the problem on stderr and exit 1. JSON reports
  `ok: false` and an `incomplete` list. If another team's registry file is
  gone, discovery skips that team. A complete listing still exits 0, empty or
  not.

### Fixed

- For contributors: a reminder test that could fail on timing alone now fails
  only for a real defect.

## 0.23.7 — 2026-12-02

### Added

- `/tap:walkthrough` is a guided tour for a person who has just set TAP up. It
  gives a short map of what TAP does (messaging, more seats, role skills, seats
  that manage their own context, supervision, and making TAP your own), then
  goes where you point. It reads the installed help for its facts and offers
  one live demonstration, stating what that costs before it runs.
  - Only a person starts it; an agent does not load it by itself.
  - It joins the default skills, so harnesses with flat skill names link it as
    `tap-walkthrough`.

### Changed

- `tap uninstall` now says what it keeps. Both the preview and the removal
  report what they keep and how to clean each item up:
  - history roots, per the `--history` choice (delete confirms each root it
    removed);
  - per indexed project, the TAP block in `AGENTS.md` and the `.tap/` ignore
    line;
  - native folder trust in Claude Code, Codex, Antigravity and Cursor, with a
    note that TAP cannot tell its grants from yours;
  - the shared Bun cache, dependencies and optional plugins.

  With `--history archive`, the removal also lists the archive it wrote. The
  last line says whether the clone or release files can be deleted, and it
  accounts for live sessions and artifacts TAP did not record.
- Uninstall removes more of what TAP created: an empty shell startup file or
  tmux config, empty installer directories, and folder-trust lock files, each
  only when the install manifest recorded its creation and it still matches.
  Installs made before this release have no such records, so those paths are
  listed for manual cleanup. Directories under TAP's own index that the
  removals empty are still pruned.
- The uninstall preview finishes in seconds on a machine with many projects
  (144 s to 4 s on the machine it was measured on). It runs each native
  inventory command once per harness home. Each of those commands, and the
  scan of TAP's runtime locks, gets its own 2 s; an unanswered check is
  reported as unknown. The real run announces each check and waits up to
  120 s per plugin inventory command and 60 s for the lock scan.
- `tap uninstall --help` and the README's "Removing TAP completely" section
  describe the receipt, written so a person's agent can follow it as a guided
  clean-up.
- `/tap:pair`: a driver that plans and reviews while its partner builds can
  give the whole-diff approval. Three things must hold: it wrote none of the
  diff, it is the reviewer the repository's rules ask for, and it reads the
  whole diff once more at the final head. A partner that reviews in the
  default direction is still not the approver.

### Fixed

- `tap ask` works with an OpenCode preset that sets its model variant as a
  separate setting. OpenCode 2.1 takes the variant only inside the model
  reference (`provider/model#variant`), and `tap ask` had passed a separately
  set variant as its own flag, so those presets failed before starting. A
  variant already written inside the model reference worked before and still
  does. A variant that conflicts with the model reference is refused before
  anything is started.
- Mail reaches a Codex seat whose sidebar is open. TAP read the sidebar's
  labels as a person's draft and held delivery; it now reads the main
  conversation's column. Delivery still waits when the side chat or the
  sidebar's chooser has focus, when TAP cannot read the main composer, and
  for a person's draft as before.
- The resume menu for a seat that stopped before its harness saved a
  conversation ID opens without scanning the whole transcript store.

## 0.23.6 — 2026-11-24

### Added

- `/tap:pair` works in both directions. The agent you ask is the driver: it
  owns the plan, the unit order and the closeout. By default it builds and its
  partner reviews each unit. Say "you drive, your partner implements" and it
  plans, hands each unit to its partner to build, reviews what comes back and
  sends edit requests. This suits a stronger planning agent paired with a
  cheaper or faster builder.
  - The driver's opening message names both roles. When the partner builds,
    that message also grants it the writer token and carries the first unit's
    brief.
  - Briefs and reports reach a partner in its own checkout as message content,
    not as paths it cannot open.
  - Unchanged: one writer at a time, whoever did not write a diff reviews it,
    three rounds at most, and the pair's reviewer is never the approver of the
    whole diff.
- `tap session relaunch --harness agy` relaunches the active Antigravity seats
  in the selected team scope, as it already did for one harness at a time
  among Claude Code, Codex, Cursor and OpenCode.

### Changed

- `/tap:lead` is a short core with a menu of plays. The core is about a
  quarter of its former size, and the separate up-front reference read is
  gone. An agent opens one play when its situation comes up: a settled plan, wake coverage, recovery, staffing, closing a run,
  shaping a mission, or composing a plan's choreography.
  - `mode:agent` lets a planning skill call `/tap:lead` to compose the team
    for its plan. The call only reads and returns text: it takes no role,
    launches nothing and asks the user nothing. Missing facts, or a conflict
    with the rules that govern the plan, come back to the caller as questions.
    The caller may itself be a planning subagent.
  - `references/choreography-best-practices.md` and its older redirect,
    `references/orchestration-best-practices.md`, are gone; the guidance moved
    into the plays, `references/supervision.md` and `references/staffing.md`.
    A wake prompt that named either file should name
    `plays/cover-liveness.md`.
- The setup wizard and both setup guides say where the "interrupt or wait"
  choice applies: in bypass mode, in OpenCode and Hermes seats, and in panes
  joined with `tap in`. Claude Code, Codex, Cursor and Antigravity seats in
  auto mode always wait for an empty input box. The default is unchanged.
- `/tap:pair` tells a reviewer who reruns tests or builds to install
  dependencies inside its own review worktree, and never to link the writer's
  dependency folders into it. A package-manager command there could rewrite
  the writer's files through the links.

### Fixed

- A freshly started Antigravity seat receives its first message without a
  keystroke. Its startup logo left a background color active in TAP's reading
  of the screen, so the mode hint in the empty input box looked like a
  person's draft, and mail waited until someone typed.
- A long `tap self compact` finishes on a narrow Claude Code pane. Claude
  folds long input behind an "N more" line there, and TAP now reads that
  layout, including when a long seat title fills the rest of the border. A
  person's own folded draft still holds delivery.
- A forwarding record whose successor TAP cannot resolve is refused instead of
  being read as a local seat or answered to the original sender. Mail parked
  for a retired seat stays held whenever a forwarding record for it exists or
  the records cannot be read; it used to be withdrawn in some of those cases.
  TAP also reads team registries marked schema `0.21`; nothing writes that
  version yet.

## 0.23.5 — 2026-11-17

### Fixed

- After a Claude `tap self compact`, `rebrief` or `clear` with `--model`, TAP
  can press Enter once on Claude Code's complete "Switch model?" dialog,
  including when its text wraps on a narrow pane. That dialog appears when the
  conversation is cached for the current model, and nothing used to answer it.
  TAP reports the switch as confirmed only after the transcript records it.
- Setup guides for people and agents were corrected after a review of the
  public copy:
  - The install consent names the folder TAP actually enrolls. Inside a Git
    repository that is the repository root, even when you start in a
    subfolder.
  - Easy Mode shows the preview and waits for a yes before applying settings.
  - The install prompt asks the agent to list the agent CLIs TAP will change,
    and to wait for your OK before wiring any besides Claude Code and Codex.
  - Agent setup asks before installing missing Git. It verifies an existing
    clone and fast-forwards a clean primary checkout of the requested
    repository.
  - After setup, the handoff gives the absolute path of the `tap` command, so
    it works before your shell picks up the new PATH.
  - Start each agent CLI once before running `./install.sh`, or run
    `./install.sh --sync` after adding one later; the README now says so.
  - The first-reply walkthrough puts each launch in its own block and explains
    what to do when the other seat is waiting on a prompt in the background.
  - The README notes that the first install downloads a checksum-verified copy
    of `fzf`.
  - The docs now agree that `--effort` selects a model variant on OpenCode.
  - The getting-started guide explains how to trust TAP's two hooks in Codex,
    and how to register a seat with `tap in` if you skipped them.
- Guidance for changing TAP itself:
  - Run `bun install --frozen-lockfile` in `runtime/bun` before typechecking a
    fresh checkout.
  - A published fork takes upstream changes by merge, so its other machines
    keep updating with `./install.sh --sync`.
  - The extension guide names the first tests to run for a new setting or
    harness.

### Changed

- The GPT-6.2 Astra and Sol preset descriptions now say what these models do
  well: careful, fast execution of well-specified work. They also say these
  models can follow an incomplete brief too literally, so state the goal and
  the done condition. The fast-mode description gives its current usage rate,
  twice the Standard allowance or credits.
- The docs site's "Factory skills" menu is now "Skills".

## 0.23.4 — 2026-11-17

### Added

- `tap team` shows the model and effort an OpenCode seat is actually using. TAP
  reads the provider, model and variant from the seat's latest completed
  response, the same record its context figure comes from, and
  `tap team --json` carries them as `observed_model` and `observed_effort`.
  The value follows the last finished response, so a change made in the
  OpenCode UI appears after the next reply. If the response omits a variant,
  `observed_effort` is null; a seat with no completed response still shows its
  launch settings.
- `/tap:lead` gains six working habits, adapted from the MIT-licensed pstack
  skill library: write a throughput check before fanning out, prefer a
  fresh seat for a newly delegated unit and carry its consolidated scope, own
  what a delegate produces, judge progress by its side effects rather than reports of it,
  give each verdict one of three values (verified, not verified or
  inconclusive), and classify a question before asking the person.

### Changed

- The `tap team` model column no longer marks a launch-setting fallback with
  `(launch)`. The column shows the observed model and effort when TAP has
  them and the launch settings otherwise; `tap team --json` still keeps the
  two apart (`observed_model` and `observed_effort` beside `model` and
  `effort`).
- The shipped Codex presets select GPT-6.2: all six Astra presets use
  `gpt-6.2-astra` and all four Sol presets use `gpt-6.2-sol`, including the
  two simple-setup starters. Their descriptions, the setup examples and the
  cheatsheet follow. A config you already have keeps the models it names.
- Gemini Carbon and Kimi K3.1 Pro show short names in the model column
  (`carbon4`, `kimi3.1pro`). An effort written into a Carbon model id, such as
  `gemini-4-carbon-high`, shows as the effort (`carbon4@high`).

## 0.23.3 — 2026-11-15

### Added

- `tap team` can show what a blocked Claude seat is waiting on. A Claude Code
  `PermissionRequest` hook records the tool and a short summary of an open
  approval or question, and `tap team --json` carries it as
  `permission_request`. The hook only observes: it never answers a prompt,
  stores no command line or file body, and does nothing outside a registered
  seat. The installer adds it for Claude Code 2.0.45 or newer and removes it
  when the version reads older; `./install.sh --report` says which applies.
- `injection.feedback_card` decides what delivery does when Claude's
  feedback-draft card hides the composer. `dismiss` (the default) sends one
  Escape and then reads the composer as usual; the draft stays queued in
  `/feedback`. `hold` sends no key and tells the sender the message is held.
- Bash completion: `source <(tap completion bash)`. It is generated from the
  same source as the zsh completion.
- `tap init --dry-run` previews every file it would write, and
  `--no-instructions` skips the project instruction edits. `tap init` now asks
  before it touches an existing instructions file or `.gitignore`, and prints a
  receipt of what it wrote.
- `./install.sh --report` previews everything an install would change, not
  only the harness wiring. The installer's closing message and `--help` say how
  to remove TAP.
- On Claude Code, `tap self compact`, `rebrief` and `clear` accept
  `--model NAME@LEVEL` (for example `opus@high`) as a short form of
  `--model NAME --effort LEVEL`.
- SECURITY.md lists what TAP stores on your machine and how to delete it, and
  the README has a Stability section and an install command on its first
  screen.

### Changed

- TAP-started Codex seats start with Codex's startup update check off by
  default, which avoids its "update available" menu. The launch can report a
  newer version from Codex's own cache. An explicit launch setting is kept,
  and your Codex configuration file is not changed.
- Mail to a Claude seat that shows the feedback-draft card is delivered when
  the composer is in view below the card. Before, the card held the seat until
  someone dismissed it.
- `tap <command> --help` and `-h` are answered before any effect: they write
  no journal entry and reach no bus. A positional `help` after `send` is a
  recipient, so use `tap send --help` or `tap help send`.
- Launches keep the login shell's tool selection first and add the caller's
  `PATH` after it as a fallback, without duplicates, so nested launches no
  longer grow `PATH`.
- `tap crew add` types a short reference into the new pane instead of the
  whole launch command. A long `PATH` could push that line past the terminal's
  input limit and the seat would not start.
- Text after `/tap:self compact` or `rebrief` is an instruction for the seat
  after the reset. The seat writes it into the handoff and does none of it
  before the reset; a resume model named in words is passed as `--model`.
- `tap launch gemini`, `antigravity` and `cursor-agent` refuse with the name of
  the harness to use instead.
- `tap in` at a shell prompt, `tap doctor` and a sender now say that a shell
  pane cannot receive messages and what to do next.
- `tap tmux-defaults install` lists every effect before it acts, and a config
  it cannot merge safely is left for you to reload by hand.
- Installer refusals name the cause and one fix for your machine. The Bash
  check tests the shell that is running the installer, and a tmux version it
  cannot read is reported as unknown, not as too old. It also warns when
  another program named `tap` comes first on `PATH`.
- `bin/tap` also looks for Bun in `$BUN_INSTALL/bin` and `~/.bun/bin`, and its
  install hint matches your platform.
- `tap --version` and `tap poll` start far fewer processes.
- Debug recording no longer starts on read-only commands, help or a dry run.
- Reading another team's roster by name no longer writes cache files into that
  team's project.
- Agent-facing help for a first exchange with a teammate is clearer, and
  `tap help advisory` no longer calls message content authorized work.
- The docs no longer promise things the code refuses, and the landing page
  says what TAP is and shows the install command in its first view.
- For contributors: the public repository's CI runs Bun tests on Linux, pins
  its actions by commit, and has issue and pull request templates. The Bun test
  runner uses one per-test timeout on every platform and the same terminal,
  locale and time zone as the release checks. The Pages workflow builds and
  deploys in separate jobs. An unused second delivery path was removed.

### Fixed

- A project you cloned could run its own code through TAP: Bun loaded that
  project's `bunfig.toml` preload scripts and `.env` when `tap`, a TAP hook or
  the installer ran in its directory. TAP now starts Bun with its own
  configuration and no environment file everywhere, including the processes it
  starts for itself and the compiled release build.
- `tap init` refuses TAP state that came with a checkout. A committed `.tap/`
  registry or bus could otherwise appear as a teammate's seats and mail.
- Composer text is no longer treated as a TAP message merely because it ends
  in `]]`, so a shell test or similar draft is not submitted with an arriving
  message. A scrolled message tail must match a message TAP recorded typing;
  that record lasts for the recovery hold window, 30 minutes by default.
- On Hermes, a truncated TAP message behind the `/queue` prefix is no longer
  cleared as a human draft during redelivery.
- A fresh Antigravity seat received mail late because its composer hint
  (`Auto mode: …`) was read as a draft. The hint is now recognized by how it is
  painted.
- With Bun missing from `PATH`, TAP's shell-command hook failed every shell
  command an agent ran. Hooks now step aside with one line naming TAP and
  survive a checkout that cannot load. The session-start hook's registration
  and Git-root probes have time limits.
- Redelivery checks a queued message's header before typing anything and
  refuses a malformed one.
- A launch prints the right window target when tmux `base-index` is not 0.
- Seat identity probes have timeouts.
- `./install.sh --report` no longer writes a Bun cache under your home
  directory.
- Linux: the tmux status tick, `tap doctor`'s server scan and the `tap draft`
  clipboard copy work.

## 0.23.2 — 2026-11-07

### Added

- `tap team history` lists a team's current and departed seats. `tap restore
  <handle>@N` (a bare handle restores its sole departure, or opens a terminal
  picker when there are several) returns a departed seat as a suspended row that keeps its conversation, ready for
  `tap session resume`. A live handle refuses and suggests `--as`.
- Every seat list accepts `--harness`, `--model` and `--state` filters
  (`tap team`, `tap teams`, `tap crew list`, `tap session list`, `tap admin ps`
  and the other roster views). `--state active` hides seats idle for ten minutes
  or more. `--active` is now `--online`; the old spelling still works and prints a
  one-line notice. Model columns show readable names such as `opus5.5@xhigh`.
- `tap teams --recent` and `tap team --recent` order teams and seats by last
  activity, with a LAST ACTIVE column. `-n <count>` keeps the first rows, like
  `head -n`. Filtered rosters list crews only when you ask for them.
- `tap team refresh --stale` lists offline seats unused for at least seven days
  and retires them after you confirm, so each can come back with `tap restore`.
  `--stale=14d` changes the age; `--include-idle` also includes long-idle seats
  that are still running. `--dry-run` only lists. Retiring without a terminal
  requires `--yes`.
- `tap out` opens a picker on a terminal when `--last` ties between seats or a
  name has no exact match but fuzzy-matches a seat, instead of refusing or doing nothing. Scripts and
  `--json` keep the previous behavior.
- `tap session relaunch` takes `--context <size>` (such as `850k` or `1M`) to set
  a seat's context window and `--ponytail <off|lite|full|ultra>`, in place of
  hand-written per-harness settings. It applies to Claude and Codex seats.
- `tap session relaunch --auto-nudge` sends a continuation prompt only to seats
  observed working, or stopped by a confirmed usage or rate limit, before the
  relaunch. Other selected seats still relaunch but receive no prompt.
- `tap role <seat> leader` marks a team leader. Leaders sort first in `tap team`
  and `tap attach`, and `tap team --json` carries the role. A role is a label,
  not a permission.
- `tap debug` can record on its own: set `always_on = true` under `[debug]` in
  `config.toml` and the next eligible `tap` command starts a recorder when none is live. Rotated
  and pruned history is now compressed into `~/.tap/debug/archive/` rather than
  deleted (cap with `tap debug config --archive-mb`). Tmux flight capture is an
  independent debug source that keeps working when Bun is unavailable.
- Roster commands accept `--no-state` to skip activity sampling when you only
  need who is registered.
- `tap draft` with no arguments copies and prints the newest team draft backup;
  `tap draft list` shows a short picker (`-n` sets the count).

### Changed

- TAP messages are presented as a colleague's request rather than something to
  refuse. A recipient can disagree openly, goes with the team leader's call, and
  escalates when stuck. The spoof guard stays.
- Harness-wide recovery (`tap nudge` and related commands) targets seats in
  error or blocked states by default and leaves healthy idle seats alone.
- TAP no longer rewrites a human's stop request into an order. Interruption
  notices say what happened and what to do next.
- Launches wait up to 60 seconds for a slow login shell to start the harness
  (`TAP_LAUNCH_START_TIMEOUT_SECONDS` changes it) instead of rolling back after
  5 seconds on a loaded machine.
- Several commands start faster and read less history: verbs load only the code
  they need, roster and archive reads are batched and cached, and
  `tap outstanding` reads only recent answers.
- The public installation guide now matches the beta release, and bugs are
  reported through GitHub Issues. Setup docs state the Linux prerequisites
  (tmux, `lsof`, Bun) and which platforms and tmux versions have been tested.

### Fixed

- TAP panes now start in `$HOME` and enter their working directory themselves, so
  a failed spawn can no longer leave the tmux server in a deleted worktree where
  every later launch fails. Seat sessions still use their worktree as tmux's
  default directory, so a new window or split opens there.
- On Linux, seats bind to their sessions again; the `lsof` request omitted the
  working-directory field that Linux does not volunteer. `lsof` is now a
  requirement and `install.sh` says how to install it.
- A Claude or Codex seat that is signed out, or sitting at a first-run menu, now
  reads `blocked` with reason `sign_in`: delivery holds, no key is sent, and
  `tap doctor <seat>` asks you to attach and sign in.
- A failed resume keeps its conversation on the next launch prompt, which no
  longer offers to start fresh over it.
- The name prompt stays open on Option-Delete and Command-Delete; they delete a
  word or clear the line.
- Archive checks use less memory when settling seats.
- Under launchd, the tmux flight recorder keeps tab separators in its output.
- When a launch started from a tool shell fails, the failed pane's output is
  kept so you can read why. The tmux reload command that `tap` prints now runs
  when its path contains spaces.

## 0.23.1 — 2026-10-28

### Added

- `tap doctor <handle>` diagnoses one teammate's health. It reports a verdict
  (healthy, thinking, parked on a dialog, severed, gone, or unknown) with the
  evidence behind it and what it did not check.
- `tap unwedge <handle>` recovers a seat whose turn stopped on an API error or a
  model-capacity error. Run bare (`--rung report`), it only diagnoses and
  previews eligibility. `--rung message|nudge|continue|restart` takes one
  explicit step per invocation (a note, a nudge, a continue, or a restart on the
  exact saved conversation). Acting rungs apply only to a stopped Claude API error or a
  Codex model-capacity error. It never climbs the ladder on its own and does not
  claim the work resumed.
- `tap operate <handle> --preset <name>` and the `tap:harness-operator` skill
  return a seat stuck on an abandoned Claude, Codex, or OpenCode menu to its
  composer. It is off by default: set `recovery.operator` to `ask` (a human
  approves each run) or `on` to enable it.
- Type `STOP` alone in a composer while mail is pending to hold all incoming mail
  for that pane, so you can open side views such as `/btw` without interruption.
  Wait for the blue flash and the expiry notice before switching views. Type
  `START` alone to release it. A hold expires after ten minutes.
- `tap crew add ... --assign <brief-file> [--reply-to <seat>]` creates a crew,
  checks its identity and model, and sends its first brief in one command.
- `tap crew resume <crew>` restores a crew on its saved conversation after it
  stops or tmux restarts. `tap crew resume --owner <handle>` restores all of an
  owner's crews. `tap crew relaunch <crew> --resume` replaces a running crew on
  the saved conversation.

### Changed

- `tap ask` now keeps its native conversation. When the harness reports it,
  `tap ask` prints a `tap crew add ... --resume` command that continues the
  answer as a crew seat. Pass `--ephemeral` to opt out on Claude and Codex.
- Crews you start now survive when their parent seat exits or relaunches, and
  keep their row and conversation after their pane stops. Stopped crews stay in `tap crew list`.
  `tap crew shutdown` can now stop a crew's last window.

### Fixed

- Codex startup and delivery no longer stall on the "update available" menu: TAP
  skips it once and continues when the composer is empty.
- Crews can be created again from an unenrolled linked worktree and after a tmux
  restart. A crew can shut down without waiting for others to read its outbound
  notes and replies; unanswered asks still block.
- A headless helper started inside a seat no longer rebinds its parent's session
  or receives its mail.

## 0.23.0 — 2026-10-23

### Added

- Numbered releases with a changelog, version tags, and GitHub release notes.
  Run `tap --version` when reporting a problem; development builds include
  their commit information.
- `tap team doctor` explains blocked and error states with suggested next steps.
- `tap session relaunch --nudge` requests continuation for non-idle seats after
  relaunch. Use `--nudge=<text>` to add short context. Idle seats, fresh crew
  sessions, and Hermes skip the continuation prompt.
- `tap self compact` and `tap self rebrief` accept `--model` and `--effort` on
  Claude Code, switching after the reset and before the resume note. If a switch
  cannot be verified, the note still arrives with a warning. Claude Code saves
  these choices as defaults for new sessions too.

### Changed

- Human-readable `tap teams` lists sort alphabetically. `tap teams --seats`
  separates teams and labels active and total seat counts more clearly.
- Refreshed newcomer guides and the website with current commands, skill names,
  and guidance on optional coordination features.

### Fixed

- Usable error prompts are distinguished from blocked dialogs, so messages can
  reach a composer that remains available.
