import { existsSync, realpathSync } from "node:fs";
import { join } from "node:path";
import type { ResolvedContext } from "./context";
import { hasDeliveryReceipt } from "./delivery-custody";
import { envelopeField, validateEnvelope } from "./envelope";
import { terminalCancelMarker } from "./harness-queue";
import { validId } from "./ids";
import { protectionUntil, readInputProtection } from "./input-protection";
import { classifyPane } from "./pane-state";
import { routingHeader } from "./recovery/evidence";
import { boundSpoolMetadata } from "./recovery/operator-mail";
import type { ObservedRow } from "./roster-observation";
import { anchoredSentinelInput, typedWireTail } from "./sentinel-tail";
import { afterQueuePrefix } from "./stuck-sentinel";
import type { RegistryRow } from "./team-observe";
import { typedWires } from "./typed-wire";

export type MailHold = "STOP" | "WAIT" | "draft";

/** Use the roster's one capture. Neither composer text nor courier wires enter the cache. */
export function sampledDraft(row: Pick<ObservedRow, "observedPaneId" | "observedServerEpoch" | "harness">, frame: string): boolean {
  const band = classifyPane(frame, row.harness, false);
  if (band.kind !== "draft") return false;
  const text = afterQueuePrefix(band.text, row.harness);
  if (anchoredSentinelInput(text)) return false;
  if (!text.trimEnd().endsWith("]]")) return true;
  // A clipped wire can lose its opener. Consult only its pane's pending buses.
  try {
    const pane = row.observedPaneId, epoch = row.observedServerEpoch;
    const pending = readInputProtection(pane, epoch)?.pending ?? [];
    return ![...new Set(pending.map(m => m.home))].some(bus => typedWireTail(text, typedWires(pane, { epoch, bus })));
  } catch { return false; }
}

/**
 * The waiter keeps the cohort while a draft remains, even past grace in
 * wait mode or on an auto seat. A park reason alone is historical. Check
 * the exact pending IDs, including on sender buses, and stop at one witness.
 */
export function heldMail(row: ObservedRow, seat: RegistryRow | undefined, ctx: ResolvedContext, now = Date.now()): MailHold | undefined {
  const paneId = row.observedPaneId, epoch = row.observedServerEpoch;
  if (row.status !== "active" || row.delivery !== "pane" || row.foreignNamespace || !row.pane || !paneId || !epoch
    || !seat?.instance || seat.pane_id !== paneId || seat.server_epoch !== epoch) return;
  let state;
  try { state = readInputProtection(paneId, epoch); } catch { return; }
  if (!state || !Array.isArray(state.pending)) return;
  const draft = row.sampledDraft && state.bareSince === null && !state.startRequested;
  if (protectionUntil(state) <= now && !draft) return;
  const binding = { team: ctx.team, handle: row.handle, registry: ctx.registryPath, pane: row.pane, paneId };
  for (const message of state.pending) {
    try {
      const { home, id, sender } = message;
      if (typeof id !== "string" || !validId(id) || !home.startsWith("/")) continue;
      const spool = join(home, "spool");
      const meta = boundSpoolMetadata(spool, id, binding);
      // Drain increments attempts before redelivery can refuse a draft.
      // Only the receipt markers below distinguish those refusals from effects.
      if (!meta || meta.escalated_at || meta.reason === "legacy_meta_no_binding") continue;
      let header: string;
      try { header = routingHeader(join(spool, id + ".md")); }
      catch (error) {
        // The drain moves the body before it checks the draft under lock.
        // Follow only that marked move. Retries have separate attempt markers.
        if ((error as NodeJS.ErrnoException).code !== "ENOENT" || meta.reason !== "pending-input"
          || meta.attempt_fence !== 1 || meta.retry !== undefined
          || typeof meta.repark_pending !== "string" || !meta.repark_pending) continue;
        header = routingHeader(join(home, "payloads", id + ".md"));
      }
      if (!validateEnvelope(header).ok || envelopeField(header, "id") !== id || envelopeField(header, "to") !== row.handle
        || envelopeField(header, "recipient_instance") !== seat.instance || envelopeField(header, "from") !== sender) continue;
      const toTeam = envelopeField(header, "to_team");
      if (toTeam ? toTeam !== ctx.team || meta.to_team !== toTeam : realpathSync(home) !== realpathSync(ctx.bus.home)) continue;
      if (hasDeliveryReceipt(home, id) || terminalCancelMarker(home, id)
        || ["attempted", "unconfirmed", "authorized-read"].some(s => existsSync(join(home, "receipts", id + "." + s)))) continue;
      return (state.stopUntil ?? 0) > now ? "STOP" : state.snoozeUntil > now ? "WAIT" : "draft";
    } catch { /* A missing or damaged pair supplies no evidence. */ }
  }
}
