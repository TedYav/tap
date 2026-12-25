import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { reconcile } from "../src/install-hooks";
import { shlexQuote as q } from "../src/launcher/invocation";
import { removeScratchTree } from "./support/scratch";

const REPO = resolve(import.meta.dir, "../../..");

function privatePane(launchId: string) {
  const runnerRoot = process.env.TMUX_TMPDIR;
  if (!runnerRoot) throw new Error("codex-session-start.test.ts: use runtime/bun/test/run.sh");
  const root = realpathSync(mkdtempSync(join(runnerRoot, "codex-start-")));
  const index = join(root, "index"), registry = join(root, ".tap/team-registry.json");
  const socket = join(root, "tmux.sock");
  const env: NodeJS.ProcessEnv = {
    ...process.env, HOME: join(root, "home"), TAP_INDEX_HOME: index,
    TAP_HOME: join(root, ".tap/bus"), TAP_LAUNCH_ROOT: root, TAP_LAUNCH_ID: launchId,
    TAP_TMUX_SOCKET_PATH: socket, TAP_SKIP_VERSION_BRIEFING: "1", TAP_SETUP_OPEN_GUIDE: "0",
  };
  for (const key of ["TMUX", "TMUX_PANE", "TAP_SELF", "TAP_STATELESS", "TAP_CLEAR_ID", "TAP_SERVER_EPOCH", "TAP_BOOT_ID", "TAP_HARNESS_SESSION_ID", "TAP_TRANSCRIPT_PATH"]) delete env[key];
  const tmux = (args: string[]) => {
    const r = spawnSync("tmux", ["-S", socket, ...args], { env, encoding: "utf8", timeout: 5000 });
    expect(r.status, r.stderr).toBe(0);
    return r.stdout.trim();
  };
  const close = () => {
    spawnSync("tmux", ["-S", socket, "kill-server"], { env, stdio: "ignore" });
    removeScratchTree(root);
  };
  for (const path of [env.HOME!, env.TAP_HOME!, index]) mkdirSync(path, { recursive: true });
  expect(spawnSync("git", ["init", "-q", root]).status).toBe(0);
  writeFileSync(join(index, "global-registry.json"), JSON.stringify({ schema: "0.20", teams: {
    guard: { root, registry_location: registry, state: "registered" },
  } }));
  return { root, index, registry, env, tmux, close };
}

