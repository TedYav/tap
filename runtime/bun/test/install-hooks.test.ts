import { describe, expect, spyOn, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, readdirSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { scanEntries } from "../src/install-manifest";

// The oracle was captured ONCE from python3 (install.sh heredocs parsed
// verbatim + scripts/codex_hook_config.py) — this file never runs python3.
// Each case runs the module CLI as a real subprocess, so exit codes,
// stdout, stderr and the resulting file bytes are compared against what the
// Python actually did. Ephemeral mkdtemp paths are normalized away. Six
// cases embed foreign-runtime wording in stderr (python tracebacks, errno
// phrasing, python JSON-parser messages); those pin the exit, the file
// bytes and the WARNING/line prefix up to the path. The fixture note lists
// intentional output changes since capture, including the Codex fork matcher.

const ORACLE = (JSON.parse(readFileSync(new URL("./fixtures/install-hooks-oracle.json", import.meta.url), "utf8")) as {
  cases: Record<string, { exit: number; stdout: string; stderr: string; inputs: Record<string, string>; files: Record<string, string> }>;
}).cases;

const REPO = join(import.meta.dir, "..", "..", "..");
const CLI = join(REPO, "runtime", "bun", "src", "install-hooks.ts");

const ADVISORY = "/repo/hooks/tap-advisory.sh";
const GUARD = "/repo/hooks/tap-shell-body-guard.ts";
const CURSOR_HOOK = "/repo/hooks/tap-cursor-session-start.sh";
const CODEX_HOOK = "/repo/hooks/tap-codex-session-start.sh";

const b64 = (s: string): Buffer => Buffer.from(s, "base64");

type Mode = "claude" | "agents" | "codex-config" | "codex-legacy" | "cursor" | "gemini";

// Per-case invocation shape only. Input bytes live in the fixture
// (expected.inputs, base64) — captured from python3 once, never retyped here.
const MODES: Record<string, Mode> = {
  "claude-fresh": "claude",
  "claude-legacy": "claude",
  "claude-done": "claude",
  "claude-foreign": "claude",
  "claude-readonly": "claude",
  "claude-corrupt": "claude",
  "claude-bom": "claude",
  "agents-fresh": "agents",
  "agents-bom": "agents",
  "agents-fence": "agents",
  "agents-dangling": "agents",
  "codex-fresh": "codex-config",
  "codex-done": "codex-config",
  "codex-legacy": "codex-config",
  "codex-foreign": "codex-config",
  "codex-malformed": "codex-config",
  "codex-crlf": "codex-config",
  "codex-crlf-firstinstall": "codex-config",
  "codex-toml-cr-only": "codex-config",
  "codex-crlf-features-only": "codex-config",
  "codex-missing-file": "codex-config",
  "codex-unreadable": "codex-config",
  "codex-readonly": "codex-config",
  "legacy-taponly": "codex-legacy",
  "legacy-mixed": "codex-legacy",
  "legacy-absent": "codex-legacy",
  "legacy-clean": "codex-legacy",
  "legacy-invalid": "codex-legacy",
  "cursor-fresh": "cursor",
  "cursor-bom": "cursor",
  "cursor-legacy": "cursor",
  "cursor-absent": "cursor",
  "gemini-clean": "gemini",
  "gemini-done": "gemini",
  "gemini-nonobject": "gemini",
  "gemini-invalid": "gemini",
  "gemini-bom": "gemini",
  "claude-numbers": "claude",
  "claude-nonascii": "claude",
  "claude-hooks-null": "claude",
  "claude-nonobject-root": "claude",
  "claude-null-row": "claude",
  "claude-session-wired-then-null": "claude",
  "claude-session-hooks-string": "claude",
  "claude-session-hooks-null": "claude",
  "claude-session-hooks-map": "claude",
  "claude-session-hooks-emptystr": "claude",
  "claude-pretool-command-int": "claude",
  "claude-pretool-null-row": "claude",
  "cursor-hooks-list": "cursor",
  "cursor-root-nonobject": "cursor",
  "legacy-array": "codex-legacy",
  "legacy-hooks-array": "codex-legacy",
  "claude-nonutf8": "claude",
  "agents-nonutf8": "agents",
  "cursor-nonutf8": "cursor",
  "legacy-nonutf8": "codex-legacy",
  "agents-two-sections": "agents",
  "agents-crlf": "agents",
  "codex-toml-indent-features": "codex-config",
  "codex-toml-nonutf8-hooksline": "codex-config",
  "codex-toml-mixed-eol": "codex-config",
  "codex-toml-mixed-eol-2": "codex-config",
  "gemini-reordered": "gemini",
};

type Flags = { loose?: boolean; readonlyDir?: boolean; unreadable?: string; dangling?: boolean };

const FLAGS: Record<string, Flags> = {
  "claude-readonly": { loose: true, readonlyDir: true },
  "claude-corrupt": { loose: true },
  // R1: python text-mode keeps a leading BOM (U+FEFF); json.load refuses it.
  "claude-bom": { loose: true },
  "gemini-bom": { loose: true },
  "agents-dangling": { loose: true, dangling: true },
  "codex-unreadable": { loose: true, unreadable: "config.toml" },
  "codex-readonly": { loose: true, readonlyDir: true },
  "legacy-invalid": { loose: true },
  "gemini-invalid": { loose: true },
  // Python crash wording (tracebacks) — contract is rc + untouched bytes +
  // loud failure; decoded-WARNING wording pins only through its path prefix.
  "claude-hooks-null": { loose: true },
  "claude-nonobject-root": { loose: true },
  "claude-null-row": { loose: true },
  "claude-session-hooks-string": { loose: true },
  "claude-session-hooks-null": { loose: true },
  "claude-session-hooks-map": { loose: true },
  "claude-pretool-command-int": { loose: true },
  "claude-nonutf8": { loose: true },
  "agents-nonutf8": { loose: true },
  "cursor-hooks-list": { loose: true },
  "legacy-array": { loose: true },
  // rc0 cases with native-only wording (or silence): byte-strict.
  "legacy-hooks-array": {},
  "cursor-root-nonobject": {},
  "codex-crlf-firstinstall": {},
  "codex-crlf-features-only": {},
  "codex-toml-cr-only": {},
  "legacy-nonutf8": { loose: true },
};

const TARGET: Record<Mode, (dir: string) => string[]> = {
  claude: dir => ["claude", join(dir, "settings.json"), ADVISORY, GUARD],
  agents: dir => ["agents", join(dir, "AGENTS.md")],
  "codex-config": dir => ["codex-config", join(dir, "config.toml"), CODEX_HOOK, GUARD],
  "codex-legacy": dir => ["codex-legacy", join(dir, "hooks.json")],
  cursor: dir => ["cursor", join(dir, "hooks.json"), CURSOR_HOOK, GUARD],
  gemini: dir => ["gemini", join(dir, "hooks.json"), GUARD],
};

// Recorded scratch dirs were ephemeral mkdtemps; normalize every s2orb-*
// absolute path on the recorded side and our own scratch path on the live
// side to the same placeholder.
const RECORDED_SCRATCH = /\/var\/folders\/[^\s"',:]*s2orb-[A-Za-z0-9_]+/g;

const normalizeRecorded = (text: string): string => text.replace(RECORDED_SCRATCH, "@SCRATCH@");
const normalizeLive = (text: string, dir: string): string => text.split(dir).join("@SCRATCH@");

function filesOf(dir: string, skip?: string): Record<string, Buffer> {
  const out: Record<string, Buffer> = {};
  const walk = (rel: string): void => {
    const full = rel ? join(dir, rel) : dir;
    let st;
    try {
      st = statSync(full);
    } catch {
      return; // dangling link or unprobeable entry: skipped, as the instrument skips it
    }
    if (st.isDirectory()) {
      for (const name of readdirSync(full)) walk(rel ? `${rel}/${name}` : name);
    } else if (rel !== skip) {
      try {
        out[rel] = readFileSync(full);
      } catch {
        // unreadable bytes: mirrored from the instrument's skip
      }
    }
  };
  walk("");
  return out;
}

// For loose cases: everything up to and including the first ":" after the
// first @SCRATCH@ is the pinned prefix (foreign-runtime detail follows).
function prefixThroughPath(text: string): string {
  const at = text.indexOf("@SCRATCH@");
  if (at === -1) return text;
  const colon = text.indexOf(":", at);
  return colon === -1 ? text : text.slice(0, colon + 1);
}

// Intentional departures from the legacy Python oracle: Cursor hooks.json now
// preserves malformed, invalid UTF-8/BOM, non-object-root, and non-object-hooks
// files with an actionable warning and exit 0 instead of silently overwriting
// user hooks or aborting install.sh. The original oracle inputs remain intact
// in fixtures/install-hooks-oracle.json and are verified under their new
// preservation contract below.
const CURSOR_MALFORMED_ORACLE_CASES = new Set([
  "cursor-bom",
  "cursor-nonutf8",
  "cursor-root-nonobject",
  "cursor-hooks-list",
]);

// Claude settings.json follows the same rule. Python aborted the whole installer
// on these inputs, so one typo there left every later harness unwired.
const CLAUDE_MALFORMED_ORACLE_CASES = new Set(
  Object.keys(ORACLE).filter(name => MODES[name] === "claude" && ORACLE[name]!.exit !== 0),
);

describe("install-hooks oracle parity (fixture captured once from python3)", () => {
  for (const [name, expected] of Object.entries(ORACLE)) {
    if (CURSOR_MALFORMED_ORACLE_CASES.has(name) || CLAUDE_MALFORMED_ORACLE_CASES.has(name)) continue;
    const flags = FLAGS[name] ?? {};
    const mode = MODES[name]!;
    test(name, () => {
      const dir = mkdtempSync(join(tmpdir(), "s2parity-"));
      try {
        for (const [fn, data] of Object.entries(expected.inputs)) {
          writeFileSync(join(dir, fn), b64(data));
        }
        if (flags.dangling) symlinkSync("missing-target.md", join(dir, "AGENTS.md"));
        if (flags.unreadable) chmodSync(join(dir, flags.unreadable), 0);
        if (flags.readonlyDir) chmodSync(dir, 0o500);
        const r = spawnSync(process.execPath, [CLI, ...TARGET[mode](dir)], { encoding: "buffer" });
        if (flags.readonlyDir) chmodSync(dir, 0o700);
        if (flags.unreadable) chmodSync(join(dir, flags.unreadable), 0o644);
        const rc = r.status ?? -1;
        if (rc !== expected.exit) {
          console.log(`[${name}] child rc ${rc} stdout=${JSON.stringify(r.stdout.toString("utf8"))} stderr=${JSON.stringify(r.stderr.toString("utf8"))} error=${String(r.error)}`);
        }
        expect(rc).toBe(expected.exit);

        const live = filesOf(dir, flags.unreadable);
        expect(Object.keys(live).sort()).toEqual(Object.keys(expected.files).sort());
        for (const [fn, recorded] of Object.entries(expected.files)) {
          expect(live[fn]).toEqual(b64(recorded));
        }

        const expOut = normalizeRecorded(b64(expected.stdout).toString("utf8"));
        const expErr = normalizeRecorded(b64(expected.stderr).toString("utf8"));
        const actOut = normalizeLive(r.stdout.toString("utf8"), dir);
        const actErr = normalizeLive(r.stderr.toString("utf8"), dir);
        if (flags.loose) {
          if (expErr.includes("@SCRATCH@")) {
            expect(actErr.length).toBeGreaterThan(0);
            const pinned = prefixThroughPath(expErr);
            expect(actErr.startsWith(pinned) || prefixThroughPath(actErr) === prefixThroughPath(expErr)).toBe(true);
          } else {
            // Foreign-runtime wording with no path anchor (python traceback):
            // the contract is the exit status, the file bytes and that the
            // failure was loud — never the traceback's own bytes.
            expect(actErr.length).toBeGreaterThan(0);
          }
        } else {
          expect(actOut).toBe(expOut);
          expect(actErr).toBe(expErr);
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }
});

describe("install-hooks preserves user-managed links", () => {
  test("Claude PermissionRequest still wires and unwires through a settings link", () => {
    const dir = mkdtempSync(join(tmpdir(), "permission-link-"));
    try {
      const path = join(dir, "settings.json"), target = join(dir, "dotfile");
      const hook = "/repo/hooks/tap-claude-permission.sh";
      writeFileSync(target, '{"theme":"dark"}');
      symlinkSync("dotfile", path);
      for (const mode of ["wire", "unwire"]) {
        const result = spawnSync(process.execPath, [CLI, "claude-permission", path, hook, mode], { encoding: "utf8" });
        expect(result.status, result.stderr).toBe(0);
        expect(readlinkSync(path)).toBe("dotfile");
        const settings = JSON.parse(readFileSync(target, "utf8"));
        expect(settings.theme).toBe("dark");
        expect(settings.hooks.PermissionRequest?.[0]?.hooks[0].command).toBe(mode === "wire" ? hook : undefined);
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  for (const mode of ["claude", "codex-config", "codex-legacy", "cursor"] as const) {
    test(`${mode} skips linked and dangling files before reading or replacing them`, () => {
      const dir = mkdtempSync(join(tmpdir(), "hook-link-"));
      try {
        const args = TARGET[mode](dir);
        const target = join(dir, "dotfile");
        symlinkSync("dotfile", args[1]!);
        const legacy = { hooks: { SessionStart: [{ hooks: [{ command: CODEX_HOOK }] }] } };
        const bytes = mode === "codex-config" ? "personal = true\n" : JSON.stringify(legacy);
        for (const present of [false, true]) {
          if (present) writeFileSync(target, bytes);
          const result = spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });
          expect(result.status).toBe(mode === "codex-config" ? 3 : 0);
          expect(result.stdout).toBe("");
          expect(result.stderr).toContain(args[1]!);
          expect(result.stderr).toContain("symlink");
          expect(result.stderr).toContain("next:");
          if (mode === "codex-legacy") {
            expect(result.stderr).not.toContain("did not install the shell guard");
          } else {
            expect(result.stderr).toContain("did not install the shell guard");
            expect(result.stderr).toContain("-f <file>");
          }
          expect(readlinkSync(args[1]!)).toBe("dotfile");
          if (present) expect(readFileSync(target, "utf8")).toBe(bytes);
          else expect(existsSync(target)).toBe(false);
        }
      } finally { rmSync(dir, { recursive: true, force: true }); }
    });
  }
});

// A second run changes nothing: same rc, byte-identical surface files. The
// second run's stdout may differ ("already wired" shapes); the bytes may not.
describe("install-hooks idempotence (second run changes nothing)", () => {
  for (const name of ["claude-fresh", "agents-fresh", "codex-fresh", "cursor-fresh", "gemini-clean"]) {
    const expected = ORACLE[name]!;
    const mode = MODES[name]!;
    test(`${name} twice`, () => {
      const dir = mkdtempSync(join(tmpdir(), "s2idem-"));
      try {
        const first = spawnSync(process.execPath, [CLI, ...TARGET[mode](dir)], { encoding: "buffer" });
        const firstFiles = filesOf(dir);
        expect(first.status).toBe(0);
        const second = spawnSync(process.execPath, [CLI, ...TARGET[mode](dir)], { encoding: "buffer" });
        expect(second.status).toBe(0);
        const secondFiles = filesOf(dir);
        expect(Object.keys(secondFiles).sort()).toEqual(Object.keys(firstFiles).sort());
        for (const [fn, bytes] of Object.entries(firstFiles)) {
          expect(secondFiles[fn]).toEqual(bytes);
        }
        void expected;
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }
});

// tap-hvdvp: Codex writes config.toml with toml_edit, which renders tables it
// adds before the document's trailing comments. With TAP's end marker last,
// hook trust ([hooks.state]) and directory trust ([projects."…"]) land inside
// TAP's fence. The installer moves only its own end marker above them.
describe("codex-config: Codex tables appended inside TAP's fence", () => {
  const ROOT = "/Users/dev/work/Example-Org/tap/hooks";
  const hook = `${ROOT}/tap-codex-session-start.sh`, guard = `${ROOT}/tap-shell-body-guard.ts`;
  const block = (h = hook, g = guard, nl = "\n") => reconcileCli("", h, g).file.replace(/^[\s\S]*?(?=# tap-managed:begin)/, "").replaceAll("\n", nl);
  const TRUST = '\n[hooks.state]\n\n[hooks.state."/Users/dev/.codex/config.toml:session_start:0:0"]\ntrusted_hash = "sha256:aa"\n\n[projects."/Users/dev/work/Example-Org/tap"]\ntrust_level = "trusted"\n';
  const END = "# tap-managed:end Codex SessionStart";

  function reconcileCli(initial: string | Buffer, h = hook, g = guard) {
    const dir = mkdtempSync(join(tmpdir(), "s2fence-"));
    try {
      const path = join(dir, "config.toml");
      writeFileSync(path, initial);
      const r = spawnSync(process.execPath, [CLI, "codex-config", path, h, g], { encoding: "utf8" });
      return { status: r.status, stdout: r.stdout.split(dir).join("@"), stderr: r.stderr.split(dir).join("@"), file: readFileSync(path, "utf8") };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  // Codex's layout after trust: the tables sit between TAP's lines and its end marker.
  const trusted = (nl = "\n") => {
    const b = block(hook, guard, nl);
    return `model = "x"${nl}` + b.replace(`${END}${nl}`, TRUST.replaceAll("\n", nl) + `${END}${nl}`);
  };

  const current = 'matcher = "startup|resume|clear|compact|fork"';
  for (const legacy of ["startup|resume", "startup|resume|clear|compact"]) {
    test(`upgrade ${legacy} for fork once and request only SessionStart review`, () => {
      const fresh = reconcileCli("").file;
      expect(fresh).toContain(current);
      const old = fresh.replace(current, `matcher = "${legacy}"`) + TRUST;
      const first = reconcileCli(old);
      expect(first.status).toBe(0);
      expect(first.file).toBe(fresh + TRUST);
      expect(first.stdout).toContain("If Codex asks at startup, choose Review hooks. Verify the TAP commands for SessionStart before granting trust.\n");
      const second = reconcileCli(first.file);
      expect(second.status).toBe(0);
      expect(second.file).toBe(first.file);
      expect(second.stdout).toBe("install: Codex hooks already wired in config.toml\n");
    });
  }

  test("a custom SessionStart matcher is never adopted during the fork upgrade", () => {
    const before = block().replace(/^matcher = .*$/m, 'matcher = "startup|resume|clear|compact|custom"');
    const result = reconcileCli(before);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("lines TAP does not own");
    expect(result.file).toBe(before);
  });

  test("trust then sync: only the end marker moves, and a second run is byte-identical", () => {
    const first = reconcileCli(trusted());
    expect(first.status).toBe(0);
    expect(first.file).toBe(`model = "x"\n${block()}`.replace(`${END}\n`, `${END}\n${TRUST}`));
    expect(first.stdout).toContain("install: moved the TAP end marker in @/config.toml above the tables Codex added at lines 19-25; their bytes are unchanged");
    expect(first.stdout).not.toContain("Review hooks");
    const second = reconcileCli(first.file);
    expect(second.status).toBe(0);
    expect(second.file).toBe(first.file);
    expect(second.stdout).toBe("install: Codex hooks already wired in config.toml\n");
  });

  test("subsequent sync preserves explicit user features.hooks = false alongside fence trust", () => {
    const withDisabled = `[features]\nhooks = false\n\n[hooks]\n\n` + block().replace(`${END}\n`, `${TRUST}${END}\n`);
    const first = reconcileCli(withDisabled);
    expect(first.status).toBe(0);
    const parsed = Bun.TOML.parse(first.file) as any;
    expect(parsed.features.hooks).toBe(false);
    expect(parsed.projects["/Users/dev/work/Example-Org/tap"].trust_level).toBe("trusted");
    expect(first.file).toContain("[features]\nhooks = false\n");
    const second = reconcileCli(first.file);
    expect(second.status).toBe(0);
    expect(second.file).toBe(first.file);
  });

  test("CRLF files and an end marker without a final newline keep their bytes", () => {
    const crlf = reconcileCli(trusted("\r\n"));
    expect(crlf.status).toBe(0);
    expect(crlf.file).toBe(`model = "x"\r\n${block(hook, guard, "\r\n")}`.replace(`${END}\r\n`, `${END}\r\n${TRUST.replaceAll("\n", "\r\n")}`));
    const noEol = reconcileCli(trusted().replace(/\n$/, ""));
    expect(noEol.status).toBe(0);
    expect(noEol.file.endsWith('trust_level = "trusted"\n')).toBe(true);
    expect(noEol.file).toContain(`statusMessage = "Checking tmux server target"\n${END}\n\n[hooks.state]\n`);
  });

  for (const [name, suffix, lines] of [
    ["a table under TAP's arrays", '\n[[hooks.PreToolUse.hooks]]\ntype = "command"\ncommand = "/foreign/extra"\n', "line 18"],
    ["a comment before any table", "# foreign note\n[hooks.state]\n", "line 17"],
  ] as const) {
    test(`${name} refuses with line numbers and writes nothing`, () => {
      const before = block().replace(`${END}\n`, `${suffix}${END}\n`);
      const r = reconcileCli(before);
      expect(r.status).toBe(1);
      expect(r.file).toBe(before);
      expect(r.stderr).toContain("install: refusing to edit Codex hooks in @/config.toml\n  cause: ");
      expect(r.stderr).toContain(`(${lines})`);
      expect(r.stderr).toContain("TAP's markers are lines 1 and ");
      expect(r.stderr).toContain("  next: back up @/config.toml, ");
    });
  }

  test("a block from another clone is replaced and says which clone it pointed at", () => {
    const old = block("/Users/dev/work/old-tap/hooks/tap-codex-session-start.sh", "/Users/dev/work/old-tap/hooks/tap-shell-body-guard.ts");
    const r = reconcileCli(old.replace(`${END}\n`, `${TRUST}${END}\n`));
    expect(r.status).toBe(0);
    expect(r.file).toBe(block().replace(`${END}\n`, `${END}\n${TRUST}`));
    expect(r.stdout).toContain("install: replaced TAP's Codex hooks that pointed at /Users/dev/work/old-tap/hooks\n");
    expect(r.stdout).toContain("Verify the TAP commands for SessionStart and PreToolUse before granting trust.\n");
  });

  test("the trust note names only the hook that changed", () => {
    const sessionOnly = block().replace(/\[\[hooks\.PreToolUse\]\][\s\S]*?(?=# tap-managed:end)/, "");
    const r = reconcileCli(sessionOnly);
    expect(r.status).toBe(0);
    expect(r.file).toBe(block());
    expect(r.stdout).toBe(`install: wired Codex PreToolUse hook into @/config.toml\ninstall: NOTE — If Codex asks at startup, choose Review hooks. Verify the TAP commands for PreToolUse before granting trust.\n`);
  });
});

describe("claude hooks leave a malformed settings.json alone and let the install continue", () => {
  function runClaude(path: string) {
    return spawnSync(process.execPath, [CLI, "claude", path, ADVISORY, GUARD], { encoding: "utf8" });
  }
  const inputs: [string, Buffer][] = [
    ...[...CLAUDE_MALFORMED_ORACLE_CASES].map((name): [string, Buffer] => [name, b64(ORACLE[name]!.inputs["settings.json"]!)]),
    ["trailing comma", Buffer.from('{\n  "theme": "dark",\n}\n')],
    ["comment", Buffer.from('{\n  // mine\n  "theme": "dark"\n}\n')],
    ["empty file", Buffer.from("")],
    ["valid JSON, wrong shape", Buffer.from('{"hooks":{"SessionStart":false}}\n')],
  ];
  test("the oracle still supplies the malformed inputs", () => {
    expect(CLAUDE_MALFORMED_ORACLE_CASES.has("claude-corrupt")).toBe(true);
    expect(CLAUDE_MALFORMED_ORACLE_CASES.has("claude-bom")).toBe(true);
    expect(CLAUDE_MALFORMED_ORACLE_CASES.size).toBe(10);
  });
  for (const [label, input] of inputs) {
    test(`${label}: reports a refused file, keeps the bytes and names the file to repair`, () => {
      const dir = mkdtempSync(join(tmpdir(), "claude-preserve-"));
      try {
        const path = join(dir, "settings.json");
        writeFileSync(path, input);
        const r = runClaude(path);
        expect(r.status, r.stderr).toBe(3);
        expect(readFileSync(path) as Buffer).toEqual(input);
        expect(readdirSync(dir)).toEqual(["settings.json"]);
        const prefix = `install: WARNING: skipped Claude hooks — ${path}: `;
        const suffix = `; next: repair ${path} and rerun ./install.sh\n`;
        expect(r.stderr.startsWith(prefix)).toBe(true);
        expect(r.stderr.endsWith(suffix)).toBe(true);
        const reason = r.stderr.slice(prefix.length, -suffix.length);
        expect(reason).not.toBe("");
        expect(reason).not.toContain(path);
      } finally { rmSync(dir, { recursive: true, force: true }); }
    });
  }
  test("a rerun after the repair wires the hooks and keeps the user's settings", () => {
    const dir = mkdtempSync(join(tmpdir(), "claude-repair-"));
    try {
      const path = join(dir, "settings.json");
      writeFileSync(path, '{"theme": "dark",}');
      expect(runClaude(path).status).toBe(3);
      writeFileSync(path, '{"theme": "dark"}');
      const r = runClaude(path);
      expect(r.status).toBe(0);
      expect(r.stderr).toBe("");
      const settings = JSON.parse(readFileSync(path, "utf8"));
      expect(settings.theme).toBe("dark");
      expect(settings.hooks.SessionStart[0].hooks[0].command).toBe(ADVISORY);
      expect(settings.hooks.PreToolUse[0].hooks[0].command).toBe(GUARD);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe("cursor hooks preserve malformed files and unrelated hooks", () => {
  function runCursor(bytes: Buffer | string) {
    const dir = mkdtempSync(join(tmpdir(), "cursor-preserve-"));
    try {
      const path = join(dir, "hooks.json");
      writeFileSync(path, bytes);
      const r = spawnSync(process.execPath, [CLI, ...TARGET.cursor(dir)], { encoding: "buffer" });
      return {
        status: r.status ?? -1,
        stdout: r.stdout.toString("utf8"),
        stderr: r.stderr.toString("utf8"),
        after: readFileSync(path) as Buffer,
        entries: readdirSync(dir).sort(),
        path,
      };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  for (const name of [...CURSOR_MALFORMED_ORACLE_CASES]) {
    test(`legacy oracle input ${name}: preserves bytes and warns instead of wiping or crashing`, () => {
      const input = b64(ORACLE[name]!.inputs["hooks.json"]!);
      const r = runCursor(input);
      expect(r.status).toBe(0);
      expect(r.after).toEqual(input);
      expect(r.entries).toEqual(["hooks.json"]);
      expect(r.stdout).toBe("");
      expect(r.stderr).toContain(`install: WARNING: skipped Cursor hooks — ${r.path}:`);
      expect(r.stderr).toContain(`next: repair ${r.path} and rerun ./install.sh`);
    });
  }

  for (const [label, raw, detail] of [
    ["trailing comma with personal hook", '{"version": 1, "hooks": {"beforeShellExecution": [{"command": "/user/important-guard.sh"},]}}\n', ""],
    ["truncated JSON", '{"version": 1, "hooks": {', ""],
    ["empty file", "", ""],
    ["null root", "null\n", "JSON object"],
    ["string root", '"personal"\n', "JSON object"],
    ["number root", "42\n", "JSON object"],
    ["boolean root", "true\n", "JSON object"],
    ["null hooks value", '{"version": 1, "hooks": null}\n', "hooks must be a JSON object"],
    ["string hooks value", '{"version": 1, "hooks": "/user/hook.sh"}\n', "hooks must be a JSON object"],
    ["number hooks value", '{"version": 1, "hooks": 7}\n', "hooks must be a JSON object"],
    ["object sessionStart", '{"version": 1, "hooks": {"sessionStart": {"command": "/user/start.sh"}, "beforeShellExecution": [{"command": "/user/guard.sh"}]}}\n', "hooks.sessionStart must be a JSON array"],
    ["null sessionStart", '{"version": 1, "hooks": {"sessionStart": null}}\n', "hooks.sessionStart must be a JSON array"],
    ["string sessionStart", '{"version": 1, "hooks": {"sessionStart": "/user/start.sh"}}\n', "hooks.sessionStart must be a JSON array"],
    ["object beforeShellExecution", '{"version": 1, "hooks": {"sessionStart": [{"command": "/user/start.sh"}], "beforeShellExecution": {"command": "/user/guard.sh"}}}\n', "hooks.beforeShellExecution must be a JSON array"],
    ["wired sessionStart with object beforeShellExecution", `{"version": 1, "hooks": {"sessionStart": [{"command": "bash ${CURSOR_HOOK}"}], "beforeShellExecution": {"command": "/user/guard.sh"}}}\n`, "hooks.beforeShellExecution must be a JSON array"],
    ["null beforeShellExecution", '{"version": 1, "hooks": {"beforeShellExecution": null}}\n', "hooks.beforeShellExecution must be a JSON array"],
    ["string beforeShellExecution", '{"version": 1, "hooks": {"beforeShellExecution": "/user/guard.sh"}}\n', "hooks.beforeShellExecution must be a JSON array"],
  ] as const) {
    test(`${label}: preserves exact bytes, exits 0, and warns with repair path`, () => {
      const input = Buffer.from(raw, "utf8");
      const r = runCursor(input);
      expect(r.status).toBe(0);
      expect(r.after).toEqual(input);
      expect(r.entries).toEqual(["hooks.json"]);
      expect(r.stdout).toBe("");
      expect(r.stderr).toContain(`install: WARNING: skipped Cursor hooks — ${r.path}:`);
      if (detail) expect(r.stderr).toContain(detail);
      expect(r.stderr).toContain(`next: repair ${r.path} and rerun ./install.sh`);
    });
  }

  test("clean, edited, and unrelated user hooks stay preserved and converge after repair", () => {
    const dir = mkdtempSync(join(tmpdir(), "cursor-control-"));
    try {
      const path = join(dir, "hooks.json");
      const broken = '{"version": 1, "custom": "keep", "hooks": {"afterFileEdit": [{"command": "/user/format.sh"}], "sessionStart": [{"command": "/user/start.sh"}], "beforeShellExecution": [{"command": "/user/important-guard.sh"},]}}\n';
      writeFileSync(path, broken);
      const first = spawnSync(process.execPath, [CLI, ...TARGET.cursor(dir)], { encoding: "utf8" });
      expect(first.status).toBe(0);
      expect(readFileSync(path, "utf8")).toBe(broken);
      expect(first.stderr).toContain(`install: WARNING: skipped Cursor hooks — ${path}:`);

      // Repair the trailing comma; rerun wires TAP cleanly while preserving all user data.
      const repaired = broken.replace("},]", "}]");
      writeFileSync(path, repaired);
      const second = spawnSync(process.execPath, [CLI, ...TARGET.cursor(dir)], { encoding: "utf8" });
      expect(second.status).toBe(0);
      expect(second.stderr).toBe("");
      expect(second.stdout).toContain(`install: wired Cursor sessionStart and tmux guard hooks into ${path}`);
      const wired = JSON.parse(readFileSync(path, "utf8")) as {
        version: number; custom: string;
        hooks: { afterFileEdit: Array<{ command: string }>; sessionStart: Array<{ command: string }>; beforeShellExecution: Array<{ command: string }> };
      };
      expect(wired.custom).toBe("keep");
      expect(wired.hooks.afterFileEdit).toEqual([{ command: "/user/format.sh" }]);
      expect(wired.hooks.sessionStart).toEqual([{ command: "/user/start.sh" }, { command: `bash ${CURSOR_HOOK}` }]);
      expect(wired.hooks.beforeShellExecution).toEqual([{ command: "/user/important-guard.sh" }, { command: GUARD }]);

      // Rerun after user edits an unrelated entry stays idempotent and keeps user edits.
      const edited = readFileSync(path, "utf8").replace("/user/important-guard.sh", "/user/edited-guard.sh");
      writeFileSync(path, edited);
      const third = spawnSync(process.execPath, [CLI, ...TARGET.cursor(dir)], { encoding: "utf8" });
      expect(third.status).toBe(0);
      expect(third.stderr).toBe("");
      expect(readFileSync(path, "utf8")).toBe(edited);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("manifest scanner skips malformed Cursor hooks without breaking other surfaces", () => {
    const dir = mkdtempSync(join(tmpdir(), "cursor-manifest-scan-"));
    try {
      const binDir = join(dir, "bin"), cursorHome = join(dir, "cursor"), indexHome = join(dir, "index");
      for (const p of [binDir, cursorHome, indexHome]) mkdirSync(p, { recursive: true });
      const binTap = join(binDir, "tap");
      symlinkSync(join(REPO, "bin/tap"), binTap);
      const targets: Record<string, string> = {
        BIN_DIR: binDir, CLAUDE_HOME: join(dir, "claude"), CODEX_HOME: join(dir, "codex"),
        HERMES_HOME: join(dir, "hermes"), CURSOR_HOME: cursorHome, OPENCODE_HOME: join(dir, "opencode"),
        GEMINI_HOME: join(dir, "gemini"), CURSOR_AGENT_HOME: join(dir, "cursor-agent"),
        AGENTS_HOME: join(dir, "agents"), INDEX_HOME: indexHome,
      };
      const cursorPath = join(cursorHome, "hooks.json");
      // Unreadable files warn once, naming the cause; readable files of the wrong shape stay quiet.
      const cases: [payload: Buffer, cause: string | null][] = [
        [Buffer.from('{"version": 1, "hooks": {"beforeShellExecution": [,]}}', "utf8"), "SyntaxError"],
        [b64(ORACLE["cursor-bom"]!.inputs["hooks.json"]!), "SyntaxError"],
        [b64(ORACLE["cursor-nonutf8"]!.inputs["hooks.json"]!), "ERR_ENCODING_INVALID_ENCODED_DATA"],
        [Buffer.from("[]", "utf8"), null],
        [Buffer.from('{"version": 1, "hooks": []}', "utf8"), null],
        [Buffer.from('{"version": 1, "hooks": {"beforeShellExecution": {"command": "/user/guard.sh"}}}', "utf8"), null],
      ];
      for (const [payload, cause] of cases) {
        writeFileSync(cursorPath, payload);
        // The scan warns on this process's stderr. Uncaptured, "manifest skipped" reads as an undeclared skip in the suite log.
        const stderr = spyOn(process.stderr, "write").mockImplementation(() => true);
        let entries: ReturnType<typeof scanEntries>, warnings: string[];
        try {
          entries = scanEntries(REPO, targets, false);
          warnings = stderr.mock.calls.map(call => String(call[0]));
        } finally { stderr.mockRestore(); }
        expect(warnings).toEqual(cause === null ? [] : [`install: WARNING: manifest skipped ${cursorPath}: ${cause}; other surfaces still recorded\n`]);
        expect(entries.some(e => e.kind === "symlink" && e.path === binTap)).toBe(true);
        expect(entries.some(e => e.path === cursorPath)).toBe(false);
        const actual: Buffer = readFileSync(cursorPath);
        expect(actual).toEqual(payload);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
