import { linkSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { envelopeField, validateEnvelope } from "./envelope";
import { mailRecipientTeam, mailForwardingGrant, lockForwardingRegistries } from "./forwarding-teams";
import { atomicWrite } from "./fsatomic";
import { validId, validToken } from "./ids";
import { acquireResetMutationLock } from "./reset";
import { loadRegistry, seatMap } from "./registry";
import { assertSelectionCurrent, selectCaller } from "./selector";

/** Protect receipt publication and parked promotion with the same captured
 * actor instance, enrolled route and payload bytes. The caller owns the
 * obligation and any spool claim before entering this section. */
export function withForwardedMailAuthority<T>(payload: string, actor: string, actorInstance: string, team: string,
  publish: (raw: string, adoptedFrom: string) => T): T {
  const selection = selectCaller({ cwd: process.cwd(), explicitTeam: team, env: process.env });
  const home = dirname(dirname(payload));
  const inspect = (raw: string) => {
    const sourceTeam = mailRecipientTeam(raw, home, team, selection.busHome);
    const to = envelopeField(raw, "to") || "", instance = envelopeField(raw, "recipient_instance") || "";
    const grant = mailForwardingGrant(team, selection.registryLocation, actor, sourceTeam, to, instance);
    return { sourceTeam, grant };
  };
  const sample = readFileSync(payload, "utf8");
  const before = inspect(sample);
  const reset = acquireResetMutationLock(home, "forwarded mail", undefined, "shared");
  try {
    const locks = lockForwardingRegistries(before.grant?.teams.paths ?? [selection.registryLocation], selection.registryLocation);
    try {
      assertSelectionCurrent(selection, locks.writer!);
      const raw = readFileSync(payload, "utf8");
      const field = (key: string) => envelopeField(raw, key) ?? "";
      const row = seatMap(loadRegistry(selection.registryLocation))[actor];
      if (raw !== sample || !row || row.instance !== actorInstance) {
        throw new Error("not_addressee: payload or forwarding recipient instance changed");
      }
      const current = inspect(raw);
      if (current.grant && before.grant) current.grant.teams.assertSameStores(before.grant.teams);
      const authorized = current.sourceTeam === before.sourceTeam && (current.grant
        ? current.grant.actorInstance === actorInstance && current.grant.adoptedFrom === before.grant?.adoptedFrom
        : !before.grant && current.sourceTeam === team && field("to") === actor && field("recipient_instance") === actorInstance &&
          Boolean(field("to_adopted_from")) && Boolean(field("original_recipient_instance")));
      if (!authorized) throw new Error("not_addressee: forwarding custody changed");
      return publish(raw, current.grant?.adoptedFrom ?? "");
    } finally { locks.release(); }
  } finally { reset.release(); }
}

export function forwardingReceipt(mode: string, payload: string, receipt: string, actor: string,
  actorInstance: string, team: string, bytes: string): "created" | "existing" {
  if (!["first", "replace"].includes(mode) || !actorInstance || !validToken(actor)) {
    throw new Error("forwarding_receipt_invalid: expected receipt mode and captured actor instance");
  }
  return withForwardedMailAuthority(payload, actor, actorInstance, team, (raw, adoptedFrom) => {
    const id = envelopeField(raw, "id") ?? "";
    const fields = JSON.parse(bytes);
    const expected = join(dirname(dirname(payload)), "receipts", `${id}.${mode === "replace" || envelopeField(raw, "reply") === "settle-only" ? "done" : "read"}`);
    if (!validateEnvelope(raw).ok || !validId(id) || basename(payload) !== `${id}.md` ||
        basename(dirname(payload)) !== "payloads" || resolve(receipt) !== resolve(expected) ||
        !fields || fields.id !== id || fields.by !== actor || (adoptedFrom && fields.adopted_from !== adoptedFrom)) {
      throw new Error("forwarding_receipt_invalid: payload and receipt identity do not agree");
    }
    if (mode === "replace") {
      atomicWrite(receipt, bytes);
      return "created";
    }
    const temp = join(dirname(receipt), `.tap.${process.pid}.${crypto.randomUUID()}`);
    try {
      writeFileSync(temp, bytes, { mode: 0o600 });
      linkSync(temp, receipt);
      return "created";
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return "existing";
      throw error;
    } finally { try { unlinkSync(temp); } catch { /* No temporary if creation failed. */ } }
  });
}

if (import.meta.main) {
  try {
    const [mode, payload, receipt, actor, actorInstance, team] = process.argv.slice(2);
    if (!mode || !payload || !receipt || !actor || !actorInstance || !team) throw new Error("forwarding receipt arguments required");
    console.log(forwardingReceipt(mode, payload, receipt, actor, actorInstance, team, readFileSync(0, "utf8")));
  } catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; }
}
