import { createHash } from "node:crypto";
import { isDict } from "../spool-publication";
import { isCrew } from "../crew-ownership";
import { TapError } from "../context";

type Row = Record<string, unknown>;
export type DownRun = { id: string; at: string; observed?: string[] };
export type DownRecord = DownRun & { server_epoch: string; server_socket: string; boot_id: string; parents: string[] };
type Change = { before: unknown; after: DownRecord };

// Bind a membership and its registration, without duplicating a launch recipe.
// A resume can preserve an instance while replacing the registration.
export function parentKey(handle: string, row: Row): string {
  return createHash("sha256").update(JSON.stringify([handle, row.instance, row.session, row.registered_at,
    row.harness, row.harness_session_id, row.launch_witness, row.boot_id, row.server_epoch])).digest("hex");
}

export function readDownRecord(team: Row): DownRecord | undefined {
  const saved = team.last_down;
  if (saved === undefined) return;
  if (!isDict(saved) || !["id", "at", "server_epoch", "server_socket", "boot_id"].every(k => typeof saved[k] === "string" && saved[k])
    || !/^srv:\d+:\d+$/.test(String(saved.server_epoch)) || !String(saved.server_socket).startsWith("/")
    || ![saved.parents, saved.observed ?? []].every(list => Array.isArray(list) && list.every(p => typeof p === "string" && /^[0-9a-f]{64}$/.test(p))))
    throw new TapError(1, "invalid_down_record", "tap team up --only <handles>", "invalid last team down record");
  return saved as DownRecord;
}

// One invocation enters the registry lock separately for each tmux session.
// Stage this session with the very same save as its suspended rows, even when
// this is the caller's final session and the process cannot run after the kill.
export function recordTeamDown(doc: Row, run: DownRun | undefined, prior: Map<string, Row>): Change | undefined {
  if (!run || !isDict(doc.team) || !prior.size) return;
  const before = doc.team.last_down;
  const previous = isDict(before) && before.id === run.id ? readDownRecord(doc.team) : undefined;
  const parent = [...prior.values()].find(row => !isCrew(row) && row.delivery !== "poll" && row.instance && row.server_socket && row.server_epoch && row.boot_id);
  const source = previous ?? parent;
  if (!source) return;
  const { server_epoch, server_socket, boot_id } = source;
  // Older registrations without generation evidence cannot authorize --last.
  if (typeof server_epoch !== "string" || !/^srv:\d+:\d+$/.test(server_epoch)
    || typeof server_socket !== "string" || !server_socket.startsWith("/") || typeof boot_id !== "string" || !boot_id) return;
  const parents = new Set(previous?.parents);
  for (const [handle, row] of prior) {
    if (isCrew(row) || row.delivery === "poll" || !row.instance || row.server_epoch !== server_epoch || row.server_socket !== server_socket) continue;
    parents.add(parentKey(handle, row));
  }
  if (!parents.size) return;
  const after: DownRecord = { ...run, server_epoch, server_socket, boot_id, parents: [...parents] };
  doc.team.last_down = after;
  return { before: before ?? null, after };
}

export function restoreDownRecord(doc: Row, change: unknown): void {
  if (!isDict(change) || !isDict(change.after) || !isDict(doc.team) || !isDict(doc.team.last_down)
    || doc.team.last_down.id !== change.after.id) return;
  if (change.before == null) delete doc.team.last_down;
  else doc.team.last_down = change.before;
}
