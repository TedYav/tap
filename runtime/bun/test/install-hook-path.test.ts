import { afterAll, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stubHarnessCommands } from "./support/harness-stubs";
import { removeScratchTree } from "./support/scratch";

const source = join(import.meta.dir, "../../..");
const base = realpathSync(mkdtempSync(join(tmpdir(), "tap-path-")));
const project = join(base, "my project");
mkdirSync(project);
const tools = stubHarnessCommands(join(base, "tools"));
afterAll(() => removeScratchTree(base));

function fixture(name: string, host: string) {
  const root = join(base, name), home = mkdtempSync(join(base, "home-"));
  mkdirSync(root);
  if (host) mkdirSync(join(home, host), { recursive: true });
  copyFileSync(join(source, "install.sh"), join(root, "install.sh"));
  symlinkSync(join(source, "runtime"), join(root, "runtime"));
  const env = { ...process.env, HOME: home, PATH: tools + ":" + process.env.PATH, TAP_INDEX_HOME: join(home, ".tap"),
    XDG_CONFIG_HOME: join(home, ".config"), TAP_SETUP_OPEN_GUIDE: "0", GIT_CONFIG_GLOBAL: "/dev/null" };
  expect(spawnSync("git", ["init", "-q"], { cwd: root, env }).status).toBe(0);
  const run = (args: string[], hooks = "1", path = root) => spawnSync("bash", [join(path, "install.sh"), ...args],
    { cwd: project, env: { ...env, TAP_INSTALL_HOOK: hooks }, encoding: "utf8" });
  return { run, root, home };
}

test("the installer warns in the preview and refuses unsafe hook commands before writing", () => {
  const cases = [
    ["My tools", ".claude", '" "'], ["Pat's", ".codex", '"\'"'], ["cash$", ".cursor", '"$"'],
    ["wide\u00a0space", ".gemini", '"\\u00a0"'], ["tab\there", ".claude", '"\\t"'],
    ["line\nbreak", ".codex", '"\\n"'], ["control\u0001", ".cursor", '"\\u0001"'],
  ] as const;
  for (const [index, [name, host, character]] of cases.entries()) {
    const { run, root, home } = fixture(name, host);
    const alias = join(base, "link-" + index);
    symlinkSync(root, alias);
    const report = run(["--report"], "1", alias);
    expect(report.status, report.stderr).toBe(0);
    expect(report.stderr).toContain("would refuse hook wiring");
    expect(report.stderr).toContain(character);
    const apply = run([], "1", alias);
    expect(apply.status).toBe(1);
    expect(apply.stderr).toContain("REFUSED");
    expect(apply.stderr).toContain("tap-shell-body-guard");
    expect(apply.stderr).toContain("uninstall");
    expect(readdirSync(home)).toEqual([host]);
    expect(readdirSync(join(home, host))).toEqual([]);
  }
}, 30_000);

test("the path restriction belongs only to unquoted hook commands", () => {
  for (const name of ["José", "Jose\u0301-team", "ops+build_3@mac:trial,1%"]) {
    const { run, root } = fixture(name, ".claude");
    const report = run(["--report"]);
    expect(report.status, report.stderr).toBe(0);
    expect(report.stderr).not.toContain("would refuse");
    // Only these fixed accepted names are exercised as shell words.
    const hook = join(name, "hooks/tap-shell-body-guard.ts");
    mkdirSync(join(root, "hooks"));
    writeFileSync(join(base, hook), '#!/bin/sh\nprintf "%s" "$0"\n', { mode: 0o755 });
    expect(spawnSync("/bin/sh", ["-c", hook], { cwd: base, encoding: "utf8" }).stdout).toBe(hook);
  }
  for (const [name, host, hooks] of [["no hooks", ".codex", "0"], ["only open code", ".config/opencode", "1"],
    ["no harness", "", "1"]] as const) {
    const { run, home } = fixture(name, host);
    const r = run(["--report"], hooks);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stderr).not.toContain("would refuse");
    expect(existsSync(join(home, ".tap"))).toBe(false);
  }
}, 30_000);
