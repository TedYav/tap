# Is TAP for me?

TAP connects command-line agents running in tmux on the same machine.
It saves each message in a local file and types a short notification
into the recipient’s terminal. You can keep working in either session.

**Do you regularly copy questions and answers between agents?** With
Codex and Claude Code on the same TAP team, you can stay in Codex and
type something like this.

> Ask Claude to find an order that breaks our new discount rule.
> Check its answer against the code and show me the failing case.
> Leave the files alone.

## Where TAP helps

| Workflow | Example |
| --- | --- |
| Review a change across tools | [Codex and Claude check a fix](https://tedyav.github.io/tap/cheatsheet-level-1.html) while you follow the conversation in one terminal. |
| Coordinate across repositories | [Ask the API team](COMMUNITY-FEATURES.md#give-a-teammate-a-job) for an example error response while you work on the checkout page. |
| Get a fresh perspective | Give a second agent the path to a setup guide. Ask which step it can’t follow without extra information. |
| Build your own message bus | Reuse the mailboxes and tmux delivery, then [customize your fork](COMMUNITY-FEATURES.md#things-to-build-in-a-fork) without adopting a full orchestration framework. |

TAP is easiest to adopt if you already use tmux. If you use other
terminal tools, check the [supported CLIs](../README.md#supported-agent-clis)
and allow some time to learn how to switch sessions.

For larger projects, a coordinator can track who owns each change while
specialists talk directly. Give a reviewer a specific question. Passing
the same plan through three agents adds time and uses more model quota.

## When to skip it

- **One agent handles almost everything.** An occasional second opinion
  may be easier in a fresh chat or with a built-in subagent.
- **You work in a desktop app or IDE chat.** TAP can reach a CLI in
  tmux inside an IDE terminal. It can’t type into the IDE’s chat panel.
- **You need a shared feed.** TAP can queue direct messages. If everyone
  needs to catch up independently, consider a message board.
- **You need strict isolation.** Agents can type into each other’s
  terminals and read local mail. Skip TAP if that crosses a
  [trust boundary](../SECURITY.md#trust-model).
- **You need fleet monitoring, usage reports or remote workers.**
  [Compare Herdr, Paperclip and other options](TAP-LEVELS.md#when-another-tool-fits)
  against those requirements.

## Try one exchange

[Play both sides without a model](COMMUNITY-FEATURES.md#play-both-parts)
in a checkout, or [connect two agents](GETTING-STARTED.md) and try a
question you’d normally copy between terminals. Did the answer get back
without your help? Was it worth the setup?

For more examples, see [TAP in five levels](TAP-LEVELS.md), [a shared
board using two files](COMMUNITY-FEATURES.md#try-a-shared-message-board)
and [how to adapt TAP for recurring work](COMMUNITY-FEATURES.md#what-i-keep-out-of-the-core).
