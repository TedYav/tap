---
name: pair
description: "Pair two agents so one writes and the other reviews each change independently."
argument-hint: '[partner-handle] [plan-path] [who builds]'
allowed-tools: 'Bash, Read, Grep, Glob, Edit, Write, Skill'
# Either seat may hold the writer token, so the grant covers writing. What scopes
# it is the token contract in the body — not this list. Removing Edit/Write would
# disarm the builder and encode a read-only partner this contract does not have.
---

# Pair — two seats, one writer

> Adapted from obra/superpowers `subagent-driven-development` (MIT). See
> `docs/solutions/best-practices/what-a-pairing-partner-catches.md` for examples.

The **builder** writes each unit. The **reviewer** looks for a way to break it, suggests a
simpler design where one would help, and challenges choices that look wrong now that the code
exists. Either seat can spot a flaw in the plan. Raise it while the other seat can still use
the insight. Evidence settles disagreements. Only one seat writes at a time.

Over code the builder executes the plan and the reviewer reviews each unit. Over a research pass, an
analysis, or a document, a unit is whatever the builder publishes and the reviewer can independently
recompute.

## Who drives

The **driver** is the seat that received the request to pair and invites the other, its **partner**.
It owns the plan, the unit order, the rounds and the closeout. Which of the two roles it takes is
settled at the start:

- **The driver builds (the default).** The driver executes the plan and its partner reviews each
  unit.
