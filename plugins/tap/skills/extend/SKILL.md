---
name: extend
description: "Customize how TAP works. Check settings first, then edit your local copy if needed."
argument-hint: '[what the person wants TAP to do]'
allowed-tools: 'Bash, Read, Grep, Edit, Write'
---

Before anything else, run `tap help skill extend`, read the returned SKILL.md and follow it. Everything that came with this invocation, flags and free text alike, is that skill's input: do not act on any of it until its instructions say how and when. Resolve all relative references from that canonical file's directory, never from this wrapper.
