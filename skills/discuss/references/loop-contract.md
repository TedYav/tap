# /tap:discuss loop contract (convergence mechanics, TAP-native)

Loaded just-in-time by the `/tap:discuss` orchestrator. The loop is **deterministic**: agents decide content (is this finding valid? my counter?), but every control-flow decision (pending? converged? escalate?) is a mechanical check against ledger/proposal/round state — never an LLM vibe. A status change without explicit agreement visible in the thread is a protocol error.

Transport is TAP (`tap send`/`reply`/`read`/`poll`/`outstanding`/`nudge`); the driver-only ledger/convergence helpers live under `skills/discuss/scripts/` and each requires the driver's `--by <handle>` (a live pane's `tap whoami` handle). The handle is the only identity the ledger keys on; TAP separately stamps a per-row `instance` on payloads and filters settlement by `(handle, instance)`, so a restarted driver keeps its thread role but not its predecessor's unsettled mail (see SKILL.md Prerequisites).

## Round 0 — choose the opening

Use the [opening rules](../SKILL.md#choose-how-to-start) for every task. Record
the choice in the first ask and the result. The choice changes the first
exchange only. It adds no transport option or ledger field.

| Opening | First ask | First reply | Next action |
| --- | --- | --- | --- |
| Blind (default) | Question and sources, withholding the driver's position | Independent assessment | Account for all peers, then send the proposal and all positions for comparison |
| Open | Question, sources and proposal together | Critique or counterproposal | Account for all peers and fold the proposals directly |

Only a proposal/response cycle advances the counter. In an open discussion
that includes the first critique. In a blind discussion the independent
answers alone do not advance it. Never use an exposed answer to claim
independent support.

## Between turns

1. Run `tap poll <me>` on entry. Read each payload before acting. Answer asks
   with `tap reply <id> -f <file>`. Reading a note settles it.
2. The driver accounts for each peer and folds the round's pending proposals
   together before reporting any result that relies on the ledger. Resolve
   conflicts before closing. An informal “looks good” cannot close the thread.
3. After sending, continue useful independent work. The courier wakes the
   pane when a reply arrives. Never sleep or poll in a loop for TAP traffic.
4. Just before resting, check `tap poll <me>` again and run
   `tap outstanding <me>`. A peer owing you an answer can wait for a wake.
   A reply, pending fold, supervision duty or terminal message you owe
   still needs your attention.

## Handles, thread, role (role is derived, not symmetric)

- `me` = your handle (`tap whoami`, e.g. `claude` / `codex`). `peer` = each other participant; with several, the driver lists them in `metadata.json` `peers` (SKILL.md § n peers).
- `thread` = the `thread_id` for this collaboration. The **driver opens it** by writing `threads/<t>/metadata.json` with `{"opened_by": "<me>"}` (plus the `messages/` and `proposals/` subdirs). That `opened_by` handle IS the driver identity every sink checks. The peer **adopts and echoes** that thread_id on every message; it never mints a parallel id.
- `role` is **derived from `opened_by`**: the **driver** is whoever opened the thread and owns its shared state; the other agent is a **peer**. This is asymmetric, not symmetric — see below.

## The driver/peer asymmetry (the load-bearing structure)

Shared thread-state — the **ledger**, the **round counter**, and the **convergence check** — is **driver-owned and single-writer**. The sink rejects a non-driver:

- **Driver** writes the ledger (`ledger.sh add|transition|list`), folds proposals (`fold.sh`), bumps the round (`round-count.sh --increment`), and runs convergence (`is-converged.sh`). All require the driver's `--by <handle>`, which must equal the thread's `opened_by`.
- **Peer** does **not** call `ledger.sh`, `is-converged.sh`, or `round-count.sh --increment` — each rejects a non-driver at the sink (`is-converged.sh` exits **3 = ERROR**, not a silent OPEN). The peer's ONLY influence on shared state is to **propose**: write all of the turn's ledger ops and reasoning to one file, then use `tap reply <driver-ask-id> --expect-reply --kind proposal -f <turn.md>`. With no inbound ask, use `tap send <driver> --ask --kind proposal -f <turn.md>`. Continue independent useful work, then yield for the response. Use `-f`, never `-m` — a `rationale` field is free prose that routinely quotes command names, and the composing shell evaluates backticks and `$(…)` inside `-m` before `tap` sees the argument. The driver folds the proposal through the same ledger guard.

A peer that needs to know convergence reads the driver's terminal `converged`/`decision_packet` message, never the gated check. (If a peer-visible read-only convergence view is ever genuinely needed, that is a new seam to design — do not build a speculative one.)

## The disposition step (driver-gated propose → fold)

The peer's Markdown body names the thread and explains its position, with exactly
one fenced `json` object containing a non-empty `ops` array. The raw object form
also works. Each array element is an `add` or `transition` object; see
`SKILL.md` § One proposal payload per turn for the full example and fields:

```json
{"ops":[
  {"op":"transition","item_id":"F1","new_status":"accepted","rationale":"source confirms it"},
  {"op":"add","item_id":"F2","status":"proposed","evidence_class":"judgment","evidence":"source.md:12","rationale":"new question"}
]}
```

All declared fields are strings; `add` requires `item_id` and `evidence_class`
(`status` defaults to `proposed`), and `transition` requires `item_id` and
`new_status`. The ledger retains its status/class and reversal-evidence guards.
Legacy raw single-op JSON objects keep working under their existing payload ID.
Multiple `json` blocks and empty batches are refused. A turn with no operations
uses an ordinary reply rather than an empty proposal.

The proposal is one ask for the whole turn. When it answers a driver ask, use
`tap reply <id> --expect-reply --kind proposal -f <turn.md>` to settle that inbound
and request one response. Otherwise use `tap send <driver> --ask --kind proposal
-f <turn.md>`. The driver replies once with the per-op fold receipt plus its
substantive response or terminal. A continuing response uses `--expect-reply`;
a terminal does not. There is no second acknowledgement or one-receipt-per-op loop.

The driver saves the complete canonical payload under
`threads/<tid>/proposals/<id>.md`, keeping its frontmatter. `fold.sh <tid>
<proposal-file>… --by <driver>` verifies the copy's body, from, kind and from_team against the
canonical `path`, then derives time from the matching courier `.placed` receipt's
high-resolution mtime. Neither a supplied `at` nor a chosen payload ID proves
freshness. A damaged copy is repaired by recopying the canonical bytes.

The fold applies ops **in array order** through the same ledger guard, stopping
the payload at the first malformed or rejected op. Each successful op stamps
`<payload-id>#<zero-based-index>` as its ledger `source_msg_id` and its bookmark in
`processed_payload_ids`. `#` cannot occur in a TAP payload ID. Evidence still names
the original message, never an op bookmark, and a batch cannot cite itself as new
reversal evidence. A whole-payload bookmark is written only once every op applied.
The fold receipt names each applied, rejected, malformed or skipped op; an
unattempted tail remains pending and the fold exits nonzero.

When `peers` is declared the fold also preflights the batch. Two senders moving
one item to different statuses in one invocation, or a payload contradicting an
event folded after the payload was placed, is a `CONFLICT`: none of those ops applies, each is reported with the other senders'
positions, and they stay pending; like a rejected op, a conflict stops its payload's
ordered tail. The driver adjudicates with its own transition citing both op keys,
runs `dispose.sh <tid> <payload>#<i> --reason <text> --by <driver>` for each
conflicted op, and re-folds so the tails resume. The reason lands in
`threads/<tid>/dispositions.ndjson` before the op's bookmark, and `fold.sh` and
`is-converged.sh` read both, so a crash between the two writes still recovers.
`dispose.sh` disposes only an op a fold has refused (fold records each rejected or
conflicted op in `threads/<tid>/refusals.ndjson` before reporting it), holds the
saved copy to fold's provenance bar (body, from, kind and from_team equal to the
canonical payload, with its placed receipt), refuses a blank reason, and every
reader validates each record (this thread, this driver, the op's payload, a reason;
disagreeing records for one op fail loud). Disposing closes processing of one op, never the
finding behind it; a duplicate add whose content already landed under another
sender's id is disposed the same way, and its tail resumes on re-fold. When `peers`
is declared, an `add` must use the sender's `<alias>-` prefix and a sender outside
the map cannot add. A thread without `peers` keeps free-form ids and
last-writer-wins, exactly as before: every n-party rule is switched on by `peers`.

