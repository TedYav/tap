import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { reconcile } from "../src/install-hooks";

const CLI = join(import.meta.dir, "../src/install-hooks.ts");

describe("codex-config: valid TOML preservation on first install", () => {
  const ROOT = "/Users/dev/work/Example-Org/tap/hooks";
  const hook = `${ROOT}/tap-codex-session-start.sh`, guard = `${ROOT}/tap-shell-body-guard.ts`;

  function runCli(initial: string) {
    const dir = mkdtempSync(join(tmpdir(), "s2toml-"));
    try {
      const path = join(dir, "config.toml");
      writeFileSync(path, initial);
      const r = spawnSync(process.execPath, [CLI, "codex-config", path, hook, guard], { encoding: "utf8" });
      return { status: r.status, stdout: r.stdout.split(dir).join("@"), stderr: r.stderr.split(dir).join("@"), file: readFileSync(path, "utf8") };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  for (const [name, input, verify] of [
    ["commented [features] header", '[features] # my feature flags\nother = true\n',
      (doc: any, raw: string) => { expect(doc.features).toEqual({ hooks: true, other: true }); expect(raw).toContain("[features] # my feature flags\n"); }],
    ["CRLF commented [features] header", '[features] # flags\r\nother = true\r\n',
      (doc: any, raw: string) => { expect(doc.features).toEqual({ hooks: true, other: true }); expect(raw).toContain("[features] # flags\r\nhooks = true\r\n"); }],
    ["double-quoted [\"features\"] header", '["features"]\nother = true\n',
      (doc: any) => { expect(doc.features).toEqual({ hooks: true, other: true }); }],
    ["single-quoted ['features'] header", "['features']\nother = true\n",
      (doc: any) => { expect(doc.features).toEqual({ hooks: true, other: true }); }],
    ["spaced [ features ] header", '[ features ]\nother = true\n',
      (doc: any) => { expect(doc.features).toEqual({ hooks: true, other: true }); }],
    ["quoted \"hooks\" = false in [features]", '[features]\n"hooks" = false # keep comment\n',
      (doc: any, raw: string) => { expect(doc.features.hooks).toBe(true); expect(raw).toContain('"hooks" = true # keep comment\n'); }],
    ["single-quoted 'hooks' = false in [features]", "[features]\n'hooks' = false\n",
      (doc: any, raw: string) => { expect(doc.features.hooks).toBe(true); expect(raw).toContain("'hooks' = true\n"); }],
    ["inline features with hooks = false", 'model = "o3"\nfeatures = { shell_tool = true, hooks = false } # inline\n',
      (doc: any, raw: string) => { expect(doc.features).toEqual({ shell_tool: true, hooks: true }); expect(raw).toContain("# inline\n"); }],
    ["inline features with UTF-8 string and nested hooks = false", 'features = { label = "café", nested = { hooks = false } } # keep } in comment\n',
      (doc: any, raw: string) => { expect(doc.features).toEqual({ label: "café", nested: { hooks: false }, hooks: true }); expect(raw).toContain("# keep } in comment\n"); }],
    ["inline features without hooks", 'model = "o3"\nfeatures = { shell_tool = true }\n',
      (doc: any) => { expect(doc.features).toEqual({ shell_tool: true, hooks: true }); }],
    ["empty inline features", 'model = "o3"\nfeatures = {}\n',
      (doc: any) => { expect(doc.features).toEqual({ hooks: true }); }],
    ["empty inline table with a closing brace in a comment", 'features = { } # example }\n',
      (doc: any, raw: string) => {
        expect(doc.features).toEqual({ hooks: true });
        expect(raw).toContain("features = {hooks = true } # example }");
      }],
    ["implicit parent from a feature subtable", '[features.other]\nflag = true\n',
      (doc: any) => { expect(doc.features).toEqual({ other: { flag: true }, hooks: true }); }],
    ["inline features already enabled", 'model = "o3"\nfeatures = { hooks = true, shell_tool = true }\n',
      (doc: any, raw: string) => { expect(doc.features).toEqual({ hooks: true, shell_tool: true }); expect(raw).toContain("features = { hooks = true, shell_tool = true }\n"); }],
    ["dotted features.shell_tool", 'model = "o3"\nfeatures.shell_tool = true\n',
      (doc: any) => { expect(doc.features).toEqual({ shell_tool: true, hooks: true }); }],
    ["dotted features.shell_tool before another table", 'features.shell_tool = true\n\n[other]\nx = 1\n',
      (doc: any) => { expect(doc.features).toEqual({ shell_tool: true, hooks: true }); expect(doc.other).toEqual({ x: 1 }); }],
    ["dotted features.hooks = false", 'model = "o3"\nfeatures.hooks = false # keep\n',
      (doc: any, raw: string) => { expect(doc.features).toEqual({ hooks: true }); expect(raw).toContain("features.hooks = true # keep\n"); }],
    ["commented foreign table after [features] keeps its own hooks = false", '[features]\nother = true\n\n[mcp_servers.demo] # custom\nhooks = false\n',
      (doc: any) => { expect(doc.features).toEqual({ hooks: true, other: true }); expect(doc.mcp_servers.demo.hooks).toBe(false); }],
    ["earlier hooks setting belongs to a different table", '[other]\nhooks = false\n[features]\nhooks = false\n',
      (doc: any) => { expect(doc.features.hooks).toBe(true); expect(doc.other.hooks).toBe(false); }],
    ["earlier hooks setting is quoted prose", 'instructions = """\nhooks = false\n"""\n[features]\nhooks = false\n',
      (doc: any) => { expect(doc.features.hooks).toBe(true); expect(doc.instructions).toBe("hooks = false\n"); }],
    ["earlier hooks setting in inline prose", 'features = { label = "set hooks = false", hooks = false }\n',
      (doc: any) => { expect(doc.features.hooks).toBe(true); expect(doc.features.label).toBe("set hooks = false"); }],
    ["array of tables after [features] keeps its own hooks = false", '[features]\nother = true\n\n[[custom]]\nhooks = false\n',
      (doc: any) => { expect(doc.features).toEqual({ hooks: true, other: true }); expect(doc.custom[0].hooks).toBe(false); }],
    ["multiline basic string with fake [features] and hooks = false", 'instructions = """\n[features]\nhooks = false\n"""\n',
      (doc: any) => { expect(doc.instructions).toBe("[features]\nhooks = false\n"); expect(doc.features).toEqual({ hooks: true }); }],
    ["multiline basic string with four closing quotes", 'instructions = """\n[features]\nhooks = false\n""""\n',
      (doc: any) => { expect(doc.instructions).toBe('[features]\nhooks = false\n"'); expect(doc.features).toEqual({ hooks: true }); }],
    ["multiline literal string with fake [features]", "instructions = '''\n[features]\nhooks = false\n'''\n",
      (doc: any) => { expect(doc.instructions).toBe("[features]\nhooks = false\n"); expect(doc.features).toEqual({ hooks: true }); }],
    ["commented [hooks] header", '[hooks] # user hooks section\n',
      (doc: any, raw: string) => { expect(doc.features.hooks).toBe(true); expect(raw).toContain("[hooks] # user hooks section\n"); }],
    ["quoted [\"hooks\"] header", '["hooks"]\n',
      (doc: any) => { expect(doc.features.hooks).toBe(true); expect(Array.isArray(doc.hooks.SessionStart)).toBe(true); }],
    ["existing user [[hooks.SessionStart]] preserved alongside TAP hooks", '[features]\nhooks = true\n\n[[hooks.SessionStart]]\nmatcher = "startup"\n',
      (doc: any) => { expect(doc.hooks.SessionStart).toHaveLength(2); expect(doc.hooks.SessionStart[0].matcher).toBe("startup"); }],
    ["top-level dotted hooks.custom preserves key without duplicate [hooks] header", 'hooks.custom = 1\n\n[features]\nhooks = true\n',
      (doc: any) => { expect(doc.hooks.custom).toBe(1); expect(Array.isArray(doc.hooks.SessionStart)).toBe(true); }],
  ] as const) {
    test(`CLI and direct export preserve valid TOML: ${name}`, () => {
      expect(() => Bun.TOML.parse(input)).not.toThrow();
      const direct = reconcile(Buffer.from(input, "utf8"), hook, guard);
      const directText = direct.bytes.toString("utf8");
      const directDoc = Bun.TOML.parse(directText) as any;
      verify(directDoc, directText);
      expect(directDoc.hooks.SessionStart.some((e: any) => e.hooks?.some((h: any) => h.command === hook))).toBe(true);
      expect(directDoc.hooks.PreToolUse.some((e: any) => e.hooks?.some((h: any) => h.command === guard))).toBe(true);

      const cli = runCli(input);
      expect(cli.status, cli.stderr).toBe(0);
      expect(cli.file).toBe(directText);
      const second = runCli(cli.file);
      expect(second.status, second.stderr).toBe(0);
      expect(second.file).toBe(cli.file);
    });
  }

  test("preserves non-JSON-serializable TOML values (Temporal dates/times, nan, inf, -0.0)", () => {
    const input = [
      "created = 2026-12-17",
      "updated = 2026-12-17T12:34:56.789Z",
      "local_dt = 2026-12-17T12:34:56",
      "alarm = 07:30:00",
      "not_a_num = nan",
      "pos_inf = inf",
      "neg_inf = -inf",
      "neg_zero = -0.0",
      "[features]",
      "other = true",
      "",
    ].join("\n");
    const cli = runCli(input);
    expect(cli.status, cli.stderr).toBe(0);
    const parsed = Bun.TOML.parse(cli.file) as any;
    expect(String(parsed.created)).toBe("2026-12-17");
    expect(String(parsed.updated)).toBe("2026-12-17T12:34:56.789Z");
    expect(String(parsed.local_dt)).toBe("2026-12-17T12:34:56");
    expect(String(parsed.alarm)).toBe("07:30:00");
    expect(Number.isNaN(parsed.not_a_num)).toBe(true);
    expect(parsed.pos_inf).toBe(Infinity);
    expect(parsed.neg_inf).toBe(-Infinity);
    expect(Object.is(parsed.neg_zero, -0)).toBe(true);
    expect(parsed.features).toEqual({ hooks: true, other: true });
  });

  test("a dotted insertion cannot move a leading byte order mark into the document", () => {
    const input = "\ufeff# header\nfeatures.shell_tool = true\n";
    const cli = runCli(input);
    expect(cli.file.startsWith("\ufeff")).toBe(true);
    if (cli.status === 1) {
      expect(cli.file).toBe(input);
      expect(cli.stderr).toContain("refusing to edit");
    } else {
      expect(cli.status).toBe(0);
      expect(cli.file).toStartWith("\ufefffeatures.hooks = true\n# header\n");
    }
  });

  for (const [name, input] of [
    ["inline hooks table", 'hooks = { custom = true }\n'],
    ["a header in an example followed by a real features table", 'instructions = """\n[features]\n"""\n[features]\nshell_tool = true\n[hooks]\n'],
    ["non-table hooks", 'hooks = "not-a-table"\n'],
    ["non-table features", 'features = "not-a-table"\n'],
    ["non-boolean features.hooks", '[features]\nhooks = "yes"\n'],
    ["static hooks.SessionStart array", '[hooks]\nSessionStart = [{ matcher = "startup" }]\n'],
    ["multiline inline features table", 'features = {\n  shell_tool = true\n}\n'],
    ["too many ambiguous hooks settings", 'instructions = """\n' + "hooks = false\n".repeat(12) + '"""\n[features]\nhooks = false\n'],
    ["unparseable starting file", '[features\nhooks = true\n'],
  ] as const) {
    test(`refuses ambiguous or invalid TOML without modifying bytes: ${name}`, () => {
      const cli = runCli(input);
      expect(cli.status).toBe(1);
      expect(cli.file).toBe(input);
      expect(cli.stderr).toContain("install: refusing to edit Codex hooks in @/config.toml");
      expect(cli.stderr).toContain("  cause: ");
      expect(cli.stderr).toContain("  next: ");
      expect(cli.stderr).toContain("left the file unchanged");
      expect(cli.stderr).toContain("SessionStart");
      expect(cli.stderr).toContain("PreToolUse");
      expect(cli.stderr).not.toContain("use [features] with hooks = true and a separate [hooks] table");
      expect(cli.stderr).not.toContain('keep one "# tap-managed:begin');
    });
  }
});
