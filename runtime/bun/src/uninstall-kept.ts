import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { hasTapSignpost, undoTapIgnore, undoTapSignpost } from "./first-run";
import { folderTrustGrant, folderTrustPath, folderTrustTargets } from "./folder-trust";
import { readIndexJson } from "./index-home";
import { type PluginCommand } from "./install-skill-plugin";
import { SKILL_HOMES } from "./skill-policy";
import { NO_SERVER_ON, physicalSocketPath, tmuxReadOnly } from "./tmux";
import { PLUGINS } from "./verbs/machine-choices";

const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";

export type EnrolledProject = { name: string; root: string; registry: string };

export function enrolledProjects(index: string): EnrolledProject[] {
  const path = join(index, "global-registry.json");
  if (!existsSync(path)) return [];
  const { teams } = readIndexJson(path);
  if (!teams || typeof teams !== "object" || Array.isArray(teams)) throw new Error(`invalid registry ${path}; preserve history and inspect it`);
  return Object.entries(teams).map(([name, row]) => {
    if (typeof row?.root !== "string" || !isAbsolute(row.root)) throw new Error("invalid team root; history preserved");
    return {
      name, root: resolve(row.root),
      registry: typeof row.registry_location === "string" && isAbsolute(row.registry_location)
        ? row.registry_location : join(row.root, ".tap/team-registry.json"),
    };
  });
}

function readText(path: string): string | undefined {
  const st = statSync(path, { throwIfNoEntry: false });
  if (st?.isFile()) return readFileSync(path, "utf8");
}

export function keptProjectFiles(projects: EnrolledProject[], gone: Set<string>): string[] {
  const lines = new Set<string>();
  const trustLines = new Set<string>();
  const documents = new Map<string, any>();
  const locks = new Set<string>();
  for (const { root } of projects) {
    const instructions = join(root, "AGENTS.md");
    const ignore = join(root, ".gitignore");
    for (const [path, matches, undo] of [
      [instructions, hasTapSignpost, undoTapSignpost],
      [ignore, (text: string) => text.split(/\r?\n/).includes(".tap/"), undoTapIgnore],
    ] as const) {
      try { if (matches(readText(path) ?? "")) lines.add(undo(path)); }
      catch { lines.add(`inspect ${path} for the TAP project entry; the file could not be read`); }
    }
    // An installed binary may already have been removed. Read the known native
    // settings even when the harness is no longer on PATH.
    const { targets } = folderTrustTargets(root, process.env, () => true);
    for (const target of targets) {
      let path = target.path;
      try {
        path = folderTrustPath(target);
        const lock = `${path}.tap-folder-trust.lock`;
        if (!gone.has(lock) && lstatSync(lock, { throwIfNoEntry: false })) locks.add(lock);
        if (!documents.has(path)) {
          const text = readText(path);
          documents.set(path, text === undefined ? undefined : target.format === "codex" ? Bun.TOML.parse(text) : JSON.parse(text));
        }
        const doc = documents.get(path);
        const trusted = target.format === "codex" ? doc?.projects?.[root]?.trust_level === "trusted"
          : target.format === "claude" ? doc?.projects?.[root]?.hasTrustDialogAccepted === true
          : target.format === "agy" ? Array.isArray(doc?.trustedWorkspaces) && doc.trustedWorkspaces.includes(root)
          : doc?.workspacePath === root;
        if (trusted) {
          const undo = target.format === "cursor" ? "remove this marker for the named workspace"
            : target.format === "agy" ? `remove just ${JSON.stringify(root)} from trustedWorkspaces`
            : `remove only the ${target.format === "claude" ? "hasTrustDialogAccepted" : "trust_level"} key for this project`;
          trustLines.add(`${target.harness} folder trust in ${path} (${folderTrustGrant(target, root)}); ${undo}`);
        }
      } catch {
        lines.add(`inspect ${path} for ${target.harness} folder trust; the setting could not be read`);
      }
    }
  }
  if (projects.length) {
    lines.add("Folder trust is listed only for enrolled project roots. If you ran tap init in a subdirectory, check that folder in each agent's trust settings. Keep any trust you still want.");
  }
  if (trustLines.size) {
    lines.add("Folder-trust settings below may have been added by you or by TAP. Check each before revoking it.");
    for (const line of trustLines) lines.add(line);
  }
  for (const lock of locks) lines.add(`${lock}; after TAP commands stop, remove this lock if it is empty and unused`);
  return [...lines];
}

export function keptDirectories(targets: Record<string, string> | undefined, gone: Set<string>, legacy: string[]): string[] {
  targets ??= {};
  const paths = [...legacy];
  if (targets.BIN_DIR) {
    const base = dirname(targets.BIN_DIR);
    paths.push(targets.BIN_DIR, ...["share/zsh/site-functions", "share/zsh", "share"].map(part => join(base, part)));
    if (base === join(process.env.HOME!, ".local")) paths.push(base);
  }
  for (const key of Object.keys(SKILL_HOMES)) if (targets[key]) paths.push(join(targets[key]!, "skills"));
  if (targets.OPENCODE_HOME) paths.push(join(targets.OPENCODE_HOME, "plugins"));
  if (targets.GEMINI_HOME) paths.push(join(targets.GEMINI_HOME, "config"));
  const empty = new Set(gone);
  const lines: string[] = [];
  for (const path of [...new Set(paths)].sort((a,b) => b.length-a.length)) {
    if (empty.has(path)) continue;
    try {
      if (!lstatSync(path, { throwIfNoEntry: false })?.isDirectory()) continue;
      if (readdirSync(path).some((name) => !empty.has(join(path,name)))) continue;
      empty.add(path);
      lines.push(`${path}; if you want to remove this directory and it is empty, use rmdir ${quote(path)}`);
    } catch {
      lines.push(`${path}; inspect this directory before removing anything`);
    }
  }
  return lines;
}

