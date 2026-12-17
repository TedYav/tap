# TAP skills

Try `tap:help` to get two agents talking, `tap:walkthrough` for a live demo,
or `tap:setup` to change a setting. If you used `tap:config-wizard` before,
the new name is `tap:setup` in the plugin and `tap-setup` on other hosts.

## Skills you invoke

These are instructions you give an agent. The examples use native plugin names;
ask your agent to load the named skill if its harness uses another spelling.

| Skill | What you ask the agent to do |
|---|---|
| [tap:help](../skills/help/SKILL.md) | Get started, or diagnose something that seems off. Getting started gets two harnesses exchanging a real reply, then chooses the next useful capability. Diagnosis starts from your symptom (mail not arriving, a stuck seat, copy or Shift+Enter not working, odd colors), runs checks that leave your setup alone, and changes nothing without your yes. Type `$tap:help` in Codex or `/tap:help` in Claude Code; bare `/help` is the harness's own help. |
| [tap:walkthrough](../skills/walkthrough/SKILL.md) | Once TAP is set up, take a guided tour: a short map of what TAP can do (messaging, more seats, role skills, seats that manage themselves, supervision, making TAP yours), then the area you pick, explained from your installed TAP, with one live demonstration you choose after hearing its cost. Not set up yet? It sends you to `tap:help`. |
| [tap:setup](../skills/setup/SKILL.md) | Help you configure TAP, including advanced settings, presets, permissions and notifications. |
| [tap:extend](../skills/extend/SKILL.md) | Customize your installed TAP: a launch default, a new harness, a new command or any changed behavior. It tries your settings first, then changes TAP's source in your clone, and helps you keep or share the change. |
| [tap:lead](../skills/lead/SKILL.md) | Lead the team: choose a strategy, staff the work and ensure it gets an independent review. |
| [tap:self](../skills/self/SKILL.md) | Run a supported command in its own harness, with the agent composing the argument. Try `$tap:self compact` in Codex or `/tap:self compact` in Claude Code. Compact, rebrief, goal and loop support depends on the harness; the skill handles required handoffs. In Claude Code it can also switch the seat's model and effort after the reset, before it resumes work. `clear` is a deprecated alias of rebrief. |
| [tap:collab](../skills/collab/SKILL.md) | Work with one or more other agents on a task as equal collaborators, for example “Collab with reviewer and tester on X.” They agree who writes, challenges and decides, then use pair or discuss. With several peers, the agent you asked leads the group. |
| [tap:pair](../skills/pair/SKILL.md) | Pair program: one agent writes and the other independently reviews after each work turn, tied to the published unit or commit range. The agent you ask writes by default; say “you drive, your partner implements” and it plans and reviews while the partner writes. It also works for prose and research. |
| [tap:adapt](../skills/adapt/SKILL.md) | Give a modern frontier agent permission to use its judgment to simplify a legacy skill or make it useful across TAP teams. It records the proposed changes and preserves authority boundaries. Interactive mode waits for your go; `mode:agent` applies the changes and records its decisions. |
| [tap:escalate](../skills/escalate/SKILL.md) | Reach you out of band when it needs your decision, through your configured notifier. Notifier acceptance does not prove you saw the question. |
| [tap:discuss](../skills/discuss/SKILL.md) | Compare independent answers first (blind by default), or bring a proposal for teammates to challenge (`mode:open`). Ask for either in plain language. |

For larger teams, you can also ask for these roles or workflows:

| Skill | When it helps |
|---|---|
| [tap:crew](../skills/crew/SKILL.md) | Bring in a short-lived consult or review seat when the conversation needs follow-up. Crew seats share the current tmux session; they are not parallel implementation writers. |
| [tap:drive](../skills/drive/SKILL.md) | Give an agent ownership of one implementation lane, including custody, commits, checks and closeout. |
| [tap:conduct](../skills/conduct/SKILL.md) | Have an agent assist a leader with staffing, dispatch, review routing and escalation under the leader's charter. |
| [tap:context](../skills/context/SKILL.md) | Ask an agent to choose the least disruptive context recovery at a safe task boundary: leave alone, compact, clear and rebrief, or restart. It preserves assignments and writer custody. |

