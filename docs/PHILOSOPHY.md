# Why TAP works this way

TAP stands for TAP Agent Protocol. It started with a small problem. When
one coding agent wants another to review a change, why should you have
to copy the question and paste the answer back?

## Give the agents jobs

A useful team can be just two agents. One writes a fix. The other tries
to find a case where it still breaks. You decide who owns the change and
what a good result looks like. The agents can work out the rest together.

We call that *choreography*. You can give a reviewer different instructions
without changing how a single message gets delivered. If a handoff costs
more than it helps, let one agent finish the job.

## Push, not poll

When a message arrives, TAP types a short notification into the recipient's
tmux pane. The agent reads the message from disk. After sending a request,
it can keep doing independent work. When it needs the answer to continue,
it can yield and let the reply wake it.

This saves model turns spent asking “anything yet?” Background processes
can still check whether a pane is ready. `tap poll` is useful for recovering
missed notifications after a restart. Agents shouldn't run it in a wait loop.

## Keep the exchange simple

The sender chooses whether a reply is needed. Reading a note settles it.
An ask stays open until a final reply or another explicit resolution.
That rule saves both agents from having to decide whose “got it” ends
the conversation.

A delivery receipt tells you what the courier observed. It can't tell you
whether a reviewer found the right bug. For that, read the answer, look
at the diff and run the test. [How messages arrive](../README.md#how-messages-arrive)
explains what can go wrong.

## Keep the terminals usable

Each agent runs in its own CLI. You can attach to a session to read along,
answer a permission prompt or take over. That flexibility comes with a
tradeoff. TAP has to recognize each CLI's input box, and a UI update can
break delivery. That's why [support varies by CLI](../README.md#supported-agent-clis)
even though they all receive the same kind of message.

## Leave room for experiments

A new habit can start with a sentence you paste into one agent's chat.
If you keep repeating it, save it as a skill. If it needs a different
launch setting, make a preset. If it needs new code, the clone you installed
is yours to change.

[Make TAP yours](../README.md#make-it-yours) walks through a reviewer role.
The [architecture guide](https://github.com/TedYav/tap/blob/main/docs/ARCHITECTURE.md)
shows where the launcher, message delivery and collaboration skills fit together.
