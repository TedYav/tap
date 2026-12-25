// The restart list records identities, never launch recipes. Only the current
// acting registry can supply those, and the normal launchers recheck at claim.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { observeCallerIdentity, TapError } from "./context";
import { teamContext } from "./crew-lifecycle";
import { captureRegisteredProcess, fenceCrewLifetime, stopCrewProcess, validateCrewProcess, type CrewProcess } from "./crew-lifetime";
import { isCrew, linkedCrew, pausedCrew, crewReminder } from "./crew-ownership";
import { activeHarness, resumeRetainedCrew } from "./crew-resume";
import { atomicWrite } from "./fsatomic";
import { validToken } from "./ids";
import { globalRegistryPath, loadGlobalRegistry } from "./index-home";
import { chooseDown, confirmDown, diagnoseDown, renderDown, type DownMode, type DownRow, type Target } from "./machine-down-preview";
import { Notices } from "./launcher/catalog-notices";
import { PhaseProgress } from "./progress";
import { InvocationError } from "./launcher/invocation";
import { callerHasTty, callerOwnsForegroundTty, promptYesNo } from "./launcher/prompt";
import { ensureTmuxServer } from "./launcher/tmux-bootstrap";
import { LaunchInterrupted, resumeSelectedSeat, validateSeatUp, withLaunchSignals } from "./launcher/transaction";
import { assertSharedStopCleared, quiesceSharedSession } from "./opencode-shared-stop";
import { readProcessTable } from "./observe";
import { scratchOnlyGuard } from "./out-retire";
import { acquirePathLock, acquireRegistryLock } from "./panelock";
import { loadCurrentRegistry, saveRegistry, seatMap, type Seat } from "./registry";
import { acquireResetMutationLock, assertResetUnfenced, markResetGenerationReused } from "./reset";
import { liveSeat, seatSnapshot } from "./seat-stop";
import { upEnv, validateDurable } from "./seat-updown";
import { SelectorError, assertActingRegistryMatches, assertSelectionCurrent, selectCaller, type Selection } from "./selector";
import { withStartupTrace } from "./startup-trace";
import { physicalSocketPath } from "./tmux";

type Verb = "down" | "up";
type Pin = Target & { handle: string; identity: string };
type Plan = { pin: Pin; selection: Selection; row: Seat; proof?: CrewProcess; extraPanes?: string[]; shared?: string; stopOnly?: string };
const name = (p: Target) => p.handle === null ? p.team : `${p.team}/${p.handle}`;
const detail = (e: unknown) => (e instanceof TapError ? e.detail : e instanceof Error ? e.message : String(e)).replace(/[\r\n]+/g, " ");
function refuse(message: string, action = "tap help admin down"): never {
  throw new TapError(1, "machine_power_refused", action, message);
}

function pinFor(selection: Selection, handle: string, row: Seat, stopOnly = false): Pin {
  const team = selection.team;
  // A rejected SessionStart can leave the older conversation ID on the row.
  if (!stopOnly && ((row.identity_capture_result as Seat | undefined)?.decision === "quarantined" || row.identity_quarantine_reason
    || row.quarantined_harness_session_id || row.quarantined_transcript_path))
    refuse(`${team}/${handle} has a quarantined conversation identity`, "tap team doctor");
  if (row.status === "pending" || row.launch_token || row.launch_id)
    refuse(`${team}/${handle} is launching`, "wait for launch to finish");
  if (!validToken(handle) || typeof row.instance !== "string" || !row.instance)
    refuse(`${team}/${handle} lacks a stable seat identity`, "tap team doctor");
  if (!stopOnly && (typeof row.harness_session_id !== "string" || !row.harness_session_id))
    refuse(`${team}/${handle} has no saved conversation ID`, "tap team doctor");
  const identity = createHash("sha256").update(JSON.stringify([selection.registryLocationReal, selection.rootReal,
    row.instance, row.harness, row.harness_session_id, row.crew_owner, row.crew_owner_instance])).digest("hex");
  return { team, handle, crew: isCrew(row), identity };
}

function checkPin(pin: Pin, selection: Selection, row?: Seat, stopOnly = false): asserts row is Seat {
  if (!row || isCrew(row) !== pin.crew || pinFor(selection, pin.handle, row, stopOnly).identity !== pin.identity)
    refuse(`${name(pin)} changed since selection`, "inspect the retained roster before retrying");
}