- **The driver reviews.** The driver plans, hands each unit to its partner to build, reviews what
  comes back, and sends edit requests until the unit holds. Use it when the request says so ("you
  drive, your partner implements"): typically a stronger planning seat paired with a cheaper or
  faster builder.

**The driver's opening message names both roles.** A partner told only "pair with X" cannot tell
which side it holds, so the invitation says who builds and who reviews. When the partner builds, the
same message grants it the writer token and carries the first unit's brief; the partner loads the
builder's contract and starts on that grant. A driver that builds starts as before.

A driver that reviews also owns the builder's inputs. It writes each unit's brief, sizes the unit to
the builder it has, and answers the builder's escalations. When a builder cannot converge, re-scope
the unit, take the pen under the token rule below, or ask for a different builder; do not send the
same seat back at the same task unchanged.

Every rule below is keyed to builder and reviewer, so it reads the same whichever seat drives.

## What each seat loads

Both seats run `tap help skill tap` and read the returned file for the all-seat
transport floor, which is not waivable. The reviewer loads this
skill's review contract: run `tap help skill pair`, then open
`references/review-contract.md` next to the returned canonical SKILL.md. The builder
opens `references/builder-brief.md` there for the report contract — commands and output, RED/GREEN
observations, status, durable report file — that the review consumes. A driver that reviews opens
both: the same file says how to construct the dispatch it sends its builder. Resolve these siblings
from the canonical file, not a native-plugin or flat-host discovery wrapper. The partner does not
load the driver's loop: those mechanics are not the partner's to carry.

**If the question is *what should we do* rather than *is this right*, use `tap help skill discuss`:** a driver and
its peers converging until a ledger drains. Pairing sustains production, and its deliverable is the
artifact rather than the agreement.

## One writer

**One seat writes the pair’s work product at a time.** Pass custody explicitly when the partner takes the pen. Review an immutable range to keep the verdict attributable; CI’s separate checkout does not freeze authoring.

Which seat is not fixed. The builder holds the token while it builds: a driver that builds starts
with it, and a driver that reviews grants it in its opening message. Custody follows the passable writer token described by
`tap help skill drive`, and the TAP message that
passes it is the record. Bounce-with-proposal is the cheap default; take the token when applying a fix
beats describing it.

**Review obligation follows the token inversely: whoever did not write a diff reviews it.** Otherwise
passing the token is how a change reaches the tree unreviewed.

**A read-only review of a range needs no checkout.** `git show BASE:path`, `git show HEAD:path`, and
`git diff BASE..HEAD` read the shared object store, so a reviewer that only reads needs no worktree of
its own.

**A review that recomputes — tests, type-check, mutants, generators — runs in a checkout the writer is
not moving.** Tests, generators, formatters, and builds touch files, and git's index and status are
worktree-global — a reviewer recomputing in the builder's tree is a second writer by another name. The
normal shape is a detached, locked review worktree at the range head (`git worktree add --detach
--lock --reason 'pair review in progress' <path> <HEAD-sha>`) — a tree on some other branch tests
different bytes and can confirm or reject a unit it never saw. If the pair genuinely shares one
checkout, the all-seat skill owns announcement and serialization.

**The review worktree installs its own dependencies.** Install what the check needs inside the review
worktree with the repository's own install. Use the local package cache when available, and let the
normal install fetch anything missing; from a warm cache it usually takes seconds. Never symlink or
hardlink the writer's dependency directories into it: a package-manager command run there, `exec`
included, can rewrite files through the links, leaving the writer's tools pointing at a tree about to
be deleted, or running the wrong tree's code under a test.

**The reviewer reaps that worktree in its closeout, after the last verdict.** Run
`git worktree unlock <path>`, then `tap worktree check <path>` and act on the verdict. `reclaim` licenses
`git worktree remove <path>` — the checkout only, never branch deletion. `keep`, `hold`, or `refuse`
leaves the tree in place: report the check line instead of overriding it. Quote the check line, path,
and head in the closeout. A review tree left behind without that report is a finding against the
reviewer: every abandoned tree is one more entry the next `git worktree list` reader has to rule out,
and a stale tree that gets reused reviews the wrong bytes.

## The rounds

**Share the goal and constraints.** Both seats read the spec. The driver tracks requirements
across units. Give the reviewer room to ask whether the proposed approach serves the goal.
A bounded unit needs no plan read-back. Send a plan first for a new role, subsystem or one-way
door under AGENTS.md. Resolve only decisions the unit depends on before writing it.

**A review is triggered by a named range, never by a message arriving.** Over code: `BASE..HEAD` as
commit SHAs, from a BASE recorded before the unit. Otherwise: a durable artifact path plus a content
hash the reviewer can recompute. Both give the same property — the two seats can prove they hold the
same bytes. "Almost done" is not a trigger.

**Invite a challenge.** Name the goal, constraints, and open questions. Leave the verdict and
severity to the reviewer. A useful invitation might read like this.

> I'm building the import. Review BASE..HEAD against the attached brief. What could break on
> replay? Where would a future change be easy to get wrong? If the code gives you reason to
> question the plan, tell me what you'd change and why.

**Send the review request with `reply=expected`.** Name the unit, range or path and hash,
and whether this is a review or re-review. Include the brief, the builder's report, and
the review package (commits, stat, and diff) or enough information to regenerate it.
For a re-review, include the previous findings or their payload ID. Put material from a
private workspace in the message body so the reviewer can use it after the checkout is gone.

**Pin each unit for review.** The builder may build independent work while the reviewer reviews a committed range. Track each unit’s base and findings, and integrate dependent changes after the relevant findings are resolved. Honor an explicit one-unit-in-flight assignment when one was given.

**Ask early when a choice puzzles you.** Explain what prompted the question and what the
answer would change. A finding names a concrete consequence and proposes a correction.
Include your own figures where you computed them.

## Verification

**Recompute load-bearing claims — and audit their definitions.** Derive the number yourself rather
than reading the sentence that describes it; then check each headline claim's *operationalization*
against the code that computes it. A perfectly reproducible number can be wrong: re-running the
instrument confirms it forever, and only reading the instrument against the claim catches it.
Load-bearing is decidable — everything with a script, plus every number the summary leads with.

**Inspect the CI receipt at the final head.** Use isolated focused probes where needed.
Flag missing commands or output for checks the builder claims to have run.

## Disagreement, and the cap

- **A spec miss or a Critical or Important finding holds the unit open.** If you disagree,
  record a `Ruling:` with the evidence and keep the issue in scope. Only an ADDRESSED verdict,
  withdrawal by the reviewer who raised it, or the cap exit below closes it.
- Non-blocking taste — ordering, naming, a judgement call missing no spec line — is the driver's. A
  driver that builds **proceeds under a stated assumption on the record**: *proceeding on X; one word
  and I unwind it.* A driver that reviews may request the change, and the request spends a round like
  any other.
- **The pair loop caps at three rounds** — a round here is a real send and reply, not a subagent
  dispatch. **Three is the cap whenever the reviewer is a seat in the pair**; five stands only where the
  reviewer is a dispatched subagent, which is the
  cheap, stateless, and context-free case that pays for two extra rounds. At the cap, an unresolved blocking spec or design dispute goes to the leader, or to whoever asked for the pair, as a design
  question; a *new* blocker arriving at the cap stops for replanning instead, because it is a
  convergence problem and not a disagreement anyone is having.

## The whole-diff approval

The reviewing seat, driver or partner, can give the whole-diff approval when all three conditions
hold.

- It wrote none of the diff. If it took the pen, even for one fix, the gate goes to another seat.
- It is the reviewer the repository's rules ask for, such as a different model family from the
  builder. Where those rules ask for more, they win.
- It reads the whole diff once more at the final head, after the last fix. Adding up its unit
  verdicts is not that read.

At the end of the plan, the reviewer checks the interfaces between units and covers them in any
whole-diff approval it gives.

When both seats helped make a risky decision, the driver can also ask someone outside
the discussion to read the finished stack against the goal. A fresh reader may question
a limit the pair takes for granted. If every run starts with the newest jobs and stops
after the same 100 failures, when does an older job get a turn?

## Composition

Use `tap help skill drive` for writer-token custody and plan execution,
`tap help skill tap` for both seats' transport floor, and `tap help skill discuss`
for the discussion shape. A second *writer* is not a bigger pair: use
`tap help skill lead` for conducting two lanes.
