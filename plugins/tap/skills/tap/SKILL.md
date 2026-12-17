---
name: tap
description: "Use TAP to coordinate agents, keep messages moving, and hand off work safely."
argument-hint: '[plan-path]'
allowed-tools: 'Bash, Read, Grep, Glob, Edit, Write'
---

Before anything else, run `tap help skill tap`, read the returned SKILL.md and follow it. Everything that came with this invocation, flags and free text alike, is that skill's input: do not act on any of it until its instructions say how and when. Resolve all relative references from that canonical file's directory, never from this wrapper.