export function keptToolsAndPlugins(targets: Record<string, string> | undefined, run: PluginCommand): string[] {
  const home = process.env.HOME!;
  const lines: string[] = [];
  const shared = process.env.BUN_RUNTIME_TRANSPILER_CACHE_PATH;
  const defaultCache = process.platform === "darwin" ? join(home, "Library", "Caches") : process.env.XDG_CACHE_HOME || join(home, ".cache");
  for (const path of new Set([join(defaultCache, "bun", "@t@"), ...(shared && isAbsolute(shared) ? [shared] : [])])) {
    if (existsSync(path)) lines.push(`shared Bun transpiler cache ${path}; clear it only if you also want to discard cached code for other Bun programs`);
  }
  const dependencies = ["bash", "bun", "git", "jq", "tmux", "tar", "lsof"].flatMap(command => Bun.which(command) ?? []);
  if (dependencies.length) lines.push(`shared dependencies ${dependencies.join(", ")}; remove only dependencies you installed separately, using their package manager`);
  for (const host of ["claude", "codex"] as const) {
    const profile = targets?.[host === "claude" ? "CLAUDE_HOME" : "CODEX_HOME"]
      || (host === "claude" ? process.env.CLAUDE_CONFIG_DIR : process.env.CODEX_HOME) || join(home, `.${host}`);
    if (!existsSync(profile)) continue;
    try {
      const listing = run(host, profile, ["list"]) as any;
      const rows = host === "claude" ? listing : listing?.installed;
      if (!Array.isArray(rows)) throw new Error("unsupported plugin inventory");
      for (const row of rows) {
        const id = host === "claude" ? row?.id : row?.pluginId;
        if (typeof id !== "string" || !Object.entries(PLUGINS).some(([name, { market }]) => id === `${name}@${market}`)) continue;
        if (host === "claude" && row.scope !== "user") continue;
        const command = host === "claude" ? "uninstall" : "remove";
        lines.push(`optional ${host} plugin ${id} in ${profile}; run ${host} plugin ${command} ${JSON.stringify(id)}${host === "claude" ? " --scope user" : ""} in that profile`);
      }
    } catch (error) {
      lines.push(`Optional ${host} plugins in ${profile} could not be checked (${(error as Error).message}). To inspect them, run ${host} plugin list.`);
    }
  }
  return lines;
}

/** One tmux snapshot, regardless of project count. Older seats did not record
 * the install source, so a live registered seat also holds the clone. */
export function liveCloneUsers(repo: string, projects: EnrolledProject[]): string[] {
  const active = new Map<string, string[]>();
  const unresolved: string[] = [];
  const socket = physicalSocketPath();
  for (const { name, registry } of projects) {
    try {
      if (!lstatSync(registry, { throwIfNoEntry: false })?.isFile()) continue;
      const doc = readIndexJson(registry);
      for (const [handle, row] of Object.entries((doc.seats ?? {}) as Record<string, any>)) {
        if (typeof row?.session !== "string" || row.delivery === "poll") continue;
        const seat = `${name}/${handle}`;
        if (isAbsolute(row.server_socket ?? "") && row.server_socket !== socket) {
          if (lstatSync(row.server_socket, { throwIfNoEntry: false })?.isSocket()) unresolved.push(`check ${seat} on tmux socket ${row.server_socket}`);
        } else active.set(row.session, [...active.get(row.session) ?? [], seat]);
      }
    } catch { unresolved.push(`inspect the session registry ${registry}`); }
  }
  try {
    const result = tmuxReadOnly(["list-panes", "-a", "-F", "#{session_name}\t#{pane_dead}\t#{pane_current_path}\t#{pane_start_command}"], process.env, undefined, 2_000);
    if (result.code === 0) {
      for (const line of result.stdout.trimEnd().split("\n").filter(Boolean)) {
        const [name, dead, cwd, command] = line.split("\t", 4);
        if (dead !== "0" || !name) continue;
        for (const seat of active.get(name) ?? []) unresolved.push(`stop ${seat} with tap down ${JSON.stringify(seat)}`);
        if (cwd === repo || cwd?.startsWith(`${repo}/`) || command?.includes(`${repo}/`)) {
          unresolved.push(`close or move tmux session ${JSON.stringify(name)} away from ${repo}`);
        }
      }
    } else if (!NO_SERVER_ON.test(result.stderr.trim()) && active.size) unresolved.push("check whether the registered sessions are still running");
  } catch { if (active.size) unresolved.push("check whether the registered sessions are still running"); }
  return [...new Set(unresolved)];
}