function pendingList(path: string, socket: string): { pending: Pin[]; stopOnly: Pin[]; stopping: string } {
  let doc;
  try { doc = JSON.parse(readFileSync(path, "utf8")); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { pending: [], stopOnly: [], stopping: "" };
    refuse(`cannot read restart list ${path}`, "inspect the restart list");
  }
  if (!Array.isArray(doc?.pending) || !Array.isArray(doc.stopOnly ?? [])) refuse(`invalid restart list ${path}`);
  const pins: Pin[] = [...doc.pending, ...(doc.stopOnly ?? [])];
  if (pins.some((p: Pin) => !p || typeof p.team !== "string" || !validToken(p.team)
    || typeof p.handle !== "string" || !validToken(p.handle) || typeof p.crew !== "boolean" || !/^[a-f0-9]{64}$/.test(p.identity))
    || new Set(pins.map(name)).size !== pins.length) refuse(`invalid restart list ${path}`);
  if (pins.length && doc.socket !== socket) refuse(`restart list belongs to another tmux socket`, "select the original socket");
  return { pending: doc.pending, stopOnly: doc.stopOnly ?? [], stopping: pins.length && typeof doc.stopping === "string" ? doc.stopping : "" };
}

function select(team: string): Selection {
  const s = selectCaller({ cwd: process.cwd(), explicitTeam: team, verbClass: "lifecycle" });
  scratchOnlyGuard(process.env, "machine power would touch", s.busHome, "tap");
  assertResetUnfenced(s.busHome, "machine power");
  assertActingRegistryMatches(s);
  return s;
}

function collectDown(socket: string, blocked: (target: Target, error: unknown) => void, progress?: PhaseProgress): Plan[] {
  // Index, server and caller are shared evidence. Local refusals below must not
  // hide the independently checkable targets in the rest of the fleet.
  progress?.update("Scanning TAP teams and live panes…");
  const index = loadGlobalRegistry();
  if (index.marker !== "live") refuse("no readable machine index", "tap teams");
  const snapshot = seatSnapshot(), caller = observeCallerIdentity(process.env, true);
  if (caller.state === "unobservable") refuse("cannot verify the calling pane", "run tap admin down from outside tmux");
  // Share classification only within this observation. stop() still takes a
  // fresh process table and validates the selected generation under lock.
  const processes = readProcessTable();
  const plans: Plan[] = [], claimed = new Set<string>(), duplicate = new Set<string>();
  for (const [team, entry] of Object.entries(index.doc!.teams as Record<string, Seat>)) {
    if (entry?.state === "historical") continue;
    progress?.update(`Scanning TAP teams · ${team}`);
    let selection: Selection, rows: Record<string, Seat>;
    try {
      selection = select(team);
      rows = seatMap(loadCurrentRegistry(selection.registryLocation));
    } catch (error) {
      blocked({ team, handle: null, crew: false }, error);
      continue;
    }
    for (const [handle, row] of Object.entries(rows)) {
      try {
        if (row.delivery === "poll") continue;
        if (row.status === "pending" || row.launch_token) refuse("is launching", "wait for launch to finish");
        if (row.server_socket && row.server_socket !== socket) {
          if (row.status === "active") refuse("uses a different tmux socket", "inspect tap teams --seats");
          continue;
        }
        if (!snapshot.panes.some(p => p.id === row.pane_id) || (row.server_epoch && row.server_epoch !== snapshot.epoch)) continue;
        progress?.update(`Scanning TAP teams · ${team}/${handle}`);
        const proof = captureRegisteredProcess(team, handle, row);
        if (!proof) continue;
        if (claimed.has(proof.crewPane)) {
          duplicate.add(proof.crewPane);
          refuse("pane is claimed by multiple seats", "tap team doctor");
        }
        // A known crew pane with a missing conversation is not an unrelated bystander.
        claimed.add(proof.crewPane);
        if (caller.state === "inside" && caller.paneId === proof.crewPane) refuse("cannot stop the calling pane", "run tap admin down from outside the seats");
        if (row.status !== "active" || row.server_socket !== proof.serverSocket || !activeHarness(proof, row, processes))
          refuse("has no unique active harness binding", "tap team doctor");
        if (!isCrew(row)) validateDurable(row, handle, team, "down");
        plans.push({ pin: pinFor(selection, handle, row, true), selection, row, proof });
      } catch (error) { blocked({ team, handle, crew: isCrew(row) }, error); }
    }
  }
  return plans.filter(plan => {
    const { pin, proof } = plan;
    if (duplicate.has(proof!.crewPane)) {
      blocked(pin, new TapError(1, "duplicate_pane", "tap team doctor", "pane is claimed by multiple seats"));
      return false;
    }
    const extra = snapshot.panes.filter(p => p.session === plan.row.session && !claimed.has(p.id));
    if (!pin.crew && extra.length) {
      plan.extraPanes = extra.map(p => p.id);
      plan.shared = `shares its session with other panes (${plan.extraPanes.join(", ")})`;
    }
    return true;
  }).sort((a, b) => Number(b.pin.crew) - Number(a.pin.crew));
}

