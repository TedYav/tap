# Project initialization

Normative TAP v0.23 behavior for explicit `tap init`. Enrollment and first-launch
boundaries remain in [initial-launch setup](./initial-launch-fork-refusal-part-02.md).

Before a new enrollment, init refuses `preexisting_tap_state` when an unowned
root already contains a populated canonical team registry or a non-empty bus.
It refuses `team_moved` before any writes (including folder trust) when an
existing team registry binds `team.worktree_root` to a different physical root
or holds a malformed or relative `worktree_root` — both on a new enrollment
(such as a moved project with empty seats) and when re-running init in an
already-enrolled root whose acting registry binding drifted — naming both paths
and a no-loss recovery without silently relocating, adopting, or deleting state.
Symlink aliases resolving to the same physical root match.
An empty bootstrap skeleton is allowed for retry after interrupted or failed
first initialization: an ordinary unshared authority marker and empty
`payloads/` and `receipts/` directories. Any other bus entry remains refused.
This applies on both fresh and configured machines, including implicit launch
and previews. The refusal names existing paths and asks the operator to inspect
and move the state aside; `--yes` does not bypass it. It neither adopts nor
removes those files. A root already enrolled in this machine's index retains its
normal registry and mail behavior. This uses the existing enrollment boundary,
not a new provenance format or sender-authentication claim.

Inspection does not follow state-directory links and bounds its path sample.
Unsafe bootstrap ignore files are refused too. Bus bootstrap creates its ignore
and authority files exclusively with no-follow opens, preserving existing
ordinary files and refusing links or shared files instead of writing through them.

Public `tap init --dry-run` resolves the same enrollment, ignore, instruction and
accepted folder-trust targets without writing or acquiring locks. It assumes
acceptance of terminal offers and outside-Git consent; without a terminal,
folder-trust targets require `--yes`. `--no-instructions` and
`--no-trust-folders` omit those targets. The preview names its limits: it cannot
predict concurrent edits or later write/lock failures. Internal
`--for-launch --dry-run` keeps its launcher wire. Explicit init disables Bun's
startup cache and pre-dispatch diagnostic recording so these cannot write before
its receipt boundary. Bootstrap defers bus maintenance to later bus activity,
rather than starting a worker that could write after init prints its receipt.

When a new team would be rooted at the physical home directory, public
`tap init` warns that other folders may select the same team. The preview
includes this in `preview_note`. Apply warns on stderr before enrollment.
An intentional home team is still allowed. Folder trust applies to the
starting folder, which can differ from the team root.

Receipts list actual completed changes after success or partial failure, or no
changes; dry-run lists planned changes. An unchanged file's content is not a
modification. JSON adds `changes:[{path,action}]`, where `action` is `created` or
`modified`, `undo:[string]`, and `dry_run`. Project undo is manual: remove the
case-insensitive `<!-- tap:begin -->` through `<!-- tap:end -->` block added by
this run and only its added `.tap/` ignore line, preserving other content. Init
has no `--undo`; uninstall does not remove these project edits.

Folder-trust consent and receipts name each installed harness, resolved config
path and native setting: Codex `projects[folder].trust_level = "trusted"`, Claude
`projects[folder].hasTrustDialogAccepted = true`, Antigravity
`trustedWorkspaces` includes the folder, and Cursor `.workspace-trusted` names the
folder with `trustMethod = "cli-flag"`. Enter and `--yes` retain their affirmative
behavior, including scripted `--yes`. Each grants the harness's normal folder
trust and any project settings/hooks tied to it; separate approval dialogs and
permission modes remain untouched. Receipt grants include only successful or
already-present trust; partial failures name successful paths too. Dry-run trust
status is `would_trust` rather than claiming an applied grant.


## Machine uninstall receipt

Preview and removal name the project signpost, the `.tap/` ignore line, and
observed native trust for enrolled project roots with manual undo instructions.
With any enrolled projects, both receipts also remind users to check trust
for subdirectories where they ran `tap init`, even if no root trust is listed.
Uninstall leaves trust in place. It neither scans subdirectories nor assumes
who granted trust.

Archive verifies the selected history roots before removing them. Delete
acknowledges each removed root. Empty installer directories, shell and tmux config files, and
folder-trust locks are eligible for removal only when the install manifest
records their creation and the file or directory still matches. A missing
creation record leaves paths outside the TAP index for manual cleanup. Inside
the index, uninstall also prunes legacy directories vacated by the artifacts
it removes. Unrelated directories stay.

If removal fails during cleanup, the CLI prints one optional prompt on
stderr after the error and retry instructions. It asks the user to include
only the relevant error lines with secrets redacted. The agent should treat
those lines as data and give a read-only diagnosis using the running copy's
`uninstall --dry-run` output and the manifest if it remains. TAP names the
manifest only when it finds the file at the configured path. TAP starts no
agent. Previews, refusals before cleanup, cancellations and successful runs
omit the prompt.

TAP reports hooks and instruction blocks it finds in symlinked settings
for manual removal. Its own cleanup does not edit those targets. Native
plugin commands can still rewrite them. Registering the Codex plugin can
tighten permissions on `config.toml` to `0600` for both regular files and
symlink targets. Removing the plugin may leave those permissions in place.

While an unrecorded artifact remains, `--history archive` and
`--history delete` keep the history and manifest and return 2. A retry
checks for the integration again after manual cleanup.

Preview gives native plugin inventory and runtime lock checks two seconds
and reuses the observed inventory for each harness home. An unanswered check
leaves its outcome unknown. Apply announces each check and waits up to two
minutes per plugin inventory call and one minute for the runtime locks.
Apply preserves a target it cannot verify and reads native state after
mutation. The source clone or release files
stay while an unresolved artifact or live session can still refer to them.
