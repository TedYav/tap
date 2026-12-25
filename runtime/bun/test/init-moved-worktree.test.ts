import { afterEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initRoot, InitRefusal } from "../src/verbs/init";
import { Bus } from "../src/bus";
import { writeEmptyTeamRegistry } from "../src/register-authority";

const REPO = join(import.meta.dir, "..", "..", "..");
const TAP = join(REPO, "bin", "tap");
const original = { ...process.env };
const roots: string[] = [];

afterEach(() => {
  process.env = { ...original };
  for (const path of roots.splice(0)) rmSync(path, { recursive: true, force: true });
});

function sandbox(name = "proj-empty") {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "init-moved-")));
  roots.push(base);
  const home = join(base, "home");
  const index = join(base, "index");
  const root = join(base, name);
  const claudeHome = join(home, ".claude");
  const codexHome = join(home, ".codex");
  const geminiHome = join(home, ".gemini");
  const cursorHome = join(home, ".cursor");
  for (const dir of [home, index, root, claudeHome, codexHome, geminiHome, cursorHome]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(index, "global-registry.json"), '{"schema":"0.20","teams":{}}\n');
  writeFileSync(join(home, ".claude.json"), "{}\n");
  writeFileSync(join(codexHome, "config.toml"), "");
  expect(Bun.spawnSync(["git", "init", "-q", "-b", "main", root]).exitCode).toBe(0);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: home,
    XDG_CONFIG_HOME: join(home, ".config"),
    TAP_INDEX_HOME: index,
    TAP_CLAUDE_HOME: claudeHome,
    TAP_CODEX_HOME: codexHome,
    TAP_GEMINI_HOME: geminiHome,
    TAP_CURSOR_HOME: cursorHome,
    TAP_LOCK_DIR: join(base, "locks"),
    TAP_SESSION_MANIFEST: join(base, "sessions.json"),
    OPENCODE_DB_PATH: join(base, "opencode.db"),
    TAP_VERSION_SEEN_PATH: join(base, "version-seen.json"),
    TAP_STATELESS: "0",
  };
  delete env.TAP_HOME;
  delete env.TMUX;
  delete env.TMUX_PANE;
  delete env.TAP_SELF;
  process.env = { ...env };
  const runTap = (cwd: string, args: string[]) => Bun.spawnSync([TAP, ...args], {
    cwd, env, stdin: "ignore", stdout: "pipe", stderr: "pipe", timeout: 20_000,
  });
  return { base, home, index, root, claudeHome, codexHome, geminiHome, cursorHome, env, runTap };
}

function snapshotTrust(fx: ReturnType<typeof sandbox>) {
  return {
    claude: readFileSync(join(fx.home, ".claude.json"), "utf8"),
    codex: readFileSync(join(fx.codexHome, "config.toml"), "utf8"),
    global: readFileSync(join(fx.index, "global-registry.json"), "utf8"),
  };
}