async function resume(plan: Plan, dryRun: boolean, scripts: string, signal: AbortSignal): Promise<string> {
  const { pin, selection: s, row } = plan;
  const doc = loadCurrentRegistry(s.registryLocation);
  checkPin(pin, s, seatMap(doc)[pin.handle]);
  assertSharedStopCleared(s.rootReal, row);
  if (pin.crew) {
    const ctx = teamContext(pin.team, false);
    if (ctx.registryPath !== s.registryLocation) refuse("crew registry changed");
    const result = await resumeRetainedCrew(ctx, pin.handle, row,
      { dryRun, owners: [], replace: false, json: true, target: name(pin) }, scripts, signal);
    if (!result.ok) refuse(result.detail || result.outcome, result.action);
    if (plan.proof && result.outcome !== "already_live") refuse("crew changed during preview");
    return result.outcome;
  }
  validateDurable(row, pin.handle, pin.team, "up");
  if (!plan.proof && liveSeat(row, String(row.session), seatSnapshot())) {
    const proof = captureRegisteredProcess(pin.team, pin.handle, row);
    if (!proof || row.status !== "active" || row.status_reason || !activeHarness(proof, row)) refuse("live seat is not ready");
    return "already_live";
  }
  if (dryRun) {
    // Down only checks whether a later launch is possible. Keep launcher
    // notices on the launch path, while validation failures still block down.
    const notices = plan.proof ? new Notices(() => {}) : undefined;
    await validateSeatUp(s, pin.handle, row, doc, upEnv(s), scripts, notices);
    return "would_resume";
  }
  await resumeSelectedSeat(s, pin.handle, row, upEnv(s), signal, scripts, "machine");
  return "resumed";
}

function stop({ pin, selection: s, proof, stopOnly }: Plan): string {
  const reset = acquireResetMutationLock(s.busHome, "tap admin down", undefined, "shared");
  try {
    const lock = acquireRegistryLock(s.registryLocation);
    if (!lock) refuse(`${pin.team} registry is busy`);
    try {
      assertSelectionCurrent(s, lock);
      const doc = loadCurrentRegistry(s.registryLocation), row = seatMap(doc)[pin.handle];
      checkPin(pin, s, row, !!stopOnly);
      if (!proof || row.status !== "active" || row.pane_id !== proof.crewPane || row.session !== proof.crewSession
        || row.server_epoch !== proof.serverEpoch || row.server_socket !== proof.serverSocket
        || !validateCrewProcess(proof) || !activeHarness(proof, row)) refuse("pane changed after preview");
      if (pin.crew) fenceCrewLifetime({ team: pin.team, registryPath: s.registryLocation }, pin.handle, row);
      quiesceSharedSession(row, s.rootReal, pin.handle);
      markResetGenerationReused(s.busHome, "tap admin down");
      const result = stopCrewProcess(proof);
      if (result.outcome !== "stopped") refuse(result.detail, "inspect the pane before retrying");
      row.status = "suspended"; row.status_reason = "session_stopped";
      saveRegistry(s.registryLocation, doc);
      return stopOnly ? "stopped_without_resume" : "stopped";
    } finally { lock.release(); }
  } finally { reset.release(); }
}

export async function machinePower(verb: Verb, argv: string[], scripts: string): Promise<number> {
  const allowed = ["--dry-run", "--json", "--yes", "--skip-blocked"];
  if (verb === "down") allowed.push("--stop-blocked");
  if (argv.includes("--stop-blocked") && argv.includes("--skip-blocked"))
    throw new TapError(1, "usage_error", "tap help admin down", "choose either --skip-blocked or --stop-blocked");
  const unexpected = argv.find(arg => !allowed.includes(arg));
  if (unexpected !== undefined) throw new TapError(1, "usage_error", `tap help admin ${verb}`, `unexpected argument '${unexpected}'`);
  try { return await runPower(verb, argv, scripts); }
  catch (error) {
    if (error instanceof LaunchInterrupted) return error.exitCode;
    if (error instanceof TapError) throw error;
    throw new TapError(1, "machine_power_refused", `tap help admin ${verb}`, detail(error));
  }
}

