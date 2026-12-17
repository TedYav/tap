---
user-invocable: false
name: outstanding
description: "Check which messages still need attention before you stop working."
argument-hint: '[me]'
allowed-tools: 'Bash'
role: maker
---

Before anything else, run `tap help skill outstanding`, read the returned SKILL.md and follow it. Everything that came with this invocation, flags and free text alike, is that skill's input: do not act on any of it until its instructions say how and when. Resolve all relative references from that canonical file's directory, never from this wrapper.
