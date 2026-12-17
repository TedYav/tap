# How TAP works

Say you ask Codex to get a second opinion from Claude Code. Each agent is
already running in a terminal you can visit. TAP gives them names, stores
the request in a file and uses tmux to let Claude know there's mail.

If you're setting up your first team, [start here](GETTING-STARTED.md).
If you want to change how TAP works, follow the message below.

## Follow one request

1. **Find Claude.** In a project where the agents are named `codex` and
   `claude`, Codex runs `tap send claude --ask -f question.md`. TAP looks
   up the recipient in the team's `.tap/team-registry.json`. A seat is a
   named session. Its registry entry lets TAP check that the pane still
   belongs to the intended recipient.
2. **Save the question.** TAP adds the sender, recipient, message ID and
   reply requirement to the body. The message lives under `.tap/bus/payloads/`
   on the sender's team. The agents don't need to keep a chat window open
   to preserve the text.
3. **Notify the recipient.** The courier checks the pane and the delivery
   settings before typing a short line such as `[[TAP v0.23 ask <id>]]`.
   This is the *sentinel*. It may include a preview. If delivery has to
   wait, TAP can park the message for later. See [mail while you type](GETTING-STARTED.md#mail-while-you-type).
4. **Read and reply.** Claude runs `tap read <id>` to get the actual
   question, checks the code and runs `tap reply <id> -f answer.md`.
   A final reply settles the ask and sends the answer back to Codex.
   A note needs only a successful read. A progress reply leaves the ask open.

For another team on the same machine, address the recipient as `team/handle`.
The machine index (`~/.tap/global-registry.json` by default) locates the team.
Keep the team prefix on the message ID when reading or replying. It points
back to the bus where the message lives.

## What if the reply never comes?

A message on disk, a line submitted to a terminal and a teammate reading
the message are three different events. TAP records receipts under
`.tap/bus/receipts/`. None of those events proves the requested work is done.

Start with `tap team` to see if a teammate is blocked on a prompt.
Use `tap show <id>` to inspect the message and its receipts without settling
it. A notification can arrive twice. Check the original ID before sending
another request. The [delivery contract](../skills/tap/protocol/delivery/reliability.md)
explains when a retry is possible and what the receipts establish.

This design assumes cooperating agents under one local user. A process with
access to your files can read or change the bus. Review the [trust model](../SECURITY.md)
before adding a teammate.

## Where to change things

TAP ships as one checkout. The three names below describe responsibilities
within it. Start at the [Bun command router](../runtime/bun/main.ts) to find
the handler for a particular command.

| What you want to change | Where to start |
|---|---|
| How agents divide work or review it | [Lead](../skills/lead/SKILL.md), [pair](../skills/pair/SKILL.md) and [discuss](../skills/discuss/SKILL.md) skills |
| How a CLI starts or resumes | [Launcher](../runtime/bun/src/launcher/), [launch reference](attach-launch-reference.md) |
| How a seat is identified | [Registry](../runtime/bun/src/registry.ts), [machine index](../runtime/bun/src/index-home.ts), [registration](../runtime/bun/src/verbs/register.ts) |
| How a request becomes a message | [Send](../runtime/bun/src/verbs/send.ts), [envelope](../runtime/bun/src/envelope.ts), [bus](../runtime/bun/src/bus.ts) |
| When it's safe to type into a pane | [Courier](../runtime/bun/src/courier.ts), [submission checks](../runtime/bun/src/submit-frame.ts), [parked mail](../runtime/bun/src/spool-drain.ts) |
| What counts as a read or a reply | [Read](../runtime/bun/src/verbs/read.ts), [reply](../runtime/bun/src/verbs/reply.ts) |

### The three packages

**tap-core** owns message delivery, receipts, the registry and pane checks.
**tap-launcher** starts and resumes sessions. **tap-orchestrate** is where
agents decide who should work on a problem and how to judge the result.
For example, adding a review role usually takes a skill. The courier doesn't
need to know what a good review looks like.

The [ownership rules](../skills/tap/protocol/transport/ownership.md) put core
beneath the other two layers. The following details matter when changing code.

* **Registry reads (D-arch-1).** The team registry is the source of current
  seat state. Diagnostics use that registry too. There is no second launcher
  store to reconcile. TAP refuses incompatible stores with `old_store`.
* **Reservations (D-arch-2).** The launcher can reserve a name before
  registration finishes. Core owns the pending state. Keep the distinct
  expiry rules in [registry refresh](../runtime/bun/src/pending-reservation.ts)
  and [boot-aware reservations](../runtime/bun/src/reservation.ts).
* **Watch (D-arch-3).** A timer can detect a quiet pane. Deciding whether the
  work is complete takes judgment. The [watch tick](../runtime/bun/src/watch-tick-run.ts)
  currently calls the [evaluator](../runtime/bun/src/watch-evaluator.ts) directly,
  an exception to the intended separation. The evaluator can disarm the watch.
  Keep the evaluation prompt and verdict schema separate from routine notifications.
* **Session identity (D-arch-4).** A TAP name, a tmux pane and a CLI's native
  conversation ID identify different things. Harness integration supplies
  the native ID when available. Don't infer it from a shared working directory.

For exact behavior, follow the [protocol index](../skills/tap/protocol/README.md).
For why these choices matter, see the [design principles](PHILOSOPHY.md).

## Replay a terminal screen

A harness can be idle while a person is halfway through typing. TAP asks
two questions about the screen. The [activity reader](../runtime/bun/src/agent-state.ts)
looks for work, prompts and errors. The [input reader](../runtime/bun/src/pane-state.ts)
looks for a usable composer, a draft or queued text.

Try the same words with and without dim styling. From the checkout root, run

```sh
frames=runtime/bun/test/fixtures/agent-state/codex
bin/tap debug frame codex < "$frames/idle.ansi"
bin/tap debug frame codex --json < "$frames/idle.txt"
```

The painted placeholder gives `input: ready`. The plain words give
`input: draft`. Stripping terminal colours would lose the evidence that
distinguishes them. Replay shows the activity rule and the input result
without printing the draft or contacting tmux.

For a new CLI or a changed prompt, start a throwaway project with synthetic
messages. Record the CLI version, launch mode and pane dimensions. Keep
separate captures for startup, idle, a draft, a multiline paste, busy,
a permission or trust dialog, a menu, submitted input and the stopped
screen. Include a narrow pane that forces wrapping and a wide one.

* Keep captures private until you remove account details, local paths, tokens,
  conversation text and terminal hyperlinks. Preserve borders, spaces, wraps
  and relevant colours. Check the scrubbed versions again.
* Supply one screen at a time. For the input reader use the equivalent of
  `tmux capture-pane -p -e -J`, omitting `-J` for OpenCode. A roster capture
  uses physical rows and keeps colour for Codex only. Replay feeds the same
  bytes to both readers. It has no pane title, copy mode or measured height.
* Add paired cases to the two readers' tests. Include a near miss such as
  prompt text in scrollback. Run
  `bash runtime/bun/test/run.sh agent-state.test.ts pane-state.test.ts debug-frame.test.ts`.
  A new harness needs its own recognizers before replay can accept its name.

For the final check, send a harmless question between two test seats.
Verify the answer contains a value from the question and an existing draft
survives. A single frame cannot establish that either happened.
