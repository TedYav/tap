# Structured failures and JSON output — source part 5 of 7

> Normative TAP v0.23 source fragment. Search the group index for adjacent parts.

<!-- tap-source id=source-0101 start=676835 end=677604 sha256=27491eaabca530ac498278f307b2bf7b84c3b2735480cc34d64eada13ee967ae fragment=5/7 transform=wrapper_prefix -->
<!-- TAP_SOURCE_BYTES_BEGIN -->
Successful warnings are exempt from the failure-line rule: malformed-payload warnings in `poll`/`outstanding`, registry/info warnings from `register`, and `doctor` report warnings are not `error_class` lines when the command is otherwise reporting state. A complete `poll` or `outstanding` scan exits `0`, including an empty scan (CLI-EXIT-0).

**Incomplete forwarding discovery.** Both commands skip a departed team's missing registry. If an enrolled registry is present but unreadable, or another discovery error prevents a complete scan, they exit `1` and print the diagnostic on stderr. JSON returns `ok: false` and an `incomplete` array of diagnostic strings alongside the available `pending` or `outstanding` rows. Human output prints the available rows and suppresses the empty-state line. An unresolved route grants no access to its payload. Other seats can still see their own mail.

`--json` is explicit opt-in; no TTY detection changes structure. It is supported on `whoami`, `send`, `poll`, `outstanding`, `team`, `register`/`in`, `health`, `admin dashboard`, `admin refresh`, `admin retire`, `admin rebuild-registry`, `doctor`, `init`, and `peek`. On ordinary failures with `--json`, stdout contains `{"ok":false,"error_class":"...","action":"...",...}` and nothing is written to stderr. Success/status shapes are:

