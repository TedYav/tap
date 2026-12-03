// A forwarding walk reads one snapshot per team. Publication repeats the walk
// under its discovered registry locks and refuses a moved or additional store.
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { TapError } from "./context";
import { envelopeField } from "./envelope";
import { enrolledTeams, loadGlobalRegistry } from "./index-home";
import { busHomeForEnrolled } from "./selector";
import { forwardingAddress, forwardings, forwardingRoute, type ForwardingScope } from "./forwarding";
import { FORWARDING_TEAM_SCHEMA } from "./register-authority";
import { loadCurrentRegistry, seatMap, type RegistryDoc } from "./registry";
import { bindRemoteTeam, readDiscoveryRegistry, type RemoteTeam } from "./remote-target";
import { acquireRegistryLock, acquirePathLock, type RegistryLock, type PaneLock } from "./panelock";
import { acquireResetMutationLock, RESET_HELD_LOCK_WAIT_MS } from "./reset";

type Binding = Pick<RemoteTeam, "registryPath" | "rootReal" | "busHome">;
export class ForwardingTeams {
  private stores = new Map<string, { binding: Binding; realPath: string; doc: RegistryDoc }>();
  constructor(readonly team: string, binding: Binding, doc: RegistryDoc, private readonly indexHome = process.env.TAP_INDEX_HOME) {
    this.stores.set(team, { binding, realPath: canonicalPath(binding.registryPath), doc });
  }
  scope(team = this.team): ForwardingScope {
    return { team, registry: name => this.get(name).doc };
  }
  get(team: string) {
    const known = this.stores.get(team);
    if (known) return known;
    try {
      const binding = bindRemoteTeam(team, "successor", this.indexHome);
      const store = { binding, realPath: realpathSync(binding.registryPath), doc: loadCurrentRegistry(binding.registryPath) };
      this.stores.set(team, store);
      return store;
    } catch (error) {
      throw new TapError(1, "forwarding_destination_unsupported", "inspect the forwarding team enrollment; retry",
        `cannot resolve forwarding team '${team}': ${error instanceof Error ? error.message : error}`);
    }
  }
  route(team: string, handle: string, instance = "", historical = false) {
    const route = forwardingRoute(this.get(team).doc, handle, instance, historical, this.scope(team));
    return { ...route, team: route.team ?? team };
  }
  get paths(): string[] { return [...this.stores.values()].map(s => s.binding.registryPath); }
  lockResets(operation: string) {
    const homes = [...new Set([...this.stores.values()].map(s => s.binding.busHome))].sort();
    const locks: PaneLock[] = [];
    const release = () => { for (const lock of locks.reverse()) lock.release(); };
    try {
      for (const home of homes) locks.push(acquireResetMutationLock(home, operation, undefined, "shared"));
      return { release };
    } catch (error) { release(); throw error; }
  }
  // Check both endpoints, including a source originally selected by pane or
  // file. A file-pinned or moved team cannot confer a cross-team grant.
  assertEnrolled(): void {
    if (this.stores.size < 2) return;
    for (const [team, { binding, realPath }] of this.stores) {
      const current = bindRemoteTeam(team, "successor", this.indexHome);
      if (current.registryPath !== binding.registryPath || realpathSync(current.registryPath) !== realPath ||
          (binding.rootReal && canonicalPath(current.rootReal) !== canonicalPath(binding.rootReal)) || (binding.busHome && canonicalPath(current.busHome) !== canonicalPath(binding.busHome))) {
        throw new TapError(1, "team_moved", "retry with the current team enrollment", `forwarding team '${team}' moved`);
      }
    }
  }
  assertSameStores(previous: ForwardingTeams): void {
    if (previous.stores.size !== this.stores.size || [...this.stores].some(([team, store]) => {
      const old = previous.stores.get(team);
      return !old || old.binding.registryPath !== store.binding.registryPath || old.realPath !== store.realPath ||
        old.binding.rootReal !== store.binding.rootReal || old.binding.busHome !== store.binding.busHome;
    })) throw new TapError(1, "forwarding_unresolved", "retry the operation", "forwarding registry set changed before publication");
    this.assertEnrolled();
  }
}
function canonicalPath(path: string): string {
  try { return realpathSync(path); } catch { return resolve(path); }
}

export function lockForwardingRegistries(paths: string[], exclusive?: string) {
  const locks: PaneLock[] = [];
  let writer: RegistryLock | null = null;
  const release = () => { for (const lock of locks.reverse()) lock.release(); };
  try {
    for (const path of [...new Set(paths)].sort()) {
      const lock = path === exclusive ? (writer = acquireRegistryLock(path, RESET_HELD_LOCK_WAIT_MS))
        : acquirePathLock(path + ".lock", RESET_HELD_LOCK_WAIT_MS, process.env, "shared");
      if (!lock) throw new TapError(1, "registry_lock_busy", "retry the operation", "forwarding registry is busy");
      locks.push(lock);
    }
    return { writer, release };
  } catch (error) { release(); throw error; }
}

/** Reply redirects need the seat row at the end of the route. Only a crossing
 * requires the starting store to match a live enrollment. */
export function routeAddress(team: string, registryPath: string, doc: RegistryDoc, handle: string, indexHome = process.env.TAP_INDEX_HOME) {
  const scope = new ForwardingTeams(team, { registryPath, rootReal: "", busHome: "" }, doc, indexHome);
  const route = scope.route(team, handle);
  scope.assertEnrolled();
  return { route, seats: seatMap(scope.get(route.team).doc) };
}

