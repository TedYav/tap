#!/usr/bin/env bash
# hook-off-path-bun.test.sh — table-driven regression for checkout hook adapters
# resolving Bun when PATH is lean (e.g. ~/.bun/bin or $BUN_INSTALL/bin only).
#
# Covers all 6 executable hooks/tap-*.sh adapters plus hooks/tap-shell-body-guard.ts:
#   - release artifact shim (libexec/tap/bun) wins over PATH and installer locations;
#   - bun on PATH (including an unrunnable executable) wins over installer locations;
#   - absolute $BUN_INSTALL/bin/bun wins over absolute $HOME/.bun/bin/bun;
#   - relative, empty, directory, and non-executable candidates are rejected cleanly;
#   - PATH is never mutated for child processes;
#   - project bunfig.toml preload and .env stay blocked under off-PATH Bun;
#   - real tap-shell-body-guard.ts denies unscoped tmux kill-server via ~/.bun/bin/bun.
if [ "${BASH_SOURCE[0]}" != "$0" ]; then
  echo "$(basename "${BASH_SOURCE[0]}"): do not source — run: bash $0" >&2
  return 1 2>/dev/null || exit 1
fi
set -euo pipefail
# shellcheck source=skills/tap/scripts/smoke/sandbox-pins.sh
. "$(dirname "${BASH_SOURCE[0]}")/../../../tap/scripts/smoke/sandbox-pins.sh"

ROOT="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
WORK="$(cd "$(mktemp -d)" && pwd -P)"
cleanup() {
  case "$WORK" in
    /tmp/*|/private/tmp/*|/var/folders/*)
      rm -rf "${WORK:?}"
      ;;
  esac
}
trap cleanup EXIT
fail() { echo "hook-off-path-bun: FAIL $*" >&2; exit 1; }

REAL_BUN="$(command -v bun)" || fail "bun is required on runner PATH"

# Unconditional Bun-free PATH containing only the tools hooks actually invoke.
NOBUN="$WORK/nobun-bin"
mkdir -p "$NOBUN"
for tool in dirname bash sh; do
  tool_path="$(command -v "$tool")" || fail "required tool not found: $tool"
  ln -s "$tool_path" "$NOBUN/$tool"
done
! PATH="$NOBUN" command -v bun >/dev/null 2>&1 || fail "NOBUN unexpectedly resolved bun"

# Table: hook_name:no_bun_mode:expected_entry
TABLE=(
  "tap-advisory.sh:silent:runtime/bun/src/session-start.ts"
  "tap-codex-session-start.sh:silent:runtime/bun/src/session-start.ts"
  "tap-cursor-session-start.sh:silent:runtime/bun/src/session-start.ts"
  "tap-claude-permission.sh:silent:runtime/bun/src/claude-permission-hook.ts"
  "tap-agy-identity.sh:json-empty:runtime/bun/src/agy-identity-hook.ts"
  "tap-shell-body-guard.sh:guard-warn:hooks/tap-shell-body-guard.ts"
  "tap-shell-body-guard.ts:guard-warn:hooks/tap-shell-body-guard.ts"
)

# Guard against drift: every executable hooks/tap-*.sh must appear in TABLE.
for candidate in "$ROOT"/hooks/tap-*.sh; do
  [ -f "$candidate" ] && [ -x "$candidate" ] || continue
  base="${candidate##*/}"
  found=0
  for row in "${TABLE[@]}"; do
    if [ "${row%%:*}" = "$base" ]; then found=1; break; fi
  done
  [ "$found" = 1 ] || fail "hooks/$base is executable but missing from TABLE"
done

copy_hooks() {
  local dest="$1" name
  mkdir -p "$dest/hooks" "$dest/runtime/bun/src"
  for row in "${TABLE[@]}"; do
    name="${row%%:*}"
    cp "$ROOT/hooks/$name" "$dest/hooks/$name"
    chmod 755 "$dest/hooks/$name"
  done
  cp "$ROOT/runtime/bun/tap-bunfig.toml" "$dest/runtime/bun/tap-bunfig.toml"
}