test("moved empty project refuses tap init before any writes (apply, dry-run, forLaunch, --team) and recovers cleanly", () => {
  const fx = sandbox("proj-empty");
  expect(fx.runTap(fx.root, ["init", "--yes", "--no-instructions"]).exitCode).toBe(0);
  const moved = join(fx.base, "proj-empty-moved");
  renameSync(fx.root, moved);

  const registryPath = join(moved, ".tap", "team-registry.json");
  const beforeRegistry = readFileSync(registryPath, "utf8");
  const before = snapshotTrust(fx);

  // Immediately after moving (before anyone retries tap init), tap doctor must
  // keep acting_registry_unreachable authority while truthfully explaining the
  // stale worktree_root and giving a non-conflicting no-loss recovery (no writes).
  const preInitDocJsonRes = fx.runTap(moved, ["doctor", "--json"]);
  expect(preInitDocJsonRes.exitCode, preInitDocJsonRes.stderr.toString()).toBe(1);
  const preInitDocJson = JSON.parse(preInitDocJsonRes.stdout.toString());
  expect(preInitDocJson.ok).toBe(false);
  const preMismatch = preInitDocJson.findings.filter((f: { name: string }) => f.name === "worktree_root_mismatch");
  expect(preMismatch).toHaveLength(1);
  expect(preMismatch[0].detail.path).toBe(registryPath);
  expect(preMismatch[0].detail.recorded_worktree_root).toBe(fx.root);
  expect(preMismatch[0].detail.enrolled_root).toBe(moved);
  const preUnreach = preInitDocJson.findings.filter((f: { name: string }) => f.name === "acting_registry_unreachable");
  expect(preUnreach).toHaveLength(1);
  expect(preUnreach[0].detail.action).toContain(fx.root);
  expect(preUnreach[0].detail.action).toContain(join(moved, ".tap"));
  expect(preUnreach[0].detail.action).not.toBe("tap init");
  expect(readFileSync(registryPath, "utf8")).toBe(beforeRegistry);
  expect(snapshotTrust(fx)).toEqual(before);

  const preInitDocHuman = fx.runTap(moved, ["doctor"]);
  expect(preInitDocHuman.exitCode).toBe(1);
  const combinedPre = `${preInitDocHuman.stdout.toString()}\n${preInitDocHuman.stderr.toString()}`;
  expect(combinedPre).toContain("acting_registry_unreachable");
  expect(combinedPre).toContain(fx.root);
  expect(combinedPre).toContain(moved);
  expect(combinedPre).toContain(join(moved, ".tap"));
  expect(combinedPre).not.toContain("next: tap init to recreate a blank registry");
  expect(readFileSync(registryPath, "utf8")).toBe(beforeRegistry);
  expect(snapshotTrust(fx)).toEqual(before);

  // Public CLI apply, dry-run, and --team override must all refuse team_moved without mutating anything.
  for (const args of [
    ["init", "--json", "--yes", "--no-instructions"],
    ["init", "--json", "--yes", "--no-instructions", "--dry-run"],
    ["init", "--json", "--yes", "--no-instructions", "--team", "proj-empty-moved"],
  ]) {
    const res = fx.runTap(moved, args);
    expect(res.exitCode, `${args.join(" ")}: ${res.stdout.toString()} ${res.stderr.toString()}`).toBe(1);
    const doc = JSON.parse(res.stdout.toString());
    expect(doc.ok).toBe(false);
    expect(doc.error_class).toBe("team_moved");
    expect(doc.detail).toContain(fx.root);
    expect(doc.detail).toContain(moved);
    expect(doc.action).toContain(fx.root);
    expect(doc.action).toContain(join(moved, ".tap"));
    expect(doc.changes).toEqual([]);
    expect(readFileSync(registryPath, "utf8")).toBe(beforeRegistry);
    expect(snapshotTrust(fx)).toEqual(before);
  }

  // Implicit --for-launch must refuse too.
  for (const dryRun of [false, true]) {
    let caught: unknown;
    try { initRoot(moved, { yes: true, json: true, forLaunch: true, dryRun, noInstructions: true }); }
    catch (err) { caught = err; }
    expect(caught).toBeInstanceOf(InitRefusal);
    expect((caught as InitRefusal).errorClass).toBe("team_moved");
    expect(snapshotTrust(fx)).toEqual(before);
  }

  // No-loss recovery option 1: moving .tap aside lets tap init create a fresh working team.
  renameSync(join(moved, ".tap"), join(moved, ".tap.moved"));
  const freshInit = fx.runTap(moved, ["init", "--yes", "--no-instructions"]);
  expect(freshInit.exitCode, freshInit.stderr.toString()).toBe(0);
  const reg = fx.runTap(moved, ["register", "alice", "--delivery", "poll"]);
  expect(reg.exitCode, reg.stderr.toString()).toBe(0);
  const docAfter = fx.runTap(moved, ["doctor", "--json"]);
  expect(docAfter.exitCode, docAfter.stderr.toString()).toBe(0);
  const doctorJson = JSON.parse(docAfter.stdout.toString());
  expect(doctorJson.findings.filter((f: { name: string }) => f.name === "worktree_root_mismatch")).toEqual([]);
});

test("moved empty project keeping same basename under a new parent refuses before writes and recovers after moving .tap aside", () => {
  const fx = sandbox("dir-a/app");
  expect(fx.runTap(fx.root, ["init", "--yes", "--no-instructions"]).exitCode).toBe(0);
  const movedParent = join(fx.base, "dir-b");
  mkdirSync(movedParent, { recursive: true });
  const moved = join(movedParent, "app");
  renameSync(fx.root, moved);

  const before = snapshotTrust(fx);
  const res = fx.runTap(moved, ["init", "--json", "--yes", "--no-instructions"]);
  expect(res.exitCode).toBe(1);
  const doc = JSON.parse(res.stdout.toString());
  expect(doc.error_class).toBe("team_moved");
  expect(doc.detail).toContain(fx.root);
  expect(doc.detail).toContain(moved);
  expect(snapshotTrust(fx)).toEqual(before);

  renameSync(join(moved, ".tap"), join(moved, ".tap.old"));
  expect(fx.runTap(moved, ["init", "--yes", "--no-instructions"]).exitCode).toBe(0);
  expect(fx.runTap(moved, ["register", "alice", "--delivery", "poll"]).exitCode).toBe(0);
});

