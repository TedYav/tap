// A cold socket can only be started by the operator's machine command.
import { mkdirSync, statSync } from "node:fs";
import { configDirectory, readCatalog, table } from "../config-file";
import { isAbsolute, join } from "node:path";
import { createHash } from "node:crypto";
import { acquirePathLockAsync } from "../panelock";
import { startupTrace } from "../startup-trace";
import { physicalSocketPath } from "../tmux";
import { launchCommand, type CommandResult } from "./process";

export type BootstrapOptions = { signal?: AbortSignal };

const SCRUBBED_KEYS = new Set(["TMUX", "TMUX_PANE", "GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_PREFIX"]);
const SCRUBBED_PREFIXES = ["CLAUDE", "CODEX", "GEMINI", "ANTHROPIC_", "TAP_"];
const DEFAULT_DAEMON_PATH = "/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin:/opt/homebrew/bin";

/** The one line every caller renders for a failed bootstrap. */
export function tmuxBootstrapFailure(error: unknown): string {
  return `tmux bootstrap failed: ${error instanceof Error ? error.message : String(error)}; next: tap doctor`;
}

function launchSettings(env: NodeJS.ProcessEnv): { argv: string[]; waitMs: number } {
  const path = join(configDirectory(env), "config.toml");
  let settings: unknown = {};
  try { settings = readCatalog(path).data.tmux ?? {}; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  if (!table(settings)) throw new Error(`[tmux] must be a table in ${path}`);
  const { launch_command: argv, launch_wait_seconds: seconds = 15, bootstrap = true } = settings;
  if (typeof bootstrap !== "boolean") throw new Error("tmux.bootstrap must be true or false");
  if (!bootstrap || argv === undefined) {
    const remedy = bootstrap ? "set [tmux] launch_command" : "remove bootstrap = false and set [tmux] launch_command";
    const start = env.TAP_TMUX_SOCKET_PATH || env.TAP_TMUX_SOCKET || env.TMUX
      ? "Start tmux yourself" : "Run 'tmux new-session -d' in your terminal and retry";
    throw new Error(`tmux_server_unavailable: no tmux server running. ${start} or ${remedy} in ${path}`);
  }
  if (!Array.isArray(argv) || !argv.every(a => typeof a === "string" && !a.includes("\0")) || !argv[0]?.trim()) {
    throw new Error(`tmux.launch_command must be a nonempty argv array of strings in ${path}`);
  }
  if (typeof seconds !== "number" || !Number.isInteger(seconds) || seconds < 1 || seconds > 300) {
    throw new Error(`tmux.launch_wait_seconds must be an integer from 1 to 300 in ${path}`);
  }
  return { argv, waitMs: seconds * 1000 };
}

/** A server started from a seat must not inherit that seat's identity, credentials or git binding. */
export async function daemonEnvironment(env: NodeJS.ProcessEnv, signal?: AbortSignal): Promise<NodeJS.ProcessEnv> {
  const child: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(env)) {
    if (SCRUBBED_PREFIXES.some(prefix => key.startsWith(prefix)) || SCRUBBED_KEYS.has(key) || /KEY|TOKEN|SECRET|PASSWORD/i.test(key)) continue;
    child[key] = value;
  }
  let path = "";
  if (process.platform === "darwin") {
    try {
      const result = await launchCommand(["/bin/launchctl", "getenv", "PATH"], { env, signal, timeoutMs: 1000 });
      if (result.code === 0) path = result.stdout.trim();
    } catch (error) {
      signal?.throwIfAborted();
      void error; // An unavailable launchd PATH falls back to the fixed default.
    }
  }
  child.PATH = path || DEFAULT_DAEMON_PATH;
  if (!child.TERM || child.TERM === "dumb") child.TERM = "xterm-256color";
  child.PWD = env.HOME;
  return child;
}

function timedOut(result: CommandResult, argv: string[], seconds: number): void {
  if (result.code === 124) throw new Error(`Command ${JSON.stringify(argv)} timed out after ${seconds} seconds`);
}

/** Start the socket's server when it is absent; true only when this call started it. */
export async function ensureTmuxServer(env: NodeJS.ProcessEnv = process.env, options: BootstrapOptions = {}): Promise<boolean> {
  const { signal } = options;
  const executable = Bun.which("tmux", { PATH: env.PATH ?? "" });
  if (!executable) throw new Error("tmux was not found on PATH; install tmux and check tmux -V");
  const socket = physicalSocketPath(env);
  const probe = async (): Promise<string | null> => {
    const argv = [executable, "-N", "-S", socket, "display-message", "-p", "#{pid}"];
    const result = await launchCommand(argv, { env, signal, timeoutMs: 2000 });
    timedOut(result, argv, 2);
    const pid = result.stdout.trim();
    if (result.code === 0 && /^\d+$/.test(pid)) return pid;
    if (/no server running|No such file or directory/.test(result.stderr)) return null;
    throw new Error(`tmux server is unobservable: ${result.stderr.trim() || `exit ${result.code}, no server identity`}`);
  };
  if (await probe()) return false;
  const { argv, waitMs } = launchSettings(env);
  const root = env.TAP_INDEX_HOME || join(env.HOME ?? "", ".tap");
  const lockPath = join(root, "locks", `tmux-bootstrap-${createHash("sha256").update(socket).digest("hex")}.lock`);
  mkdirSync(join(root, "locks"), { recursive: true });
  // A concurrent starter can spend one budget in the command and one waiting for readiness.
  const lock = await acquirePathLockAsync(lockPath, 2 * waitMs + 5000, signal, env);
  if (!lock) throw new Error("tmux_server_unavailable: tmux bootstrap lock timed out");
  try {
    if (await probe()) return false;
    const home = env.HOME ?? "";
    let homeIsDir = false;
    try { homeIsDir = isAbsolute(home) && statSync(home).isDirectory(); } catch { /* reported below */ }
    if (!homeIsDir) throw new Error("HOME must name an existing absolute directory");
    mkdirSync(join(socket, ".."), { recursive: true, mode: 0o700 });
    const child = await daemonEnvironment(env, signal);
    let result: CommandResult | undefined;
    try {
      result = await launchCommand(argv, { env: child, cwd: home, signal, timeoutMs: waitMs });
      if (result.code === 124) throw new Error(`timed out after ${waitMs / 1000} seconds`);
      if (result.code !== 0) throw new Error(`exit ${result.code}`);
      const deadline = performance.now() + waitMs;
      let pid = await probe();
      while (!pid && performance.now() < deadline) {
        await Bun.sleep(50);
        pid = await probe();
      }
      if (!pid) throw new Error(`no server answered on ${socket} within ${waitMs / 1000} seconds`);
      startupTrace("tmux_bootstrap", { socket, cwd: home, server_pid: pid, exit_code: 0 });
      return true;
    } catch (error) {
      signal?.throwIfAborted();
      const stderr = result?.stderr.trim() || "";
      startupTrace("tmux_bootstrap", { socket, cwd: home, exit_code: result?.code ?? 127, stderr });
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`tmux_server_unavailable: ${JSON.stringify(argv)}: ${reason}${stderr ? ": " + stderr : ""}`.replace(/[\r\n]+/g, " "));
    }
  } finally {
    await lock.release();
  }
}
