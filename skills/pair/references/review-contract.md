# The review contract

Adapted from obra/superpowers `subagent-driven-development` (MIT). Either seat can review.
The same guidance applies when the driver reviews a partner's work.

**Where this file lives.** Run `tap help skill pair` and open
`references/review-contract.md` next to the returned canonical SKILL.md. This
works for clone and archive installs on every host. Native-plugin and flat-host
discovery wrappers resolve that canonical file; their own directories do not
carry these references. In the source checkout, this file is
`skills/pair/references/review-contract.md`.

After a merge that changes this file, clone installs refresh through
`./install.sh --sync` from the primary checkout. Archive installs upgrade through
the release bootstrap. Editing harness discovery directories by hand is not an update.

## Review as a partner

Read the brief and spec to understand who needs this, what must hold, and which choices are
still open. The driver tracks coverage across units. Report a missed requirement whenever
you find one. Skip the line-by-line compliance report.

Start with the named range and form your own view before reading the builder's explanation.
Follow the change into callers, stored data, and tests wherever the behavior depends on them.
Spend your time on the questions likeliest to change the work.

**What input, state, or timing breaks it?** Trace a concrete failure through the code.
A migration can work on every new row and still corrupt an old one on replay. A field can
move to a new column and fall off the log redaction list. A test can pass even when you
remove the guard it claims to exercise. Try the case that would prove your suspicion wrong.

**What would the next maintainer trip over?** Show where a future edit could go wrong and
sketch a simpler way to express the same behavior. Two copies of a timeout rule might
already disagree on zero. Explain what a shared rule would buy and which differences matter.

**Does the plan still make sense?** Ask about a choice as soon as the implementation gives
you a reason to doubt it. For example, “Why retry the entire job when only the receipt write
failed? That sends the invoice twice. Could we retry the receipt alone?” Invite the builder
to explain a constraint you may have missed. If the plan itself requires a defect, flag it as
Important and identify the decision that needs to change. Take scope changes to the driver.

Read the builder's report next. Check the commands and output, including RED/GREEN evidence
when requested. Recompute the claims the conclusion rests on and check what the measurement
actually counts. Inspect the relevant CI results when available. Name any evidence you could
not verify and how it affects your verdict.

## Report the result

Lead with the most consequential finding. Give its severity, location, triggering case,
consequence, and a proposed fix. Include a short trace or test when it helps the builder
reproduce the problem. Distinguish an open design question from a demonstrated defect.

Critical and Important findings block approval. Use Important for a missed requirement,
incorrect behavior, a check that proves nothing, or a maintenance hazard serious enough to
stop the merge. Minor suggestions are optional. Skip personal taste.

End with **Approved** or **Needs fixes** for the named range. A clean review can be short.
Say what you tried to break and why it held. Distinguish code you traced from tests you ran.

For example, a review of a job queue might read like this.

> **Approved** for `BASE..HEAD`. I traced two workers trying to claim one job.
> The conditional update returns a row only to the winner. I also ran the test
> that drops the acknowledgement. The retry produced just one invoice.

When a requirement spans units, tell the driver what you couldn't establish. A driver who
builds shares the resolution and gets the reviewer's acknowledgement before closing the unit.
A driver who reviews records the evidence directly. A gap either seat demonstrates enters
the fix loop.

## Where else to look

What changes with a hundred times as much data? A query that returns one page
at a time might still sort all matching rows for every page.

For a manual step, what will the operator actually see? If their SQL client
shows only the last result, a final count can hide the list of rows to repair.

Look for a case the diff never mentions. Trace a named safeguard to the point where it
actually prevents failure. If a fix trades speed for consistency, check what happens to
latency as well. For a count, check the denominator, any cap on results, and whether the
reader can tell how the number was measured.

For research, analysis, and documents, challenge the reasoning and check the cited sources.
Trace every number in a generated artifact to a computed value, compare it with the rendered
output, and check that no subset exceeds its total. A generator can be correct while a
published table still contains yesterday's numbers.

## Re-review the fix

Use the same brief, the previous findings, and the fix range. For each finding, report
**ADDRESSED** or **NOT ADDRESSED** with file and line evidence. Try the original failure
again. Mark it ADDRESSED only when the fix rules out that failure. Report any new breakage
introduced by the fix and give a verdict for that range.
Record unrelated observations separately so they don't extend the round.
