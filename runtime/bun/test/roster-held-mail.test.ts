import { afterEach, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { updateInputProtection } from "../src/input-protection";
import { sampledDraft } from "../src/roster-held-mail";
import { installSpoolPane } from "./support/spool-pane";
import { removeScratchTree } from "./support/scratch";

const entry = join(import.meta.dir, "../../../bin/tap");
const scratch: string[] = [];
afterEach(() => { for (const dir of scratch.splice(0)) removeScratchTree(dir); });

function fixture(crossTeam = false) {
  const dir = mkdtempSync(join(tmpdir(), "roster-held-"));
  scratch.push(dir);
  const index = join(dir, "index"), registry = join(dir, ".tap/team-registry.json");
  const bus = join(dir, ".tap/bus"), home = crossTeam ? join(dir, "sender-bus") : bus;
  for (const path of [index, bus, join(home, "spool"), join(home, "receipts"), join(dir, ".config/tap")]) mkdirSync(path, { recursive: true });
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: dir, XDG_CONFIG_HOME: join(dir, ".config"),
    TAP_TMUX_SOCKET_PATH: join(dir, "socket"), TAP_INDEX_HOME: index, TAP_ROSTER_CACHE_TTL: "0", TERM: "xterm-256color" };
  for (const key of ["NO_COLOR", "TAP_HOME", "TAP_SELF", "TAP_REGISTRY", "TMUX", "TMUX_PANE", "TAP_WATCH_NOW"]) delete env[key];
  const { seat, frame, log, writeSeat } = installSpoolPane(dir, registry, env, "claude");
  writeFileSync(join(dir, "pane-bin/compute"), "#!/bin/sh\necho '{\"jobs\":[]}'\n", { mode: 0o755 });
  writeFileSync(join(index, "global-registry.json"), JSON.stringify({ schema: "0.20",
    teams: { fixture: { root: dir, registry_location: registry, state: "registered" } } }));
  const instance = "peer|one", id = "sender-20261201T000000Z-abcdef123456";
  writeSeat({ instance });
  const meta = { id, target: "peer", team: crossTeam ? "elsewhere" : "fixture", to_team: crossTeam ? "fixture" : "",
    target_registry: registry, pane: seat.pane, pane_id: seat.pane_id, reason: "pending-input",
    attempts: 0, attempt_fence: 1, first_spooled_epoch: Math.floor(Date.now() / 1000) - 70 };
  const park = (patch = {}) => writeFileSync(join(home, "spool", id + ".meta.json"), JSON.stringify({ ...meta, ...patch }));
  park();
  const payload = join(home, "spool", id + ".md");
  writeFileSync(payload, ["---", "id: " + id, "from: sender", "to: peer", "kind: question", "path: " + payload,
    ...(crossTeam ? ["from_team: elsewhere", "to_team: fixture"] : []), "recipient_instance: " + instance, "---", "private mail"].join("\n"));
  const protect = (text: string, ago = 0, epoch = seat.server_epoch) => updateInputProtection({
    paneId: seat.pane_id, serverEpoch: epoch, session: "fixture", panePid: "4242", currentCommand: "claude",
  }, { state: "busy", text }, { env, now: Date.now() - ago, message: { home, id, sender: "sender" } });
  const show = (...args: string[]) => {
    const result = spawnSync(entry, ["team", ...args], { cwd: dir, env, encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout + result.stderr).not.toMatch(/private mail|SECRET|peer\|one/);
    return result.stdout;
  };
  const tty = (extra = {}) => {
    const result = spawnSync("python3", [join(import.meta.dir, "support/pty-caller.py"), "10", entry, "team"],
      { cwd: dir, env: { ...env, COLUMNS: "38", ...extra }, encoding: "utf8" });
    const report: { code: number; output: string } = JSON.parse(result.stdout);
    expect(report.code, report.output).toBe(0);
    return report.output;
  };
  const draft = readFileSync(join(import.meta.dir, "../../../skills/tap/scripts/smoke/fixtures/pane-state/claude/draft-box.txt"), "utf8")
    .replace("HUMAN-DRAFT", "SECRET");
  writeFileSync(frame, draft);
  return { dir, env, log, frame, draft, protect, show, tty, writeSeat, instance, park, payload, home, id,
    receipt: (suffix: string) => writeFileSync(join(home, "receipts", id + "." + suffix), "{}") };
}

test("held mail adds a separate red dot, survives narrow and plain output, and leaves selection and JSON alone", () => {
  const f = fixture();
  expect(f.show()).not.toContain("mail held");
  f.protect("SECRET WAIT");
  const plain = f.show("--state", "idle");
  expect(plain).toContain("● idle  ● mail held (WAIT)");
  expect(plain).not.toContain("\x1b");
  expect(f.tty()).toContain("\x1b[31m●\x1b[0m mail held (WAIT)");
  for (const extra of [{ NO_COLOR: "" }, { TERM: "dumb" }]) {
    const output = f.tty(extra);
    expect(output).toContain("● idle  ● mail held (WAIT)");
    expect(output).not.toContain("\x1b");
  }
  expect(f.show("--state", "working")).not.toContain("peer");
  expect(f.show("--names")).toBe("peer\n");
  for (const flag of ["--all", "--no-state", "--json"]) expect(f.show(flag)).not.toContain("mail held");
  const row = JSON.parse(f.show("--json")).agents[0];
  expect(row.agent_state).toBe("idle");
  expect(row.waiting_on).toEqual([]);
  expect(row).not.toHaveProperty("sampledDraft");
}, 30_000);

test("a current draft keeps wait and auto holds visible after grace, never from a stale park alone", () => {
  const f = fixture();
  f.protect("SECRET", 65_000);
  writeFileSync(join(f.dir, ".config/tap/config.toml"), 'version=2\n[injection]\nbehavior="wait"\n');
  expect(f.show()).toContain("● mail held (draft)");
  f.writeSeat({ instance: f.instance, permissions: "auto" });
  f.park({ reason: "no-input-prompt", attempts: 3 });
  expect(f.show()).toContain("● mail held (draft)");
  for (const text of ["", "[[TAP v0.23 nudge]]"]) {
    writeFileSync(f.frame, f.draft.replace("SECRET", text));
    expect(f.show()).not.toContain("mail held");
  }
}, 15_000);

for (const cross of [false, true]) test(`the same draft stays visible through a ${cross ? "cross-team" : "local"} recheck`, () => {
  const f = fixture(cross);
  f.protect("SECRET", 65_000);
  const moved = join(f.home, "payloads", f.id + ".md");
  mkdirSync(join(f.home, "payloads"), { recursive: true });
  const mark = { repark_pending: "2026-12-01T00:01:14Z", attempts: 2 };
  f.park(mark);
  expect(f.show()).toContain("mail held (draft)");
  renameSync(f.payload, moved);
  expect(f.show()).toContain("mail held (draft)");
  f.park({ attempts: 2 });
  expect(f.show()).not.toContain("mail held");
  for (const patch of [{ attempt_fence: 0 }, { reason: "staged-idle" },
    { retry: "a4d28090-a087-46ef-b35e-976d7cfebf6a" }]) {
    f.park({ ...mark, ...patch });
    expect(f.show()).not.toContain("mail held");
  }
  f.park(mark);
  const body = readFileSync(moved, "utf8");
  writeFileSync(moved, body.replace(f.instance, "peer|replacement"));
  expect(f.show()).not.toContain("mail held");
  writeFileSync(moved, body);
  f.receipt(cross ? "read" : "attempted");
  expect(f.show()).not.toContain("mail held");
}, 15_000);

test("cross-team STOP coexists with blocked and working, but a read ends the annotation even on cache hits", () => {
  const f = fixture(true);
  f.protect("STOP");
  f.env.TAP_ROSTER_CACHE_TTL = "60";
  for (const state of ["blocked", "working"]) {
    writeFileSync(f.frame, readFileSync(join(import.meta.dir, "fixtures/agent-state/claude", state + ".txt")));
    writeFileSync(f.log, "");
    expect(f.show("--state", state)).toContain("● " + state + "  ● mail held (STOP)");
    expect(readFileSync(f.log, "utf8").match(/capture-pane/g)).toHaveLength(1);
  }
  f.receipt("read");
  writeFileSync(f.log, "");
  const hit = f.show("--state", "working");
  expect(hit).toContain("cached observation");
  expect(hit).not.toContain("mail held");
  expect(readFileSync(f.log, "utf8")).toBe("");
}, 15_000);

test("a shared pane or a stale binding cannot transfer another seat's hold", () => {
  const f = fixture();
  f.protect("STOP", 0, "other-server");
  expect(f.show()).not.toContain("mail held");
  f.protect("draft");
  expect(f.show()).toContain("mail held (draft)");
  f.writeSeat({ instance: "peer|replacement" });
  expect(f.show()).not.toContain("mail held");
  f.writeSeat({ instance: f.instance, status: "suspended" });
  expect(f.show()).not.toContain("mail held");
  f.writeSeat({ instance: f.instance });
  for (const patch of [{ pane_id: "%22" }, { target: "other" }, { to_team: "other" },
    { target_registry: f.frame }, { escalated_at: "2026-12-01" }]) {
    f.park(patch);
    expect(f.show()).not.toContain("mail held");
  }
  f.park();
  const header = readFileSync(f.payload, "utf8");
  for (const field of ["id", "from", "to", "recipient_instance"]) {
    writeFileSync(f.payload, header.replace("\n" + field + ": ", "\n" + field + ": other-"));
    expect(f.show()).not.toContain("mail held");
  }
}, 30_000);

test("terminal and possible-delivery receipts outrank a retained STOP", () => {
  for (const suffix of ["sent", "harness-queued", "unconfirmed", "attempted", "done", "cancelled"]) {
    const f = fixture();
    f.protect("STOP");
    f.receipt(suffix);
    expect(f.show(), suffix).not.toContain("mail held");
  }
}, 20_000);

test("only typed composer input qualifies after grace across the four roster harnesses", () => {
  const smoke = join(import.meta.dir, "../../../skills/tap/scripts/smoke/fixtures");
  for (const [harness, draft, empty] of [
    ["codex", "codex-weekly-footer/typed.ansi", "codex-weekly-footer/idle.ansi"],
    ["claude", join(smoke, "pane-state/claude/draft-box.txt"), join(smoke, "pane-state/claude/idle-band.ansi")],
    ["opencode", "opencode-capture/welcome-draft-124.ansi", join(smoke, "peek-harness-adapters/opencode-firstload-idle.ansi")],
    ["agy", join(smoke, "agy-capture-20260906/draft-69x45.ansi"), join(smoke, "agy-capture-20260906/idle-69x45.ansi")],
  ] as const) {
    const sample = (path: string) => sampledDraft({ harness, observedPaneId: "%401", observedServerEpoch: "srv:123:456" },
      readFileSync(path.startsWith("/") ? path : join(import.meta.dir, "fixtures", path), "utf8"));
    expect(sample(draft), harness).toBe(true);
    expect(sample(empty), harness).toBe(false);
  }
});