type DownEntry = DownRow & { plan?: Plan };

// Resolve the normal and explicit stop choices against ONE census. A key
// can narrow that set but never authorizes a seat that arrived after preview.
async function inspectDown(socket: string, saved: ReturnType<typeof pendingList>, considerLoss: boolean,
  scripts: string, signal: AbortSignal, progress?: PhaseProgress): Promise<DownEntry[]> {
  const entries: DownEntry[] = [];
  const blocked = (pin: Target, error: unknown) => {
    signal.throwIfAborted();
    const action = error instanceof TapError || error instanceof SelectorError ? error.action : undefined;
    entries.push({ pin, kind: "protected", reason: detail(error), action });
  };
  const candidates = collectDown(socket, blocked, progress);
  for (const [index, plan] of candidates.entries()) {
    progress?.update(`Checking resume settings ${index + 1}/${candidates.length} · ${name(plan.pin)}`, index === 0);
    signal.throwIfAborted();
    const { pin, extraPanes } = plan;
    try {
      const retryLoss = saved.stopOnly.find(p => name(p) === name(pin));
      if (saved.stopping) {
        const prior = retryLoss ?? saved.pending.find(p => name(p) === name(pin));
        if (plan.proof?.serverEpoch !== saved.stopping || !prior || prior.identity !== pin.identity)
          refuse("seat or server changed after an incomplete stop", "tap admin up --dry-run");
        if (retryLoss && !considerLoss) refuse("retry requires consent to stop without resume", "tap admin down --stop-blocked");
      }
      if (plan.shared && !considerLoss) refuse(plan.shared, "move unrelated panes before tap admin down");
      try {
        if (retryLoss) refuse("previously approved without resume");
        await resume(plan, true, scripts, signal);
      } catch (error) {
        signal.throwIfAborted();
        if (!considerLoss || !plan.proof || (saved.stopping && !retryLoss) || !(error instanceof InvocationError
          || error instanceof TapError && error.errorClass === "machine_power_refused")) throw error;
        const current = seatMap(loadCurrentRegistry(plan.selection.registryLocation))[pin.handle];
        checkPin(pin, plan.selection, current, true);
        assertSharedStopCleared(plan.selection.rootReal, current);
        plan.stopOnly = pin.crew && !linkedCrew(current)
          ? `no durable owner link. Record retained for inspection or tap crew remove ${name(pin)}`
          : detail(error);
      }
      entries.push({ pin, plan, extraPanes, kind: plan.stopOnly ? "loss" : plan.shared ? "shared" : "ready",
        reason: plan.stopOnly ?? plan.shared, action: plan.shared ? "extra panes stay live" : undefined });
    } catch (error) { blocked(pin, error); }
  }
  return entries;
}

