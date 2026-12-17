// process-ancestry.ts — the process-row oracles shared by the caller-pane walk
// (context.ts, `ps -o ppid= -o tty= -p <pid>`) and every pane-ownership proof
// that asks "is this pid under that pane's pane_pid" (`ps -o ppid= -p <pid>`,
// the ancestry walk's own spelling), each with the libproc fallback for a
// sandbox that cannot exec ps at all (tap-21bdj).

import { spawnSync } from "node:child_process";
import { libprocParentPid, libprocRow } from "./proc-row";
import { reportingMemo, reportingMemoActive } from "./invocation-memo";
import { IDENTITY_PROBE_TIMEOUT_MS, REGISTRY_MAX_BUFFER } from "./spawn";

/** A process's parent pid and controlling tty, as `ps` spells them. */
export interface ProcessRow { ppid: string; tty: string }

const PROBE_OPTIONS = { timeout: IDENTITY_PROBE_TIMEOUT_MS, killSignal: "SIGKILL" as const };

const reportingRows = reportingMemo<Map<number, ProcessRow> | "timeout" | null>();

function timedOut(error: Error | undefined): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT";
}

/** Cold reports only ask for this process and its ancestors. Reading those
 * rows from libproc avoids formatting the tty of every process on the Mac.
 * Fall back as a unit: never splice a partial climb onto a later ps table. */
function callerRows(): Map<number, ProcessRow> | null {
  const rows = new Map<number, ProcessRow>();
  let pid = process.pid;
  while (pid > 1) {
    if (rows.size >= 64 || rows.has(pid)) return null;
    const raw = libprocRow(pid);
    if (!raw) return null;
    const [ppid, tty] = raw.split(" ");
    if (!ppid || !tty) return null;
    rows.set(pid, { ppid, tty });
    pid = Number(ppid);
  }
  return rows;
}

function reportingProcessRow(pid: number, env: NodeJS.ProcessEnv): ProcessRow | null | undefined {
  const rows = reportingRows(env.PATH ?? "", () => {
    // Keep PATH-selected ps wrappers authoritative, including custom tty maps.
    if (process.platform === "darwin" && Bun.which("ps", { PATH: env.PATH }) === "/bin/ps") {
      const native = callerRows();
      if (native) return native;
    }
    const result = spawnSync("ps", ["-Ao", "pid=,ppid=,tty="], { encoding: "utf8", env, maxBuffer: REGISTRY_MAX_BUFFER, ...PROBE_OPTIONS });
    if (timedOut(result.error)) return "timeout";
    // Preserve the kernel fallback when a sandbox cannot spawn ps.
    if (result.error) return null;
    const table = new Map<number, ProcessRow>();
    if (result.status !== 0) return table;
    for (const line of result.stdout.split("\n")) {
      const fields = line.replace(/^[ \t]+|[ \t]+$/g, "").split(/[ \t]+/);
      if (fields.length === 3 && /^\d+$/.test(fields[0]!) && /^\d+$/.test(fields[1]!))
        table.set(Number(fields[0]), { ppid: fields[1]!, tty: fields[2]! });
    }
    return table;
  });
  if (rows && rows !== "timeout") return rows.get(pid) ?? null;
  const raw = libprocRow(pid);
  if (!raw) return rows === "timeout" ? undefined : null;
  const [ppid = "", tty = ""] = raw.split(/[ \t]+/);
  return { ppid, tty };
}

/**
 * The first `ps` record for PID, or null when no record could be read.
 *
 * Bash's IFS, not JavaScript's `\s`. `read -r ppid tty _` splits on the
 * default IFS -- space, tab, newline -- and NOTHING else, while JS `\s` also
 * matches NBSP, U+2000-200A, U+202F, U+205F, U+3000 and U+FEFF. A `ps` row
 * separated by NBSP therefore gave Bash an unusable parent pid (refused) and
 * gave a `\s` split a plausible pid/tty pair (accepted). That divergence was
 * harmless while every non-`ok` answer was `null`; it stopped being harmless
 * the moment one of those answers became positive outside evidence that
 * licenses attach (review, P2).
 *
 * Mirror the incumbent's STRUCTURE, not just its splitting. It guards on the
 * raw row being empty (`[ -n "$row" ]`), then field-splits; a row with only
 * one field therefore leaves `tty` EMPTY, and empty is in the walk's skip set
 * (`""|"?"|"??"|"-"`), so it falls through to the parent-pid check and refuses
 * there. Treating a missing second field as "no row at all" reports the wrong
 * refusal for a row that was read perfectly well -- found by a reviewer's NBSP
 * specimen, which produces exactly that row.
 *
 * Three separate Bash behaviours, and getting two of them right is not enough
 * (review, P2 twice):
 *
 *   `row="$(ps ...)"`            command substitution strips TRAILING
 *                                newlines and nothing else -- a leading
 *                                blank line survives and is meaningful.
 *   `[ -n "$row" ]`              the emptiness guard is on the whole row.
 *   `read -r ppid tty _ <<<`     consumes exactly ONE LINE, then splits it
 *                                on IFS (space, tab) with leading and
 *                                trailing IFS whitespace stripped.
 *
 * Splitting the entire stdout on whitespace matched the IFS CHARACTERS while
 * destroying the RECORD BOUNDARY, so `1\nfaketty` was read as the pair
 * `1 faketty` -- two separate records fused into one plausible observation,
 * which then answered a positive `outside`. The boundary is load-bearing
 * exactly because the walk's one positive answer grants authority.
 *
 * `ps` that cannot run at all (a sandbox forbids exec of setuid binaries)
 * falls back to the OS process table.
 */