Agents may select these skills themselves when their assignment calls for them,
except `tap:help` and `tap:walkthrough`, which are meant for you to start. Claude
Code and Codex hide them from agents entirely, so their text loads only when you
ask. Some other harnesses ignore that setting and still list their one-line
descriptions to agents. Agents use `tap help` and `tap:tap`
instead. This split tells you which skills are useful to ask for, not who is
allowed to load a file.

## Run a shell command directly

For a simple TAP command, use your harness's shell shortcut, such as `!tap in`,
instead of the skill form (`/tap in` or `/tap:in`). It uses fewer tokens and is
simpler. Use the skill when you want the agent to manage a lifecycle or make
decisions.

## Skills an agent invokes

Describe the work and let the agent use these helpers. Claude Code and
Antigravity CLI hide `send`, `assign`, `reply`, `outstanding` and `team`
from the slash menu. Antigravity also hides `self` and `harness-operator`
because they need controls it doesn't support. Other menus can differ.

| Skill | Agent's use |
|---|---|
| [tap:tap](../skills/tap/SKILL.md) | Apply the shared messaging, liveness and tree-custody rules. |
| [tap:in](../skills/in/SKILL.md) | Register or reconnect the current pane when its binding changes or is uncertain. |
| [tap:out](../skills/out/SKILL.md) | Unregister a seat and free its handle, with a handoff when needed. |
| [tap:harness-operator](../skills/harness-operator/SKILL.md) | Use `tap operate` to close a supported, abandoned menu in Claude Code, Codex or OpenCode. It cannot approve a prompt. |
| [tap:team](../skills/team/SKILL.md) | Inspect the roster and choose a recipient. |
| [tap:send](../skills/send/SKILL.md) | Send a note or a question; use assign for work orders. |
| [tap:assign](../skills/assign/SKILL.md) | Send a work order with a tracked reply obligation. |
| [tap:reply](../skills/reply/SKILL.md) | Answer an incoming request and settle it; a progress reply keeps unfinished work open. |
| [tap:outstanding](../skills/outstanding/SKILL.md) | Check sent messages that still await settlement before yielding. |
| [tap:ask](../skills/ask/SKILL.md) | Run one stateless harness question and print the answer, without a TAP seat or follow-up lifecycle. |
| [tap:choreography](../skills/choreography/SKILL.md) | Coordinate readers, writers, review evidence and supervision. |
| [tap:calibrate-gc](../skills/calibrate-gc/SKILL.md) | Consolidate old notes in the optional calibration store when `tap calibrate` suggests it. The store is off until you run `tap config set calibration.enabled true`. |

## Find the canonical instructions

Claude and Codex use native plugin names such as `tap:lead`. Other harnesses
use flat names such as `tap-lead`; the all-seat entry is `tap`. To find the
canonical file for your installed version, run:

```bash
tap help skill lead
```

Open the returned file before using the skill. Namespaced and flat names resolve
there too. The native plugin exposes the full set. Flat hosts start with `tap`,
`tap-in`, `tap-send`, `tap-escalate`, `tap-setup`, `tap-help`,
`tap-extend` and `tap-walkthrough`; the
full-kit setting adds the rest. Skills guide agent behavior; TAP transports
messages rather than enforcing a fixed workflow.

Your team can write its own role skills, such as a coach, monitor or context
genie. [Writing skills that use TAP](../skills/tap/guide/writing-tap-skills.md)
covers the TAP parts and what a skill does where TAP can't run. See [the five levels of TAP](TAP-LEVELS.md) for roles and growing teams,
or browse this reference as a [web guide](https://tedyav.github.io/tap/cheatsheet-skills.html).
