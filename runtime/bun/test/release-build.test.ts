// tap-7r3fn.192: the release build's selection, inventory and archive (runtime/bun/src/release/).
import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, posix, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { selectArtifactPaths } from "../src/release/artifact-paths";
import { BuildError, buildArtifact, inventory, skillLists } from "../src/release/build";
import { CORE_SKILLS, OPTIONAL_SKILLS } from "../src/skill-policy";

const REPO = resolve(import.meta.dir, "../../..");
const scratch: string[] = [];
afterAll(() => { for (const dir of scratch) rmSync(dir, { recursive: true, force: true }); });
const dir = (prefix: string) => { const made = realpathSync(mkdtempSync(join(tmpdir(), prefix))); scratch.push(made); return made; };

function trackedAtHead(): string[] {
  const listed = spawnSync("git", ["-C", REPO, "ls-tree", "-r", "-z", "--name-only", "--full-tree", "HEAD"], { encoding: "utf8", maxBuffer: 1 << 28 });
  expect(listed.status, listed.stderr).toBe(0);
  return listed.stdout.split("\0").filter(Boolean);
}

const selection = () => selectArtifactPaths(trackedAtHead(), skillLists(readFileSync(join(REPO, "runtime/bun/src/skill-policy.ts"), "utf8")));

// Check Markdown links and HTML links/assets readers encounter before and during setup.
function missingReaderLinks(selected: Set<string>): string[] {
  const missing: string[] = [];
  for (const page of ["README.md", "SECURITY.md", "docs/AGENT-SETUP.md", "docs/setup.md", "docs/GETTING-STARTED.md", "docs/EASY-MODE.md",
    "docs/TAP-LEVELS.md", "docs/SKILLS.md", "docs/COMMUNITY-FEATURES.md", "docs/CHEATSHEET.md", "docs/RELEASE-ARTIFACTS.md",
    ...[...selected].filter(path => path.startsWith("docs/") && path.endsWith(".html"))]) {
    const links = page.endsWith(".html") ? /(?:href|src)="([^"]+)"/g : /\]\(([^\s)]+)(?:\s+"[^"]*")?\)/g;
    for (const match of readFileSync(join(REPO, page), "utf8").matchAll(links)) {
      const target = match[1]!.split(/[?#]/)[0]!;
      if (!target || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target)) continue;
      const path = posix.normalize(target.startsWith("/") ? target.slice(1) : posix.join(posix.dirname(page), target));
      if (!selected.has(path)) missing.push(`${page} -> ${path}`);
    }
  }
  return missing;
}

test("the shipped reader entry pages have no missing local link targets", () => {
  const selected = new Set(selection());
  expect(missingReaderLinks(selected)).toEqual([]);
  // The pre-clone agent guide ships and is read as an entry page; the landing page prompt points at it.
  expect(selected.has("docs/setup.md")).toBe(true);
  selected.delete("docs/GETTING-STARTED.md");
  expect(missingReaderLinks(selected)).toContain("README.md -> docs/GETTING-STARTED.md");
  selected.delete("docs/assets/theme.js");
  expect(missingReaderLinks(selected)).toContain("docs/cheatsheet.html -> docs/assets/theme.js");
  selected.delete("docs/index.html");
  expect(missingReaderLinks(selected)).toContain("docs/cheatsheet-skills.html -> docs/index.html");
});

test("skill lists parse from skill-policy.ts source exactly as the module exports them", () => {
  expect(skillLists(readFileSync(join(REPO, "runtime/bun/src/skill-policy.ts"), "utf8"))).toEqual([...CORE_SKILLS, ...OPTIONAL_SKILLS]);
});

test("the selection at HEAD ships the runtime tree an installed tap reads", () => {
  const selected = new Set(selection());
  for (const path of ["bin/tap", "install.sh", "runtime/bun/main.ts", "runtime/bun/src/artifact-bun-preload.ts", "skills/tap/config/config.v3.toml",
    "skills/tap/scripts/run-shell-logged.sh", "skills/tap/scripts/watch-templates/notice.md", "completions/_tap", "completions/tap.bash", "CHANGELOG.md", "skills/tap/VERSION-BRIEF.md",
    "docs/attach-launch-reference.md", "skills/lead/references/ingest/README.md", "vendor/fzf/LICENSE", "vendor/fzf/manifest.json", "runtime/bun/third_party/herdr/LICENSE",
    "hooks/tap-shell-body-guard.ts", "docs/cheatsheet.html", "docs/RELEASE-ARTIFACTS.md", "SECURITY.md", "docs/TAP-LEVELS.md", "docs/COMMUNITY-FEATURES.md",
    "compat/skills/tap-double-check/SKILL.md", "compat/skills/tap-coach/SKILL.md", "compat/skills/tap-abandon-branch/SKILL.md"]) {
    expect(selected.has(path), path).toBe(true);
  }
});

