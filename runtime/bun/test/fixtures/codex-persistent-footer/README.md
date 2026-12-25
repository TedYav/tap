# Codex 0.179.0 footer at `persistent` effort

Two `tmux capture-pane -e -J` captures of a 96-column Codex 0.179.0 seat holding one staged `tap nudge` message. Each is cut to the input box and the footer below it. The workspace name in the status row was replaced with a stand-in of the same width. Everything else, including escape sequences and trailing spaces, is as captured.

- `activity-and-warnings.ansi`: an idle seat. The last row is right-aligned: `∞ Persistent · ⚠ 7 warnings · f2 to view`.
- `wrapped-separator.ansi`: a working seat. The status row wraps before a separator, so its next row starts with `·`. The last row is `∞ Persistent (1m 27s)`.

Before the fix the reader recognized neither row. It gave up on the box and read the lower border and footer as typed text. `tap nudge`, `/compact` and ordinary mail to an `auto` seat then withheld Enter.
