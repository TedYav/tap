// Claude's `--autocompact` grammar, pure: no process reads, so it can be shared without the reader's ps and FFI.

/** A Claude seat's auto-compact window: its CLAUDE_CODE_AUTO_COMPACT_WINDOW, else its `--autocompact` argument. */
export type ClaudeWindow = { state: "set"; value: string; source: "env" | "arg" } | { state: "unset" | "unknown" };
export const UNKNOWN: ClaudeWindow = {state:"unknown"}, UNSET: ClaudeWindow = {state:"unset"};

const SUFFIX_DIGITS: Record<string, number> = { k: 3, m: 6 };
/** Claude's `--autocompact` grammar as tokens: a token count, a k or M suffix, or a bare 100 to 1000 meaning
 * thousands. `auto` is the model's tuned default (null). Anything else is undefined: unreadable, never guessed. */
export function autocompactTokens(value: string): string | null | undefined {
  if (value === "auto") return null;
  const match = /^(\d+)(?:\.(\d+))?([km]?)$/i.exec(value);
  if (!match || (match[2] !== undefined && !match[3])) return undefined;
  const digits = match[3] ? SUFFIX_DIGITS[match[3].toLowerCase()]! : 0, fraction = (match[2] ?? "").replace(/0+$/, "");
  if (fraction.length > digits) return undefined;
  let tokens = BigInt(match[1]! + fraction.padEnd(digits, "0"));
  if (!match[3] && tokens >= 100n && tokens <= 1000n) tokens *= 1000n;
  return tokens > BigInt(Number.MAX_SAFE_INTEGER) ? undefined : String(tokens);
}

const FREE_TEXT = new Set(["--system-prompt", "--append-system-prompt", "--name", "-n"]);
const WINDOW_OPTION = "--autocompact";
const isWindowOption = (token: string | undefined) => token === WINDOW_OPTION || !!token?.startsWith(`${WINDOW_OPTION}=`);

/** The index of each `--autocompact` token before a native `--`, except one that is a free-text option's value. */
function* windowOptions(argv: readonly string[]): Generator<number> {
  for (let i = 0; i < argv.length && argv[i] !== "--"; i++) {
    if (FREE_TEXT.has(argv[i]!) && isWindowOption(argv[i + 1])) i++;
    else if (isWindowOption(argv[i])) yield i;
  }
}

/** Whether a tail names the option at all, with or without a value. */
export const namesWindow = (tail: readonly string[]): boolean => !windowOptions(tail).next().done;

/** The tail with every `--autocompact` value set to `size` in place, or null when no copy has a value to set.
 * No token is added, removed or moved, so a list option before the flag still ends there. */
export function withWindow(tail: readonly string[], size: string): string[] | null {
  const out = [...tail];
  let copies = 0;
  for (const i of windowOptions(tail)) {
    if (tail[i] !== WINDOW_OPTION) out[i] = `${WINDOW_OPTION}=${size}`;
    else if (tail[i + 1] !== undefined && !tail[i + 1]!.startsWith("-")) out[i + 1] = size;
    else continue;
    copies++;
  }
  return copies ? out : null;
}

/** Whether the vector passes `--settings` before `--`. A settings `env` block can set the window variable inside
 * Claude, over the flag, where the launch environment does not show it; the value is never parsed here. */
export function hasSettingsOverride(argv: readonly string[]): boolean {
  for (let i = 1; i < argv.length; i++) {
    const token = argv[i]!;
    if (token === "--") return false;
    if (token === "--settings" || token.startsWith("--settings=")) return true;
  }
  return false;
}

/** The window an exact argument vector selects. Only whole tokens count, so a prompt argument that merely
 * contains "--autocompact 900k" is not the option; nothing after `--` is an option. Claude uses the last of repeated
 * flags (measured on 2.1.346 and 2.1.356). It exits on a value it cannot read, so any unreadable copy is unknown.
 * Right after a free-text option the token may be that option's value, so an `--autocompact` there is unknown. */
export function parseWindowArgs(argv: readonly string[] | null): ClaudeWindow {
  if (!argv?.length) return UNKNOWN;
  const values: string[] = [];
  for (let i = 1; i < argv.length; i++) {
    const token = argv[i]!;
    if (token === "--") break;
    if (FREE_TEXT.has(token) && isWindowOption(argv[i + 1])) return UNKNOWN;
    if (token === "--autocompact") {
      if (i + 1 >= argv.length) return UNKNOWN;
      values.push(argv[++i]!);
    } else if (token.startsWith("--autocompact=")) values.push(token.slice("--autocompact=".length));
  }
  if (!values.length) return UNSET;
  const tokens = values.map(autocompactTokens);
  if (tokens.includes(undefined)) return UNKNOWN;
  const value = tokens.at(-1);
  return value == null ? UNSET : {state:"set", value, source:"arg"};
}
