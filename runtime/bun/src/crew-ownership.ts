type Row = Record<string, unknown>;
const field = (row: Row, key: string): string => typeof row[key] === "string" ? row[key] as string : "";

/** Session names and pane ids are local to a tmux server generation. */
export function sameCrewSession(a: Row, b: Row): boolean {
  return field(a, "session") !== "" && field(a, "session") === field(b, "session")
    && field(a, "server_epoch") === field(b, "server_epoch")
    && (!field(a, "server_socket") || !field(b, "server_socket")
      || field(a, "server_socket") === field(b, "server_socket"));
}

export function isCrew(row: Row | undefined): boolean { return row?.crew === true || row?.crew === 1 || row?.crew === 1n; }

/** Report only the verdict. Capture reasons can contain raw registration errors. */
export function crewCaptureStatus(row: Row): "accepted" | "mismatch" | "quarantined" | "unavailable" | "not_started" | "unknown" {
  const capture = row.crew_identity_capture as Row | undefined;
  if (row.identity_quarantine_reason || row.quarantined_harness_session_id || row.quarantined_transcript_path
    || (row.identity_capture_result as Row | undefined)?.decision === "quarantined" || capture?.decision === "quarantined")
    return "quarantined";
  if (capture?.decision === "accepted")
    return field(row, "harness_session_id") && capture.observed_harness_session_id === row.harness_session_id ? "accepted" : "mismatch";
  if (capture?.decision === "unavailable" || capture?.decision === "not_started") return capture.decision;
  return "unknown";
}

/** Durable links select a family across vessels. Session inference is teardown-only for unlinked legacy rows. */
export function crewFamilyHandles(rows: Record<string, Row>, owner: string, legacy = true): string[] {
  const parent = rows[owner];
  if (!parent || isCrew(parent)) return [];
  const uniqueLegacyOwner = legacy && Object.entries(rows).filter(([, row]) => !isCrew(row) && sameCrewSession(row, parent)).length === 1;
  return Object.keys(rows).filter(handle => {
    const row = rows[handle]!;
    if (!isCrew(row)) return false;
    const named = field(row, "crew_owner"), instance = field(row, "crew_owner_instance");
    if (named || instance) return named === owner && instance !== "" && instance === field(parent, "instance");
    return uniqueLegacyOwner && sameCrewSession(row, parent);
  }).sort();
}

/** Only a durable owner link can be used for later pickup. A legacy shared
 * session is evidence for teardown alone and must never confer ownership. */
export function linkedCrew(row: Row): boolean {
  return isCrew(row) && !!field(row, "crew_owner") && !!field(row, "crew_owner_instance");
}

export function pausedCrew(rows: Record<string, Row>, owner: string): string[] {
  return crewFamilyHandles(rows, owner, false).filter(h => rows[h]!.status === "suspended" && rows[h]!.status_reason === "session_stopped");
}

export function crewReminder(handles: string[]): string {
  return handles.length ? `${handles.length} paused crew member${handles.length === 1 ? "" : "s"}. Run tap crew resume --dry-run to preview, tap crew resume to continue, or tap crew remove <crew> to dismiss.` : "";
}