async function runPower(verb: Verb, argv: string[], scripts: string): Promise<number> {
  const dryRun = argv.includes("--dry-run"), json = argv.includes("--json") || process.env.TAP_JSON === "1", yes = argv.includes("--yes");
  const terminal = verb === "down" && !json && !!process.stdout.isTTY && !!process.stderr.isTTY && process.env.TERM !== "dumb";
  const interactive = terminal && !dryRun && !yes && callerHasTty() && callerOwnsForegroundTty();
  let mode: DownMode = argv.includes("--stop-blocked") ? "kill" : argv.includes("--skip-blocked") ? "skip" : "default";
  const socket = physicalSocketPath(), path = join(dirname(globalRegistryPath()), "machine-resume.json");
  const lock = dryRun ? null : acquirePathLock(path + ".lock", 0);
  if (!dryRun && !lock) refuse("another machine down/up is running");
  try {
    let { pending, stopOnly, stopping } = pendingList(path, socket);
    if (verb === "down" && pending.length && !stopping) refuse(`there is an unfinished restart list at ${path}`,
      `inspect with tap admin up --dry-run, then run tap admin up or move ${path} aside if abandoning the remaining entries`);
    const save = () => atomicWrite(path, JSON.stringify({ socket, pending, stopping, ...(stopping && stopOnly.length ? { stopOnly } : {}) }) + "\n");
    return await withLaunchSignals(async signal => {
      // Earlier releases also listed crews for up. They stay in their
      // registry for owner pickup; only a confirmed up consumes old pins.
      const deferred = verb === "up" ? pending.filter(pin => pin.crew) : [];
      if (verb === "up") pending = pending.filter(pin => !pin.crew);
      const plans: Plan[] = [];
      const results = new Map<string, Target & { outcome: string; detail?: string; action?: string }>();
      const blockers: string[] = [], warnings: string[] = [];
      const paused = new Map<string, string[]>();
      let attempted = false;
      const report = (pin: Target, outcome: string, why?: string, action?: string) => {
        const { team, handle, crew } = pin;
        const label = name(pin);
        results.set(JSON.stringify([team, handle]), { team, handle, crew, outcome, ...(why ? { detail: why } : {}), ...(action ? { action } : {}) });
        if (json || (terminal && !attempted)) return;
        const reason = why?.startsWith(label + " ") ? why.slice(label.length + 1) : why;
        const next = action === "tap team doctor" ? `run tap team doctor in the ${team} checkout` : action;
        const line = `  ${label}${crew ? " (crew)" : ""}  ${outcome}${reason ? " — " + reason : ""}${next ? " — " + next : ""}\n`;
        if (outcome === "refused" || outcome === "skipped") blockers.push(line);
        else if (outcome.startsWith("would_") && why) warnings.push(line);
        else (why ? process.stderr : process.stdout).write(line);
      };
      const finish = (cancelled = false) => {
        const rows = [...results.values()];
        const ok = !rows.some(r => ["refused", "skipped", "failed"].includes(r.outcome));
        if (json) process.stdout.write(JSON.stringify({ ok, verb, cancelled, results: rows, ...(paused.size ? { paused_crews: Object.fromEntries(paused) } : {}) }) + "\n");
        else if (!results.size) process.stdout.write(attempted ? "tap admin up: cleared the previous stop list.\n" : `tap admin ${verb}: nothing to ${verb === "down" ? "stop" : "resume"}\n`);
        else if (attempted && !ok) {
          const stopped = rows.filter(r => r.outcome.startsWith("stopped")).length;
          process.stderr.write(verb === "down"
            ? `tap admin down: stopped ${stopped}. Some panes may still be live. Check before restarting tmux.\n`
            : "tap admin up: incomplete. Failed or blocked entries remain saved. Retry tap admin up.\n");
        }
        return ok ? 0 : 1;
      };
      const cancel = () => {
        process.stdout.write("tap admin down: cancelled, nothing stopped.\n");
        return 0;
      };
      if (verb === "down") {
        let diagnosis = "";
        for (;;) {
          const progress = terminal && process.env.NO_COLOR === undefined ? new PhaseProgress() : undefined;
          let entries: DownEntry[];
          try {
            if (terminal && !progress) process.stderr.write("Scanning TAP teams and checking resume settings…\n");
            entries = await inspectDown(socket, { pending, stopOnly, stopping }, terminal || mode === "kill", scripts, signal, progress);
          } finally { progress?.stop(null); }
          if (terminal && entries.length) process.stdout.write(renderDown(entries, mode, dryRun));
          if (diagnosis) process.stdout.write("\n" + diagnosis);
          if (interactive && mode === "default" && entries.some(entry => entry.kind !== "ready")) {
            const choice = chooseDown(entries);
            if (choice === "exit") return cancel();
            if (choice === "doctor") {
              process.stdout.write("\nChecking blocked seats and refreshing the preview…\n");
              diagnosis = diagnoseDown(entries, select, signal);
              continue;
            }
            mode = choice;
          }
          if (!json && !terminal && entries.length)
            process.stdout.write("tap admin down: stop live TAP panes across teams (interrupts work and loses unsent input)\n");
          for (const { pin, plan, reason, action, kind } of entries) {
            if (plan && (kind === "ready" || mode === "kill")) {
              plans.push(plan);
              report(pin, plan.stopOnly ? "would_stop_without_resume" : "would_stop", reason, action);
            } else report(pin, mode === "default" ? "refused" : "skipped", reason, action);
          }
          break;
        }
      } else {
        if (!json && pending.length) process.stdout.write("tap admin up: resume saved conversations across teams\n");
        for (const pin of pending) {
          signal.throwIfAborted();
          try {
            const selection = select(pin.team);
            const rows = seatMap(loadCurrentRegistry(selection.registryLocation)), row = rows[pin.handle];
            checkPin(pin, selection, row);
            const children = pausedCrew(rows, pin.handle);
            if (children.length) paused.set(name(pin), children);
            const plan = { pin, selection, row };
            const outcome = await resume(plan, true, scripts, signal);
            plans.push(plan);
            report(pin, outcome);
          } catch (error) {
            signal.throwIfAborted();
            const action = error instanceof TapError || error instanceof SelectorError ? error.action : undefined;
            report(pin, mode === "skip" ? "skipped" : "refused", detail(error), action);
          }
        }
      }
      const halt = verb === "down" && mode === "default" && [...results.values()].some(r => r.outcome === "refused");
      const losses = plans.filter(plan => plan.stopOnly).length;
      if (blockers.length) {
        const summary = halt ? "nothing stopped" : `${plans.length} ready, blocked targets stay untouched`;
        process.stderr.write(`tap admin ${verb}: ${blockers.length} blocker${blockers.length === 1 ? "" : "s"}, ${summary}.\n${blockers.join("")}`);
        if (halt) process.stderr.write("  Use --skip-blocked to leave blocked targets running or --stop-blocked to stop verified panes even without resume. Preview with --dry-run.\n");
      }
      if (warnings.length) {
        const warning = losses ? `${losses} will stop without resume.` : "Unrelated panes stay live.";
        process.stderr.write(`tap admin down: ${warning} Check these panes before continuing.\n${warnings.join("")}`);
      }
      // An interrupted stop can consist solely of panes without recovery.
      // A confirmed up ends that retry even when there is nothing to launch.
      if (!json) for (const [owner, handles] of paused) process.stdout.write(`  ${owner} — ${crewReminder(handles)}\n`);
      const clearRetry = verb === "up" && (!!stopping || deferred.length > 0) && !pending.length;
      if (clearRetry && !json) process.stdout.write("tap admin up: no parent sessions to launch. Confirm to clear the previous stop list.\n");
      if (terminal && !dryRun && results.size && (halt || !plans.length))
        process.stderr.write("tap admin down: nothing stopped. Run tap admin down without flags to review blockers.\n");
      if (dryRun || (!plans.length && !clearRetry) || halt) return finish();
      if (!yes) {
        if (json || !callerHasTty() || !callerOwnsForegroundTty() || process.env.TERM === "dumb" || (verb === "down" && !terminal))
          refuse("machine-wide changes require confirmation", `tap admin ${verb}${mode === "kill" ? " --stop-blocked" : mode === "skip" ? " --skip-blocked" : ""} --yes`);
        if (verb === "down") {
          if (!confirmDown(plans.length, losses, results.size - plans.length)) return cancel();
        } else if (!promptYesNo("admin up", clearRetry ? "clear this stop list?" : "resume the listed conversations?", true)) return finish(true);
      }
      // Refuse once before any seat reservation if the operator hasn't restarted tmux.
      if (verb === "up") {
        if (!clearRetry) await ensureTmuxServer(process.env, { signal });
        stopping = "";
        save();
      } else if (!stopping) {
        // Save only recoverable identities before the first stop. A later retry
        // cannot reinterpret a loss as permission to resume another conversation.
        pending = plans.filter(plan => !plan.stopOnly).map(plan => plan.pin);
        stopOnly = plans.filter(plan => plan.stopOnly).map(plan => plan.pin);
        stopping = plans[0]!.proof!.serverEpoch;
        save();
      }
      attempted = true;
      for (const plan of plans) {
        signal.throwIfAborted();
        const { pin } = plan;
        try {
          const outcome = verb === "down" ? stop(plan) : await withStartupTrace(() => resume(plan, false, scripts, signal), undefined, scripts);
          if (verb === "up") { pending = pending.filter(p => p !== pin); save(); }
          report(pin, outcome, plan.stopOnly ?? plan.shared);
        } catch (error) { signal.throwIfAborted(); report(pin, "failed", detail(error)); }
      }
      if (verb === "down" && ![...results.values()].some(r =>
        ["failed", "skipped"].includes(r.outcome) && [...pending, ...stopOnly].some(p => p.team === r.team && (r.handle === null || p.handle === r.handle)))) {
        // Crews are part of the retry set only until down completes.
        // Leaving them pending would block the next down indefinitely.
        pending = pending.filter(pin => !pin.crew);
        stopping = "";
        save();
      }
      return finish();
    });
  } finally { lock?.release(); }
}
