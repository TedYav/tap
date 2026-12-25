import { afterEach, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { cmdAttach } from "../src/verbs/attach";
import { TapError } from "../src/context";
import { removeScratchTree } from "./support/scratch";

const scripts = join(resolve(import.meta.dir, "../../.."), "skills/tap/scripts");
const scratch: string[] = [];
const savedEnv: Array<[string, string | undefined]> = [];

afterEach(() => {
  for (const [key, value] of savedEnv.splice(0).reverse()) {
    if (key === "@CWD") process.chdir(value!);
    else if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  for (const dir of scratch.splice(0)) removeScratchTree(dir);
});

function seatRow(session: string, paneId: string): Record<string, unknown> {
  return {
    status: "active",
    delivery: "pane",
    pane: `${session}:0.0`,
    pane_id: paneId,
    session,
    registered_at: "2026-09-01T00:00:00Z",
    harness: "claude",
  };
}

function gitInit(dir: string, withCommit = false): void {
  mkdirSync(dir, { recursive: true });
  expect(spawnSync("git", ["init", "-q", "-b", "main", dir]).status).toBe(0);
  if (withCommit) {
    expect(spawnSync("git", ["-C", dir, "-c", "user.email=t@example.invalid", "-c", "user.name=T", "commit", "--allow-empty", "-qm", "init"]).status).toBe(0);
  }
}

interface TeamSpec {
  team: string;
  root: string;
  seats: Record<string, { session: string; paneId: string }>;
  legacyBusRegistry?: boolean;
}

function setupWorld(specs: TeamSpec[]) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "tap-attach-enrolled.")));
  scratch.push(base);
  const bin = join(base, "bin");
  const index = join(base, "index");
  mkdirSync(bin, { recursive: true });
  mkdirSync(index, { recursive: true });

  const teams: Record<string, unknown> = {};
  const allPanes: Array<{ session: string; paneId: string }> = [];
  for (const spec of specs) {
    mkdirSync(join(spec.root, ".tap", "bus"), { recursive: true });
    const registry = spec.legacyBusRegistry
      ? join(spec.root, ".tap", "bus", "registry.json")
      : join(spec.root, ".tap", "team-registry.json");
    const seats: Record<string, unknown> = {};
    for (const [handle, info] of Object.entries(spec.seats)) {
      seats[handle] = seatRow(info.session, info.paneId);
      allPanes.push(info);
    }
    writeFileSync(
      registry,
      JSON.stringify({ schema: "0.20", team: { name: spec.team, worktree_root: spec.root }, seats }),
    );
    teams[spec.team] = { root: spec.root, registry_location: registry, state: "registered" };
  }
  writeFileSync(join(index, "global-registry.json"), JSON.stringify({ schema: "0.20", teams }));

  const effect = join(base, "attached.txt");
  const sessionLines = allPanes.map(p => `${p.session}\\t4242:100`).join("\\n");
  const sessionAttachedLines = allPanes.map(p => `${p.session}\\t4242:100\\t0`).join("\\n");
  const paneLines = allPanes.map(p => `${p.session}\\t${p.session}:0.0\\t%${p.paneId}\\tclaude\\t999\\t4242:100\\t0`).join("\\n");
  const paneCases = allPanes.map(p => `      "${p.session}:0.0"|"=${p.session}:0.0"|"${p.paneId}") printf '%s\\n' '${p.paneId}' ;;`).join("\n");

  writeFileSync(
    join(bin, "tmux"),
    `#!/usr/bin/env bash
while [[ "\${1:-}" == -* ]]; do
  case "$1" in -L|-S) shift 2 ;; *) shift ;; esac
done
case "$1" in
  list-sessions)
    if [[ "$*" == *session_attached* ]]; then printf '${sessionAttachedLines}\\n';
    else printf '${sessionLines}\\n'; fi ;;
  list-panes)
    printf '${paneLines}\\n' ;;
  display-message)
    shift; target=""
    while [ "$#" -gt 0 ]; do
      case "$1" in -p) shift ;; -t) target="$2"; shift 2 ;; *) shift ;; esac
    done
    case "$target" in
${paneCases}
      *) exit 1 ;;
    esac ;;
  attach-session)
    printf '%s\\n' "$*" > '${effect}' ;;
  *) exit 1 ;;
esac
`,
    { mode: 0o755 },
  );

  for (const [key, value] of Object.entries({
    PATH: `${bin}:${process.env.PATH}`,
    HOME: base,
    TAP_INDEX_HOME: index,
    TAP_BOOT_ID: "boot:1",
    TAP_SERVER_EPOCH: "srv:4242:100",
    TAP_ONBOARDING_CHECKED: "1",
    TAP_INTERNAL_OVERDUE_CHECKED: "1",
  })) {
    savedEnv.push([key, process.env[key]]);
    process.env[key] = value;
  }
  for (const key of ["TMUX", "TMUX_PANE", "TAP_SELF", "TAP_TEAM_SELECT", "TAP_HOME"]) {
    savedEnv.push([key, process.env[key]]);
    delete process.env[key];
  }
  savedEnv.push(["@CWD", process.cwd()]);

  const run = async (cwd: string, args: string[]) => {
    if (existsSync(effect)) unlinkSync(effect);
    process.chdir(cwd);
    const out: string[] = [];
    const err: string[] = [];
    const so = process.stdout.write.bind(process.stdout);
    const se = process.stderr.write.bind(process.stderr);
    process.stdout.write = ((chunk: string | Uint8Array) => { out.push(String(chunk)); return true; }) as typeof process.stdout.write;
    process.stderr.write = ((chunk: string | Uint8Array) => { err.push(String(chunk)); return true; }) as typeof process.stderr.write;
    let code: number | undefined;
    let error: TapError | undefined;
    try {
      code = await cmdAttach(args, scripts);
    } catch (thrown) {
      if (thrown instanceof TapError) error = thrown;
      else throw thrown;
    } finally {
      process.stdout.write = so;
      process.stderr.write = se;
    }
    return {
      code,
      error,
      stdout: out.join(""),
      stderr: err.join(""),
      attachedTo: existsSync(effect) ? readFileSync(effect, "utf8").trim() : "",
    };
  };

  return { base, index, run };
}

