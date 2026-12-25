# Relaunch shorthands (`--context`, `--ponytail`)

`tap session relaunch` takes two shorthands on the single-seat and `--harness` forms. Each expands to overrides the seat already accepts through `--env` and the `--` tail, so it [persists the same way](seat-relaunch-tap-session-relaunch-v0-22-part-03.md).

- `--context <size>` takes digits with an optional case-insensitive `k` or `m` decimal suffix (`850k`, `1M` = 1000000, `1.5M`). Zero, negatives, junk and any size that is not a whole number refuse. On claude it passes `--autocompact <n>`, sets `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=95` and unsets `CLAUDE_CODE_AUTO_COMPACT_WINDOW` ([Claude's window](#claudes-window)). On codex it sets `-c model_context_window=<n> -c model_auto_compact_token_limit=<floor(n*95/100)>`.
- `--ponytail off|lite|full|ultra` sets `PONYTAIL_DEFAULT_MODE=<value>` on claude and codex. TAP does not detect the plugin, so the flag has no effect if ponytail is not installed.

**Before any effect.** The expansion runs against the resolved target before the census exclusions. Any other harness refuses (`launch_context_unsupported`, `launch_ponytail_unsupported`) with nothing replaced, so a batch never replaces some seats and then fails. Naming a shorthand's setting in the same command through `--env`, `--unset-env` or the `--` tail refuses `launch_arg_invalid`. Every clap spelling counts: `-c K=V`, `-cK=V`, `-c=K=V`, `--config K=V` and `--config=K=V`. On claude so does `--autocompact`, before a native `--`. A size under 100k on claude refuses `launch_arg_invalid` too. Repeating a shorthand follows the other single-value flags: the last one wins.

**Placement.** On claude, `--context` writes its size into every stored `--autocompact` value in place, in that copy's own spelling, so no token moves. If the stored tail has none, it adds one before the first native `--`. Codex's generated options are config, not tail text. They replace earlier stored assignments of their two keys in any of those spellings, so repeating `--context` never stacks pairs. They are inserted before the first native `--` of the composed tail, stored or typed, because codex reads anything after it as positional text. An ordinary `--` tail still only appends.

**Precedence.** The values beat preset and machine-policy values. On claude the seat's stored environment outranks policy, and the tail follows the preset's flag. On codex the tail follows the resume id, after the stored passthrough, and codex keeps the last `-c` for a key (observed on codex-cli 0.166.0). A preset's own assignment stays on the row, shadowed.

## Claude's window

Measured on Claude Code 2.1.356 unless noted.

- Claude gives a usable `CLAUDE_CODE_AUTO_COMPACT_WINDOW` priority over `--autocompact`. With the flag, `/autocompact` can still resize the seat; with a usable variable set, it changes nothing and says so. That is why `--context` passes the flag and unsets the variable.
- Claude uses the last `--autocompact` when it is repeated (2.1.346 and 2.1.356). Ordinary launches leave the seat's stored arguments alone. Only `--context` rewrites the stored window.
- The flag takes 100k or more, and reads a bare 100 to 1000 as thousands. `--context` always writes plain digits.
- `/autocompact` also saves the size for that model in the current Claude settings, so later sessions on those settings without the flag or a usable variable start on it.
- With `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=95` on the tested 1M model, `auto` means the full window instead of 400k. So does no size at all, unless one is saved for that model.
- A settings-file `env` block that sets a usable variable beats both the launch variable and the flag, so `--context` cannot resize that seat.

Limits:

- An `--autocompact` token right after `--system-prompt`, `--append-system-prompt`, `--name` or `-n` is that option's text, and `--context` leaves it alone. After any other option that takes a value, `--context` treats it as the flag, so it can rewrite that value and leave the size unchanged.
- An instruction that is only `--` (`-m --`) makes every later argument text, on claude and codex. That launch misses the size; the next relaunch applies it.
