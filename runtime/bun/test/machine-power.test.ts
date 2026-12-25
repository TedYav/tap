import { spawnSync } from "node:child_process";
import { expect, test } from "bun:test";
import { copyFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { crewFixture } from "./support/crew-fixture";

type Fixture = ReturnType<typeof crewFixture>;
function edit(path: string, change: (doc: any) => void) {
  const doc = JSON.parse(readFileSync(path, "utf8")); change(doc); writeFileSync(path, JSON.stringify(doc));
}
function external(f: Fixture) {
  delete f.env.TMUX; delete f.env.TMUX_PANE;
  // The fixture's ps shim must see a terminal outside its private server.
  // Without this value it inspects the test runner, which may have no TTY.
  f.env.ADOPT_TTY = "/dev/fixture-outside";
  const real = join(f.root, "real");
  mkdirSync(real);
  if (process.platform === "linux") copyFileSync("/bin/sleep", join(real, "codex"));
  else symlinkSync("/bin/sleep", join(real, "codex"));
  const wrapper = join(real, "bin");
  mkdirSync(wrapper);
  writeFileSync(join(wrapper, "codex"), `#!/bin/sh\nexec '${real}/codex' 600\n`, { mode: 0o755 });
  f.env.PATH = wrapper + ":" + f.env.PATH;
  edit(f.registry, doc => {
    Object.assign(doc.seats.parent, { harness_session_id: randomUUID(), model: "fixture", cwd: f.cwd,
      harness_env: { PATH: f.env.PATH }, permissions: "bypass", passthrough: [] });
    doc.seats.offline = { ...doc.seats.parent, session: "Adopt/offline", pane_id: "%9988", instance: "offline",
      harness_session_id: randomUUID(), status: "suspended", status_reason: "session_stopped" };
    doc.seats.mail = { delivery: "poll", status: "active" };
  });
}
function secondTeam(f: Fixture) {
  const other = join(f.root, "Other"), registry = join(other, ".tap/team-registry.json");
  mkdirSync(join(other, ".tap/bus"), { recursive: true });
  const pane = f.read("new-session", "-d", "-s", "Other/parent", "-P", "-F", "#{pane_id}", join(f.root, "bin/codex-parent") + " 600");
  const row = { ...f.seats().parent, session: "Other/parent", pane_id: pane, instance: "second", cwd: other, registered_from_worktree: other };
  row.harness_session_id = randomUUID();
  writeFileSync(registry, JSON.stringify({ schema: "0.20", team: { name: "Other", worktree_root: other }, seats: { parent: row } }));
  edit(join(f.env.TAP_INDEX_HOME!, "global-registry.json"), doc => { doc.teams.Other = { state: "registered", root: other, registry_location: registry }; });
  return registry;
}
function run(f: Fixture, ...args: string[]) {
  const r = f.run(["admin", ...args, "--json"]);
  expect(r.status, r.stdout + r.stderr).toBe(0);
  return JSON.parse(r.stdout);
}

test("the shutdown preview refuses an unknown terminal even without tmux variables", async () => {
  const f = crewFixture();
  try {
    external(f);
    f.env.ADOPT_TTY = "?";
    const r = f.run(["admin", "down", "--dry-run", "--json"]);
    expect(r.status).toBe(1);
    expect(JSON.parse(r.stdout)).toMatchObject({
      error_class: "machine_power_refused", detail: "cannot verify the calling pane",
    });
  } finally { await f.close(); }
}, 30_000);

test("machine preview, consent, retained crew and parent survive a private server restart", async () => {
  const f = crewFixture();
  try {
    const ask = f.run(["ask", "claude", "--model", "fixture", "-m", "question"]);
    const id = /claude session ([^;]+);/.exec(ask.stderr)?.[1];
    expect(id, ask.stderr).toBeTruthy();
    const add = f.run(["crew", "add", "claude", "continued", "--model", "fixture", "--resume", id!]);
    expect(add.status, add.stderr).toBe(0);
    external(f);
    const second = secondTeam(f);
    const other = () => JSON.parse(readFileSync(second, "utf8")).seats.parent;
    const secondId = other().harness_session_id;
    const before = f.seats(), list = join(f.env.TAP_INDEX_HOME!, "machine-resume.json");
    expect(f.run(["admin", "down", "--team", "Adopt", "--yes"]).status).toBe(1);
    expect(f.run(["admin", "down", "--skip-quiesce", "--yes"]).status).toBe(1);
    for (const verb of ["down", "up"]) {
      const bare = f.run([verb]);
      expect(bare.status).toBe(1);
      expect(bare.stderr).toContain(`tap admin ${verb}`);
      expect(f.run([verb, "--yes"]).status).toBe(1);
      expect(f.run(["admin", verb, "parent", "--yes"]).status).toBe(1);
    }
    const preview = run(f, "down", "--dry-run");
    expect(preview.results.map((r: any) => [r.team, r.handle])).toEqual([["Adopt", "continued"], ["Adopt", "parent"], ["Other", "parent"]]);
    expect(f.run(["admin", "down", "--json"]).status).toBe(1);
    expect(f.seats()).toEqual(before);
    expect(existsSync(list)).toBe(false);
    run(f, "down", "--yes");
    expect(f.seats().continued).toMatchObject({ status: "suspended", harness_session_id: id, crew_owner_instance: before.parent.instance });
    expect(f.seats().parent.status).toBe("suspended");
    expect(other().status).toBe("suspended");
    expect(f.seats().offline).toEqual(before.offline);
    expect(f.seats().mail).toEqual(before.mail);
    const repeat = f.run(["admin", "down", "--yes", "--json"]);
    expect(repeat.status).toBe(1);
    expect(JSON.parse(repeat.stdout).action).toContain(`move ${list} aside`);
    f.tmux("kill-server");
    const human = f.run(["admin", "up", "--dry-run"]);
    expect(human.status, human.stderr).toBe(0);
    expect(human.stdout).toContain("Adopt/parent");
    expect(human.stdout).toContain("tap crew resume");
    expect(human.stdout).not.toContain("Adopt/continued (crew)  would_resume");
    const restore = run(f, "up", "--dry-run");
    expect(restore.results.map((r: any) => [r.team, r.handle])).toEqual([["Adopt", "parent"], ["Other", "parent"]]);
    expect(restore.paused_crews).toEqual({ "Adopt/parent": ["continued"] });
    expect(f.tmux("-N", "list-sessions").status).not.toBe(0);
    expect(f.tmux("new-session", "-d", "-s", "other", "sleep 600").status).toBe(0);
    run(f, "up", "--yes");
    expect(other()).toMatchObject({ status: "active", harness_session_id: secondId, instance: "second" });
    expect(f.seats().parent).toMatchObject({ status: "active", instance: before.parent.instance, harness_session_id: before.parent.harness_session_id });
    expect(f.seats().continued).toMatchObject({ status: "suspended", harness_session_id: id, instance: before.continued.instance });
    expect(run(f, "up", "--yes").results).toEqual([]);
    expect(run(f, "down", "--dry-run").results.map((r: any) => r.handle)).toEqual(["parent", "parent"]);
    f.env.TMUX = `${f.env.TAP_TMUX_SOCKET_PATH},0,0`;
    f.env.TMUX_PANE = f.seats().parent.pane_id;
    f.env.ADOPT_TTY = f.read("display-message", "-p", "-t", f.seats().parent.pane_id, "#{pane_tty}");
    const pickup = f.run(["crew", "resume", "--json"]);
    expect(pickup.status, pickup.stdout + pickup.stderr).toBe(0);
    expect(f.seats().continued).toMatchObject({ status: "active", harness_session_id: id,
      instance: before.continued.instance, session: before.parent.session });
    expect(f.tmux("has-session", "-t", "=other").status).toBe(0);
  } finally { await f.close(); }
}, 90000);

test("a second team's unresumable seat prevents every stop and a new occupant refuses restore", async () => {
  const f = crewFixture();
  try {
    external(f);
    const registry = secondTeam(f);
    edit(registry, doc => { delete doc.seats.parent.harness_session_id; });
    const fail = f.run(["admin", "down", "--yes", "--json"]);
    expect(fail.status).toBe(1);
    expect(fail.stdout).toContain("Other/parent");
    expect(f.tmux("has-session", "-t", "=Adopt/parent").status).toBe(0);
    edit(registry, doc => { doc.seats.parent.harness_session_id = randomUUID(); });
    edit(registry, doc => { doc.seats.parent.identity_capture_result = { decision: "quarantined" }; });
    const unsafe = f.run(["admin", "down", "--yes", "--json"]);
    expect(unsafe.status).toBe(1);
    expect(unsafe.stdout).toContain("quarantined");
    expect(run(f, "down", "--stop-blocked", "--dry-run").results[1]).toMatchObject({
      outcome: "would_stop_without_resume", detail: expect.stringContaining("quarantined"),
    });
    expect(f.tmux("has-session", "-t", "=Adopt/parent").status).toBe(0);
    edit(registry, doc => { delete doc.seats.parent.identity_capture_result; });
    expect(run(f, "down", "--dry-run").results.map((r: any) => r.team)).toEqual(["Adopt", "Other"]);
    run(f, "down", "--yes");
    edit(f.registry, doc => { doc.seats.parent.instance = "changed"; });
    const retry = f.run(["admin", "up", "--dry-run", "--json"]);
    expect(retry.status).toBe(1);
    expect(JSON.parse(retry.stdout).results.map((r: any) => r.outcome)).toEqual(["refused", "would_resume"]);
    const human = f.run(["admin", "up", "--skip-blocked", "--dry-run"]);
    expect(human.stderr).toContain("1 blocker");
    expect(human.stderr).toContain("Adopt/parent  skipped");
    expect(human.stderr).toContain("changed since selection");
    expect(human.stdout).toContain("Other/parent  would_resume");
  } finally { await f.close(); }
}, 60000);

test("a failed machine resume keeps the exact stopped seat retryable", async () => {
  const f = crewFixture();
  try {
    external(f);
    const { instance, harness_session_id } = f.seats().parent;
    expect(f.tmux("new-session", "-d", "-s", "other", "sleep 600").status).toBe(0);
    run(f, "down", "--yes");
    const binary = join(f.root, "real/bin/codex"), original = readFileSync(binary);
    writeFileSync(binary, "#!/bin/sh\nexit 17\n");
    const failed = f.run(["admin", "up", "--yes", "--json"]);
    expect(failed.status, failed.stdout + failed.stderr).toBe(1);
    expect(JSON.parse(failed.stdout).results[0].outcome).toBe("failed");
    expect(f.seats().parent).toMatchObject({ instance, harness_session_id, status: "suspended", status_reason: "session_stopped" });
    writeFileSync(binary, original);
    expect(run(f, "up", "--dry-run").results[0].outcome).toBe("would_resume");
    expect(run(f, "up", "--yes").results[0].outcome).toBe("resumed");
    expect(f.seats().parent).toMatchObject({ instance, harness_session_id, status: "active" });
    expect(run(f, "up", "--dry-run").results).toEqual([]);
  } finally { await f.close(); }
}, 60000);

test.each([false, true])("a failed pane stop preserves recovery across restart (retry down first=%p)", async retry => {
  const f = crewFixture();
  try {
    external(f);
    const prior = f.seats().parent;
    const wrapper = join(f.root, "bin/tmux"), real = Bun.which("tmux")!;
    writeFileSync(wrapper, `#!/bin/sh
case "$*" in *kill-pane*) echo "simulated stop failure" >&2; exit 1;; esac
exec '${real}' "$@"
`, { mode: 0o755 });
    const failed = f.run(["admin", "down", "--yes", "--json"]);
    expect(failed.status, failed.stdout).toBe(1);
    expect(JSON.parse(failed.stdout).results[0]).toMatchObject({ outcome: "failed", detail: "simulated stop failure" });
    expect(f.seats().parent.status).toBe("active");
    writeFileSync(wrapper, `#!/bin/sh\nexec '${real}' "$@"\n`);
    if (retry) expect(run(f, "down", "--yes").results[0].outcome).toBe("stopped");
    f.tmux("kill-server");
    expect(f.tmux("new-session", "-d", "-s", "other", "sleep 600").status).toBe(0);
    expect(run(f, "up", "--yes").results[0].outcome).toBe("resumed");
    expect(f.seats().parent).toMatchObject({ status: "active", instance: prior.instance, harness_session_id: prior.harness_session_id });
  } finally { await f.close(); }
}, 60000);

test("down reports all discovery and resume blockers together without stopping eligible seats", async () => {
  const f = crewFixture();
  try {
    external(f);
    const registry = secondTeam(f);
    const extra = f.read("new-session", "-d", "-s", "Adopt/reviewer", "-P", "-F", "#{pane_id}", join(f.root, "bin/codex-parent") + " 600");
    edit(f.registry, doc => {
      doc.seats.reviewer = { ...doc.seats.parent, session: "Adopt/reviewer", pane_id: extra, instance: "reviewer" };
      delete doc.seats.reviewer.harness_session_id;
      doc.seats.waiting = { status: "pending", delivery: "pane", instance: "waiting" };
    });
    edit(registry, doc => { doc.seats.parent.launch_workdir = join(f.root, "missing-workdir"); });
    edit(join(f.env.TAP_INDEX_HOME!, "global-registry.json"), doc => {
      doc.teams.Missing = { state: "registered", root: join(f.root, "Missing"), registry_location: join(f.root, "Missing/.tap/team-registry.json") };
    });
    const before = [f.registry, registry].map(path => readFileSync(path, "utf8"));
    const preview = f.run(["admin", "down", "--dry-run"]);
    expect(preview.status).toBe(1);
    expect(preview.stdout).toContain("Adopt/parent  would_stop");
    for (const label of ["Adopt/reviewer", "Adopt/waiting", "Other/parent", "Missing", "4 blockers", "nothing stopped"])
      expect(preview.stderr).toContain(label);
    for (const mode of ["--dry-run", "--yes"]) {
      const refusal = f.run(["admin", "down", mode, "--json"]);
      expect(refusal.status).toBe(1);
      expect(refusal.stderr).toBe("");
      const result = JSON.parse(refusal.stdout);
      expect(result.ok).toBe(false);
      expect(result.results).toHaveLength(5);
      expect(result.results).toEqual(expect.arrayContaining([
        expect.objectContaining({ team: "Adopt", handle: "reviewer", outcome: "refused", detail: expect.stringContaining("conversation") }),
        expect.objectContaining({ team: "Adopt", handle: "waiting", outcome: "refused", detail: expect.stringContaining("launching") }),
        expect.objectContaining({ team: "Other", handle: "parent", outcome: "refused", detail: expect.stringContaining("workdir") }),
        expect.objectContaining({ team: "Missing", handle: null, outcome: "refused" }),
        expect.objectContaining({ team: "Adopt", handle: "parent", outcome: "would_stop" }),
      ]));
    }
    expect([f.registry, registry].map(path => readFileSync(path, "utf8"))).toEqual(before);
    expect(existsSync(join(f.env.TAP_INDEX_HOME!, "machine-resume.json"))).toBe(false);
    expect(f.read("list-panes", "-a", "-F", "#{pane_id}").split("\n")).toHaveLength(3);
  } finally { await f.close(); }
}, 45000);

test("down preview classifies the fleet once and skips unrelated Git root probes without hiding duplicate conversations", async () => {
  const f = crewFixture();
  try {
    external(f);
    secondTeam(f);
    const root = join(f.root, "Idle"), registry = join(root, ".tap/team-registry.json");
    mkdirSync(join(root, ".tap/bus"), { recursive: true });
    writeFileSync(registry, JSON.stringify({ schema: "0.20", team: { name: "Idle", worktree_root: root }, seats: {} }));
    edit(join(f.env.TAP_INDEX_HOME!, "global-registry.json"), doc => { doc.teams.Idle = { root, registry_location: registry, state: "registered" }; });
    const log = join(f.root, "probes"), bin = join(f.root, "probes-bin");
    mkdirSync(bin);
    for (const tool of ["git", "ps"]) {
      const executable = Bun.which(tool, { PATH: f.env.PATH! })!;
      writeFileSync(join(bin, tool), `#!/bin/sh
echo "${tool} $*" >> '${log}'
exec '${executable}' "$@"
`, { mode: 0o755 });
    }
    f.env.PATH = bin + ":" + f.env.PATH;
    expect(run(f, "down", "--dry-run").results).toHaveLength(2);
    const calls = readFileSync(log, "utf8").split("\n");
    expect(calls.filter(line => line.startsWith("git ") && line.includes(root))).toEqual([]);
    expect(calls.filter(line => line.startsWith("ps -Ao pid=,pgid=,tpgid=,comm=,command="))).toHaveLength(1);
    edit(registry, doc => { doc.seats.other = { ...f.seats().offline, harness_session_id: f.seats().parent.harness_session_id }; });
    const refusal = f.run(["admin", "down", "--yes", "--json"]);
    expect(refusal.status).toBe(1);
    expect(refusal.stdout).toContain("Idle/other");
    expect(f.seats().parent.status).toBe("active");
  } finally { await f.close(); }
}, 30000);

test("a partial down skips blocked panes or explicitly stops them without promising recovery", async () => {
  const f = crewFixture();
  try {
    external(f);
    const registry = secondTeam(f);
    edit(registry, doc => { delete doc.seats.parent.harness_session_id; });
    const list = join(f.env.TAP_INDEX_HOME!, "machine-resume.json");
    const preview = f.run(["admin", "down", "--dry-run"]);
    expect(preview.stderr).toContain("--skip-blocked");
    expect(preview.stderr).toContain("--stop-blocked");
    expect(f.run(["admin", "down", "--skip-blocked", "--stop-blocked", "--yes"]).status).toBe(1);
    expect(f.run(["admin", "up", "--stop-blocked", "--yes"]).status).toBe(1);
    const loss = f.run(["admin", "down", "--stop-blocked", "--dry-run"]);
    expect(loss.stderr).toContain("Other/parent");
    expect(loss.stderr).toContain("without resume");
    expect(f.run(["admin", "down", "--stop-blocked", "--json"]).status).toBe(1);
    expect(existsSync(list)).toBe(false);
    const skip = f.run(["admin", "down", "--skip-blocked", "--yes", "--json"]);
    expect(skip.status).toBe(1);
    expect(JSON.parse(skip.stdout).results).toEqual(expect.arrayContaining([
      expect.objectContaining({ team: "Other", outcome: "skipped", detail: expect.stringContaining("conversation") }),
      expect.objectContaining({ team: "Adopt", outcome: "stopped" }),
    ]));
    expect(f.tmux("has-session", "-t", "=Other/parent").status).toBe(0);
    expect(run(f, "up", "--yes").results.map((r: any) => r.team)).toEqual(["Adopt"]);
    const stop = run(f, "down", "--stop-blocked", "--yes");
    expect(stop.results.find((r: any) => r.team === "Other")).toMatchObject({ outcome: "stopped_without_resume", detail: expect.stringContaining("conversation") });
    expect(JSON.parse(readFileSync(registry, "utf8")).seats.parent.status).toBe("suspended");
    expect(JSON.parse(readFileSync(list, "utf8")).pending.map((r: any) => r.team)).toEqual(["Adopt"]);
  } finally { await f.close(); }
}, 60000);

test("partial modes protect both claimants of one pane and any unrelated window", async () => {
  const f = crewFixture();
  try {
    external(f);
    secondTeam(f);
    const other = f.read("new-window", "-d", "-t", "Other/parent", "-P", "-F", "#{pane_id}", "sleep 600");
    edit(f.registry, doc => { doc.seats.double = { ...doc.seats.parent, instance: "duplicate" }; });
    const skipped = f.run(["admin", "down", "--skip-blocked", "--yes"]);
    expect(skipped.stderr).toContain(other);
    expect(f.seats().parent.status).toBe("active");
    const stopped = f.run(["admin", "down", "--stop-blocked", "--yes", "--json"]);
    expect(stopped.status).toBe(1);
    expect(JSON.parse(stopped.stdout).results.filter((r: any) => r.team === "Adopt").map((r: any) => r.outcome)).toEqual(["skipped", "skipped"]);
    expect(f.read("list-panes", "-a", "-F", "#{pane_id}").split("\n").sort()).toEqual([other, f.seats().parent.pane_id].sort());
  } finally { await f.close(); }
}, 30000);

test("a mixed interrupted down retries a failed stop-only pane without making it resumable", async () => {
  const f = crewFixture();
  try {
    external(f);
    const otherRegistry = secondTeam(f);
    edit(otherRegistry, doc => { delete doc.seats.parent.harness_session_id; });
    const pane = JSON.parse(readFileSync(otherRegistry, "utf8")).seats.parent.pane_id;
    const wrapper = join(f.root, "bin/tmux"), real = Bun.which("tmux")!;
    writeFileSync(wrapper, `#!/bin/sh
case "$*" in *kill-pane*"${pane}"*) echo "simulated stop-only failure" >&2; exit 1;; esac
exec '${real}' "$@"
`, { mode: 0o755 });
    const mixed = f.run(["admin", "down", "--stop-blocked", "--yes", "--json"]);
    expect(JSON.parse(mixed.stdout).results.map((r: any) => r.outcome)).toEqual(["stopped", "failed"]);
    writeFileSync(wrapper, `#!/bin/sh\nexec '${real}' "$@"\n`);
    expect(f.run(["admin", "down", "--yes"]).status).toBe(1);
    expect(run(f, "down", "--stop-blocked", "--yes").results[0].outcome).toBe("stopped_without_resume");
    expect(run(f, "up", "--dry-run").results.map((r: any) => r.team)).toEqual(["Adopt"]);
  } finally { await f.close(); }
}, 30000);

test("up can close an interrupted stop with no recoverable seats even after server loss", async () => {
  const f = crewFixture();
  try {
    external(f);
    edit(f.registry, doc => { delete doc.seats.parent.harness_session_id; });
    const wrapper = join(f.root, "bin/tmux"), real = Bun.which("tmux")!;
    writeFileSync(wrapper, `#!/bin/sh
case "$*" in *kill-pane*) echo "failed" >&2; exit 1;; esac
exec '${real}' "$@"
`, { mode: 0o755 });
    expect(f.run(["admin", "down", "--stop-blocked", "--yes"]).status).toBe(1);
    const path = join(f.env.TAP_INDEX_HOME!, "machine-resume.json"), before = readFileSync(path, "utf8");
    expect(JSON.parse(before).stopOnly).toHaveLength(1);
    f.tmux("kill-server");
    expect(run(f, "up", "--dry-run").results).toEqual([]);
    expect(readFileSync(path, "utf8")).toBe(before);
    expect(run(f, "up", "--yes").results).toEqual([]);
    expect(f.tmux("-N", "list-sessions").status).not.toBe(0);
    expect(JSON.parse(readFileSync(path, "utf8")).stopping).toBe("");
    const registry = secondTeam(f);
    const epoch = f.read("display-message", "-p", "#{pid}:#{start_time}");
    edit(registry, doc => { doc.seats.parent.server_epoch = "srv:" + epoch; });
    expect(run(f, "down", "--dry-run").results[0].team).toBe("Other");
  } finally { await f.close(); }
}, 30000);

test("a skipped team registry on retry preserves every pending pin on that team", async () => {
  const f = crewFixture();
  try {
    external(f);
    const registry = secondTeam(f), before = readFileSync(registry, "utf8");
    const wrapper = join(f.root, "bin/tmux"), real = Bun.which("tmux")!;
    writeFileSync(wrapper, `#!/bin/sh
case "$*" in *kill-pane*) exit 1;; esac
exec '${real}' "$@"
`, { mode: 0o755 });
    expect(f.run(["admin", "down", "--yes"]).status).toBe(1);
    writeFileSync(wrapper, `#!/bin/sh\nexec '${real}' "$@"\n`);
    writeFileSync(registry, "{");
    const retry = f.run(["admin", "down", "--skip-blocked", "--yes", "--json"]);
    expect(JSON.parse(retry.stdout).results).toEqual(expect.arrayContaining([
      expect.objectContaining({ team: "Other", handle: null, outcome: "skipped" }),
      expect.objectContaining({ team: "Adopt", outcome: "stopped" }),
    ]));
    writeFileSync(registry, before);
    expect(run(f, "down", "--yes").results).toMatchObject([{ team: "Other", outcome: "stopped" }]);
  } finally { await f.close(); }
}, 30000);

test("admin never adopts an unlinked crew and an explicit loss does not retire the record", async () => {
  const f = crewFixture();
  try {
    const add = f.run(["crew", "add", "claude", "legacy", "--model", "fixture"]);
    expect(add.status, add.stderr).toBe(0);
    edit(f.registry, doc => { delete doc.seats.legacy.crew_owner; delete doc.seats.legacy.crew_owner_instance; });
    const legacy = f.seats().legacy;
    external(f);
    const blocked = f.run(["admin", "down", "--yes", "--json"]);
    expect(blocked.status).toBe(1);
    expect(f.seats().legacy).toEqual(legacy);
    const stopped = run(f, "down", "--stop-blocked", "--yes");
    expect(stopped.results[0]).toMatchObject({ handle: "legacy", outcome: "stopped_without_resume",
      detail: expect.stringContaining("tap crew remove Adopt/legacy") });
    expect(f.seats().legacy).toMatchObject({ status: "suspended", instance: legacy.instance });
    expect(f.run(["crew", "resume", "legacy", "--dry-run"]).status).toBe(1);
    const remove = f.run(["crew", "remove", "Adopt/legacy"]);
    expect(remove.status, remove.stdout + remove.stderr).toBe(0);
    expect(f.seats().legacy).toBeUndefined();
  } finally { await f.close(); }
}, 40000);

test("team down and --last after restart restore the parent, then the parent reopens its paused crew", async () => {
  const f = crewFixture();
  try {
    const ask = f.run(["ask", "claude", "--model", "fixture", "-m", "question"]);
    const id = /claude session ([^;]+);/.exec(ask.stderr)?.[1];
    expect(id, ask.stderr).toBeTruthy();
    const add = f.run(["crew", "add", "claude", "child", "--model", "fixture", "--resume", id!]);
    expect(add.status, add.stderr).toBe(0);
    const child = f.seats().child, real = Bun.which("tmux")!;
    external(f);
    writeFileSync(join(f.root, "bin/tmux"), `#!/bin/sh
if [ "$1" = "-S" ]; then exec '${real}' "$@"; fi
exec '${real}' -S '${f.env.TAP_TMUX_SOCKET_PATH}' "$@"
`, { mode: 0o755 });
    const stop = f.run(["team", "down", "--only", "parent"]);
    expect(stop.status, stop.stdout + stop.stderr).toBe(0);
    expect(f.seats().child.status).toBe("suspended");
    f.tmux("kill-server");
    f.read("new-session", "-d", "-s", "other", "sleep 600");
    expect(/^ADOPT_TTY=/m.test(f.read("show-environment", "-g"))).toBe(false);
    const restart = f.run(["team", "up", "--last", "--yes"]);
    expect(restart.status, restart.stdout + restart.stderr).toBe(0);
    expect(restart.stdout).toContain("tap crew resume");
    expect(f.seats().parent).toMatchObject({ status: "active", instance: child.crew_owner_instance });
    expect(f.seats().child).toMatchObject({ status: "suspended", instance: child.instance });
    f.env.TMUX = `${f.env.TAP_TMUX_SOCKET_PATH},0,0`;
    f.env.TMUX_PANE = f.seats().parent.pane_id;
    f.env.ADOPT_TTY = f.read("display-message", "-p", "-t", f.seats().parent.pane_id, "#{pane_tty}");
    const resume = f.run(["crew", "resume"]);
    expect(resume.status, resume.stdout + resume.stderr).toBe(0);
    expect(f.seats().child).toMatchObject({ status: "active", instance: child.instance,
      crew_owner_instance: child.crew_owner_instance, harness_session_id: child.harness_session_id });
  } finally { await f.close(); }
}, 60000);

function downOnTerminal(f: Fixture, keys: string[], args: string[] = [], noColor = false) {
  const r = spawnSync("python3", [join(import.meta.dir, "support/pty-prompt.py"), JSON.stringify(keys),
    process.execPath, join(import.meta.dir, "../main.ts"), "admin", "down", ...args], {
    cwd: f.cwd, env: { ...f.env, ADOPT_TTY: undefined, PTY_PROMPT_MARKER: "(Esc quits): ", TERM: "xterm-256color", NO_COLOR: noColor ? "1" : undefined },
    encoding: "utf8", timeout: 65000,
  });
  expect(r.status, r.stderr).toBe(0);
  const shown = JSON.parse(r.stdout);
  expect(shown.before).toBeTruthy();
  // As in launcher-collision-prompt, mask Darwin's kernel-owned PENDIN
  // status bit while comparing every terminal mode before and after.
  const settled = (state: string) => state.replace(/lflag=([0-9a-f]+)/, (_, hex) =>
    `lflag=${(BigInt("0x" + hex) & ~0x20000000n).toString(16)}`);
  expect(settled(shown.after)).toBe(settled(shown.before));
  return shown as { output: string; exit: number };
}

test("interactive down groups teams, diagnoses only blockers, rescans and exits without writes", async () => {
  const f = crewFixture();
  try {
    external(f);
    const registry = secondTeam(f);
    edit(registry, doc => { delete doc.seats.parent.harness_session_id; });
    const before = [f.registry, registry].map(path => readFileSync(path, "utf8"));
    const shown = downOnTerminal(f, ["d", "\x1b"]);
    expect(shown.exit, shown.output).toBe(0);
    expect(shown.output).toContain("\x1b[");
    const text = shown.output.replace(/\x1b\[[0-9;]*m/g, "");
    expect(text.indexOf("Adopt")).toBeLessThan(text.indexOf("Blockers"));
    expect(text).toContain("no saved conversation ID");
    for (const key of ["[s] Skip", "[k] Kill", "[d] Doctor", "[e] Exit"]) expect(text).toContain(key);
    expect(text.lastIndexOf("Doctor — Other/parent")).toBeGreaterThan(text.lastIndexOf("Blockers"));
    expect(text).not.toContain("Doctor — Adopt/parent");
    expect(text.match(/Blockers/g)).toHaveLength(2);
    expect(text.match(/Scanning TAP teams and live panes/g)).toHaveLength(2);
    expect(text).toContain("nothing stopped");
    for (const answer of ["e", "\r"]) {
      const cancel = downOnTerminal(f, [answer], [], true);
      expect(cancel.exit).toBe(0);
      expect(cancel.output).not.toContain("\x1b[");
      expect(cancel.output).toContain("Scanning TAP teams");
    }
    expect([f.registry, registry].map(path => readFileSync(path, "utf8"))).toEqual(before);
    expect(existsSync(join(f.env.TAP_INDEX_HOME!, "machine-resume.json"))).toBe(false);
  } finally { await f.close(); }
}, 90000);

test.each(["s", "k"])("interactive %s requires final consent and saves only recoverable seats", async choice => {
  const f = crewFixture();
  try {
    external(f);
    const registry = secondTeam(f);
    edit(registry, doc => { delete doc.seats.parent.harness_session_id; });
    const declined = downOnTerminal(f, [choice, "\r"]);
    expect(declined.exit, declined.output).toBe(0);
    expect(f.seats().parent.status).toBe("active");
    expect(f.tmux("has-session", "-t", "=Other/parent").status).toBe(0);
    const action = downOnTerminal(f, [choice.toUpperCase(), "Y"]);
    expect(action.exit, action.output).toBe(choice === "s" ? 1 : 0);
    expect(action.output).toContain(choice === "s" ? "Stop 1 pane?" : "1 without resume");
    expect(f.seats().parent.status).toBe("suspended");
    expect(JSON.parse(readFileSync(registry, "utf8")).seats.parent.status).toBe(choice === "s" ? "active" : "suspended");
    expect(run(f, "up", "--dry-run").results.map((r: any) => r.team)).toEqual(["Adopt"]);
  } finally { await f.close(); }
}, 90000);

test("unblocked down asks once, defaults to cancel and never prompts during dry-run", async () => {
  const f = crewFixture();
  try {
    external(f);
    const preview = downOnTerminal(f, [], ["--dry-run"]);
    expect(preview.exit).toBe(0);
    expect(preview.output).toContain("Adopt");
    expect(preview.output).not.toContain("Choice [");
    expect(downOnTerminal(f, ["\x1b"]).exit).toBe(0);
    expect(f.seats().parent.status).toBe("active");
    const action = downOnTerminal(f, ["y"]);
    expect(action.exit, action.output).toBe(0);
    expect(action.output).toContain("Stop 1 pane?");
    expect(f.seats().parent.status).toBe("suspended");
  } finally { await f.close(); }
}, 75000);

test("Doctor names a bystander and Kill cannot target an unverified pane", async () => {
  const f = crewFixture();
  try {
    external(f);
    const pane = f.read("new-window", "-d", "-t", "Adopt/parent", "-P", "-F", "#{pane_id}", "sleep 600");
    const shared = downOnTerminal(f, ["d", "e"]);
    expect(shared.exit, shared.output).toBe(0);
    expect(shared.output).toContain(`${pane} runs sleep`);
    edit(f.registry, doc => { doc.seats.duplicate = { ...doc.seats.parent, instance: "dup" }; });
    const refused = downOnTerminal(f, ["k", "e"]);
    expect(refused.output).toContain("Kill is unavailable");
    expect(refused.output).toContain("protected");
    expect(f.seats().parent.status).toBe("active");
    expect(existsSync(join(f.env.TAP_INDEX_HOME!, "machine-resume.json"))).toBe(false);
  } finally { await f.close(); }
}, 90000);

test("down gives scan feedback before the list without printing per-launch settings", async () => {
  const f = crewFixture();
  try {
    external(f);
    f.env.PONYTAIL_DEFAULT_MODE = "ambient";
    edit(f.registry, doc => { doc.seats.parent.harness_env.PONYTAIL_DEFAULT_MODE = "declared"; });
    const before = readFileSync(f.registry, "utf8");
    const plain = f.run(["admin", "down", "--dry-run"]);
    expect(plain.status, plain.stderr).toBe(0);
    expect(plain.stderr).toBe("");
    const shown = downOnTerminal(f, ["n"]);
    expect(shown.exit, shown.output).toBe(0);
    const frame = shown.output.indexOf("Scanning TAP teams");
    const checking = shown.output.indexOf("Checking resume settings 1/1");
    expect(shown.output).toMatch(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] Scanning TAP teams/);
    const preview = shown.output.indexOf("tap admin down");
    expect(frame).toBeGreaterThanOrEqual(0);
    expect(checking).toBeGreaterThan(frame);
    expect(preview).toBeGreaterThan(checking);
    expect(shown.output.slice(checking, preview)).toContain("\r\x1b[2K");
    expect(shown.output.slice(preview)).not.toContain("Checking resume");
    expect(shown.output).not.toContain("PONYTAIL_DEFAULT_MODE");
    expect(readFileSync(f.registry, "utf8")).toBe(before);
    const json = downOnTerminal(f, [], ["--dry-run", "--json"]);
    expect(json.output).not.toContain("\x1b[");
    expect(JSON.parse(json.output)).toMatchObject({ ok: true, verb: "down" });
  } finally { await f.close(); }
}, 30000);

test("down keeps OpenCode tab settings quiet while validating the actual config", async () => {
  const f = crewFixture();
  try {
    external(f);
    const exe = join(f.root, "real/opencode");
    if (process.platform === "linux") copyFileSync("/bin/sleep", exe);
    else symlinkSync("/bin/sleep", exe);
    f.read("respawn-pane", "-k", "-t", f.seats().parent.pane_id, `exec '${exe}' 600`);
    edit(f.registry, doc => { Object.assign(doc.seats.parent, { harness: "opencode", harness_session_id: "ses_fixture" }); });
    const preview = f.run(["admin", "down", "--dry-run"]);
    expect(preview.status, preview.stderr).toBe(0);
    expect(preview.stdout).toContain("Adopt/parent  would_stop");
    expect(preview.stderr).not.toContain("OpenCode tabs.mode");
    edit(f.registry, doc => { doc.seats.parent.harness_env.OPENCODE_CLI_CONFIG_CONTENT = "malformed"; });
    const blocked = f.run(["admin", "down", "--dry-run"]);
    expect(blocked.status).toBe(1);
    expect(blocked.stderr).toContain("OPENCODE_CLI_CONFIG_CONTENT must be a JSON object");
  } finally { await f.close(); }
}, 30000);