test("normalized folder with spaces and punctuation resolves local and qualified attach, beating cross-team same handle", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "tap-attach-sp.")));
  scratch.push(dir);
  const spaced = join(dir, "My Project (v2)");
  const nested = join(spaced, "src", "deep");
  const other = join(dir, "other");
  gitInit(spaced);
  mkdirSync(nested, { recursive: true });
  gitInit(other);

  const w = setupWorld([
    { team: "my-project-v2", root: spaced, seats: { claude: { session: "my-project-v2/claude", paneId: "%11" } } },
    { team: "other", root: other, seats: { claude: { session: "other/claude", paneId: "%22" } } },
  ]);

  const bareRoot = await w.run(spaced, ["--no-resume", "claude"]);
  expect(bareRoot.error, bareRoot.error?.detail).toBeUndefined();
  expect(bareRoot.code).toBe(0);
  expect(bareRoot.attachedTo).toBe("attach-session -t =my-project-v2/claude:0.0");
  expect(bareRoot.stdout).not.toContain("not on this team");

  const bareSub = await w.run(nested, ["--no-resume", "claude"]);
  expect(bareSub.error, bareSub.error?.detail).toBeUndefined();
  expect(bareSub.attachedTo).toBe("attach-session -t =my-project-v2/claude:0.0");

  const qualLocal = await w.run(spaced, ["--no-resume", "my-project-v2/claude"]);
  expect(qualLocal.error, qualLocal.error?.detail).toBeUndefined();
  expect(qualLocal.attachedTo).toBe("attach-session -t =my-project-v2/claude:0.0");

  const qualRemote = await w.run(spaced, ["--no-resume", "other/claude"]);
  expect(qualRemote.error, qualRemote.error?.detail).toBeUndefined();
  expect(qualRemote.attachedTo).toBe("attach-session -t =other/claude:0.0");
});

test("custom --team name resolves local seat directly instead of colliding cross-team on same handle", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "tap-attach-custom.")));
  scratch.push(dir);
  const custom = join(dir, "proj-dir");
  const other = join(dir, "other");
  gitInit(custom);
  gitInit(other);

  const w = setupWorld([
    { team: "alpha-custom", root: custom, seats: { claude: { session: "alpha-custom/claude", paneId: "%11" } } },
    { team: "other", root: other, seats: { claude: { session: "other/claude", paneId: "%22" } } },
  ]);

  const r = await w.run(custom, ["--no-resume", "claude"]);
  expect(r.error, r.error?.detail).toBeUndefined();
  expect(r.code).toBe(0);
  expect(r.attachedTo).toBe("attach-session -t =alpha-custom/claude:0.0");
  expect(r.stdout).not.toContain("not on this team");
  process.env.TAP_HOME = join(other, ".tap", "bus");
  const pinned = await w.run(custom, ["--no-resume", "claude"]);
  expect(pinned.attachedTo).toBe("attach-session -t =other/claude:0.0");
  const exact = await w.run(custom, ["--no-resume", "alpha-custom/claude"]);
  expect(exact.attachedTo).toBe("attach-session -t =alpha-custom/claude:0.0");
});

