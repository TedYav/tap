// Onboarding checks roster syntax before dispatch on a fresh repository. Keep this
// grammar independent of roster observation and the team verb's command handlers.
import { TapError } from "../context";
import { DEFAULT_STALE_AFTER } from "../roster-stalled";
import { emptySeatFilters, takeSeatFilters, type SeatFilters } from "../seat-filter";

export const TEAM_SUBCOMMANDS = ["doctor", "list", "roster", "calibration", "attach", "detach", "refresh", "shutdown", "down", "out", "up", "reset", "purge", "restore", "history"];

export interface TeamOptions {
  json: boolean;
  all: boolean;
  names: boolean;
  online: boolean;
  /** Spelled `--active`: the migration alias of `--online`. */
  activeAlias?: boolean;
  offline: boolean;
  /** `--harness`, `--model` and `--state`: the shared seat filters. */
  filters: SeatFilters;
  includeCrews: boolean;
  team?: string;
  wide: boolean;
  stalled: boolean;
  noState: boolean;
  noCache: boolean;
  /** Retired refresh spelling: prints an advisory and the ordinary read-only roster. */
  refreshModels?: boolean;
  /** Seconds a seat must have been idle (from its dated turn end); set only with --stalled. */
  staleAfter?: number;
  /** `--recent`: order seats by last activity, most recent first. */
  recent: boolean;
  /** `-n <n>` with --recent: keep the first n seats after the sort. */
  count?: number;
}

const usage = (action: string, detail: string): never => { throw new TapError(1, "usage_error", action, detail); };

/**
 * Lift `-n <n>` out of argv, refusing a glued spelling (-n5, -n=5), a missing value and anything but a
 * positive integer; the last -n wins. -n takes the word typed after it, and an option word there is a
 * missing value. Run it on takeSeatFilters' rest with `-n` among its pass-through flags, so -n keeps its
 * typed neighbour; `passValues` are the verb's own value flags, kept here with their words. Stops at `--`.
 */
export function takeCount(argv: readonly string[], action: string, passValues: readonly string[] = []): { count: number | undefined; rest: string[] } {
  let count: number | undefined;
  const rest: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--") { rest.push(...argv.slice(i)); break; }
    if (arg === "-n") {
      const value = argv[++i];
      // A negative number is a bad value rather than an option.
      if (value === undefined || (value.startsWith("-") && !/^-[0-9]/.test(value))) usage(action, "-n needs a positive integer: the number of rows to keep, e.g. -n 15");
      const n = /^[0-9]+$/.test(value!) ? Number(value) : NaN;
      if (!Number.isSafeInteger(n) || n < 1) usage(action, `-n must be a positive integer, got '${value}'`);
      count = n;
    } else if (/^-n./.test(arg)) usage(action, "-n takes its value as a separate word: -n <n>");
    else {
      rest.push(arg);
      if (passValues.includes(arg) && i + 1 < argv.length && argv[i + 1] !== "--") rest.push(argv[++i]!);
    }
  }
  return { count, rest };
}

/** The -n count once the verb's own options are parsed: it limits a --recent listing only. */
export function recentCount(count: number | undefined, recent: boolean, action: string): number | undefined {
  if (count !== undefined && !recent) usage(action, "-n limits a --recent listing; add --recent");
  return count;
}

function initialArgs(argv: string[]): string[] {
  const first = argv[0] ?? "";
  if (!first) return argv.length > 0 ? argv.slice(1) : argv;
  if (first.startsWith("--")) {
    if (first && !["--json", "--all", "--names", "--online", "--active", "--offline", "--wide", "--stalled", "--stale-after", "--refresh-models", "--no-state", "--no-cache", "--recent", "--context", "--include-crews"].includes(first)) {
      throw new TapError(1, "unknown_option", "tap help team", `unknown option '${first}'`);
    }
    return argv;
  }
  if (!TEAM_SUBCOMMANDS.includes(first)) {
    throw new TapError(
      1,
      "unknown_subcommand",
      "tap help team",
      `unknown subcommand '${first}' (usage: tap team [list|roster|calibration|attach|detach|down|out|up|refresh|history|shutdown|reset|restore|purge] [--json|--all|--wide])`,
    );
  }
  return first === "roster" ? argv.slice(1) : argv;
}