// Exercise the real adapter in a real private pane: a hidden worker inherits
// valid launch evidence for an already accepted parent, exactly like a new
// interactive session. Only its payload's transcript field distinguishes it.
test("Codex workers stay silent and preserve the parent; persisted starts still bind", async () => {
  const { root, index, registry, tmux, close } = privatePane("launch-parent");
  const invalid = [undefined, null, "", 7, true, ["rollout.jsonl"], { path: "rollout.jsonl" }];
  const sources = ["startup", "resume", "clear", "compact", "fork"];
  const cases = [
    ...invalid.map((transcript_path, i) => ({ session_id: `worker-${i}`, source: "startup", transcript_path })),
    ...sources.map(source => ({ session_id: `live-${source}`, source, transcript_path: join(root, `missing-${source}.jsonl`) })),
    { session_id: "live-relaunch", source: "clear", transcript_path: join(root, "missing-relaunch.jsonl") },
  ];
  try {
    const script = join(root, "run.sh");
    const lines = ["#!/bin/bash", `while [ ! -e ${q(join(root, "start"))} ]; do sleep 0.02; done`];
    for (const [i, payload] of cases.entries()) {
      const relaunch = payload.session_id === "live-relaunch";
      writeFileSync(join(root, `${i}.json`), JSON.stringify({ cwd: root, hook_event_name: "SessionStart", ...payload }));
      if (relaunch) lines.push(`${q(process.execPath)} -e ${q(`import {readFileSync,writeFileSync} from 'node:fs'; const path=${JSON.stringify(registry)}; const doc=JSON.parse(readFileSync(path,'utf8')); doc.seats.agent.expected_clear_nonce='clear-relaunch'; writeFileSync(path,JSON.stringify(doc));`)}`);
      lines.push(
        `${relaunch ? "TAP_CLEAR_ID=clear-relaunch " : ""}bash ${q(join(REPO, "hooks/tap-codex-session-start.sh"))} < ${q(join(root, `${i}.json`))} > ${q(join(root, `${i}.out`))} 2> ${q(join(root, `${i}.err`))}`,
        `echo $? > ${q(join(root, `${i}.status`))}`,
        `cp ${q(registry)} ${q(join(root, `${i}.registry`))}`,
        // The first trace is created before any binding child. Checking after
        // every skipped invocation catches entry into sessionContext as well.
        `if [ -e ${q(join(index, "logs/startup.jsonl"))} ]; then touch ${q(join(root, `${i}.trace`))}; fi`,
      );
    }
    lines.push(`touch ${q(join(root, "done"))}`, "sleep 60");
    writeFileSync(script, lines.join("\n") + "\n");
    const pane = tmux(["new-session", "-d", "-s", "guard/agent", "-c", root, "-P", "-F", "#{pane_id}", `/bin/bash ${q(script)}`]);
    const [epoch, observedSocket] = tmux(["display-message", "-p", "-t", pane, "#{pid}:#{start_time}\t#{socket_path}"]).split("\t");
    writeFileSync(registry, JSON.stringify({ schema: "0.20", team: { name: "guard", worktree_root: root }, seats: {
      agent: { status: "active", delivery: "pane", harness: "codex", session: "guard/agent", pane: "guard/agent:0.0", pane_id: pane,
        server_epoch: `srv:${epoch}`, server_socket: observedSocket, instance: "agent|parent", launch_witness: "launch-parent",
        harness_session_id: "parent-session", transcript_path: join(root, "parent.jsonl"), identity_capture_result: { decision: "accepted" } },
    } }));
    const before = readFileSync(registry, "utf8");
    writeFileSync(join(root, "start"), "");
    const deadline = Date.now() + 45000;
    while (!existsSync(join(root, "done")) && Date.now() < deadline) await Bun.sleep(25);
    expect(existsSync(join(root, "done"))).toBe(true);
    for (const [i, payload] of cases.entries()) {
      expect(readFileSync(join(root, `${i}.status`), "utf8").trim(), payload.session_id).toBe("0");
      const out = readFileSync(join(root, `${i}.out`), "utf8");
      const saved = readFileSync(join(root, `${i}.registry`), "utf8");
      if (i < invalid.length) {
        expect(out, payload.session_id).toBe("");
        expect(readFileSync(join(root, `${i}.err`), "utf8")).toBe("");
        expect(saved, payload.session_id).toBe(before);
        expect(existsSync(join(root, `${i}.trace`))).toBe(false);
      } else {
        const context = JSON.parse(out).hookSpecificOutput.additionalContext;
        expect(context).toContain("TAP: registered as agent on team guard.");
        expect(context).toContain("TAP skills:");
        expect(JSON.parse(saved).seats.agent.harness_session_id).toBe(payload.session_id);
        expect(JSON.parse(saved).seats.agent.instance).toBe("agent|parent");
        if (payload.session_id === "live-relaunch") {
          // Registration answers the nonce; the launcher clears its expectation.
          expect(JSON.parse(saved).seats.agent.expected_clear_nonce).toBe("clear-relaunch");
          expect(JSON.parse(saved).seats.agent.clear_nonce).toBe("clear-relaunch");
        }
        expect(existsSync(payload.transcript_path as string)).toBe(false);
      }
    }
  } finally {
    close();
  }
}, 60000);