test("already-broken enrolled state is flagged by both tap doctor and tap init and heals cleanly via non-conflicting steps", () => {
  const fx = sandbox("proj-broken");
  expect(fx.runTap(fx.root, ["init", "--yes", "--no-instructions"]).exitCode).toBe(0);
  const moved = join(fx.base, "proj-broken-moved");
  renameSync(fx.root, moved);

  // Simulate pre-fix broken enrollment: global-registry updated to moved root while team-registry kept old worktree_root.
  const movedRegistry = join(moved, ".tap", "team-registry.json");
  writeFileSync(join(fx.index, "global-registry.json"), `${JSON.stringify({
    schema: "0.20",
    teams: { "proj-broken": { root: moved, registry_location: movedRegistry, state: "registered" } },
  }, null, 2)}\n`);

  const before = snapshotTrust(fx);
  const initRes = fx.runTap(moved, ["init", "--json", "--yes", "--no-instructions"]);
  expect(initRes.exitCode, initRes.stdout.toString()).toBe(1);
  const initDoc = JSON.parse(initRes.stdout.toString());
  expect(initDoc.error_class).toBe("team_moved");
  expect(initDoc.detail).toContain(fx.root);
  expect(initDoc.detail).toContain(moved);
  expect(initDoc.action).toContain("tap admin retire proj-broken");
  expect(initDoc.action).toContain("confirm this team is unused");
  expect(initDoc.action).toContain("withdraws inbound");
  expect(snapshotTrust(fx)).toEqual(before);

  const docRes = fx.runTap(moved, ["doctor", "--json"]);
  expect(docRes.exitCode, docRes.stderr.toString()).toBe(0);
  const docJson = JSON.parse(docRes.stdout.toString());
  const mismatches = docJson.findings.filter((f: { name: string }) => f.name === "worktree_root_mismatch");
  expect(mismatches).toHaveLength(1);
  expect(mismatches[0].detail.recorded_worktree_root).toBe(fx.root);
  expect(mismatches[0].detail.enrolled_root).toBe(moved);

  const docHuman = fx.runTap(moved, ["doctor"]);
  expect(docHuman.stderr.toString()).toContain("worktree_root");
  expect(docHuman.stderr.toString()).toContain(fx.root);
  expect(docHuman.stderr.toString()).toContain(moved);
  expect(docHuman.stderr.toString()).toContain("tap admin retire proj-broken");

  // Follow the reported no-loss recovery: retire -> move .tap aside -> tap init.
  expect(fx.runTap(moved, ["admin", "retire", "proj-broken"]).exitCode).toBe(0);
  renameSync(join(moved, ".tap"), join(moved, ".tap.broken"));
  expect(fx.runTap(moved, ["init", "--yes", "--no-instructions"]).exitCode).toBe(0);
  expect(fx.runTap(moved, ["register", "alice", "--delivery", "poll"]).exitCode).toBe(0);
  const healedDoc = JSON.parse(fx.runTap(moved, ["doctor", "--json"]).stdout.toString());
  expect(healedDoc.findings.filter((f: { name: string }) => f.name === "worktree_root_mismatch")).toEqual([]);
});

