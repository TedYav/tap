---
title: What a pairing partner catches
date: 2026-08-27
category: best-practices
module: skills/pair
problem_type: best_practice
component: development_workflow
severity: high
applies_when:
  - "a second seat re-runs a count and is about to accept it because the number matched"
  - "a generated artifact is rebuilt after its first review"
  - "a search hit is about to stand in for a mechanism"
  - "a review is about to start from a message saying work is going well, or from a tree that still has later edits"
tags:
  - pairing
  - review
  - verification
---

# What a pairing partner catches

These examples explain the review questions in
`skills/pair/references/review-contract.md`. The driver uses the invitation in
`skills/pair/SKILL.md` to give the reviewer room to challenge the plan.

## Re-running a script does not audit the definition

The same script produces the same number, including when the number answers a
different question than the claim. A substring test counts every mention. A
starts-with test counts the events. Matching the first count only shows that
the script is stable.

## A rebuilt artifact can carry a number that no longer exists

A literal pasted into a generator survives the rebuild and still prints the
old figure. Every number in a generated artifact comes from a computed
variable. After a rebuild, check that no part is larger than the whole it
belongs to. That defect is not in the first draft, so the first review cannot
see it.

## How a round stays short

- Ask about a design choice early, while the builder can use the answer.
- Lead with the most consequential finding and propose a correction. Say what
  you tried that held up, especially when the review is clean.
- Check outstanding findings and new breakage in the fix range on the next round.

## Read across the ranges

Looking across state, persistence, and display can find a defect that each
green suite missed. Check those connections again at the final head. The
whole-diff approval rules in `skills/pair/SKILL.md` determine who can sign off.

## A search hit is not a built mechanism

A search for the fix's name also matches a file that names the fix without
containing it. A precise description of the fix tells the reader what to expect,
so they stop at the first artifact that matches. Trust that description less.
Write the check from the claim's wording, not from the artifact you expect
to find.

The same shape appears in a checker that only proves a line is non-blank, and
in a probe that proves what the code does and not what the write-up said.

## Review a named range

Review the named range. A working tree can already contain the next unit's
edits. A later reader can reproduce a pair of commit SHAs or check a saved
artifact against its hash, even after a restart.