test.each(["child-thread", "parent-thread"])("Codex fork hook only permits relaunch with the child's own ID (received %s)", async sessionId => {
  const hook = join(REPO, "hooks/tap-codex-session-start.sh");
  const { bytes } = reconcile(Buffer.alloc(0), hook, join(REPO, "hooks/tap-shell-body-guard.ts"));
  const config = Bun.TOML.parse(bytes.toString()) as {
    hooks: { SessionStart: { matcher: string; hooks: { command: string }[] }[] };
  };
  const rule = config.hooks.SessionStart[0]!;
  expect(rule.hooks[0]!.command).toBe(hook);
  const { root, registry, env, tmux, close } = privatePane("launch-child");
  try {
    const payload = { cwd: root, hook_event_name: "SessionStart", source: "fork",
      session_id: sessionId, transcript_path: join(root, "child.jsonl") };
    const start = join(root, "start"), done = join(root, "done");
    const script = join(root, "run.sh");
    // Registration observes the pane's executable. Give the driver a Codex
    // process name without starting a real client or using its credentials.
    const driver = join(root, "codex");
    copyFileSync(Bun.which("bash")!, driver);
    // Apply the emitted filter before invoking the command, just as the harness does.
    writeFileSync(script, [
      `while [ ! -e ${q(start)} ]; do sleep 0.02; done`,
      new RegExp(rule.matcher).test(payload.source)
        ? `printf %s ${q(JSON.stringify(payload))} | bash ${q(rule.hooks[0]!.command)}` : ":",
      `touch ${q(done)}`, "sleep 60",
    ].join("\n"));
    const seed = tmux(["new-session", "-d", "-s", "guard/seed", "-c", root, "-P", "-F", "#{pane_id}", "sleep 60"]);
    const child = tmux(["new-session", "-d", "-s", "guard/child", "-c", root, "-P", "-F", "#{pane_id}", `exec ${q(driver)} ${q(script)}`]);
    const [epoch, socket] = tmux(["display-message", "-p", "-t", child, "#{pid}:#{start_time}\t#{socket_path}"]).split("\t");
    const common = { status: "active", delivery: "pane", harness: "codex", server_epoch: `srv:${epoch}`, server_socket: socket };
    const parent = { ...common, session: "guard/seed", pane: "guard/seed:0.0", pane_id: seed, instance: "seed|parent",
      harness_session_id: "parent-thread", transcript_path: join(root, "parent.jsonl") };
    const team = { name: "guard", worktree_root: root };
    const row = { ...common, session: "guard/child", pane: "guard/child:0.0", pane_id: child, instance: "child|new",
      launch_witness: "launch-child", identity_capture: { mode: "launcher_new" } };
    writeFileSync(registry, JSON.stringify({ schema: "0.20", team, seats: { seed: parent, child: row } }));
    mkdirSync(join(env.TAP_HOME!, "receipts"), { recursive: true });
    const preview = () => spawnSync(join(REPO, "bin/tap"), [
      "session", "relaunch", "guard/child", "--dry-run", "--json", "--",
      "-c", "model_context_window=1000000", "-c", "model_auto_compact_token_limit=850000",
    ], { cwd: root, env, encoding: "utf8", timeout: 10000 });
    const expectUnbound = () => {
      const result = preview();
      expect(result.status, result.stdout + result.stderr).toBe(1);
      expect(JSON.parse(result.stdout).results[0]).toMatchObject({
        error_class: "no_exact_resume_identity", reason: expect.stringContaining("revive tier 'picker'"),
      });
    };
    expectUnbound();
    writeFileSync(start, "");
    const deadline = Date.now() + 15000;
    while (!existsSync(done) && Date.now() < deadline) await Bun.sleep(25);
    expect(existsSync(done)).toBe(true);
    const { seats } = JSON.parse(readFileSync(registry, "utf8"));
    expect(seats.seed).toEqual(parent);
    expect(seats.child.harness).toBe("codex");
    expect(seats.child.instance).toBe(row.instance);
    if (sessionId === parent.harness_session_id) {
      expect(seats.child.quarantined_harness_session_id).toBe(sessionId);
      expect(seats.child.harness_session_id).toBeFalsy();
      expectUnbound();
      return;
    }
    expect(seats.child.harness_session_id, rule.matcher).toBe(payload.session_id);
    expect(seats.child.transcript_path).toBe(payload.transcript_path);
    const after = preview();
    expect(after.status, after.stdout + after.stderr).toBe(0);
    const result = JSON.parse(after.stdout).results[0];
    expect(result.status).toBe("would-resume");
    expect(result.stdout).toContain(payload.session_id);
    expect(result.stdout).not.toContain(parent.harness_session_id);
    expect(result.stdout).toContain("model_context_window=1000000");
    expect(result.stdout).toContain("model_auto_compact_token_limit=850000");
  } finally {
    close();
  }
}, 30000);
