# Agent state and input readiness

`error` means the last turn stopped on an API/provider failure, usage/rate limit,
context limit or stream disconnect and the same frame proves a usable composer.
Ordinary delivery and compaction retain their draft and identity checks.
Nudge holds on `context_limit` and retains its usual checks for other errors.
`blocked` holds input for an approval, trust, sign-in or usage-limit modal. An error
without composer proof retains the existing unknown/booting classification. A usage-limit dialog is blocked;
a usage-limit banner above an available prompt is error. Newer working or
completed responses supersede older error text. Quoted errors and quota
warnings do not establish a failed turn. `detectAgentState` owns this distinction;
roster enrichment retains error, routing exposes it, and the watcher maps it to
its existing `rate-limited-error` alert rung without changing ladder order.

Roster, delivery and readiness read the same `detectAgentState` rules.
`agentAtRest` admits only idle or error; it does not prove the composer is empty.
Existing draft, exact-input, identity and effect checks still apply.

Antigravity hides `? for shortcuts` while the composer holds text. Only
footer cues count there. Words such as `generating` in a draft or a command
description cannot establish work. Slash completion and running turns both
show `esc to cancel`. A boxed slash draft with one highlighted slash option
and the closing `↑/↓ Navigate · enter Select · tab Complete` hint reads
`idle/slash_picker`. A spinner directly above that box, optionally followed
by a tip, keeps the picker `working/generating_working`. Permission and trust
dialogs take priority. Unrecognized menus stay unknown. The slash draft still
counts as pending input and grants no permission to send keys.

Claude Code usage-limit footer text yields to a newer live spinner or interrupt hint.

A Claude Code context refusal reads `error/context_limit` when the last two
nonempty rows above the composer are the indented “Context limit reached”
refusal and the right-aligned “Context low (0% remaining)” warning. Both
must show their compact hints. A low-context warning alone, a percentage
estimate or the dim retry placeholder cannot establish exhaustion. The refusal
supersedes an earlier API or quota message. Live work and permission prompts
take priority. Both doctor views suggest
`tap compact <handle>` on the seat's team. Neither runs it. After recovery,
the recipient can check `tap poll` for messages submitted while context was full.

The hold applies to `tap nudge`. [Relaunch](relaunch-nudge.md) keeps its own
policy. `--auto-nudge` skips `context_limit`, while an explicit `--nudge`
requests a continuation for non-idle durable Claude seats, including this error.

A terminal Codex error may outrank a pane title left spinning by the failed turn.
Unproven error text does not create a modal or grant input authority.

