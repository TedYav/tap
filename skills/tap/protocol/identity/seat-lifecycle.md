# Public seat lifecycle

## Machine restart

`tap admin down` and `tap admin up` use the machine index and selected tmux
socket. Bare down/up require a seat. `--dry-run` previews. `--yes` confirms
and is required for changes with JSON or redirected IO. JSON results name
team, handle (null for team), crew, outcome and detail.

Down retains rows and mail, stopping verified panes crews first. In a
terminal, show teams then blockers. Skip (`s`, `--skip-blocked`) leaves
blockers running. Kill (`k`, `--stop-blocked`) includes verified panes beside
unrelated panes or without resume (`would_stop_without_resume`, then
`stopped_without_resume`). Doctor (`d`) diagnoses and rescans without repair.
Exit (`e`), Esc or Enter cancels. Confirm the selected list before stopping.
Without a choice blockers halt down. Never stop the caller or uncertain
targets. Skips, refusals and failures exit 1.

Private `machine-resume.json` pins targets before effects. Retry down only
on that generation and those pins. Up checks the registry, instance and
conversation for parents only. Crew pins expire after down or confirmed up.
JSON groups paused_crews by owner. Success consumes an entry. Blockers stay
pending for retry. Down cannot replace pending work.

## Named operations


The caller's cwd selects the default team. A qualified `team/handle` (also
`team:handle`) or `--team team` selects that team before any read or effect.
Combining these two selectors refuses, even when they name the same team.
An unresolved explicit target never reports successful retirement. Nameless
`out --team` requires the caller pane's membership on that team.

| Public action | Durable membership | Process | Owned crew |
| --- | --- | --- | --- |
| `out` / `unregister` | Retire row with history | Preserve | Preserve |
| `down` | Suspend row; keep instance and recipe | Stop exact session | Pause linked crews, remove unlinked legacy crews |
| `up` | Resume retained row through launcher | Resume stored conversation | Leave paused for `tap crew resume` |
| `shutdown` | Retire row with history | Stop exact session | Retire rows with history; stop with owner |
| `out --hard` / `out --kill` | Same hard-removal mechanism as shutdown | Same exact stop | Same retirement |
| `team out` | Retire selected parent families with per-seat history; keep team initialized | Preserve every process | Retire owned crew rows; preserve independently running processes |
| `team reset` / `team out --hard` / `--kill` | Same family retirement | Stop exact parent and bound child processes | Stop owned crew panes before the parent session |

`team reset [TEAM]` is an alias of `team out --hard [TEAM]`, with the same
receipts, refusals and family engine. It selects every seat by default, including
the caller, whose family stops last. Hard retirement of pane-backed families refuses before any retirement when the caller cannot be observed. `--except <your-handle>` spares the caller.
Full-team and picker retirement requires confirmation (`--yes` without a
terminal); explicit handle lists need no extra consent. Dry-run needs none.
Reset preserves the registry envelope, enrollment, bus, mail, watch state and
all historical archives. The checkpoint cut is retired; `team restore` and
`team purge` are non-mutating `renamed_verb` tombstones. The removed reset flags
`--kill-self` and `--allow-nonstandard-bus-path` refuse before team resolution.
Shared reset fence/generation plumbing remains pending separate retirement.

`team out [TEAM]` selects parent seats as family units; `--only` names parents
to act on and `--except` names parents to spare. Crew handles cannot be named
independently. The action binds selected parent instances and foreground
harness generations. A late crew bound to the same parent generation follows
that parent's fate; a new parent or changed crew owner does not. Poll
registrations are singleton units. An empty roster is an idempotent success;
an unbound orphan crew remains registered and makes a full-team result
partial. A named missing handle refuses.

For full-team out, a crew whose parent registration is absent may still be
retired when its existing pane-local lifetime binding proves the captured
parent process and exact child. An unbound or ambiguous row stays registered
with a nonzero partial result; registry absence alone never proves parent
death or authorizes dismissal.

Plain team out prepares and validates process-lifetime supervision before
retiring a family. Its registry-only transaction writes history for every
removed row and retains the initialized registry document even when `seats`
becomes empty. Enrollment, bus, mail, watch lease and prior history are left
in place. The helper binding stays with the child pane after both rows retire,
so the captured parent harness exit still ends that child. A replaced process
in the same pane does not inherit the prior binding. Hard team out checks the
canonical session, socket and all panes before stopping an exact child or
parent; an unrelated pane or ambiguous owner refuses. It validates current
family rows, publishes retirement and history, then holds the registry lock
through each exact stop. On partial failure, only members whose original
process and pane identities are positively alive may be restored; stopped or
unobservable members stay retired with history. Families run independently
with a nonzero partial result when one refuses. The caller's family runs last;
its `stop_requested` receipt precedes its own stop, and a surviving caller
gets a final failure receipt after any safe restoration. Dry-run applies the
same read-only identity and hard-stop preflight without arming a crew helper
or publishing retirement.

A crew target uses D's recorded-pane dismissal for out, shutdown and either hard
spelling. It never stops sibling split panes; a crew that is its session's last pane ends
that session, since crews outlive their parent and can sit alone in one.
The existing caller/foreign-server protections remain; an unverified
crew pane is retained with an explicit reason. Crew up/down refuse.

