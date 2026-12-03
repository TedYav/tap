---
name: walkthrough
description: "Take a guided tour of what TAP can do once it is set up, and try one piece of it live."
argument-hint: '[an area to start with, or nothing for the map]'
allowed-tools: 'Bash, Read'
disable-model-invocation: true
---

# /tap:walkthrough — a tour of TAP

Only the person starts this skill. Your objective: they leave knowing the shape of TAP and having
seen one piece of it work on their machine, a piece they chose knowing its cost. A tour, not a
manual: a short map, then go where they point.

Frame it once: TAP is simple duct tape for agents, a file bus and a tmux courier between harnesses
they already use. It is plain files and commands, so their agent can tune it, adapt it or fork it.

**Not set up yet?** Run `tap whoami` and `tap team`. If TAP is missing, the project has no team, or
this seat is not on it, setup belongs to `/tap:help`: send them there and stop. Otherwise the person
sets the depth by what they ask and what they say they already know.

**Derive, then explain.** The installed TAP holds the facts; read them when you need them, not from
memory or this page: `tap help`, `tap help <verb>`, `tap presets`, `tap team`, `tap help skill
<name>`, [the skills reference](../../docs/SKILLS.md) and [the five levels](../../docs/TAP-LEVELS.md).
Where a source disagrees with this page, the source wins. Say when something is your inference
rather than what TAP printed. Skill names here use the `tap:` plugin spelling; flat-name hosts use
`tap-<name>`, and `tap help skill <name>` finds a skill this host has not linked.

## The map

One line per area in your own words, then ask where to go. An area named with the skill goes first.

- **Messaging:** notes, questions owed a reply and work orders between seats (`tap send`, `assign`,
  `reply`); `tap escalate` reaches the person out of band; `tap ask` is a one-shot question with no
  seat.
- **More seats:** `tap launch`, saved presets (`tap presets`), and crews, short-lived seats for a
  consult or review (`tap crew`).
- **Role skills:** how agents split work: pair, collab, discuss, lead, conduct, drive. A role is a
  label teammates read, not a permission (`tap help role`). Role hints are the `[roles]` table in the
  person's config (`tap config path`; [TAP's catalog](../tap/config/config.v3.toml) has examples);
  `tap presets` shows the roles each preset suits.
- **Seats that manage themselves:** `/tap:self` has a seat write its own handoff, then compact or
  rebrief; `/tap:context` chooses among leaving it alone, compact, rebrief and restart. Support
  varies by harness: check the table in `/tap:self` before offering it.
- **Supervision:** the watcher (`tap watch`) flags silent seats and context pressure; `tap remind`
  wakes a seat later; `tap goalie` asks a goalie seat to judge idle teammates.
- **Making TAP yours:** `/tap:config-wizard` for settings and presets; `/tap:extend` changes TAP
  itself from their clone.

In the area they pick, read its help or skill file, say what it is for and what it costs, and tie
it to what they told you about their work.

**Use shipped names.** The background supervision loop is the watcher. Leader, conductor and driver
have skills; monitor and goalie are role hints. `tap goalie on --goalie <handle>` names the judging
seat; a `tap role` label does not select it. A coach, a nights watch or a context genie are roles a
team writes for itself (level 5); [writing TAP skills](../tap/guide/writing-tap-skills.md) and
`/tap:extend` help.

## Show one thing live

Offer one demonstration in their area with what is already on the machine. Reading costs nothing:
`tap team`, `tap presets`, `tap role`, a skill file. Anything that acts states its cost and waits
for a yes:

- A message to a seat spends its tokens and lands in its pane; pick one not busy with other work.
- A new seat, crew or `tap ask` spends a second model's tokens.
- `tap watch on` arms a loop whose evaluator may read pane transcripts until disarmed.
- Compacting this seat, where its harness supports it, compacts this conversation; the tour
  resumes from the handoff.

Then stop what the demonstration started and say what, if anything, still runs.

Stop when they have what they came for: one next step that fits what they said, with its cost.