test("the selection at HEAD leaves out tests, tracker state, release tooling and contributor material", () => {
  const selected = selection();
  const leaked = selected.filter(path => [/^runtime\/bun\/test\//, /^runtime\/bun\/src\/release\//,
    /^skills\/tap\/scripts\/(smoke|regress|research)\//, /^skills\/(coach|abandon-branch)\//, /^\.beads\//, /^AGENTS\.md$/,
    /^publish\//, /^docs\/plans\//, /^docs\/solutions\//, /^scripts\//, /\.test\.(ts|sh)$/].some(re => re.test(path)));
  expect(leaked).toEqual([]);
});

test("the selected skill directories are exactly the core and optional skills", () => {
  const skills = new Set(selection().filter(path => path.startsWith("skills/")).map(path => path.split("/")[1]!));
  expect([...skills].sort()).toEqual([...CORE_SKILLS, ...OPTIONAL_SKILLS].sort());
});

test("the inventory is sorted, flags executables and excludes nothing it is given", () => {
  const text = inventory([
    { path: "b", executable: false, bytes: Buffer.from("b") },
    { path: "a/x", executable: true, bytes: Buffer.from("") },
  ]);
  expect(text).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 x a/x\n3e23e8160039594a33894f6564e1b1348bbd7a0088d42c4acb73eeaed59c009d - b\n");
});

test("an unknown commit refuses with a named error and writes nothing", () => {
  const out = join(dir("tap-release-unknown-"), "out");
  let error: unknown;
  try { buildArtifact({ repo: REPO, commit: "no-such-commit-7r3fn", out }); } catch (caught) { error = caught; }
  expect(error).toBeInstanceOf(BuildError);
  expect((error as BuildError).code).toBe("release_commit_unknown");
  expect(existsSync(out)).toBe(false);
});

function gitOutput(repo: string, args: string[]): string | undefined {
  const result = spawnSync("git", ["-C", repo, ...args], { encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : undefined;
}

function committedRelease(repo: string, commit = "HEAD"): string {
  const changelog = gitOutput(repo, ["show", `${commit}:CHANGELOG.md`]);
  expect(changelog).toBeDefined();
  const heading = /^## (.+)$/m.exec(changelog!.replace(/\r\n/g, "\n"))?.[1];
  const version = /^(\d+\.\d+\.\d+) — \d{4}-\d{2}-\d{2}$/.exec(heading ?? "")?.[1];
  expect(version, `committed CHANGELOG.md heading: ${heading}`).toBeDefined();
  return version!;
}

// Check HEAD's build version against git refs and committed CHANGELOG.md directly
// instead of assuming HEAD is untagged or using the production formatter as its own oracle.
function assertHeadVersion(repo: string, actual: string): void {
  const release = committedRelease(repo);
  const head = gitOutput(repo, ["rev-parse", "HEAD"]);
  const short = gitOutput(repo, ["rev-parse", "--short=12", "HEAD"]);
  expect(head).toBeDefined();
  expect(short).toBeDefined();
  const tag = gitOutput(repo, ["rev-parse", "--verify", "--quiet", `refs/tags/v${release}^{commit}`]);
  if (tag === head) {
    expect(actual).toBe(release);
    return;
  }
  if (tag !== undefined && gitOutput(repo, ["merge-base", "--is-ancestor", tag, "HEAD"]) !== undefined) {
    const distance = gitOutput(repo, ["rev-list", "--count", `${tag}..HEAD`]);
    expect(distance).toMatch(/^[1-9][0-9]*$/);
    expect(actual).toBe(`${release}+${distance}.g${short}`);
    return;
  }
  const escaped = release.replaceAll(".", "\\.");
  expect(actual).toMatch(new RegExp(`^${escaped}\\+[0-9]+\\.g${short}$`));
}

test("two builds of HEAD give one top directory of files and directories, the same inventory, and a receipt", () => {
  const first = buildArtifact({ repo: REPO, commit: "HEAD", out: dir("tap-release-a-") });
  const second = buildArtifact({ repo: REPO, commit: "HEAD", out: dir("tap-release-b-") });
  assertHeadVersion(REPO, first.version);
  expect(second.version).toBe(first.version);
  expect(readFileSync(`${first.archive}.sha256`, "utf8")).toBe(`${first.sha256}  ${first.top}.tar.gz\n`);
  expect(existsSync(first.bootstrap)).toBe(true);

  const listing = spawnSync("tar", ["-tvzf", first.archive], { encoding: "utf8", maxBuffer: 1 << 26 });
  expect(listing.status, listing.stderr).toBe(0);
  const lines = listing.stdout.trim().split("\n");
  expect(lines.every(line => line.startsWith("-") || line.startsWith("d"))).toBe(true);
  const names = spawnSync("tar", ["-tzf", first.archive], { encoding: "utf8", maxBuffer: 1 << 26 }).stdout.trim().split("\n");
  expect(new Set(names.map(name => name.split("/")[0]))).toEqual(new Set([first.top]));
  expect(names.filter(name => !name.endsWith("/")).length).toBe(first.files);

  const extract = (archive: string) => {
    const into = dir("tap-release-x-");
    expect(spawnSync("tar", ["-xzf", archive, "-C", into]).status).toBe(0);
    return join(into, readdirSync(into)[0]!);
  };
  const a = extract(first.archive), b = extract(second.archive);
  const reported = spawnSync("bash", [join(a, "bin/tap"), "--version"], { encoding: "utf8" });
  expect(reported.status, reported.stderr).toBe(0);
  expect(reported.stdout).toBe(`TAP v${first.version}\n`);
  // The artifact starts in the user's directory, which is not TAP's project: neither the
  // compiled router nor its Bun shim runs that directory's bunfig.toml preload or loads
  // its .env. The control shows a bare Bun there does both.
  const project = dir("tap-release-project-"), mark = join(project, "preload-ran"), probe = join(dir("tap-release-tool-"), "probe.ts");
  writeFileSync(probe, 'process.stdout.write("probe=" + (process.env.TAP_AUTOLOAD_PROBE ?? "unset"));\n');
  writeFileSync(join(project, "preload.ts"), `import { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(mark)}, "x");\n`);
  // The relative path is assembled: the publish closure scan reads a literal one as a file this test needs.
  writeFileSync(join(project, "bunfig.toml"), `preload = ["./${"preload.ts"}"]\n`);
  writeFileSync(join(project, ".env"), "TAP_AUTOLOAD_PROBE=from-project-dotenv\n");
  const cleanEnv = { ...process.env };
  delete cleanEnv.TAP_AUTOLOAD_PROBE;
  const inProject = (cmd: string, args: string[]) => spawnSync(cmd, args, { cwd: project, env: cleanEnv, encoding: "utf8", timeout: 60000 });
  const bare = inProject(process.execPath, [probe]);
  expect(bare.stdout, bare.stderr).toBe("probe=from-project-dotenv");
  expect(existsSync(mark)).toBe(true);
  rmSync(mark);
  const routed = inProject("bash", [join(a, "bin/tap"), "--version"]);
  expect(routed.status, routed.stderr).toBe(0);
  expect(routed.stdout).toBe(`TAP v${first.version}\n`);
  expect(existsSync(mark)).toBe(false);
  const shimmed = inProject(join(a, "libexec/tap/bun"), [probe]);
  expect(shimmed.status, shimmed.stderr).toBe(0);
  expect(shimmed.stdout).toBe("probe=unset");
  expect(existsSync(mark)).toBe(false);
  const tracked = (root: string) => readFileSync(join(root, "INVENTORY"), "utf8").split("\n").filter(line => line && !line.endsWith(" libexec/tap/tap"));
  expect(tracked(a)).toEqual(tracked(b));
  expect(JSON.parse(readFileSync(join(a, "tap-release.json"), "utf8"))).toMatchObject({ schema: 1, version: first.version, commit: first.commit, bun: Bun.version });
  console.log(`release-build: archives byte-identical=${first.sha256 === second.sha256} (${first.sha256.slice(0, 12)} vs ${second.sha256.slice(0, 12)})`);
}, 240000);

test("different commits in one release cover untagged, tagged and post-tag archive identities", () => {
  const repo = dir("tap-release-commits-");
  const run = (...args: string[]) => {
    const r = spawnSync("git", ["-C", repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
      "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", ...args], { encoding: "utf8" });
    expect(r.status, r.stderr).toBe(0); return r.stdout.trim();
  };
  const headCommit = gitOutput(REPO, ["rev-parse", "HEAD"]);
  expect(headCommit).toBeDefined();
  run("clone", "--quiet", "--shared", "--no-checkout", REPO, ".");
  run("checkout", "-q", "-b", "synthetic-release-fixture", headCommit!);

  // Introduce a fresh synthetic patch release on the same protocol so real tags in REPO stay untouched.
  const current = committedRelease(repo);
  const [major, minor, patch] = current.split(".").map(Number);
  let nextPatch = patch! + 1;
  while (gitOutput(repo, ["rev-parse", "--verify", "--quiet", `refs/tags/v${major}.${minor}.${nextPatch}`]) !== undefined) nextPatch += 1;
  const synthetic = `${major}.${minor}.${nextPatch}`;

  const changelogPath = join(repo, "CHANGELOG.md");
  const changelog = readFileSync(changelogPath, "utf8");
  const insertAt = changelog.search(/^## /m);
  expect(insertAt).toBeGreaterThanOrEqual(0);
  writeFileSync(
    changelogPath,
    `${changelog.slice(0, insertAt)}## ${synthetic} — 2026-12-17\n\n### Added\n\n- Synthetic release build fixture.\n\n${changelog.slice(insertAt)}`,
  );
  run("add", "CHANGELOG.md");
  run("commit", "-qm", `Introduce synthetic release ${synthetic}`);
  const introShort = run("rev-parse", "--short=12", "HEAD");

  // Untagged release-heading commit keeps a dev suffix.
  const untagged = buildArtifact({ repo, commit: "HEAD", out: dir("tap-release-untagged-") });
  expect(untagged.version).toBe(`${synthetic}+0.g${introShort}`);
  assertHeadVersion(repo, untagged.version);
  expect(() => assertHeadVersion(repo, synthetic)).toThrow();

  // An annotated tag on that commit emits the exact plain release version.
  run("tag", "-a", `v${synthetic}`, "-m", `Synthetic release v${synthetic}`);
  const released = buildArtifact({ repo, commit: "HEAD", out: dir("tap-release-tagged-") });
  expect(released.version).toBe(synthetic);
  assertHeadVersion(repo, released.version);
  expect(() => assertHeadVersion(repo, untagged.version)).toThrow();
  const taggedExtract = dir("tap-release-tagged-x-");
  expect(spawnSync("tar", ["-xzf", released.archive, "-C", taggedExtract]).status).toBe(0);
  const taggedRoot = join(taggedExtract, readdirSync(taggedExtract)[0]!);
  const taggedReported = spawnSync("bash", [join(taggedRoot, "bin/tap"), "--version"], { encoding: "utf8" });
  expect(taggedReported.status, taggedReported.stderr).toBe(0);
  expect(taggedReported.stdout).toBe(`TAP v${synthetic}\n`);
  expect(JSON.parse(readFileSync(join(taggedRoot, "tap-release.json"), "utf8"))).toMatchObject({
    schema: 1, version: synthetic, commit: released.commit, bun: Bun.version,
  });

  // A post-tag commit emits distance from the tag and a distinct archive identity.
  run("commit", "--allow-empty", "-qm", "Next build");
  const nextShort = run("rev-parse", "--short=12", "HEAD");
  const next = buildArtifact({ repo, commit: "HEAD", out: dir("tap-release-next-") });
  expect(next.version).toBe(`${synthetic}+1.g${nextShort}`);
  assertHeadVersion(repo, next.version);
  expect(() => assertHeadVersion(repo, synthetic)).toThrow();
  expect(() => assertHeadVersion(repo, `${synthetic}+2.g${nextShort}`)).toThrow();
  expect(new Set([untagged.top, released.top, next.top]).size).toBe(3);
}, 240000);