This is ordered partial application, not a rollback transaction. Re-folding uses
both the validated ledger source stamps and the bookmark file, so a crash after
append but before saving the file does not duplicate an op. A state-dependent
rejection can resume when its prerequisite is satisfied. A malformed canonical
body remains a failure to repair or escalate; do not delete or mark it complete.
`is-converged.sh` checks these same per-op markers: a closed ledger with an
unapplied tail is still open, and an unreadable proposal is an error.

## If a peer goes quiet

Check the pending message and the peer's actual progress. A draft or an
active turn can explain a delay. For a confirmed stuck delivery, follow
[transport recovery](../../tap/references/transport-and-migration.md).
Nudge once. After an uncertain effect or no progress, inspect and escalate
instead of sending more keys. Keep the request open until the peer answers
or the driver records a coverage decision. Silence never counts as agreement.

## Termination (deterministic; driver-only)

Each cycle the **driver** bumps the round (`round-count.sh <tid> --increment --by <me>`), then runs `is-converged.sh <tid> <round-cap> --by <me>`:

- exit 0 (converged: ledger drained AND no unprocessed proposal) → account for participation (SKILL.md § n peers), then send the terminal `converged` naming the artifact version to every peer (a reply to each open ask, a note otherwise), then stop.
- exit 2 (cap reached, items still open) → assemble a `decision_packet` (see `decision-packet.md`) and send it to every peer; stop. Never silently give up.
- exit 1 (open) → continue: fold any pending proposals, reply once and follow [Between turns](#between-turns).
- exit 3 (ERROR) → a non-driver tried to enumerate convergence, or thread state is unreadable — an unreadable ledger, or an unapplied proposal that cannot be parsed. Fail loud, never treat as OPEN: an unreadable proposal is a teammate's disposition that has not been recorded, and converging over it discards their dissent. Repair it and re-fold at the same path and id; if it cannot be repaired, ask the sender to re-send, and if neither is possible escalate it as a `human_decision`. **Deleting the file is not a disposition** — it is the same content loss the bookmark-on-failure defect caused, spelled differently, and it leaves no record that a proposal existed.

`is-converged.sh` defaults `round-cap` to 8 when the argument is omitted; pass an explicit cap (`--round-cap N` at the skill boundary) to tune it. Resolve a concrete cap before heavy use.

## Always send the terminal message (L8)

The **driver** converges and MUST send the terminal `converged`/`decision_packet`. Otherwise a peer keeps polling a drained thread with no signal to stop — the exact "30-min, moving on" false-unresponsive failure this convergence engine exists to kill.