/** Undefined means a timed-out probe and no independent kernel answer. */
export function processRow(pid: number, env: NodeJS.ProcessEnv = process.env): ProcessRow | null | undefined {
  if (reportingMemoActive()) return reportingProcessRow(pid, env);
  const row = spawnSync("ps", ["-o", "ppid=", "-o", "tty=", "-p", String(pid)], { encoding: "utf8", env, ...PROBE_OPTIONS });
  const kernel = row.error ? libprocRow(pid) : null;
  if (timedOut(row.error) && kernel === null) return undefined;
  const raw = (row.error ? kernel ?? "" : row.stdout ?? "").replace(/\n+$/, "");
  if (!raw) return null;
  const firstRecord = raw.split("\n", 1)[0] ?? "";
  const fields = firstRecord.replace(/^[ \t]+|[ \t]+$/g, "").split(/[ \t]+/);
  return { ppid: fields[0] ?? "", tty: fields[1] ?? "" };
}

/**
 * The parent pid alone, as the ancestry walk has always asked for it:
 * `ps -o ppid= -p <pid>`. This is a DIFFERENT spelling from `processRow`'s
 * `-o ppid= -o tty=` on purpose. The two questions have two callers with two
 * failure modes, and the identity fixtures rely on telling them apart: the
 * re-registration smoke's `ps` stub delegates exactly the ancestry spelling to
 * the real `ps` while answering the tty-aware walk with a canned outside row,
 * so a rebind from the seat's own pane proves ancestry while the caller pane
 * stays unobservable. Folding the ancestry proof onto the tty-aware row made
 * that proof read the canned row and refuse every self-attested rebind (full
 * gate on c40af9e16). The libproc fallback still answers when `ps` cannot run.
 */
function readParentPid(pid: number, env: NodeJS.ProcessEnv): string | undefined {
  const row = spawnSync("ps", ["-o", "ppid=", "-p", String(pid)], { encoding: "utf8", env, ...PROBE_OPTIONS });
  if (row.error) {
    const parent = libprocParentPid(pid);
    return parent === null ? undefined : String(parent);
  }
  const raw = row.status === 0 ? row.stdout ?? "" : "";
  const first = (raw.replace(/\n+$/, "").split("\n", 1)[0] ?? "").replace(/^[ \t]+|[ \t]+$/g, "");
  return first.split(/[ \t]+/)[0] ?? "";
}

export function parentPid(pid: number, env: NodeJS.ProcessEnv = process.env): string {
  return readParentPid(pid, env) ?? "";
}

export type AncestryState = "descendant" | "not-descendant" | "unobservable";

/** Keep unavailable ancestry distinct from a completed negative walk. */
export function ancestryState(pid: number, ancestor: string, env: NodeJS.ProcessEnv = process.env): AncestryState {
  if (!/^\d+$/.test(ancestor)) return "not-descendant";
  let current = pid;
  for (let i = 0; i < 64; i++) {
    if (String(current) === ancestor) return "descendant";
    const parent = readParentPid(current, env);
    if (parent === undefined) return "unobservable";
    if (!/^\d+$/.test(parent)) return "not-descendant";
    const ppid = Number(parent);
    if (ppid <= 1 || ppid === current) return "not-descendant";
    current = ppid;
  }
  return "unobservable";
}

/** Boolean ownership proofs remain fail-closed on unavailable ancestry. */
export function pidHasAncestor(pid: number, ancestor: string, env: NodeJS.ProcessEnv = process.env): boolean {
  return ancestryState(pid, ancestor, env) === "descendant";
}