function hasCustodyEdge(doc: RegistryDoc, source: string, instance: string): boolean {
  return forwardings(doc).some(edge => edge.source === source && edge.source_instance === instance && !edge.custody_revoked);
}

/** A local envelope without a team stamp uses the acting registry unless its
 * bus holds an explicit handoff for this recipient instance. */
export function mailRecipientTeam(raw: string, home: string, actorTeam: string, actorHome: string): string {
  const stamped = envelopeField(raw, "to_team");
  if (stamped) return stamped;
  const instance = envelopeField(raw, "recipient_instance");
  if (!instance || home === actorHome || envelopeField(raw, "cross_worktree") === "true") return actorTeam;
  const ownerHome = canonicalPath(home);
  if (ownerHome === canonicalPath(actorHome)) return actorTeam;
  const source = envelopeField(raw, "to") || "";
  const owners = enrolledTeams().filter(row => busHomeForEnrolled(row.root) === ownerHome &&
    hasCustodyEdge(loadCurrentRegistry(row.registryLocation), source, instance));
  if (owners.length > 1) throw new TapError(1, "forwarding_unresolved", "inspect the sender bus enrollment",
    "multiple teams claim forwarding custody for this recipient instance");
  return owners[0]?.team ?? actorTeam;
}

/** Resolve the stamped predecessor, then compare the terminal instance against
 * the acting enrollment even when both teams use identical handle names. */
export function mailForwardingGrant(actorTeam: string, registryPath: string, actor: string,
  sourceTeam: string, source: string, instance: string, previous?: ForwardingTeams) {
  if (!instance || (sourceTeam === actorTeam && source === actor)) return undefined;
  try {
    const doc = loadCurrentRegistry(registryPath);
    const binding = sourceTeam === actorTeam ? { registryPath, rootReal: "", busHome: "" }
      : bindRemoteTeam(actorTeam, actor, process.env.TAP_INDEX_HOME);
    if (binding.registryPath !== registryPath) return undefined;
    const teams = new ForwardingTeams(actorTeam, binding, doc);
    if (!hasCustodyEdge(teams.get(sourceTeam).doc, source, instance)) return undefined;
    const route = teams.route(sourceTeam, source, instance, true);
    if (!route.adopted_from || route.team !== actorTeam || route.target !== actor || seatMap(doc)[actor]?.instance !== route.instance) return undefined;
    if (previous) teams.assertSameStores(previous);
    else teams.assertEnrolled();
    return { teams, adoptedFrom: route.adopted_from, actorInstance: route.instance };
  } catch {
    // An unobservable route grants no authority over this envelope. The
    // discovery pass reports unreadable enrollments alongside the other rows.
    return undefined;
  }
}

/** Incoming edges are stored only on their source teams. Index them backwards
 * by stamped principal to find the sender buses relevant to one successor.
 * Discovery only supplies candidates. Each envelope still needs a grant. */
export function incomingForwarding(team: string, registryPath: string, actor: string) {
  const local = loadCurrentRegistry(registryPath);
  const index = loadGlobalRegistry();
  const incomplete: string[] = [];
  const senderRoots = new Map<string, string>();
  const incoming = new Map<string, { team: string; handle: string; instance: string }[]>();
  let addressedSuccessor = false;
  const names = new Set([team, ...Object.keys(index.doc?.teams ?? {})]);
  for (const name of names) {
    try {
      let doc = local;
      if (name !== team) {
        const registry = readDiscoveryRegistry(name, index);
        if (!registry) continue;
        senderRoots.set(name, registry.rootReal);
        // Only a remote edge can lead back to this team. A 0.20 store
        // cannot contain that crossing, even at the end of a local chain.
        if (registry.doc.schema !== FORWARDING_TEAM_SCHEMA) continue;
        doc = registry.doc;
      }
      for (const edge of forwardings(doc)) {
        const dest = forwardingAddress(edge.destination, name);
        // Mail already addressed to the successor keeps its own instance stamp
        // after an old edge is revoked. Its sender bus remains discoverable.
        if (dest.team === team && dest.handle === actor) addressedSuccessor = true;
        if (edge.custody_revoked) continue;
        const key = JSON.stringify([dest.team, dest.handle, edge.destination_instance]);
        const parents = incoming.get(key) ?? [];
        parents.push({ team: name, handle: edge.source, instance: edge.source_instance });
        incoming.set(key, parents);
      }
    } catch (error) { incomplete.push(`${name}: ${error instanceof Error ? error.message : error}`); }
  }
  if (index.marker === "invalid") incomplete.push("unreadable machine enrollment index");
  const pending = [{ team, handle: actor, instance: seatMap(local)[actor]?.instance }];
  const seen = new Set<string>(), predecessors = new Set<string>(), sourceTeams = new Set<string>();
  while (pending.length) {
    const node = pending.pop()!;
    const key = JSON.stringify([node.team, node.handle, node.instance]);
    if (seen.has(key)) continue;
    seen.add(key);
    for (const parent of incoming.get(key) ?? []) {
      predecessors.add(parent.team + "/" + parent.handle);
      sourceTeams.add(parent.team);
      pending.push(parent);
    }
  }
  const buses = new Map<string, string>();
  if (addressedSuccessor) for (const [name, root] of senderRoots) {
    try { buses.set(name, busHomeForEnrolled(root)); }
    catch (error) { incomplete.push(`${name}: ${error instanceof Error ? error.message : error}`); }
  }
  return { buses, predecessors, sourceTeams, addressedSuccessor, incomplete };
}