A supervised crew also ends when its original parent harness generation ends,
even after either or both roster rows retire. A replacement parent cannot adopt
that crew; only a resume reviving the same seat instance into its surviving
session reclaims it, under the guards in [crew revival](../delivery/crew-revival.md). Harness identity includes the observed command family, so an in-place
exec into a different command family ends the captured harness lifetime. A child
relaunch retains the original parent binding; if that parent ends during a
verified replacement, TAP stops that exact replacement child. Unknown process or
tmux observations retain the crew and retry supervision. The finite helper and
repair contract is in [crew lifetime supervision](../delivery/cli-surface-the-whole-thing-part-03.md).

`lifecycleDisposition` selects the effect owner. Receipts keep the requested
action. Seat `shutdown` and `out --hard` share `hard-removal`, crew out and
shutdown share `crew-dismiss`, and `--kill` also selects `out-hard`. Up and
team up use `registry_fate=resume-rows` because launcher reservation and
publication edit retained rows. Empty or already-live cohorts report no resume.
Team down suspends rows. Team shutdown clears them without tombstones. Team
out retires selected rows with history and keeps the team initialized. Only
hard out stops the selected families.

The registry-only retirement leaf owns reset then registry custody, validates
the selected authority and exact incarnation, and releases both before returning.
Callers hold no lock. D calls this leaf directly, never a public out command.
Hard removal owns its reset/registry transaction and shares the inner lossless
row/history codec; it never reacquires the leaf's locks.

Seat down and hard removal refuse durable co-tenants. A suspended
`session_stopped` row in a different session can share the owner's pane number
after tmux restarts. Ignore that claim only on the verified owner pane when
same-socket generation evidence proves reuse.

Hard removal validates socket, canonical session, pane, generation and crew
ownership under the registry lock. It publishes history, retirement, generation
stamp and requested-action event before the stop helper checks immutable
session and pane IDs at the effect. A proven stopped seat needs no kill.
An unreadable server cannot prove a stop.

After an attempted stop, a positive surviving identity restores the registry and
records `registry_restored`. Failed restoration retains its history and names
the recovery path. A failed observation records `stop_unverified`, retains the
published retirement/history, and requires inspection; it never retries a
possible effect. Only a positive empty answer counts as observed: no server, or a
server kept up with no session (`exit-empty off`: stderr exactly
`no current target`, or on older tmux a successful read with no rows) means the seat's session is gone and the stop reports
`stopped`. The generation stamp remains reused after rollback, since a
restore is also a mutation.

JSON retirement receipts carry `lifecycle_action`, `mechanism`, `registry_fate`
and `outcome`. A self-removal writes one `stop_requested` receipt before its
process can end; a surviving caller receives one final result. Registry events
keep their fixed top-level fields. Ordinary out retains `action=unregistered`;
hard removal and crew shutdown retain their requested actions. Detail uses
`lifecycle_action=<action>;mechanism=<id>` and hard-removal events append
`;outcome=<stop_requested|already_stopped|registry_restored|restore_failed|stop_unverified>`.
A requested stop event is process-effect intent, not confirmation that the
process stopped.

Bus mail and historical evidence are not rewritten by seat retirement.
Historical team-reset bundles remain on disk for manual inspection; the retired
checkpoint commands never inspect, restore or delete them.

`tap out --last` (alias `-`) and the terminal chooser for a tie or a missed
name are specified in [seat selection for `tap out`](seat-picker.md).

The shared refresh classifier, which `--last` also uses, reports `gone/pane_absent` when a valid recorded
pane ID is missing from a readable global pane inventory in its still-present
session and its explicit server epoch matches. A session-scoped scan cannot
exclude a pane moved elsewhere and keeps `unknown/designated_pane_missing`.
This widens ordinary `team refresh` to
shared-session exits. Rebound addresses, panes visible in another session, poisoned pane records, launching markers,
missing or stale epochs, and unreadable pane sets remain conservative; an exited harness in a surviving pane is offline.

## Team history and history restore

`tap team history` reads the `team-history/` tombstones that retirement writes
(`<handle>.<retired_by>.<ts>.json`, never renamed or rewritten) plus the current
roster. `<handle>@<n>` counts that handle's departures oldest first from 1, so a
new retirement takes the next number and no index moves. A history read is one
directory listing; a named handle filters on the filename prefix before any
tombstone is parsed. Only history, restore and the [stale pass](./stale-seats.md) read
the directory; no hot path (poll, send, delivery, roster) gains a reader.

`tap restore <handle>@<n>` re-adds that tombstone's row as
`status=suspended`, `status_reason=restored_from_archive` (a relaunchable reason),
keeping its native session id, so `tap session resume <handle>` can resume it. It
refuses `handle_live` when the handle is on the team, `session_owned` when another
seat on the team holds the same harness and native id, and `not_resumable` without
an exact native id. `--as <name>` mints a new instance and canonical session for the
new handle. The tombstone stays; the restore is appended to the sibling
`<handle>.restores.jsonl`, which history shows. A restored instance therefore still
counts as in history: an instance-clearing remedy compares the current instance
first, so a restored seat on the roster is not offered a second restore.
