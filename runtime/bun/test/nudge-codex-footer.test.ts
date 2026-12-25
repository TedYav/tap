import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

// `tap nudge` against a Codex seat whose footer has rows the reader once took for typed text. The public verb,
// the recorded recovery effects and the composer proof all run. The fake tmux serves a captured screen and an
// empty box once Enter lands.
const screen = (name: string) => readFileSync(join(import.meta.dir, `fixtures/codex-persistent-footer/${name}.ansi`), "utf8");
const EMPTY = (() => {
  const rows = screen("activity-and-warnings").split("\n");
  return [rows[0], "\x1b[1m\x1b[39m›\x1b[0m \x1b[2mAsk Codex to do anything\x1b[0m", ...rows.slice(3)].join("\n");
})();

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

function seat(frame: string) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "tap-nudge-footer-")));
  roots.push(root);
  for (const p of ["bin", "bus/payloads", "bus/receipts", "config/tap", "index", "state"]) mkdirSync(join(root, p), { recursive: true });
  writeFileSync(join(root, "index/global-registry.json"), JSON.stringify({ schema: "0.20", teams: {} }));
  writeFileSync(join(root, "bus/registry.json"), JSON.stringify({ schema: "0.20", team: { name: "testteam" }, seats: {
    peer: { session: "testteam/peer", pane: "testteam/peer:0.0", pane_id: "%301", harness: "codex", server_epoch: "srv:900:100", boot_id: "boot:1", status: "active" },
  } }));
  writeFileSync(join(root, "state/frame"), frame);
  writeFileSync(join(root, "state/effects"), "");
  writeFileSync(join(root, "bin/tmux"), `#!${process.execPath}
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2); while (["-L", "-S"].includes(args[0])) args.splice(0, 2);
const cmd = args[0], fmt = args.at(-1), root = process.env.FAKE_ROOT;
const fields = { pid: "900", start_time: "100", pane_id: "%301", session_name: "testteam/peer", pane_pid: "301", pane_current_command: "codex",
  pane_dead: "0", pane_in_mode: "0", pane_mode: "", session_attached: "0", session_windows: "1", pane_width: "96", window_width: "96", window_height: "24" };
if (cmd === "display-message") console.log(fmt.replace(/#\\{(\\w+)\\}/g, (_, name) => fields[name] ?? ""));
else if (cmd === "list-sessions") console.log("testteam/peer\\t900:100");
else if (cmd === "list-panes" && fmt === "#{pane_id}") console.log("%301");
else if (cmd === "list-panes" && fmt === "#{session_name}\\t#{pane_id}") console.log("testteam/peer\\t%301");
else if (cmd === "list-panes") console.log("testteam/peer\\ttestteam/peer:0.0\\t%301\\tcodex\\t301\\t900:100\\t0");
else if (cmd === "capture-pane") process.stdout.write(readFileSync(root + "/state/frame"));
else if (cmd === "send-keys") {
  appendFileSync(root + "/state/effects", args.slice(3).join(" ") + "\\n");
  if (args.includes("Enter")) writeFileSync(root + "/state/frame", ${JSON.stringify(EMPTY)});
}
`, { mode: 0o700 });
  const env = { ...process.env, HOME: root, XDG_CONFIG_HOME: join(root, "config"), TAP_HOME: join(root, "bus"), TAP_INDEX_HOME: join(root, "index"),
    TAP_SERVER_EPOCH: "srv:900:100", TAP_BOOT_ID: "boot:1", PATH: join(root, "bin") + ":" + process.env.PATH, FAKE_ROOT: root, TAP_TUI_SETTLE_SCALE: "0.01" };
  return { nudge: (...extra: string[]) => spawnSync("bash", [resolve(import.meta.dir, "../../../bin/tap"), "nudge", "peer", ...extra], { cwd: root, env, encoding: "utf8", timeout: 25000 }),
    keys: () => readFileSync(join(root, "state/effects"), "utf8") };
}
/** The captured screen with a line typed under the staged nudge, inside the box. */
function typedUnder(name: string): string {
  const rows = screen(name).split("\n");
  return [...rows.slice(0, 3), "  and one more thing", ...rows.slice(3)].join("\n");
}

for (const name of ["activity-and-warnings", "wrapped-separator"]) {
  test(`a nudge left in Codex's box above a ${name} footer gets its one Enter`, () => {
    const peer = seat(screen(name));
    expect(peer.nudge("--dry-run").stdout).toContain("rung 2: would press Enter once on the staged sentinel");
    expect(peer.keys()).toBe("");
    const result = peer.nudge("--no-interrupt");
    expect({ status: result.status, stderr: result.stderr }).toMatchObject({ status: 0 });
    expect(result.stdout).toContain("re-submitted");
    expect(result.stderr).toContain("holds a complete TAP nudge");
    expect(result.stderr).not.toContain("scrolled tail");
    expect(peer.keys()).toBe("Enter\n");
  }, 30000);
}

test("text typed under a staged nudge keeps Enter back, and both the dry run and the real run say so", () => {
  const peer = seat(typedUnder("activity-and-warnings"));
  const dry = peer.nudge("--dry-run");
  expect(dry.stdout).toContain("rung 2: would withhold Enter");
  expect(dry.stdout).not.toContain("would press Enter");
  const result = peer.nudge("--no-interrupt");
  expect(result.status).toBe(5);
  expect(result.stderr).not.toContain("submitting it");
  expect(result.stderr.split("\n").filter(line => line.includes("Enter withheld"))).toHaveLength(1);
  expect(peer.keys()).toBe("");
}, 30000);
