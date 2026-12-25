import { expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { autocompactTokens, claudeWindows, parseWindowArgs, windowFromEnvironment, type WindowSources } from "../src/context-window";
import { parseCmdline, parseProcargs2, processImage, processParent, type ProcessImage } from "../src/proc-args";

const PATH_ONLY = ["PATH=/bin"];
/** A `ps` that answers only the inventory, as on a busy host where `ps -E` times out; an environment batch fails the test. */
const inventory = (table: string) => (args: string[]) => {
  if (args.includes("-E")) throw new Error(`the reader ran ps ${args.join(" ")}`);
  return args[0] === "-axo" ? table : null;
};
/** The reader's sources for an inventory table: ps answers only the table, each process's parent is still the one the
 * table lists, and no inventory name is a native Claude version unless a test says so. */
const sources = (table: string, image: (pid: string) => ProcessImage | null, more: WindowSources = {}): WindowSources => ({
  run: inventory(table), image, native: () => false,
  parent: pid => table.split("\n").map(line => line.trim().split(/\s+/)).find(fields => fields[0] === pid)?.[1] ?? null, ...more,
});

test("environment reader separates set, unset, unreadable and disagreement", () => {
  const table = "10 1 zsh\n11 10 node\n12 11 node\n20 1 claude\n";
  const cli = ["node", "/opt/node_modules/@anthropic-ai/claude-code/cli.js"];
  const read = (env: Record<string, string[] | null>) => claudeWindows(["10"], sources(table,
    pid => env[pid] === undefined || env[pid] === null ? null : {argv: cli, env: env[pid]!})).get("10");
  expect(read({11: ["PATH=/bin", "CLAUDE_CODE_AUTO_COMPACT_WINDOW=420000"], 12: ["CLAUDE_CODE_AUTO_COMPACT_WINDOW=420000"]})).toEqual({state:"set", value:"420000", source:"env"});
  expect(read({11: ["CLAUDE_CODE_AUTO_COMPACT_WINDOW=420000"], 12: ["CLAUDE_CODE_AUTO_COMPACT_WINDOW=350000"]})).toEqual({state:"unknown"});
  expect(read({11: PATH_ONLY, 12: PATH_ONLY})).toEqual({state:"unset"});
  expect(read({11: PATH_ONLY, 12: null})).toEqual({state:"unknown"});
  expect(read({11: [], 12: []})).toEqual({state:"unknown"});
  expect(claudeWindows(["99"], sources(table, () => null)).get("99")).toEqual({state:"unknown"});
  expect(claudeWindows(["10"], {...sources("", () => ({argv: cli, env: PATH_ONLY})), run: () => null}).get("10")).toEqual({state:"unknown"});
});

test("environment entries match whole: a value that mentions the variable or PATH is not the entry", () => {
  expect(windowFromEnvironment(["PATH=/bin", "CLAUDE_CODE_AUTO_COMPACT_WINDOW=350000"])).toEqual({state:"set", value:"350000", source:"env"});
  expect(windowFromEnvironment(["CLAUDE_CODE_AUTO_COMPACT_WINDOW="])).toEqual({state:"unknown"});
  expect(windowFromEnvironment(["CLAUDE_CODE_AUTO_COMPACT_WINDOW=500000", "CLAUDE_CODE_AUTO_COMPACT_WINDOW=500000"])).toEqual({state:"set", value:"500000", source:"env"});
  expect(windowFromEnvironment(["CLAUDE_CODE_AUTO_COMPACT_WINDOW=500000", "CLAUDE_CODE_AUTO_COMPACT_WINDOW=600000"])).toEqual({state:"unknown"});
  expect(windowFromEnvironment(["NOTE=x CLAUDE_CODE_AUTO_COMPACT_WINDOW=9", "PATH=/bin"])).toEqual({state:"unset"});
  expect(windowFromEnvironment(["XCLAUDE_CODE_AUTO_COMPACT_WINDOW=9", "HOME=/h"])).toEqual({state:"unset"});
  expect(windowFromEnvironment(["NOTE=x PATH=/bin"])).toEqual({state:"unknown"});
  expect(windowFromEnvironment(["USER=someone"])).toEqual({state:"unset"});
  expect(windowFromEnvironment([])).toEqual({state:"unknown"});
  expect(windowFromEnvironment(null)).toEqual({state:"unknown"});
});

test("a busy host: no ps -E runs, and one kernel read per process resolves the window", () => {
  const table = "10 1 zsh\n11 10 claude\n12 11 node\n";
  const reads: string[] = [];
  const image = (byPid: Record<string, ProcessImage>) => (pid: string) => { reads.push(pid); return byPid[pid] ?? null; };
  const flagged = image({11: {argv: ["claude", "--autocompact", "500k"], env: PATH_ONLY}, 12: {argv: ["node", "mcp.js"], env: PATH_ONLY}});
  expect(claudeWindows(["10", "10"], sources(table, flagged)).get("10")).toEqual({state:"set", value:"500000", source:"arg"});
  // The topmost process's environment and arguments come from the same read.
  expect(reads.sort()).toEqual(["11", "12"]);
  const both = image({11: {argv: ["claude", "--autocompact", "500k"], env: ["PATH=/bin", "CLAUDE_CODE_AUTO_COMPACT_WINDOW=900000"]},
    12: {argv: ["node", "mcp.js"], env: ["CLAUDE_CODE_AUTO_COMPACT_WINDOW=900000"]}});
  expect(claudeWindows(["10"], sources(table, both)).get("10")).toEqual({state:"set", value:"900000", source:"env"});
});

test("the --autocompact value normalises Claude's three forms to tokens; auto is unset and anything else unreadable", () => {
  for (const [value, tokens] of [["500000", "500000"], ["500k", "500000"], ["500K", "500000"], ["1M", "1000000"], ["1.5M", "1500000"],
    ["850", "850000"], ["100", "100000"], ["1000", "1000000"], ["99", "99"], ["1001", "1001"], ["auto", null]] as const) expect(autocompactTokens(value)).toBe(tokens);
  for (const value of ["", "AUTO", "-500000", "500kb", "1.5", "4.3215k", "0x100", " 500000", "9".repeat(20)]) expect(autocompactTokens(value)).toBeUndefined();
});

test("only whole argument tokens are the option: a prompt or an environment value that mentions it is not", () => {
  const set = (value: string) => ({state:"set", value, source:"arg"}) as const;
  expect(parseWindowArgs(["claude", "--autocompact", "900k", "--resume", "id"])).toEqual(set("900000"));
  expect(parseWindowArgs(["claude", "--autocompact=500000"])).toEqual(set("500000"));
  // TAP appends a relaunch tail after the prompt positional; Claude still reads it as the option.
  expect(parseWindowArgs(["claude", "--resume", "id", "continue where you left off", "--autocompact", "850000"])).toEqual(set("850000"));
  expect(parseWindowArgs(["node", "/opt/claude/cli.js", "--autocompact", "700k"])).toEqual(set("700000"));
  expect(parseWindowArgs(["claude", "--resume", "id", "fix --autocompact 900k"])).toEqual({state:"unset"});
  expect(parseWindowArgs(["claude", "--resume", "id", "--autocompact=900k is what I meant"])).toEqual({state:"unknown"});
  expect(parseWindowArgs(["claude", "--", "--autocompact", "900k"])).toEqual({state:"unset"});
  expect(parseWindowArgs(["claude", "--autocompact", "auto"])).toEqual({state:"unset"});
  // Claude uses the last copy, auto included.
  expect(parseWindowArgs(["claude", "--autocompact", "auto", "--autocompact", "300k"])).toEqual(set("300000"));
  expect(parseWindowArgs(["claude", "--autocompact=300k", "--autocompact=auto"])).toEqual({state:"unset"});
  expect(parseWindowArgs(["claude", "--autocompact", "500k", "--resume", "id", "--autocompact", "600k"])).toEqual(set("600000"));
  expect(parseWindowArgs(["claude", "--autocompact", "500k", "--autocompact", "500000"])).toEqual(set("500000"));
  // An unreadable copy is unknown wherever it sits, not only last.
  for (const argv of [["claude", "--autocompact"], ["claude", "--autocompact", "big", "--autocompact", "600k"], ["claude", "--autocompact", "600k", "--autocompact="], ["claude", "--autocompact", "big"], [], null])
    expect(parseWindowArgs(argv)).toEqual({state:"unknown"});
  // Environment entries never reach the argument reader, and the environment reader ignores options.
  expect(windowFromEnvironment(["PATH=/bin", "NOTE=--autocompact 900k"])).toEqual({state:"unset"});
});

test("the environment wins; the argument counts only once it is confirmed unset, and only from the topmost process", () => {
  // zsh -> claude (flagged) -> node MCP child, and a sh between claude and a second node.
  const table = "10 1 zsh\n11 10 claude\n12 11 node\n13 11 sh\n14 13 node\n";
  const argv: Record<string, string[]> = { 11: ["claude", "--autocompact", "500k"], 12: ["node", "mcp.js"], 14: ["node", "--autocompact", "1M"] };
  const read = (env: Record<string, string[]>, args: Record<string, string[] | null> = argv) =>
    claudeWindows(["10"], sources(table, pid => args[pid] && env[pid] ? {argv: args[pid]!, env: env[pid]!} : null)).get("10");
  const unset = { 11: PATH_ONLY, 12: PATH_ONLY, 14: PATH_ONLY };
  expect(read(unset)).toEqual({state:"set", value:"500000", source:"arg"});
  const env = ["PATH=/bin", "CLAUDE_CODE_AUTO_COMPACT_WINDOW=420000"];
  expect(read({ 11: env, 12: env, 14: env })).toEqual({state:"set", value:"420000", source:"env"});
  expect(read({ ...unset, 12: env })).toEqual({state:"unknown"});
  expect(read(unset, { ...argv, 11: null })).toEqual({state:"unknown"});
  expect(read(unset, { ...argv, 11: ["claude", "--resume", "id"] })).toEqual({state:"unset"});
  // Two sibling topmost processes must agree.
  const siblings = "10 1 zsh\n11 10 claude\n12 10 claude\n";
  const both = (a: string[], b: string[]) => claudeWindows(["10"], sources(siblings, pid => ({argv: pid === "11" ? a : b, env: PATH_ONLY}))).get("10");
  expect(both(["claude", "--autocompact", "500k"], ["claude", "--autocompact=500000"])).toEqual({state:"set", value:"500000", source:"arg"});
  expect(both(["claude", "--autocompact", "500k"], ["claude"])).toEqual({state:"unknown"});
  expect(both(["claude", "--autocompact", "500k"], ["claude", "--autocompact", "600k"])).toEqual({state:"unknown"});
});

test("an argument counts only from a process positively identified as Claude; anything else fails closed", () => {
  const read = (table: string, argv: Record<string, string[] | null>) =>
    claudeWindows(["10"], sources(table, pid => argv[pid] ? {argv: argv[pid]!, env: PATH_ONLY} : null)).get("10");
  // Claude's comm is not claude or node here, so the MCP child is the only candidate: unknown, never unset.
  expect(read("10 1 zsh\n11 10 2.1.346\n12 11 node\n", { 11: ["claude", "--autocompact", "500k"], 12: ["node", "mcp.js"] })).toEqual({state:"unknown"});
  // A node-installed Claude names its CLI in argv[1].
  const npm = "10 1 zsh\n11 10 node\n12 11 node\n";
  expect(read(npm, { 11: ["node", "/opt/node_modules/@anthropic-ai/claude-code/cli.js", "--autocompact", "700k"], 12: ["node", "mcp.js"] }))
    .toEqual({state:"set", value:"700000", source:"arg"});
  expect(read(npm, { 11: ["node", "/opt/node_modules/@anthropic-ai/claude-code/cli.js"], 12: ["node", "mcp.js"] })).toEqual({state:"unset"});
  expect(read(npm, { 11: ["node", "wrapper.js", "--autocompact", "700k"], 12: ["node", "mcp.js"] })).toEqual({state:"unknown"});
  expect(read(npm, { 11: null })).toEqual({state:"unknown"});
  // An npm bin link runs the script by its own name.
  expect(read(npm, { 11: ["node", "/usr/local/bin/claude", "--autocompact", "700k"], 12: ["node", "mcp.js"] })).toEqual({state:"set", value:"700000", source:"arg"});
  // A script under a .claude directory (plugin MCP servers live there) is not Claude's CLI, flagged or not.
  const plugin = "/opt/someone/.claude/plugins/cache/example/mcp-server-wrapper.js";
  expect(read("10 1 zsh\n11 10 2.1.346\n12 11 node\n", { 12: ["node", plugin] })).toEqual({state:"unknown"});
  expect(read("10 1 zsh\n11 10 2.1.346\n12 11 node\n", { 12: ["node", plugin, "--autocompact", "300k"] })).toEqual({state:"unknown"});
  expect(read(npm, { 11: ["node", "/opt/claude-tools/claude-helper.js"], 12: ["node", "mcp.js"] })).toEqual({state:"unknown"});
  // The unscoped package path TAP's holder classifier also recognises.
  expect(read(npm, { 11: ["node", "/opt/x/claude-code/cli.js", "--autocompact", "700k"], 12: ["node", "mcp.js"] })).toEqual({state:"set", value:"700000", source:"arg"});
  // A reused pid behind a node row: another runtime, or a runtime option where the entry point should be.
  expect(read(npm, { 11: ["/usr/bin/python3", "claude", "--autocompact", "500k"], 12: ["node", "mcp.js"] })).toEqual({state:"unknown"});
  expect(read(npm, { 11: ["node", "--require=/tmp/claude", "--autocompact", "500k"], 12: ["node", "mcp.js"] })).toEqual({state:"unknown"});
  expect(read(npm, { 11: ["/usr/local/bin/node", "/usr/local/bin/claude", "--autocompact", "700k"], 12: ["node", "mcp.js"] })).toEqual({state:"set", value:"700000", source:"arg"});
});

test("a claude process must still be Claude when its arguments are read, so a reused pid is unknown", () => {
  const read = (argv: string[]) => claudeWindows(["10"], sources("10 1 zsh\n11 10 claude\n", () => ({argv, env: PATH_ONLY}))).get("10");
  expect(read(["claude", "--autocompact", "500k"])).toEqual({state:"set", value:"500000", source:"arg"});
  expect(read(["/opt/someone/.local/bin/claude", "--autocompact", "500k"])).toEqual({state:"set", value:"500000", source:"arg"});
  expect(read(["claude"])).toEqual({state:"unset"});
  // The inventory said claude; the pid now runs something else.
  expect(read(["/bin/sh", "-c", "sleep 60", "claude", "--autocompact", "500k"])).toEqual({state:"unknown"});
  expect(read(["/bin/sh"])).toEqual({state:"unknown"});
});

/** A KERN_PROCARGS2 buffer: argc, the executable path and its padding, arguments, environment, an empty string, the kernel's own strings. */
const procargs = (argc: number, args: string[], env: string[], tail = "\0ptr_munge=1\0\0\0main_stack=2\0\0\0", path = "/bin/claude") => {
  const padded = path + "\0".repeat(Math.ceil((path.length + 1) / 8) * 8 - path.length);
  const body = new TextEncoder().encode(`${padded}${args.map(a => `${a}\0`).join("")}${env.map(e => `${e}\0`).join("")}${tail}`);
  const out = new Uint8Array(4 + body.length);
  new DataView(out.buffer).setInt32(0, argc, true); out.set(body, 4);
  return out;
};

test("KERN_PROCARGS2: arguments, then the environment up to the empty string; the kernel strings after it are not environment", () => {
  const args = ["claude", "fix --autocompact 900k", "", "--autocompact", "500k"];
  const env = ["PATH=/bin", "CLAUDE_CODE_AUTO_COMPACT_WINDOW=900000"];
  expect(parseProcargs2(procargs(args.length, args, env), 4096)).toEqual({argv: args, env});
  // The terminator straight after the arguments: an empty environment, which proves nothing about the variable.
  const empty = parseProcargs2(procargs(1, ["claude"], [], "\0\0\0executable_file=x\0"), 4096);
  expect(empty).toEqual({argv: ["claude"], env: []});
  expect(windowFromEnvironment(empty!.env)).toEqual({state:"unknown"});
});

test("KERN_PROCARGS2: a cut, withheld or odd buffer reads null, never an environment missing its tail", () => {
  const args = ["claude", "--autocompact", "500k"], env = ["PATH=/bin", "CLAUDE_CODE_AUTO_COMPACT_WINDOW=900000"];
  const whole = procargs(args.length, args, env);
  const at = (needle: string) => { const i = Buffer.from(whole).indexOf(needle); expect(i).toBeGreaterThan(0); return i; };
  const cut = (end: number) => parseProcargs2(whole.subarray(0, end), 4096);
  // As observed for /bin/sh on Darwin: no environment, so the buffer ends right after the arguments.
  expect(parseProcargs2(procargs(args.length, args, [], ""), 4096)).toBeNull();
  expect(cut(at("500k") + 2)).toBeNull(); // inside an argument
  expect(cut(at("CLAUDE_CODE") + 6)).toBeNull(); // inside an environment entry
  expect(cut(at("CLAUDE_CODE"))).toBeNull(); // after PATH=/bin, before the window entry: must not read as unset
  expect(cut(at("ptr_munge") - 1)).toBeNull(); // after every entry, without the empty string
  expect(cut(at("ptr_munge"))).toEqual({argv: args, env});
  // A buffer that filled the size asked for may be cut.
  expect(parseProcargs2(whole, whole.length)).toBeNull();
  expect(parseProcargs2(whole, whole.length - 1)).toBeNull();
  expect(parseProcargs2(whole, whole.length + 1)).toEqual({argv: args, env});
  // argc that does not fit, or none.
  for (const argc of [0, -1, 9, 1 << 30]) expect(parseProcargs2(procargs(argc, args, [], ""), 4096)).toBeNull();
  expect(parseProcargs2(new Uint8Array(2), 4096)).toBeNull();
  expect(parseProcargs2(new TextEncoder().encode("\x01\0\0\0/bin/claude"), 4096)).toBeNull();
});

test("Darwin reads one KERN_PROCARGS2 buffer of KERN_ARGMAX bytes; other hosts and odd pids read null", () => {
  const args = ["claude", "--autocompact", "500k"];
  const calls: number[][] = [];
  const call = (mib: number[], size: number) => {
    calls.push([...mib, size]);
    if (mib[1] === 8) { const max = new Uint8Array(4); new DataView(max.buffer).setInt32(0, 4096, true); return max; }
    return procargs(args.length, args, PATH_ONLY);
  };
  expect(processImage("77", "darwin", call)).toEqual({argv: args, env: PATH_ONLY});
  expect(calls).toEqual([[1, 8, 4], [1, 49, 77, 4096]]);
  expect(processImage("77", "darwin", () => null)).toBeNull();
  expect(processImage("77", "darwin", mib => mib[1] === 8 ? new Uint8Array(4) : procargs(1, ["claude"], PATH_ONLY))).toBeNull();
  expect(processImage("77", "darwin", () => { throw new Error("sysctl"); })).toBeNull();
  expect(processImage("77", "darwin", null)).toBeNull();
  expect(processImage("7 7", "darwin", call)).toBeNull();
  expect(processImage("77", "win32", call)).toBeNull();
  expect(parseCmdline(["claude", "--autocompact", "500k", ""].join("\0"))).toEqual(["claude", "--autocompact", "500k"]);
  expect(parseCmdline("")).toBeNull();
});

test("identity comes before either source: an impostor or a lone server carrying the variable is unknown", () => {
  const variable = ["PATH=/bin", "CLAUDE_CODE_AUTO_COMPACT_WINDOW=900000"];
  const read = (table: string, byPid: Record<string, ProcessImage>) => claudeWindows(["10"], sources(table, pid => byPid[pid] ?? null)).get("10");
  const seat = "10 1 zsh\n11 10 claude\n12 11 node\n";
  // The inventory said claude; the pid now runs python3, which carries the variable.
  expect(read(seat, {11: {argv: ["python3"], env: variable}, 12: {argv: ["node", "mcp.js"], env: variable}})).toEqual({state:"unknown"});
  // A node MCP server left topmost after its Claude exited.
  expect(read("10 1 zsh\n12 10 node\n", {12: {argv: ["node", "mcp.js"], env: variable}})).toEqual({state:"unknown"});
  // The same tree with Claude itself topmost reads the variable.
  expect(read(seat, {11: {argv: ["claude"], env: variable}, 12: {argv: ["node", "mcp.js"], env: variable}})).toEqual({state:"set", value:"900000", source:"env"});
  // Every topmost candidate must be Claude, not just one of them.
  expect(read("10 1 zsh\n11 10 claude\n12 10 node\n", {11: {argv: ["claude"], env: variable}, 12: {argv: ["node", "mcp.js"], env: variable}})).toEqual({state:"unknown"});
});

test("a version-named native Claude is a candidate, and only shells may stand between the pane and a topmost Claude", () => {
  const native = (command: string) => command === "2.1.346";
  const argv: Record<string, string[]> = {
    11: ["/opt/someone/.local/share/claude/versions/2.1.346", "--autocompact", "500k"], 13: ["claude", "--autocompact", "300k"],
  };
  const read = (table: string, more: WindowSources = {native}, byPid = argv) =>
    claudeWindows(["10"], sources(table, pid => byPid[pid] ? {argv: byPid[pid]!, env: PATH_ONLY} : null, more)).get("10");
  // zsh -> 2.1.346 (500k) -> sh -> claude (300k): the seat is the native parent, not the nested child.
  const nested = "10 1 zsh\n11 10 2.1.346\n12 11 sh\n13 12 claude\n";
  expect(read(nested)).toEqual({state:"set", value:"500000", source:"arg"});
  // The native binary's argv[0] must still name that version.
  expect(read(nested, {native}, {...argv, 11: ["/bin/sh", "--autocompact", "500k"]})).toEqual({state:"unknown"});
  // Unrecognised as Claude, the parent is not a shell, so the nested child cannot speak for the seat.
  expect(read(nested, {native: () => false})).toEqual({state:"unknown"});
  expect(read("10 1 zsh\n11 10 bun\n13 11 claude\n")).toEqual({state:"unknown"});
  expect(read("10 1 bun\n13 10 claude\n")).toEqual({state:"unknown"});
  // Shells, login shells included, may stand between.
  expect(read("10 1 -zsh\n12 10 sh\n13 12 claude\n")).toEqual({state:"set", value:"300000", source:"arg"});
});

test("a topmost Claude must still have the parent the inventory gave after its read", () => {
  const read = (parent: (pid: string) => string | null) => claudeWindows(["10"],
    sources("10 1 zsh\n11 10 claude\n", () => ({argv: ["claude", "--autocompact", "500k"], env: PATH_ONLY}), {parent})).get("10");
  expect(read(pid => pid === "11" ? "10" : null)).toEqual({state:"set", value:"500000", source:"arg"});
  expect(read(() => "99")).toEqual({state:"unknown"});
  expect(read(() => null)).toEqual({state:"unknown"});
  // The parent is read after the image, so a pid reused between them is caught.
  const order: string[] = [];
  claudeWindows(["10"], sources("10 1 zsh\n11 10 claude\n", () => { order.push("image"); return {argv: ["claude"], env: PATH_ONLY}; },
    {parent: () => { order.push("parent"); return "10"; }}));
  expect(order).toEqual(["image", "parent"]);
});

test("Linux reads cmdline and environ between two equal start times, and the parent from stat", () => {
  const stat = (start: string) => `77 (we ird) (name)) S 10 77 77 0 -1 4194560 1 0 0 0 0 0 0 0 20 0 1 0 ${start} 1 1\n`;
  const reads: string[] = [];
  const proc = (starts: string[], files: Record<string, string> = {}) => {
    const queue = [...starts];
    return (path: string) => {
      reads.push(path.slice(path.lastIndexOf("/") + 1));
      if (path.endsWith("/stat")) return new TextEncoder().encode(stat(queue.shift() ?? "0"));
      const text = files[path.slice(path.lastIndexOf("/") + 1)];
      if (text === undefined) throw new Error("ENOENT");
      return new TextEncoder().encode(text);
    };
  };
  const files = {cmdline: ["claude", "--autocompact", "300k", ""].join("\0"), environ: "\uFEFFCLAUDE_CODE_AUTO_COMPACT_WINDOW=900000\0PATH=/bin\0"};
  const image = processImage("77", "linux", null, proc(["500", "500"], files));
  // The two start times bracket both reads.
  expect(reads).toEqual(["stat", "cmdline", "environ", "stat"]);
  expect(image).toEqual({argv: ["claude", "--autocompact", "300k"], env: ["\uFEFFCLAUDE_CODE_AUTO_COMPACT_WINDOW=900000", "PATH=/bin"]});
  // A byte-order mark is part of the name, even at the start of the file, so that entry is not the window variable.
  expect(windowFromEnvironment(image!.env)).toEqual({state:"unset"});
  // The pid was reused between the reads.
  expect(processImage("77", "linux", null, proc(["500", "501"], files))).toBeNull();
  expect(processImage("77", "linux", null, proc(["500", "500"], {cmdline: files.cmdline}))).toBeNull();
  expect(processParent("77", "linux", proc(["500"]))).toBe("10");
  expect(processParent("77", "linux", () => { throw new Error("ENOENT"); })).toBeNull();
  expect(processParent("77", "win32")).toBeNull();
});

test("KERN_PROCARGS2: the arguments start at the 8-byte boundary after the path, so an empty argv[0] stays an argument", () => {
  const env = ["CLAUDE_CODE_AUTO_COMPACT_WINDOW=900000", "PATH=/bin"];
  const empty = parseProcargs2(procargs(4, ["", "claude", "--autocompact", "300k"], env), 4096);
  expect(empty).toEqual({argv: ["", "claude", "--autocompact", "300k"], env});
  expect(claudeWindows(["10"], sources("10 1 zsh\n11 10 claude\n", () => empty)).get("10")).toEqual({state:"unknown"});
  // Path lengths 1 to 8 cover every residue of (length + 1) mod 8, including the one that needs no padding.
  for (let length = 1; length <= 8; length++) {
    const path = "/" + "b".repeat(length - 1);
    expect(parseProcargs2(procargs(2, ["claude", "x"], PATH_ONLY, undefined, path), 4096)).toEqual({argv: ["claude", "x"], env: PATH_ONLY});
  }
  // Nonzero bytes where the padding should be.
  const odd = procargs(2, ["claude", "x"], PATH_ONLY);
  odd[4 + "/bin/claude".length + 2] = 0x41;
  expect(parseProcargs2(odd, 4096)).toBeNull();
  // A buffer that ends inside the padding.
  expect(parseProcargs2(procargs(1, ["claude"], PATH_ONLY).subarray(0, 4 + "/bin/claude".length + 2), 4096)).toBeNull();
});

test("KERN_PROCARGS2: a byte-order mark stays in the entry, so it is not the window variable", () => {
  const image = parseProcargs2(procargs(3, ["claude", "--autocompact", "300k"], ["PATH=/bin", "\uFEFFCLAUDE_CODE_AUTO_COMPACT_WINDOW=900000"]), 4096);
  expect(image!.env[1]).toBe("\uFEFFCLAUDE_CODE_AUTO_COMPACT_WINDOW=900000");
  expect(claudeWindows(["10"], sources("10 1 zsh\n11 10 claude\n", () => image)).get("10")).toEqual({state:"set", value:"300000", source:"arg"});
  const argv = parseProcargs2(procargs(2, ["claude", "\uFEFF--autocompact"], PATH_ONLY), 4096)!.argv;
  expect(argv[1]).toBe("\uFEFF--autocompact");
});

test("an --autocompact token right after a free-text option is ambiguous, so unknown; other shapes parse as before", () => {
  for (const option of ["--system-prompt", "--append-system-prompt", "--name", "-n"]) {
    expect(parseWindowArgs(["claude", option, "--autocompact=300k"])).toEqual({state:"unknown"});
    expect(parseWindowArgs(["claude", option, "--autocompact", "300k"])).toEqual({state:"unknown"});
    expect(parseWindowArgs(["claude", option, "be brief", "--autocompact", "300k"])).toEqual({state:"set", value:"300000", source:"arg"});
    expect(parseWindowArgs(["claude", `${option}=--autocompact=300k`])).toEqual({state:"unset"});
  }
  expect(parseWindowArgs(["claude", "--append-system-prompt", "be brief"])).toEqual({state:"unset"});
  expect(parseWindowArgs(["claude", "--append-system-prompt"])).toEqual({state:"unset"});
});

test.skipIf(process.platform !== "darwin" && process.platform !== "linux")("live processes resolve from the kernel with ps answering only the inventory", async () => {
  const dir = mkdtempSync(join(tmpdir(), "claude-window-"));
  writeFileSync(join(dir, "hold.js"), "process.stdout.write('ready\\n'); process.stdin.resume();\n");
  // A stand-in whose kernel argv[0] is claude and whose environment the kernel shows, as a real seat's is.
  const seat = (env: Record<string, string>, ...args: string[]) =>
    spawn(process.execPath, [join(dir, "hold.js"), ...args], {argv0: "claude", env, stdio: ["pipe", "pipe", "ignore"]});
  const kids = [
    seat({PATH: "/bin"}, "--resume", "seat", "--autocompact", "300k"),
    seat({PATH: "/bin", CLAUDE_CODE_AUTO_COMPACT_WINDOW: "420000"}, "--resume", "seat", "--autocompact", "300k"),
    seat({PATH: "/bin"}, "--resume", "seat", "fix --autocompact 900k"),
  ];
  try {
    await Promise.all(kids.map(kid => once(kid.stdout!, "data")));
    const pids = kids.map(kid => String(kid.pid));
    // The real parent and the real native check: only ps is stubbed.
    const windows = claudeWindows(pids, {run: inventory(pids.map(pid => `${pid} ${process.pid} claude`).join("\n"))});
    // The kernel shows the environment of a process this test spawned (a non-system binary) on Darwin and Linux alike,
    // so a reader that reads nothing fails here rather than passing as unknown.
    expect(pids.map(pid => windows.get(pid))).toEqual([
      {state:"set", value:"300000", source:"arg"}, {state:"set", value:"420000", source:"env"}, {state:"unset"}]);
    // A stale inventory parent makes the seat unknown.
    expect(claudeWindows([pids[0]!], {run: inventory(`${pids[0]} 1 claude`)}).get(pids[0]!)).toEqual({state:"unknown"});
  } finally { for (const kid of kids) kid.kill(); }
});

test("a topmost Claude launched with --settings is unknown, whichever source would have answered", () => {
  const read = (argv: string[], env: string[]) => claudeWindows(["10"], sources("10 1 zsh\n11 10 claude\n", () => ({argv, env}))).get("10");
  const variable = ["PATH=/bin", "CLAUDE_CODE_AUTO_COMPACT_WINDOW=900000"];
  for (const settings of [["--settings", '{"env":{"CLAUDE_CODE_AUTO_COMPACT_WINDOW":"300000"}}'], ["--settings=/tmp/s.json"]]) {
    expect(read(["claude", ...settings], variable)).toEqual({state:"unknown"});
    expect(read(["claude", "--autocompact", "500k", ...settings], PATH_ONLY)).toEqual({state:"unknown"});
    expect(read(["claude", ...settings], PATH_ONLY)).toEqual({state:"unknown"});
  }
  // After `--` it is not an option, and a prompt that mentions it is not the option.
  expect(read(["claude", "--autocompact", "500k", "--", "--settings", "x"], PATH_ONLY)).toEqual({state:"set", value:"500000", source:"arg"});
  expect(read(["claude", "--autocompact", "500k", "use --settings later"], PATH_ONLY)).toEqual({state:"set", value:"500000", source:"arg"});
});

test("a window variable whose value is not digits only is unknown inside the reader", () => {
  for (const value of ["300000 tokens", "", "300k", "-1", " 300000", "3e5"])
    expect(windowFromEnvironment(["PATH=/bin", `CLAUDE_CODE_AUTO_COMPACT_WINDOW=${value}`])).toEqual({state:"unknown"});
  expect(windowFromEnvironment(["PATH=/bin", "CLAUDE_CODE_AUTO_COMPACT_WINDOW=300000"])).toEqual({state:"set", value:"300000", source:"env"});
  expect(claudeWindows(["10"], sources("10 1 zsh\n11 10 claude\n",
    () => ({argv: ["claude", "--autocompact", "500k"], env: ["PATH=/bin", "CLAUDE_CODE_AUTO_COMPACT_WINDOW=300000 tokens"]}))).get("10")).toEqual({state:"unknown"});
});
