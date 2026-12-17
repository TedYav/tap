---
name: calibrate-gc
description: "Consolidate old model notes when tap calibrate recommends a cleanup."
argument-hint: '[reason or evidence pointers]'
allowed-tools: Bash, Read, Grep, Glob, Edit, Write
---

Before anything else, run `tap help skill calibrate-gc`, read the returned SKILL.md and follow it. Everything that came with this invocation, flags and free text alike, is that skill's input: do not act on any of it until its instructions say how and when. Resolve all relative references from that canonical file's directory, never from this wrapper.
