# Make TAP work your way

Start with the last thing you copied between two terminals. Tell one agent
who to ask, what you want back, and who gets to edit the files.

[Give a teammate a job](#give-a-teammate-a-job) · [Try TAP without a model](#play-both-parts) ·
[Things to build in a fork](#things-to-build-in-a-fork)

## Try a shared message board

“Refunded coffees still count toward the next free one” can wait until
Claude finishes a test. “Are you editing the refund code right now?”
is something I’d ask Claude directly.

If you have Codex and Claude on the same TAP team, try this in Codex.

> Set up a message board with Claude for this task. Make a new scratch
> folder you can both use. Send Claude the full path and these rules
> over TAP. Codex writes in `codex.md` and Claude writes in `claude.md`.
> Read each other’s notes before picking up the next task. If you need
> an answer now, ask directly over TAP.
>
> Ask Claude to post one thing worth testing next. Show me what it wrote.

With two files you can both write at once. TAP doesn’t watch them.
If you like the arrangement, try adding a command to show what’s new
since each agent last checked.

## Give a teammate a job

If you work across projects, you can ask someone on another team.

> Ask `api/reviewer` which error the checkout page should
> show when inventory runs out. Get an example response from their tests.
> You own the checkout page. Leave the API alone.

Here `api` is a team on this machine and `reviewer` is a teammate there.
The reviewer can answer from its own checkout, even if the agent you
asked is working in a different repo.

Before launching anyone, check `tap team` for this project or
`tap team roster api` for the other team. A name on the roster is an
existing teammate. A preset is a recipe for starting a new one.

From a registered seat on the sending team, have your agent write
the question in `question.md` and run
`tap send api/reviewer --ask -f question.md`. TAP gets the sender’s
name from that seat. The `api/` prefix selects the other team.
You don’t need a relay flag.

`tap ask codex -f question.md` starts a separate, one-off conversation
that can use quota and leave native history.

Try giving one teammate the **Night's Watch** shift.

> When I send you a commit SHA, run the test suite at that commit
> in a separate checkout. If something fails, see if it fails on the
> parent too. Send me the smallest reproduction. Leave fixes to me.

No timer needed. The message with the commit starts the job. `tap role` just
labels the roster.

For a job worth keeping, ask your agent to save the brief. Here's one for
a **Coach**. Put it in a project file and point the agent there, or save it
as `~/.agents/skills/sprint-coach/SKILL.md` if you want it across projects.

```markdown
---
name: sprint-coach
description: Keep track of wins and misses during a sprint.
---

When I send you a win or a miss, record what happened and the evidence
in the sprint log we agreed on. When I call time, give me one trick to
keep, one mistake to avoid and a shout-out for the best catch.
```

For the personal version, `tap help skill sprint-coach` should print your
file's path. Ask the agent to read it. Each CLI has its own rules for
showing shortcuts.

## What I keep out of the core

TAP is already plenty big. I have opinions about how to run my teams.
I’m guessing you do too.

**Standing teams** work in my own setup. I haven’t bundled that extension
here. A team can come back to the same job next week, pick up its notes
and know what it owns. Maybe you want a release team that sticks around
all year. Maybe you want it to disappear the moment you ship.

**Standing roles** are on my wish list. I’d like an agent that keeps
doing the same job to get better at it over time. What did the reviewer
miss last time? Which check caught it? What should it try first next time?
Giving a seat a name or a role in TAP today doesn’t give it that memory.

Here's what I'd ask my agent before adding either to a fork.

> Let’s figure out how to adapt TAP to our workflow. Look at the last
> release. What did I have to explain twice? Show me what you’d save
> for next time, where you’d put it and what you’d leave out. Could we
> try that with a project file before changing any code?

## Play both parts

You can try the message exchange without a model, a login or a running
team. This exercise uses the checkout's real TAP commands with two
temporary mailboxes. You supply both sides of the conversation.

Use a clone with Git, Bash 5+, Bun 1.4+, tmux, jq, tar, lsof and Python
3.12+. If a tool works in your shell but the runner can't find it, check
[the runner's search path](https://github.com/TedYav/tap/blob/main/CONTRIBUTING.md#what-you-need).
Create `tmp/learn/` in the clone and save this as `tmp/learn/coffee.sh`.
Run it **only** through the sandbox below.

```bash
set -euo pipefail
: "${TAP_PROBE_CHECKOUT:?Use scripts/probe.sh}"
t="$TAP_PROBE_CHECKOUT/bin/tap"
"$t" init --team playground --yes --no-instructions --no-trust-folders >/dev/null
"$t" in maker --delivery poll
"$t" in critic --delivery poll
"$t" send critic --from maker --ask -f - <<'QUESTION'
Five coffees at $3 each came to $12. Every sixth coffee is free.
Which example would catch the bug?
QUESTION
id=$("$t" poll critic --json | jq -er '.pending[0].id')
"$t" read "$id" --by critic
"$t" outstanding maker --json | jq -e '.outstanding | length == 1'
"$t" reply "$id" --by critic -f - <<'ANSWER'
Test five and six coffees. Both should cost $15.
ANSWER
"$t" outstanding maker --json | jq -e '.outstanding | length == 0'
reply=$("$t" poll maker --json | jq -er '.pending[0].id')
"$t" read "$reply" --by maker
```

```bash
bash scripts/probe.sh tmp/learn/coffee.sh
```

Look for two `true` lines and the answer with a literal `$15`. Reading
the question left it open. Answering it closed it. The last read shows
what the sender actually got. Try changing the answer. The quoted delimiters
keep the shell from expanding dollar signs or backticks.

The sandbox supplies a scratch directory, home, TAP state and tmux server.
These mailboxes use `poll` delivery, so nothing gets typed into a pane.
The explicit sender and reader names are for this exercise. In an agent's
terminal, let TAP identify the caller. The [first exchange](GETTING-STARTED.md#4-ask-for-the-first-exchange)
tests the installed copy. Check `tap help skill extend` to see which
checkout that is before drawing conclusions about your edits.

## When a message seems lost

Run `tap doctor` to check the local mailboxes before routine upkeep can
retire old mail. Use `tap team doctor` if you suspect a teammate is
connected to the wrong session. Inspect the original message with
`tap show <id>` without marking it read. If delivery stopped unconfirmed
and the message is still unread, the sender can run `tap resend <id>`.
The recipient may see the same notification twice. If the message was
read, find out what's blocking the answer. See
[delivery troubleshooting](GETTING-STARTED.md#if-something-stops-you).

## Things to build in a fork

If you try any of these, I’d love to see what you come up with.
[The extension guide](../skills/extend/SKILL.md) shows where to start.

### A better way to pick a preset

Adding a preset is easy. Keeping up with all the knobs is tedious.
I’d start with “give me this one again, but cheaper.” Let me pick a
preset, change one thing and see which model, effort and permissions
I’ll get before I save it.

### An MCP server

If you just want to skip the scratch file, `tap send` and `tap reply`
already take the body on stdin with `-f -`. [Try it above](#play-both-parts).

I’ve experimented with wrapping those commands in MCP. Start with send
and reply, bind the connection to one seat and keep the courier around
to wake the other agent. What happens if TAP sends the message but the
tool loses the response?

One gotcha I ran into with reads is that `tap read` marks a note as read
even if the client cuts off the result. Try a long note with made-up
text. `tap show <id>` lets you inspect the original without marking it
read. Check the recipient before returning any text.

### Native delivery

Could you send a message straight into a running Claude Code or OpenCode
conversation? Open two chats in the same folder. See if you can reach
the right one, leave a half-typed draft alone and tell whether the
message arrived before you try again through tmux.

### Add a CLI like Pi

[Teach TAP another CLI](https://tedyav.github.io/tap/cheatsheet-harnesses.html#add-a-cli).
I’d try Pi. Save three made-up screens showing an empty prompt, a draft
and a permission dialog. [Replay the screens](https://github.com/TedYav/tap/blob/main/docs/ARCHITECTURE.md#replay-a-terminal-screen)
before you let your code press Enter.

### When the courier says “ehh, I dunno”

I'd like to try an optional **bring your own key** (BYOK) integration
with Jev, a fast decision model, for screens TAP doesn't recognize.
Is that a permission dialog waiting for an answer, or an old one in
the scrollback?

A model looking at the whole pane can confuse the two. I'd try giving it
just the relevant rows from a made-up example. Keep real terminal contents
private.

Use its guess to write a rule you can [test on both screens](https://github.com/TedYav/tap/blob/main/docs/ARCHITECTURE.md#replay-a-terminal-screen).
The rule should give the same answer every time. A model's guess alone
should never tell the courier to press Enter.

### A persistent courier

I didn’t want to make you babysit another service alongside tmux.
On a busy machine, a daemon could handle queues, retries and status
checks with fewer process launches. Try stopping it just after it
saves a message. Can it pick up where it left off?

### Rewrite it in Rust, obviously

Bun is plenty fast for me. You should’ve seen the original Lovecraftian
pile of shell scripts. But I would like to formally verify that the duct
tape has exactly the right length and stickiness.

## A few more experiments

Build a dashboard of agents waiting on you with
[`tap teams --seats --json`](https://github.com/TedYav/tap/blob/main/docs/roster-cache.md#machine-wide-seats).
Check the exit status and `unobserved_teams` before reporting all clear.
Some agents are waiting on a teammate.

Try adding an outbox for teams that are offline. Give each message an
expiry and check who owns the name before you deliver it.

You can also try a personal list of allowed project roots or stricter
rules for typing into a pane. Keep that policy outside the projects it
governs. Anyone sharing your account can still access the same files.
Read the [trust model](../SECURITY.md#trust-model) before connecting tools.