test("nested non-Git directory resolves enclosing enrolled team and preserves cross-team fallback and Git boundary", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "tap-attach-ng.")));
  scratch.push(dir);
  const ngRoot = join(dir, "scratch-plain");
  const ngSub = join(ngRoot, "nested", "deep");
  const nestedGit = join(ngRoot, "inner-repo");
  const other = join(dir, "other");
  mkdirSync(ngSub, { recursive: true });
  gitInit(nestedGit);
  gitInit(other);

  const w = setupWorld([
    {
      team: "scratch-plain",
      root: ngRoot,
      seats: {
        writer: { session: "scratch-plain/writer", paneId: "%11" },
        reviewer: { session: "scratch-plain/reviewer", paneId: "%12" },
      },
    },
    {
      team: "other",
      root: other,
      seats: {
        writer: { session: "other/writer", paneId: "%21" },
        remoteonly: { session: "other/remoteonly", paneId: "%22" },
      },
    },
  ]);

  // Same handle on local non-Git team and another team: local team wins from nested subdir.
  const subLocal = await w.run(ngSub, ["--no-resume", "writer"]);
  expect(subLocal.error, subLocal.error?.detail).toBeUndefined();
  expect(subLocal.attachedTo).toBe("attach-session -t =scratch-plain/writer:0.0");
  expect(subLocal.stdout).not.toContain("not on this team");

  // Unique local seat from nested subdir does not falsely claim "not on this team".
  const subReviewer = await w.run(ngSub, ["--no-resume", "reviewer"]);
  expect(subReviewer.error, subReviewer.error?.detail).toBeUndefined();
  expect(subReviewer.attachedTo).toBe("attach-session -t =scratch-plain/reviewer:0.0");
  expect(subReviewer.stdout).not.toContain("not on this team");

  // Remote-only handle from nested subdir still widens through attachElsewhere.
  const subRemote = await w.run(ngSub, ["--no-resume", "remoteonly"]);
  expect(subRemote.error, subRemote.error?.detail).toBeUndefined();
  expect(subRemote.attachedTo).toBe("attach-session -t =other/remoteonly:0.0");
  expect(subRemote.stdout).toContain("resolved to other/remoteonly");

  // Real Git boundary: unenrolled Git repo nested inside enrolled non-Git folder MUST NOT inherit scratch-plain.
  const insideGit = await w.run(nestedGit, ["--no-resume", "writer"]);
  expect(insideGit.error?.errorClass).toBe("ambiguous_handle");
  expect(insideGit.attachedTo).toBe("");
});

test("unanchored directory with spaces allows qualified team/handle and machine-unique bare attach", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "tap-attach-unanch.")));
  scratch.push(dir);
  const unanchoredSpaced = join(dir, "Unenrolled Folder (2026)");
  const other = join(dir, "other");
  mkdirSync(unanchoredSpaced, { recursive: true });
  gitInit(other);

  const w = setupWorld([
    { team: "other", root: other, seats: { sol: { session: "other/sol", paneId: "%31" } } },
  ]);

  const qual = await w.run(unanchoredSpaced, ["--no-resume", "other/sol"]);
  expect(qual.error, qual.error?.detail).toBeUndefined();
  expect(qual.attachedTo).toBe("attach-session -t =other/sol:0.0");

  const bareUnique = await w.run(unanchoredSpaced, ["--no-resume", "sol"]);
  expect(bareUnique.error, bareUnique.error?.detail).toBeUndefined();
  expect(bareUnique.attachedTo).toBe("attach-session -t =other/sol:0.0");
  expect(bareUnique.stdout).toContain("resolved to other/sol");

  const bareMissing = await w.run(unanchoredSpaced, ["--no-resume", "nobody"]);
  expect(bareMissing.error?.errorClass).toBe("unanchored_bus");
  expect(bareMissing.attachedTo).toBe("");
});

test("legacy TAP_HOME bus registry control still resolves from an unanchored cwd", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "tap-attach-legacy.")));
  scratch.push(dir);
  const legacyRepo = join(dir, "repo");
  const outside = join(dir, "outside");
  gitInit(legacyRepo);
  mkdirSync(outside, { recursive: true });

  const w = setupWorld([
    { team: "demo", root: legacyRepo, seats: { live: { session: "demo/live", paneId: "%41" } }, legacyBusRegistry: true },
  ]);

  process.env.TAP_HOME = join(legacyRepo, ".tap", "bus");
  const r = await w.run(outside, ["--no-resume", "live"]);
  expect(r.error, r.error?.detail).toBeUndefined();
  expect(r.attachedTo).toBe("attach-session -t =demo/live:0.0");
  expect(r.stdout).not.toContain("not on this team");
});

