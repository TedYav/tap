// The OpenCode plugin runs `session-start.ts context-shared` on every prompt in the
// shared service. It may wait only while a shared seat is being launched or replaced.
import { afterAll, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeScratchTree } from "./support/scratch";

const work = realpathSync(mkdtempSync(join(tmpdir(), "shared-wait-")));
afterAll(() => removeScratchTree(work));
type Row = Record<string, unknown>;
let count = 0;

function look(before: (active: Row) => Row | null, after?: (active: Row) => Row) {
  const root = join(work, String(count++)), index = join(root, "index"), registry = join(root, ".tap/team-registry.json");
  for (const dir of [index, join(root, ".tap/bus")]) mkdirSync(dir, { recursive: true });
  const socket = join(root, "socket");
  const service = { id: "native", pid: 10, start: 1000, url: "http://127.0.0.1:1234", version: "2.1.2", file: join(root, "service.json") };
  const active: Row = { harness: "opencode", harness_session_id: "ses_alpha", status: "active", status_reason: "", delivery: "pane",
    instance: "alpha|one", pane: "t/alpha:0.0", pane_id: "%1", session: "t/alpha", server_epoch: "srv:100:200",
    server_socket: socket, opencode_server_mode: "shared", opencode_service: service };
  const row = before({ ...active });
  writeFileSync(registry, JSON.stringify({ schema: "0.20", team: { name: "t", worktree_root: root }, seats: row ? { alpha: row } : {} }));
  writeFileSync(join(index, "global-registry.json"), JSON.stringify({ schema: "0.20", teams: { t: { root, registry_location: registry, state: "registered" } } }));
  writeFileSync(join(root, "plan.json"), JSON.stringify({ registry, socket, service, ...(after ? { at: 3, after: after({ ...active }) } : {}) }));
  const result = spawnSync(process.execPath, ["--preload", join(import.meta.dir, "support/opencode-shared-context-preload.ts"),
    join(import.meta.dir, "../src/session-start.ts"), "context-shared", "ses_alpha", root], {
    cwd: root, encoding: "utf8", timeout: 30_000,
    env: { ...process.env, SHARED_CONTEXT_FIXTURE: root, TAP_INDEX_HOME: index, TAP_HOME: join(root, ".tap/bus") },
  });
  return { code: result.status, stdout: result.stdout, stderr: result.stderr, looks: readFileSync(join(root, "looks"), "utf8").length };
}
const without = (row: Row, ...keys: string[]): Row => Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key)));

// One look, not a clock: a wait shows up as more looks however loaded the machine is.
for (const [name, before] of [
  ["no seats at all", () => null],
  ["another shared seat already running", row => ({ ...row, harness_session_id: "ses_other" })],
  ["a private OpenCode seat still launching", row => ({ ...without(row, "harness_session_id", "pane_id"), status: "pending", launch_id: "one", opencode_server_mode: "private" })],
  ["another harness still launching", row => ({ ...without(row, "harness_session_id", "opencode_server_mode"), harness: "codex", status: "pending", launch_id: "one" })],
  ["a private seat that owns this session", row => ({ ...row, opencode_server_mode: "private" })],
  ["a suspended seat that owns this session", row => ({ ...row, status: "suspended" })],
] as [string, (row: Row) => Row | null][]) {
  test(`a window that is not a TAP seat is answered after one look: ${name}`, () => {
    expect(look(before)).toMatchObject({ code: 1, stdout: "", looks: 1 });
  });
}

const launches: [string, (row: Row) => Row][] = [
  ["reserved, session not recorded yet", row => ({ ...without(row, "harness_session_id", "pane", "pane_id", "status_reason"), status: "pending", launch_id: "one" })],
  ["bound and starting", row => ({ ...row, status_reason: "launching", launch_id: "one" })],
  // tap clear: the row keeps the old session and has no launch_id until the new one is verified.
  ["replaced in its pane with a new session", row => ({ ...row, status_reason: "launching", expected_clear_nonce: "one", harness_session_id: "ses_before" })],
];
for (const [name, before] of launches) {
  test(`a real seat still gets its context when it becomes active during the look: ${name}`, () => {
    const seen = look(before, row => row);
    expect(seen).toMatchObject({ code: 0, looks: 4 });
    expect(seen.stdout).toContain("TAP: registered as alpha on team t");
  });
}

test("the wait ends when the launch it was waiting for turns out to be another seat", () => {
  expect(look(row => ({ ...without(row, "harness_session_id"), status: "pending", launch_id: "one" }),
    row => ({ ...row, harness_session_id: "ses_other" }))).toMatchObject({ code: 1, stdout: "", looks: 3 });
});
