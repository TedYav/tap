import { spawnSync } from "node:child_process";
import { basename } from "node:path";
import { processImage, processParent, type ProcessImage } from "./proc-args";
import { nativeClaudeCommand, SHELLS } from "./observe";
import { hasSettingsOverride, parseWindowArgs, UNKNOWN, UNSET, type ClaudeWindow } from "./claude-window-args";

export { autocompactTokens, parseWindowArgs, type ClaudeWindow } from "./claude-window-args";

type Run = (args: string[]) => string | null;
type Image = (pid: string) => ProcessImage | null;
type Native = (command: string) => boolean;
const runPs: Run = args => {
  const result = spawnSync("ps", args, {encoding:"utf8",timeout:1000,maxBuffer:1024*1024,stdio:["ignore","pipe","pipe"]});
  return result.status === 0 && result.stdout.trim() ? result.stdout : null;
};

const WINDOW = "CLAUDE_CODE_AUTO_COMPACT_WINDOW=";
/** The window variable's state in one process's environment, matched by whole entry: a value that merely contains
 * `NAME=` is not the entry. Unset needs proof the environment was read (PATH, HOME or USER present). */
export function windowFromEnvironment(env: readonly string[] | null): ClaudeWindow {
  if (!env) return UNKNOWN;
  const values = env.filter(entry => entry.startsWith(WINDOW)).map(entry => entry.slice(WINDOW.length));
  if (!values.length) return env.some(entry => /^(?:PATH|HOME|USER)=/.test(entry)) ? UNSET : UNKNOWN;
  // A value that is not digits only (`300000 tokens`, empty) is not a window, so it never leaves the reader.
  return new Set(values).size === 1 && /^\d+$/.test(values[0]!) ? {state:"set",value:values[0]!,source:"env"} : UNKNOWN;
}

/** Claude's older npm packages (1.x, 2.0) shipped its CLI as this script; a bin link runs it by the name `claude`. The
 * caller-pane holder classifier (observe.ts) names the same `claude-code/cli.js` form, but it also admits any
 * `claude-` path segment, which plugin MCP servers under ~/.claude/plugins/cache/claude-... would pass. */
const CLAUDE_CLI_SCRIPT = /(?:^|\/)claude-code\/cli\.js$/;
/**
 * Whether the argument vector just read is Claude's own, checked in the same read as the arguments: a pid reused
 * since the inventory, or a node MCP server left topmost (plugin servers live under `.claude/`), must not lend its
 * flags, its variable, or its silence to the seat. As in the holder classifier, only argv[1] can be a runtime's entry
 * point, and an option there admits nothing. Claude's native binary run by its path is named by its version.
 */
function isClaude(command: string | undefined, argv: readonly string[], native: Native): boolean {
  if (command === "claude") return basename(argv[0] ?? "") === "claude";
  if (command !== undefined && command !== "node" && native(command)) return basename(argv[0] ?? "") === command;
  const script = argv[1] ?? "";
  return command === "node" && basename(argv[0] ?? "") === "node" && !script.startsWith("-")
    && (basename(script) === "claude" || CLAUDE_CLI_SCRIPT.test(script));
}

export type WindowSources = {
  /** `ps`, for the process inventory only. */
  run?: Run;
  /** A process's arguments and environment, read once. */
  image?: Image;
  /** A process's current parent, read after its image. */
  parent?: (pid: string) => string | null;
  /** Whether an inventory name is Claude's version-named native binary. */
  native?: Native;
};

/** One process inventory, then one kernel read per candidate for its arguments and environment together
 * (`ps -E` is not used: it takes seconds on a busy host). No command lines or environment values leave this reader.
 * Candidates are the claude, node and version-named native Claude processes under the pane. Each topmost candidate
 * must first be Claude itself, reached from the pane only through shells, and still the child of the parent the
 * inventory gave after its read; otherwise the seat is unknown, whatever either source says. So is a seat whose topmost
 * Claude was launched with `--settings`, whose `env` block can set the window variable inside Claude.
 * Then the environment wins, as it does in Claude: every candidate must agree on it, since children inherit it.
 * Only when it is confirmed unset does the argument count, token-exact and only from the topmost candidates:
 * options are not inherited, so a node child (an MCP server, say) has none of its parent's.
 * The argument is the launch value; an in-session `/autocompact N` does not change it. */
export function claudeWindows(panePids: string[], sources: WindowSources = {}): Map<string,ClaudeWindow> {
  const {run = runPs, image = (pid: string) => processImage(pid), parent = (pid: string) => processParent(pid),
    native = (command: string) => nativeClaudeCommand(command)} = sources;
  const result = new Map<string,ClaudeWindow>();
  if (!panePids.length) return result;
  const table = run(["-axo","pid=,ppid=,comm="]);
  const rows = (table ?? "").split("\n").flatMap(line => {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/);
    return m ? [{pid:m[1]!,parent:m[2]!,command:basename(m[3]!)}] : [];
  });
  const parents = new Map(rows.map(row => [row.pid, row.parent]));
  const commands = new Map(rows.map(row => [row.pid, row.command]));
  const images = new Map<string, ProcessImage | null>();
  const read = (pid: string) => {
    if (!images.has(pid)) images.set(pid, image(pid));
    return images.get(pid)!;
  };
  const agreed = (values: ClaudeWindow[]): ClaudeWindow => {
    const first = values[0];
    return first && values.every(v => JSON.stringify(v) === JSON.stringify(first)) ? first : UNKNOWN;
  };
  for (const root of new Set(panePids)) {
    const tree = new Set([root]);
    for (let changed = true; changed;) {
      changed = false;
      for (const row of rows) if (tree.has(row.parent) && !tree.has(row.pid)) {tree.add(row.pid);changed=true;}
    }
    const candidates = rows.filter(row => tree.has(row.pid) && (/^(claude|node)$/.test(row.command) || native(row.command))).map(row => row.pid);
    const set = new Set(candidates);
    // The path from the pane down to a topmost candidate; null when it passes another candidate or leaves the pane.
    const above = (pid: string): string[] | null => {
      const path: string[] = [];
      for (let at = pid; at !== root;) {
        const up = parents.get(at);
        if (up === undefined || path.includes(up) || !tree.has(up)) return null;
        if (set.has(up)) return null;
        path.push(at = up);
      }
      return path;
    };
    const topmost = candidates.filter(pid => above(pid) !== null);
    const identified = topmost.length > 0 && topmost.every(pid => {
      const shells = above(pid)!.every(at => (SHELLS as readonly string[]).includes((commands.get(at) ?? "").replace(/^-/, "")));
      const argv = read(pid)?.argv;
      return shells && !!argv && isClaude(commands.get(pid), argv, native) && parent(pid) === parents.get(pid);
    });
    if (!identified) { result.set(root, UNKNOWN); continue; }
    // `--settings` may set the window variable inside Claude, which the launch evidence cannot show.
    if (topmost.some(pid => hasSettingsOverride(read(pid)!.argv))) { result.set(root, UNKNOWN); continue; }
    const env = agreed(candidates.map(pid => windowFromEnvironment(read(pid)?.env ?? null)));
    if (env.state !== "unset") { result.set(root, env); continue; }
    result.set(root, agreed(topmost.map(pid => parseWindowArgs(read(pid)!.argv))));
  }
  return result;
}