test("an unenrolled TAP_HOME cannot claim another team's name for an exact attach", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "tap-attach-stale.")));
  scratch.push(dir);
  const current = join(dir, "new", "demo");
  const stale = join(dir, "old", "demo", ".tap", "bus");
  mkdirSync(stale, { recursive: true });
  writeFileSync(join(stale, "registry.json"), JSON.stringify({ schema: "0.20", team: { name: "demo" }, seats: {} }));
  const w = setupWorld([
    { team: "demo", root: current, seats: { sol: { session: "demo/sol", paneId: "%45" } } },
  ]);
  process.env.TAP_HOME = stale;
  const miss = await w.run(dir, ["--no-resume", "sol"]);
  expect(miss.attachedTo).toBe("");
  expect(miss.error?.errorClass).toBe("unreachable_team");
  const explicit = await w.run(dir, ["--no-resume", "demo/sol"]);
  expect(explicit.attachedTo).toBe("attach-session -t =demo/sol:0.0");
});

test("unenrolled linked Git worktree respects Git boundary and does not inherit primary enrollment", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "tap-attach-wt.")));
  scratch.push(dir);
  const primary = join(dir, "primary");
  const linked = join(dir, "linked-wt");
  const other = join(dir, "other");
  gitInit(primary, true);
  gitInit(other);
  expect(spawnSync("git", ["-C", primary, "worktree", "add", "-q", "-b", "feat", linked]).status).toBe(0);

  const w = setupWorld([
    { team: "primary", root: primary, seats: { claude: { session: "primary/claude", paneId: "%51" } } },
    { team: "other", root: other, seats: { claude: { session: "other/claude", paneId: "%52" } } },
  ]);

  const r = await w.run(linked, ["--no-resume", "claude"]);
  expect(r.error?.errorClass).toBe("ambiguous_handle");
  expect(r.attachedTo).toBe("");
});

test("bad/unreachable/legacy old_store and TAP_TEAM_SELECT refusal contracts are preserved", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "tap-attach-auth.")));
  scratch.push(dir);
  const enrolled = join(dir, "My Enrolled Repo");
  const legacyOld = join(dir, "old-repo");
  const other = join(dir, "other");
  gitInit(enrolled);
  gitInit(legacyOld);
  gitInit(other);
  mkdirSync(join(legacyOld, "tmp", "tap"), { recursive: true });
  writeFileSync(join(legacyOld, "tmp", "tap", "registry.json"), '{"agents":{}}\n');

  const w = setupWorld([
    { team: "my-enrolled", root: enrolled, seats: { a: { session: "my-enrolled/a", paneId: "%61" } } },
    { team: "other", root: other, seats: { sol: { session: "other/sol", paneId: "%62" } } },
  ]);

  // Legacy tmp/tap/registry.json old_store refuses before widening on bare attach.
  let oldErr: unknown;
  try {
    await w.run(legacyOld, ["--no-resume", "sol"]);
  } catch (thrown) {
    oldErr = thrown;
  }
  expect((oldErr as { errorClass?: string } | undefined)?.errorClass).toBe("old_store");

  // Qualified attach from an old_store cwd still resolves the named remote team cleanly.
  const qualFromOld = await w.run(legacyOld, ["--no-resume", "other/sol"]);
  expect(qualFromOld.error, qualFromOld.error?.detail).toBeUndefined();
  expect(qualFromOld.attachedTo).toBe("attach-session -t =other/sol:0.0");

  // Deleted acting registry on a space-named enrolled team refuses unreachable_team when TAP_HOME pins it.
  unlinkSync(join(enrolled, ".tap", "team-registry.json"));
  process.env.TAP_HOME = join(enrolled, ".tap", "bus");
  const gone = await w.run(enrolled, ["--no-resume", "a"]);
  expect(gone.error?.errorClass).toBe("unreachable_team");
  expect(gone.error?.detail).toContain("my-enrolled");
  delete process.env.TAP_HOME;

  // TAP_TEAM_SELECT prevents widening to other teams from an unanchored spaced directory.
  const unanchored = join(dir, "No Team Here");
  mkdirSync(unanchored, { recursive: true });
  process.env.TAP_TEAM_SELECT = "other";
  const noWiden = await w.run(unanchored, ["--no-resume", "sol"]);
  expect(noWiden.error?.errorClass).toBe("unanchored_bus");
  expect(noWiden.attachedTo).toBe("");
});