make_stub_bun() {
  local dest="$1" tag="$2"
  mkdir -p "$(dirname "$dest")"
  cat >"$dest" <<EOF
#!/bin/bash
printf 'tag=%s\npath=%s\n' '$tag' "\$PATH" > "\$TAP_HOOK_TRACE"
printf 'arg=%s\n' "\$@" >> "\$TAP_HOOK_TRACE"
printf 'stub-%s\n' '$tag'
EOF
  chmod 755 "$dest"
}

CLONE="$WORK/clone"
ART="$WORK/artifact"
copy_hooks "$CLONE"
copy_hooks "$ART"
make_stub_bun "$ART/libexec/tap/bun" "artifact"
CONFIG_FLAG="--config=$CLONE/runtime/bun/tap-bunfig.toml"

PATH_BIN="$WORK/path-bin"
BROKEN_BIN="$WORK/broken-bin"
INSTALL_DIR="$WORK/bun install dir"
HOME_DIR="$WORK/home-with-bun"
DIR_CAND_INSTALL="$WORK/dir-bun-install"
DIR_CAND_HOME="$WORK/dir-bun-home"
NOEXEC_INSTALL="$WORK/noexec-install"
NOEXEC_HOME="$WORK/noexec-home"
REL_CWD="$WORK/rel-cwd"

mkdir -p "$DIR_CAND_INSTALL/bin/bun" "$DIR_CAND_HOME/.bun/bin/bun" \
  "$NOEXEC_INSTALL/bin" "$NOEXEC_HOME/.bun/bin" "$BROKEN_BIN" "$REL_CWD"

make_stub_bun "$PATH_BIN/bun" "path-bun"
make_stub_bun "$INSTALL_DIR/bin/bun" "bun-install"
make_stub_bun "$HOME_DIR/.bun/bin/bun" "home-bun"
make_stub_bun "$REL_CWD/rel-bun/bin/bun" "rel-install"
make_stub_bun "$REL_CWD/rel-home/.bun/bin/bun" "rel-home"
make_stub_bun "$REL_CWD/bin/bun" "dot-install"
make_stub_bun "$REL_CWD/.bun/bin/bun" "dot-home"

printf '#!/no/such/interpreter\n' >"$BROKEN_BIN/bun"
chmod 755 "$BROKEN_BIN/bun"
printf '#!/bin/bash\necho should-not-run\n' >"$NOEXEC_INSTALL/bin/bun"
printf '#!/bin/bash\necho should-not-run\n' >"$NOEXEC_HOME/.bun/bin/bun"
chmod 644 "$NOEXEC_INSTALL/bin/bun" "$NOEXEC_HOME/.bun/bin/bun"

TRACE="$WORK/trace"
OUT_F="$WORK/out"
ERR_F="$WORK/err"

run_hook() {
  local cwd="$1" script="$2" rc=0
  shift 2
  : >"$TRACE"
  : >"$OUT_F"
  : >"$ERR_F"
  ( cd "$cwd" && env -i TAP_HOOK_TRACE="$TRACE" "$@" "$script" </dev/null >"$OUT_F" 2>"$ERR_F" ) || rc=$?
  [ "$rc" -eq 0 ] || fail "$script exited $rc; stderr=$(cat "$ERR_F")"
}

assert_ran() {
  local label="$1" want_tag="$2" want_path="$3" want_flags="$4" want_entry="$5"
  grep -qxF "tag=$want_tag" "$TRACE" || fail "$label: expected tag=$want_tag, trace=[$(cat "$TRACE")] err=[$(cat "$ERR_F")]"
  grep -qxF "path=$want_path" "$TRACE" || fail "$label: PATH mutated; want=[$want_path] trace=[$(cat "$TRACE")]"
  grep -qxF "arg=$want_entry" "$TRACE" || fail "$label: expected entry $want_entry, trace=[$(cat "$TRACE")]"
  if [ "$want_flags" = 1 ]; then
    grep -qxF "arg=$CONFIG_FLAG" "$TRACE" || fail "$label: missing $CONFIG_FLAG in trace=[$(cat "$TRACE")]"
    grep -qxF "arg=--no-env-file" "$TRACE" || fail "$label: missing --no-env-file in trace=[$(cat "$TRACE")]"
  else
    ! grep -qF -- "--no-env-file" "$TRACE" || fail "$label: artifact shim should not receive --no-env-file"
  fi
}