test("controls: interrupted creation retry, symlink alias to same physical root, linked worktrees, and relocated acting registry", () => {
  // (1) Interrupted creation retry: team-registry.json exists with matching worktree_root and empty seats, not yet enrolled.
  const retry = sandbox("proj-retry");
  new Bus(join(retry.root, ".tap", "bus")).ensureDirs(false);
  writeEmptyTeamRegistry(join(retry.root, ".tap", "team-registry.json"), "proj-retry", retry.root);
  const retryInit = retry.runTap(retry.root, ["init", "--yes", "--no-instructions"]);
  expect(retryInit.exitCode, retryInit.stderr.toString()).toBe(0);

  // (2) Symlink alias mapping to the same physical root must NOT false-positive.
  const alias = sandbox("proj-alias");
  const linkPath = join(alias.base, "proj-alias-link");
  symlinkSync(alias.root, linkPath);
  new Bus(join(alias.root, ".tap", "bus")).ensureDirs(false);
  writeEmptyTeamRegistry(join(alias.root, ".tap", "team-registry.json"), "proj-alias", linkPath);
  expect(alias.runTap(alias.root, ["init", "--yes", "--no-instructions"]).exitCode).toBe(0);
  const aliasDoc = JSON.parse(alias.runTap(alias.root, ["doctor", "--json"]).stdout.toString());
  expect(aliasDoc.findings.filter((f: { name: string }) => f.name === "worktree_root_mismatch")).toEqual([]);

  // (3) Linked git worktree: matching worktree_root works; stale worktree_root refuses.
  const wt = sandbox("proj-wt-main");
  expect(Bun.spawnSync(["git", "-C", wt.root, "-c", "user.name=T", "-c", "user.email=t@example.invalid", "commit", "--allow-empty", "-qm", "init"]).exitCode).toBe(0);
  const linked = join(wt.base, "proj-wt-linked");
  expect(Bun.spawnSync(["git", "-C", wt.root, "worktree", "add", "-qb", "wt-branch", linked]).exitCode).toBe(0);
  expect(wt.runTap(linked, ["init", "--yes", "--no-instructions"]).exitCode).toBe(0);
  const linked2 = join(wt.base, "proj-wt-linked2");
  expect(Bun.spawnSync(["git", "-C", wt.root, "worktree", "add", "-qb", "wt-branch2", linked2]).exitCode).toBe(0);
  mkdirSync(join(linked2, ".tap"), { recursive: true });
  writeFileSync(join(linked2, ".tap", "team-registry.json"), readFileSync(join(linked, ".tap", "team-registry.json"), "utf8"));
  const wtRefuse = wt.runTap(linked2, ["init", "--json", "--yes", "--no-instructions"]);
  expect(wtRefuse.exitCode).toBe(1);
  expect(JSON.parse(wtRefuse.stdout.toString()).error_class).toBe("team_moved");

  // (4) Relocated acting registry outside .tap: matching works; stale names the actual relocated registry path.
  const reloc = sandbox("proj-reloc");
  const customReg = join(reloc.base, "custom-reg", "team-registry.json");
  new Bus(join(reloc.root, ".tap", "bus")).ensureDirs(false);
  writeEmptyTeamRegistry(customReg, "proj-reloc", reloc.root);
  writeFileSync(join(reloc.index, "global-registry.json"), `${JSON.stringify({
    schema: "0.20",
    teams: { "proj-reloc": { root: reloc.root, registry_location: customReg, state: "registered" } },
  }, null, 2)}\n`);
  expect(reloc.runTap(reloc.root, ["init", "--yes", "--no-instructions"]).exitCode).toBe(0);
  expect(JSON.parse(reloc.runTap(reloc.root, ["doctor", "--json"]).stdout.toString()).findings.filter((f: { name: string }) => f.name === "worktree_root_mismatch")).toEqual([]);

  // Now poison the relocated registry's worktree_root.
  const otherRoot = join(reloc.base, "elsewhere");
  writeEmptyTeamRegistry(customReg, "proj-reloc", otherRoot);
  const relocInit = reloc.runTap(reloc.root, ["init", "--json", "--yes", "--no-instructions"]);
  expect(relocInit.exitCode).toBe(1);
  const relocInitDoc = JSON.parse(relocInit.stdout.toString());
  expect(relocInitDoc.error_class).toBe("team_moved");
  expect(relocInitDoc.action).toContain(customReg);
  const relocDoc = JSON.parse(reloc.runTap(reloc.root, ["doctor", "--json"]).stdout.toString());
  expect(relocDoc.findings.filter((f: { name: string }) => f.name === "worktree_root_mismatch")).toHaveLength(1);
});

