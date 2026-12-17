import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { removeScratchTree } from "./support/scratch";

const root = resolve(import.meta.dir, "../../..");
const fixture = (file: string) => readFileSync(join(import.meta.dir, "fixtures/agent-state", file), "utf8");

function run(args: string[], input = "", stateless = false) {
  const cwd = mkdtempSync(join(tmpdir(), "tap-frame-"));
  try {
    const env = { ...process.env, TAP_INDEX_HOME: join(cwd, "index"), TAP_HOME: join(cwd, "bus"),
      TAP_STATELESS: stateless ? "1" : undefined, TAP_JSON: "0" };
    const child = spawnSync(join(root, "bin/tap"), ["debug", "frame", ...args],
      { cwd, env, input, encoding: "utf8", timeout: 5000 });
    expect(child.error).toBeUndefined();
    expect(readdirSync(cwd)).toEqual([]);
    return { code: child.status, out: child.stdout, err: child.stderr };
  } finally { removeScratchTree(cwd); }
}

test("one idle Claude screen can have a draft, which never appears in the report", () => {
  const frame = fixture("claude/done-real.txt").replace("❯ ", "❯ UNPUBLISHED-TEXT");
  expect(frame).toContain("UNPUBLISHED-TEXT");
  const json = run(["claude", "--json"], frame);
  expect(json.code).toBe(0);
  expect(json.err).toBe("");
  expect(JSON.parse(json.out)).toEqual({ ok: true, harness: "claude", agent_state: "idle",
    agent_state_reason: "prompt_idle", input: "draft", input_reason: null });
  const human = run(["claude"], frame);
  expect(human.out).toContain("idle (prompt_idle)");
  expect(human.out).toContain("draft");
  expect(human.out).not.toContain("UNPUBLISHED-TEXT");
});

test("colour changes the Codex placeholder reading and a sign-in prompt stays blocked", () => {
  const painted = fixture("codex/idle.ansi");
  const report = (frame: string) => JSON.parse(run(["--json", "codex"], frame).out);
  expect(report(painted).input).toBe("ready");
  const plain = fixture("codex/idle.txt");
  expect(painted.replace(/\x1b\[[0-9;]*m/g, "")).toBe(plain);
  expect(report(plain).input).toBe("draft");
  expect(report(fixture("codex/sign-in-real.ansi"))).toMatchObject({
    agent_state: "blocked", agent_state_reason: "sign_in", input: "no-band",
  });
});

test("a staged Antigravity wire is distinct from an unreadable screen", () => {
  const staged = run(["agy", "--json"], fixture("agy/draft-real.txt"));
  expect(JSON.parse(staged.out)).toMatchObject({ agent_state_reason: "sentinel_unsubmitted", input: "draft" });
  expect(staged.out).not.toContain("[[TAP");
  const unknown = run(["agy", "--json"], "transcript only");
  expect(unknown.code).toBe(0);
  expect(JSON.parse(unknown.out)).toMatchObject({ agent_state: "unknown", input: "no-band",
    input_reason: "no recognized Antigravity composer" });
});

test("the remaining harnesses replay their own idle fixtures", () => {
  for (const harness of ["hermes", "cursor", "opencode"]) {
    const result = run([harness, "--json"], fixture(harness + "/idle.txt"));
    expect(JSON.parse(result.out)).toMatchObject({ harness, agent_state: "idle" });
  }
});

test("missing input, unknown harnesses and recorder options refuse without starting capture", () => {
  for (const args of [[], ["codex"], ["unsupported"], ["codex", "other"], ["codex", "--always-on"]]) {
    const result = run([...args, "--json"]);
    expect(result.code).toBe(2);
    expect(result.err).toBe("");
    expect(JSON.parse(result.out)).toMatchObject({ ok: false, error_class: "usage_error", action: "tap help debug" });
  }
  const human = run(["codex"]);
  expect(human.out).toBe("");
  expect(human.err).toContain("stdin");
  expect(run(["--help"]).out).toContain("tap debug frame");
  expect(run(["codex"], fixture("codex/idle.ansi"), true).code).not.toBe(0);
});
