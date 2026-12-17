import { promptChoice } from "./launcher/prompt";
import { loadCurrentRegistry, seatMap } from "./registry";
import type { Selection } from "./selector";
import { bindingDiffers, observeBinding } from "./team/doctor";
import { tmuxReadOnly } from "./tmux";

export type Target = { team: string; handle: string | null; crew: boolean };
export type DownRow = {
  pin: Target;
  kind: "ready" | "loss" | "shared" | "protected";
  reason?: string;
  action?: string;
  extraPanes?: string[];
};
export type DownMode = "default" | "skip" | "kill";

const clean = (value: string) => value.replace(/[\x00-\x1f\x7f-\x9f]/g, "?");
const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
const label = ({ team, handle }: Target) => handle === null ? team : `${team}/${handle}`;
const paint = (code: string, text: string) => process.env.NO_COLOR === undefined ? `\x1b[${code}m${text}\x1b[0m` : text;

export function renderDown(rows: DownRow[], mode: DownMode, dryRun: boolean): string {
  const teams = [...new Set(rows.map(row => row.pin.team))].sort();
  const colors = ["36", "35", "34", "96", "95", "94"];
  const ready = rows.filter(row => row.kind === "ready");
  const blocked = rows.filter(row => row.kind !== "ready");
  const lines = [
    "",
    paint("1", "tap admin down") + `   ${count(teams.length, "team")}   ` + paint("32", `${ready.length} ready`) + "   " + paint("33", `${blocked.length} blocked`),
    "Stopping panes interrupts work and loses unsent input. Crews stop first.",
  ];
  for (const [group, entries] of [["Ready", ready], ["Blockers", blocked]] as const) {
    if (!entries.length) continue;
    lines.push("", paint(group === "Ready" ? "1;32" : "1;33", `${group} (${entries.length})`));
    for (const [index, team] of teams.entries()) {
      const members = entries.filter(row => row.pin.team === team);
      if (!members.length) continue;
      lines.push("  " + paint("1;" + colors[index % colors.length], clean(team)));
      for (const { pin, kind, reason, action } of members) {
        const who = clean(pin.handle ?? "Whole team") + (pin.crew ? paint("2", " (crew)") : "");
        if (kind === "ready") { lines.push(`    ${who}`); continue; }
        const why = reason?.startsWith(label(pin) + " ") ? reason.slice(label(pin).length + 1) : reason;
        const consequence = kind === "protected" ? "protected" : mode === "skip" ? "skip"
          : kind === "loss" ? "no resume" : "extra panes stay live";
        const next = kind === "protected" && action ? ` — ${clean(action)}` : "";
        lines.push(`    ${who}  ${paint(kind === "loss" ? "1;31" : "33", consequence)} — ${clean(why ?? "")}${next}`);
      }
    }
  }
  if (dryRun) lines.push("", "Preview only. Nothing stopped.");
  return lines.join("\n") + "\n";
}

export function chooseDown(rows: DownRow[]): "skip" | "kill" | "doctor" | "exit" {
  const ready = rows.filter(r => r.kind === "ready").length;
  const losses = rows.filter(r => r.kind === "loss").length;
  const extra = rows.filter(r => r.kind === "shared").length + losses;
  const answer = promptChoice("admin down", "How should TAP handle blockers?", [
    ["s", "Skip", ready ? `Stop ${count(ready, "ready pane")} and leave blockers running` : "No ready seats", !ready],
    ["k", "Kill", extra ? `Include ${count(extra, "verified blocked pane")} (${losses} without resume)` : "No verified blockers to stop", !extra],
    ["d", "Doctor", "Diagnose blockers and refresh the preview without changes"],
    ["e", "Exit", "Leave everything running"],
  ], "e", { quit: "e", ignoreCase: true });
  return answer === "s" ? "skip" : answer === "k" ? "kill" : answer === "d" ? "doctor" : "exit";
}

export function confirmDown(total: number, losses: number, skipped: number): boolean {
  const warning = losses ? paint("1;31", ` ${losses} without resume.`) : "";
  const excluded = skipped ? ` ${skipped} skipped.` : "";
  return promptChoice("admin down", `Stop ${count(total, "pane")}?${warning}${excluded}`, [
    ["y", "Yes", "Stop the selected panes"],
    ["n", "No", "Leave everything running"],
  ], "n", { quit: "n", ignoreCase: true }) === "y";
}

/** Read the same pane-bound evidence as team doctor. A candidate still needs
 * the doctor's locked recheck and ownership census before it can be saved. */
export function diagnoseDown(rows: DownRow[], select: (team: string) => Selection, signal: AbortSignal): string {
  const lines: string[] = [];
  for (const { pin, kind, reason, action, extraPanes } of rows) {
    signal.throwIfAborted();
    if (kind === "ready") continue;
    const line = (text: string) => lines.push(`  ${paint("1;36", "Doctor — " + clean(label(pin)))}  ${clean(text)}`);
    try {
      const selection = select(pin.team);
      if (!pin.handle) { line("Checking team registration again in the refreshed preview."); continue; }
      const row = seatMap(loadCurrentRegistry(selection.registryLocation))[pin.handle];
      if (!row) { line("Seat is no longer registered."); continue; }
      for (const pane of extraPanes ?? []) {
        const info = tmuxReadOnly(["display-message", "-p", "-t", pane, "#{pane_id}\t#{session_name}\t#{pid}:#{start_time}\t#{pane_current_command}"]);
        const [id, session, generation, command] = info.stdout.trimEnd().split("\t");
        line(!info.code && id === pane && session === row.session && "srv:" + generation === row.server_epoch && command
          ? `${pane} runs ${command}. Move this pane or leave it running.` : `${pane} changed or could not be observed.`);
      }
      if (kind === "shared") continue;
      if (kind === "protected" && action !== "tap team doctor") { line([reason, action].filter(Boolean).join(" — ")); continue; }
      const observed = observeBinding(row, selection);
      if (observed.binding) {
        line(bindingDiffers(row, observed.binding)
          ? `Found a possible session binding. Check with tap team doctor --only session-binding in ${selection.rootReal}.`
          : "The live session matches the stored ID and transcript. Check the launch recipe.");
      } else line([observed.invalid ?? observed.checked ?? observed.reason, observed.next].filter(Boolean).join(" — "));
    } catch (error) { line(error instanceof Error ? error.message : "Could not check this seat."); }
  }
  return lines.join("\n") + "\n";
}