/** One --stale-after value in seconds, refusing anything but a positive safe integer. */
function staleSeconds(value: string): number {
  if (!/^\d+$/.test(value)) throw new TapError(1, "usage_error", "tap help team", `--stale-after must be a positive integer (seconds), got '${value}'`);
  const seconds = Number(value);
  if (seconds <= 0) throw new TapError(1, "usage_error", "tap help team", "--stale-after must be > 0");
  if (!Number.isSafeInteger(seconds)) throw new TapError(1, "usage_error", "tap help team", `--stale-after must not exceed ${Number.MAX_SAFE_INTEGER}, got '${value}'`);
  return seconds;
}

function parseOptions(argv: string[], allowTeamPositional: boolean = false): TeamOptions {
  const out: TeamOptions = { json: false, all: false, names: false, online: false, offline: false, filters: emptySeatFilters(), includeCrews: false, wide: false, stalled: false, noState: false, noCache: false, recent: false };
  let staleAfter: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--json") out.json = true;
    else if (arg === "--recent") out.recent = true;
    else if (arg === "--include-crews") out.includeCrews = true;
    else if (arg === "--no-state") out.noState = true;
    else if (arg === "--no-cache") out.noCache = true;
    else if (arg === "--stalled") out.stalled = true;
    else if (arg === "--stale-after") {
      staleAfter = argv[++i];
      if (!staleAfter) throw new TapError(1, "usage_error", "tap help team", "--stale-after needs a value (seconds)");
      // Checked as read, so a later --stale-after cannot replace a bad value (such as a flag) unseen.
      staleSeconds(staleAfter);
    }
    else if (arg === "--all") out.all = true;
    else if (arg === "--names") out.names = true;
    else if (arg === "--online") out.online = true;
    else if (arg === "--active") { out.online = true; out.activeAlias = true; }
    else if (arg === "--offline") out.offline = true;
    else if (arg === "--wide") out.wide = true;
    else if (arg === "--refresh-models") out.refreshModels = true;
    // cmdTeam reads --context from argv; accepting it here keeps it in place, so it is never lifted from under a value flag.
    else if (arg === "--context") continue;
    else if (arg.startsWith("--")) {
      throw new TapError(1, "unknown_option", "tap help team", `unknown option '${arg}'`);
    } else if (allowTeamPositional && !out.team) {
      if (!arg) throw new TapError(1, "usage_error", "tap help team", "team name cannot be empty");
      out.team = arg;
    } else {
      throw new TapError(1, "usage_error", "tap help team", `unexpected arg '${arg}'`);
    }
  }
  if (out.names && out.json) {
    throw new TapError(
      1,
      "usage_error",
      "tap team --names   (or: tap team --json)",
      "--names and --json are alternative output shapes — pick one",
    );
  }
  if (out.names && out.refreshModels) {
    throw new TapError(
      1,
      "usage_error",
      "tap team --refresh-models   (or: tap team --names)",
      "--refresh-models prints the roster; --names prints handles only — pick one",
    );
  }
  if (staleAfter !== undefined && !out.stalled) {
    throw new TapError(1, "usage_error", "tap help team", "--stale-after needs --stalled");
  }
  if (out.stalled && out.all) {
    throw new TapError(1, "usage_error", "tap help team", "--stalled and --all are alternative views — pick one (--all skips the state pass --stalled reads)");
  }
  if (out.stalled) out.staleAfter = staleAfter === undefined ? DEFAULT_STALE_AFTER : staleSeconds(staleAfter);
  if (out.online && out.offline) {
    throw new TapError(
      1,
      "usage_error",
      "tap help team",
      "--online and --offline are mutually exclusive",
    );
  }
  return out;
}

/**
 * Roster flags besides the seat filters that take the word typed after them, whatever it is. Each
 * extractor keeps them with that word, so lifting one flag never joins an unrelated word to another.
 */
export const ROSTER_VALUE_FLAGS = ["-n", "--stale-after"];

/** Shared with onboarding so invalid roster forms cannot initialize a repository. */
export function parseRosterOptions(argv: string[]): TeamOptions {
  const { filters, rest } = takeSeatFilters(argv, "tap help team", ROSTER_VALUE_FLAGS);
  const { count, rest: args } = takeCount(rest, "tap help team", ROSTER_VALUE_FLAGS);
  if (args.includes("--no-state") && (filters.state.length || filters.model.length || args.includes("--stalled") || args.includes("--context"))) {
    throw new TapError(1, "usage_error", "tap help team", "--no-state cannot combine with --state, --model, --stalled or --context (they require enrichment)");
  }
  const options: TeamOptions = { ...parseOptions(initialArgs(args), args[0] === "roster"), filters };
  options.count = recentCount(count, options.recent, "tap help team");
  return options;
}
