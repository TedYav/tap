// Every start of TAP's own code under Bun goes through here.
//
// Bun's default configuration path is "$PWD/bunfig.toml", whose `preload`
// scripts run before the entry file, and it loads "$PWD/.env". TAP's children
// inherit the directory the user or an agent is working in, so a child started
// as a bare `bun <entry>` would run a project's preload and take its variables.
// The flags are not inherited from the parent process: each start names TAP's
// own configuration (runtime/bun/tap-bunfig.toml) and turns the env file off.
import { accessSync, constants, existsSync, statSync } from "node:fs";
import { isAbsolute } from "node:path";
import { artifactBun, runtimeModule } from "./scripts-dir";

// Match bin/tap's installer locations without adding other executables to
// PATH. A relative install root would let the caller's project supply Bun.
function installerBun({ BUN_INSTALL, HOME }: NodeJS.ProcessEnv): string | null {
  for (const candidate of [BUN_INSTALL && `${BUN_INSTALL}/bin/bun`, HOME && `${HOME}/.bun/bin/bun`]) {
    if (!candidate || !isAbsolute(candidate)) continue;
    try {
      if (!statSync(candidate).isFile()) continue;
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch { /* Try the next install location. */ }
  }
  return null;
}

/** Keep PATH lookup at spawn time when possible, even for a broken executable. */
export function ownBun(root?: string, env: NodeJS.ProcessEnv = process.env): string {
  return artifactBun(root) ?? (env.PATH && Bun.which("bun", { PATH: env.PATH }) ? "bun" : installerBun(env) ?? "bun");
}

/** Workers need an executable path before they arm or hand off. Only the
 * launcher and trace writer already accept a test runner override. */
export function ownBunPath(env: NodeJS.ProcessEnv = process.env, override?: string): string | null {
  return artifactBun() ?? (override || (env.PATH && Bun.which("bun", { PATH: env.PATH })) || installerBun(env));
}

/**
 * The flags a start of `bun` needs so the working directory is not its project.
 * Empty for a release artifact's shim, which passes them itself. They do apply
 * to the compiled router's own path: a caller that hands it a module runs it
 * as the Bun command line (BUN_BE_BUN=1), which autoloads whatever it was
 * compiled with.
 */
export function ownBunFlags(bun: string = artifactBun() ?? "bun"): string[] {
  if (bun.endsWith("/libexec/tap/bun")) return [];
  const config = runtimeModule("tap-bunfig.toml");
  // Bun exits on a configuration path it cannot read; the empty device stands in for a missing file.
  return [`--config=${existsSync(config) ? config : "/dev/null"}`, "--no-env-file"];
}

/** `[bun, ...flags]`: the head of every argv that runs TAP's own code under Bun. */
export function ownBunArgv(bun: string = ownBun()): string[] {
  return [bun, ...ownBunFlags(bun)];
}