test("malformed worktree_root and control characters are refused and escaped safely without affecting unrelated teams", () => {
  const fx = sandbox("proj-healthy");
  expect(fx.runTap(fx.root, ["init", "--yes", "--no-instructions"]).exitCode).toBe(0);
  const bad = join(fx.base, "proj-bad");
  mkdirSync(join(bad, ".tap"), { recursive: true });
  expect(Bun.spawnSync(["git", "init", "-q", "-b", "main", bad]).exitCode).toBe(0);

  // Relative worktree_root must be refused (never match cwd via realpath(".")).
  writeEmptyTeamRegistry(join(bad, ".tap", "team-registry.json"), "proj-bad", ".");
  const relRes = fx.runTap(bad, ["init", "--json", "--yes", "--no-instructions"]);
  expect(relRes.exitCode).toBe(1);
  expect(JSON.parse(relRes.stdout.toString()).error_class).toBe("team_moved");

  // Control characters in recorded worktree_root must not leak raw controls.
  writeEmptyTeamRegistry(join(bad, ".tap", "team-registry.json"), "proj-bad", "/old/path\n\x1b[31mred");
  const ctrlRes = fx.runTap(bad, ["init", "--json", "--yes", "--no-instructions"]);
  expect(ctrlRes.exitCode).toBe(1);
  const ctrlDoc = JSON.parse(ctrlRes.stdout.toString());
  expect(ctrlDoc.error_class).toBe("team_moved");
  expect(ctrlDoc.detail).not.toMatch(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/);

  // Unrelated healthy team remains completely unaffected.
  expect(fx.runTap(fx.root, ["register", "alice", "--delivery", "poll"]).exitCode).toBe(0);
  expect(fx.runTap(fx.root, ["doctor"]).exitCode).toBe(0);

  // Non-string worktree_root is also refused cleanly.
  writeFileSync(join(bad, ".tap", "team-registry.json"), `${JSON.stringify({ schema: "0.20", team: { name: "proj-bad", worktree_root: 123 }, seats: {} })}\n`);
  const numRes = fx.runTap(bad, ["init", "--json", "--yes", "--no-instructions"]);
  expect(numRes.exitCode).toBe(1);
  expect(JSON.parse(numRes.stdout.toString()).error_class).toBe("team_moved");

  // Restore recovery: moving a moved empty project back to its recorded root works immediately without touching .tap.
  const restorable = sandbox("proj-restore");
  expect(restorable.runTap(restorable.root, ["init", "--yes", "--no-instructions"]).exitCode).toBe(0);
  const shifted = join(restorable.base, "proj-restore-away");
  renameSync(restorable.root, shifted);
  expect(restorable.runTap(shifted, ["init", "--json", "--yes", "--no-instructions"]).exitCode).toBe(1);
  renameSync(shifted, restorable.root);
  const backInit = restorable.runTap(restorable.root, ["init", "--json", "--yes", "--no-instructions"]);
  expect(backInit.exitCode, backInit.stdout.toString()).toBe(0);
  expect(JSON.parse(backInit.stdout.toString()).already_initialized).toBe(true);
  expect(restorable.runTap(restorable.root, ["register", "alice", "--delivery", "poll"]).exitCode).toBe(0);

  // Custom non-canonical TAP_HOME scratch bus in tap doctor must not false-positive worktree_root_mismatch.
  const scratchBus = join(fx.base, "custom-bus");
  new Bus(scratchBus).ensureDirs(false);
  writeEmptyTeamRegistry(join(scratchBus, "registry.json"), "scratch", fx.root);
  const scratchDoc = Bun.spawnSync([TAP, "doctor", "--json"], {
    cwd: fx.root, env: { ...fx.env, TAP_HOME: scratchBus }, stdin: "ignore", stdout: "pipe", stderr: "pipe", timeout: 20_000,
  });
  expect(scratchDoc.exitCode, scratchDoc.stderr.toString()).toBe(0);
  expect(JSON.parse(scratchDoc.stdout.toString()).findings.filter((f: { name: string }) => f.name === "worktree_root_mismatch")).toEqual([]);

  // Normal missing-registry control: enrolled root with deleted team-registry.json keeps plain tap init advice.
  const missingReg = sandbox("proj-missing-reg");
  expect(missingReg.runTap(missingReg.root, ["init", "--yes", "--no-instructions"]).exitCode).toBe(0);
  rmSync(join(missingReg.root, ".tap", "team-registry.json"));
  const missingJsonRes = missingReg.runTap(missingReg.root, ["doctor", "--json"]);
  expect(missingJsonRes.exitCode).toBe(1);
  const missingJson = JSON.parse(missingJsonRes.stdout.toString());
  expect(missingJson.findings.filter((f: { name: string }) => f.name === "worktree_root_mismatch")).toEqual([]);
  const missingUnreach = missingJson.findings.filter((f: { name: string }) => f.name === "acting_registry_unreachable");
  expect(missingUnreach).toHaveLength(1);
  expect(missingUnreach[0].detail.action).toBe("tap init");
  const missingHuman = missingReg.runTap(missingReg.root, ["doctor"]);
  expect(missingHuman.exitCode).toBe(1);
  expect(missingHuman.stdout.toString()).toContain("next: tap init to recreate a blank registry");
});