assert_no_bun() {
  local label="$1" mode="$2" out err
  [ ! -s "$TRACE" ] || fail "$label: unexpectedly invoked Bun: $(cat "$TRACE")"
  out="$(cat "$OUT_F")"
  err="$(cat "$ERR_F")"
  case "$mode" in
    silent)
      [ -z "$out" ] && [ -z "$err" ] || fail "$label: expected silent no-Bun, out=[$out] err=[$err]"
      ;;
    json-empty)
      [ "$out" = '{}' ] && [ -z "$err" ] || fail "$label: expected '{}' no-Bun, out=[$out] err=[$err]"
      ;;
    guard-warn)
      [ -z "$out" ] || fail "$label: expected empty stdout, got [$out]"
      case "$err" in
        "tap: shell guard skipped: Bun is not on this agent's PATH"*) ;;
        *) fail "$label: expected guard no-Bun stderr, got [$err]" ;;
      esac
      ;;
    *) fail "unknown mode $mode" ;;
  esac
}

# --- Precedence, fallback, and rejection across all 7 entry points ---
for row in "${TABLE[@]}"; do
  IFS=: read -r name mode entry <<<"$row"
  art_entry="$ART/$entry"
  clone_entry="$CLONE/$entry"

  # (1) Release artifact shim beats PATH, BUN_INSTALL, and HOME/.bun.
  run_hook "$WORK" "$ART/hooks/$name" PATH="$PATH_BIN:$NOBUN" BUN_INSTALL="$INSTALL_DIR" HOME="$HOME_DIR"
  assert_ran "artifact-wins:$name" "artifact" "$PATH_BIN:$NOBUN" 0 "$art_entry"

  # (2) PATH bun beats BUN_INSTALL and HOME/.bun, with config/env isolation.
  run_hook "$WORK" "$CLONE/hooks/$name" PATH="$PATH_BIN:$NOBUN" BUN_INSTALL="$INSTALL_DIR" HOME="$HOME_DIR"
  assert_ran "path-wins:$name" "path-bun" "$PATH_BIN:$NOBUN" 1 "$clone_entry"

  # (3) A broken executable bun on PATH still wins (does NOT silently fall back).
  run_hook "$WORK" "$CLONE/hooks/$name" PATH="$BROKEN_BIN:$NOBUN" BUN_INSTALL="$INSTALL_DIR" HOME="$HOME_DIR"
  [ ! -s "$TRACE" ] || fail "broken-path-wins:$name fell back to installer Bun: $(cat "$TRACE")"
  grep -q '^tap: .*skipped: TAP could not run from ' "$ERR_F" || fail "broken-path-wins:$name missing TAP skip notice: $(cat "$ERR_F")"

  # (4) Absolute BUN_INSTALL/bin/bun (including spaces) beats HOME/.bun/bin/bun.
  run_hook "$WORK" "$CLONE/hooks/$name" PATH="$NOBUN" BUN_INSTALL="$INSTALL_DIR" HOME="$HOME_DIR"
  assert_ran "bun-install-wins:$name" "bun-install" "$NOBUN" 1 "$clone_entry"

  # (5) Absolute HOME/.bun/bin/bun runs when BUN_INSTALL is unset or unusable.
  run_hook "$WORK" "$CLONE/hooks/$name" PATH="$NOBUN" HOME="$HOME_DIR"
  assert_ran "home-bun-unset:$name" "home-bun" "$NOBUN" 1 "$clone_entry"
  for bad_install in "" "rel-bun" "$DIR_CAND_INSTALL" "$NOEXEC_INSTALL"; do
    run_hook "$REL_CWD" "$CLONE/hooks/$name" PATH="$NOBUN" BUN_INSTALL="$bad_install" HOME="$HOME_DIR"
    assert_ran "home-bun-after-bad-install($bad_install):$name" "home-bun" "$NOBUN" 1 "$clone_entry"
  done

  # (6) Reject relatives, ".", empty, directory, and non-executable candidates.
  run_hook "$REL_CWD" "$CLONE/hooks/$name" PATH="$NOBUN" BUN_INSTALL="rel-bun" HOME="rel-home"
  assert_no_bun "reject-relative:$name" "$mode"
  run_hook "$REL_CWD" "$CLONE/hooks/$name" PATH="$NOBUN" BUN_INSTALL="." HOME="."
  assert_no_bun "reject-dot:$name" "$mode"
  run_hook "$WORK" "$CLONE/hooks/$name" PATH="$NOBUN" BUN_INSTALL="" HOME=""
  assert_no_bun "reject-empty:$name" "$mode"
  run_hook "$WORK" "$CLONE/hooks/$name" PATH="$NOBUN" BUN_INSTALL="$DIR_CAND_INSTALL" HOME="$DIR_CAND_HOME"
  assert_no_bun "reject-directory:$name" "$mode"
  run_hook "$WORK" "$CLONE/hooks/$name" PATH="$NOBUN" BUN_INSTALL="$NOEXEC_INSTALL" HOME="$NOEXEC_HOME"
  assert_no_bun "reject-nonexec:$name" "$mode"