Codex's startup update menu is `blocked/codex-update-available`, including the
narrow picker that shows only one selected choice. Its heading, selected option
and closing key hint must be present; a composer after the menu supersedes it.
The menu outranks a stale spinning pane title. It is not an approval request:
approval-timeout has no deny key for it. Diagnosis and roster display do not
dismiss it or install an update. Launcher readiness and licensed courier
delivery may [choose Skip once](../delivery/default-deny.md#codex-update-skip)
and continue only after proving an empty composer on the same pane. Seats TAP
starts turn the startup check off, so the menu is expected only on panes
started another way.

A harness that has never been signed in is `blocked/sign_in`: Codex's
"Choose how you want to use Codex." menu with its closing key hint, Claude
Code's "Select login method:" menu, and Claude Code's first-run text-style
picker, which precedes sign-in on a fresh configuration. A live composer row
on the same frame supersedes them, so a quoted screen is not one. Sign-in is
not an approval request and TAP sends it no keys; `tap doctor <seat>` asks the
operator to attach and sign in.

In the OpenCode chat box, only the first `┃` marks the border. A second
`┃`, or a literal `›` or `❯`, counts as input even on a line by itself.
`tap peek` uses that same text when deciding whether a marker stands alone.

Claude Code usage-limit menus remain blocked when their choices wrap across
terminal rows. Automatic nudge can dismiss only the captured menu layouts it
recognizes; attach to the session to handle other layouts.

`tap team doctor` runs session-binding and seat-state checks; `--only seat-state`
selects this read-only explanation. It uses the roster's shared observation,
including lifecycle and activity enrichment. Error and blocked findings retain
`agent_state` and `agent_state_reason` and suggest nudge or attach respectively,
except that `context_limit` suggests compact.
Unknown pane states remain unchecked; poll and positively inactive seats are
outside this check. Visible findings suppress the global clean line. JSON keeps
the `{ok, bus, findings, summary}` envelope: `summary.clean` describes binding
integrity and `summary.seat_attention` counts blocked/error seats. A completed
scan exits 0.
`--fix` repairs session bindings only; `--fix --only seat-state` changes nothing.

OpenCode 2.x can leave the chat composer visible under Commands (Ctrl+P),
Select model (Ctrl+X M), Sessions (Ctrl+X L), Select agent and Themes.
The centered search menu owns the keyboard. TAP reports
`blocked/search_menu`, parks mail without repainting and withholds Enter.
The admin status is `blocked-on-menu`. The seat remains busy for restart
and eligible for a supervision probe, as it was for other dialogs.
`tap peek` omits the menu, search text and session titles from the first
matching panel onward, reporting `other-text`.
In a short pane the menu can cover the chat border. A recognizable clipped
search still holds delivery and stays private. It never authorizes Escape.
Closing it lets the courier check the chat composer again. See
[nudge](../delivery/nudge.md) for the optional empty-filter recovery.

## Named-seat diagnosis

`tap doctor <handle> [--json]` observes one seat in the resolved team's acting
registry. It shares the roster's lifecycle observer, `detectAgentState` and
`rosterActivity`; it never repairs state, creates a bus or sends pane input.
Bare doctor retains its bus report and repair/prune grammar. A handle combined
with `--fix` or a prune option refuses before effects.

The report carries `scope: "seat"`, `handle`, `verdict`, `evidence` entries
(`source`, `fact`, `value`), `not_checked` strings, ISO `sampled_at` and `action`.
`ok` means exit 0; it does not assert that optional instruments all worked.
Input/authority refusals retain the standard error envelope. A failed pane or
lifecycle observation has a null verdict and exit 1. Successfully observed but
unrecognized state is `unknown`, exit 2. Positive lifecycle absence is `gone`,
exit 2. Captures are name-proven and checked against the server generation and
unchanged registry binding; a stored pane id alone is not authority.

For a crew observed on its recorded pane with a stable process ID, registry
evidence includes `crew` (team, instance, owner, owner instance, harness,
model and preset name) and `crew_identity_capture`. Only an accepted capture
with a matching nonempty native session ID reports `accepted`. An inconsistent
acceptance reports `mismatch`. Quarantine takes precedence. Other states are
`unavailable`, `not_started` and `unknown`. This evidence leaves the health
verdict and exit unchanged. See [first assignment](crew-ownership.md#creation-and-first-assignment).

Shared `blocked` maps to `parked-on-dialog` and `error` to `severed`, with the
specific rule in evidence, exit 2. `severed` includes provider/usage failures;
it does not claim a network cause. OpenCode shell mode retains its `shell_mode`
reason and asks the operator to leave shell mode, not answer a permission prompt.

For a usable or working seat, a current-instance, non-forced read/settlement
after an unconfirmed delivery refines the answer to `unverified-but-processing`.
It does not erase the courier's uncertainty or prove that the requested work
finished. Live background work or a harness write during observation yields
`thinking`. A working screen without observed progress is `busy-unproven`.
Both prohibit inferring that interruption is safe. A supported idle composer
without contradictory running-turn evidence is `healthy`.

An unavailable payload leaves its recipient unknown. When two or more payloads
are unavailable, the human seat report gives the count at the first such
warning and points to `tap doctor --json -- <handle>` for all IDs. A single
warning keeps its ID. Other diagnostics keep their order, and JSON
`not_checked` retains each individual warning.

Busy-unproven raises attention (exit 2) when its session-bound harness last-write
age reaches `stallBoundSeconds` (600 seconds by default). This is the borrowed
readiness attention bound, not a validated wedge threshold. Missing, mismatched
or future-dated file evidence stays not checked; it never becomes an old write.
OpenCode's last-activity reader includes in-place message updates as well as
creation/completion. Session-bound transcript reads verify the registered session;
a path alone does not establish that another session's activity belongs here.

There is no positive `wedged-mid-turn` verdict in this version. A silent long
tool call can have the same frozen counters, queued messages and unchanged
store as a hung request. The wedge discriminator remains explicitly not checked;
no age, missing receipt or animated spinner licenses an actuator.

The roster's external compute-queue command can initialize or migrate its own
database. Seat doctor does not invoke it: compute activity is explicitly not
checked, while pane-visible background shells and terminals still count as work.