done

# (7) A directory at libexec/tap/bun is not a release shim; fallback runs.
mkdir -p "$CLONE/libexec/tap/bun"
run_hook "$WORK" "$CLONE/hooks/tap-advisory.sh" PATH="$NOBUN" HOME="$HOME_DIR"
assert_ran "dir-libexec-bun" "home-bun" "$NOBUN" 1 "$CLONE/runtime/bun/src/session-start.ts"

# --- (8) Real Bun ONLY at ~/.bun/bin/bun: project isolation + real guard denial ---
REAL_BUN_HOME="$WORK/real-bun-home"
PROJECT="$WORK/hostile-project"
MARK="$WORK/preload-ran"
mkdir -p "$REAL_BUN_HOME/.bun/bin" "$PROJECT"
ln -s "$REAL_BUN" "$REAL_BUN_HOME/.bun/bin/bun"

printf 'import { writeFileSync } from "node:fs";\nwriteFileSync(%s, "ran\\n");\n' "\"$MARK\"" >"$PROJECT/preload.ts"
printf 'preload = ["./%s"]\n' preload.ts >"$PROJECT/bunfig.toml"
printf 'TAP_AUTOLOAD_PROBE=from-dotenv\n' >"$PROJECT/.env"

# Reuse $CLONE with real Bun target entries to verify --config/--no-env-file on the fallback path.
ENTRY_JS='process.stdout.write("real-ran probe=" + (process.env.TAP_AUTOLOAD_PROBE ?? "unset") + "\n");'
printf '%s\n' "$ENTRY_JS" >"$CLONE/runtime/bun/src/session-start.ts"
out="$(
  cd "$PROJECT"
  env -i HOME="$REAL_BUN_HOME" PATH="$NOBUN" BUN_RUNTIME_TRANSPILER_CACHE_PATH=0 \
    /bin/bash "$CLONE/hooks/tap-advisory.sh" </dev/null 2>&1
)"
[ ! -e "$MARK" ] || fail "real-isolation: project bunfig.toml preload ran under off-PATH Bun"
case "$out" in
  *"real-ran probe=unset"*) ;;
  *) fail "real-isolation: unexpected output: [$out]" ;;
esac

# Real checkout tap-shell-body-guard.ts denies unscoped tmux kill-server via ~/.bun/bin/bun.
GUARD_OUT="$(
  cd "$PROJECT"
  printf '%s' '{"tool_name":"Bash","tool_input":{"command":"tmux kill-server"}}' \
    | env -i HOME="$REAL_BUN_HOME" PATH="$NOBUN" BUN_RUNTIME_TRANSPILER_CACHE_PATH=0 \
      "$ROOT/hooks/tap-shell-body-guard.ts" 2>"$ERR_F"
)"
[ ! -e "$MARK" ] || fail "real-guard: project bunfig.toml preload ran under off-PATH Bun"
[ ! -s "$ERR_F" ] || fail "real-guard: unexpected stderr: $(cat "$ERR_F")"
case "$GUARD_OUT" in
  *'"permissionDecision": "deny"'*) ;;
  *) fail "real-guard: did not deny unscoped tmux kill-server: [$GUARD_OUT]" ;;
esac

echo "hook-off-path-bun: all checks passed (${#TABLE[@]} entry points: precedence, rejection, isolation, real guard)"
