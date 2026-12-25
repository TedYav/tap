// The `tap nudge` ladder (tap-xe42x): one pass, top to bottom, at most one key
// action per rung. Rung 1 dismisses an allowlisted blocker and continues; rung 2
// submits a staged sentinel and ends the run; rung 3 interrupts and delivers the
// senderless nudge doorbell. Every key is a recorded recovery effect (LadderIO.effect),
// and no rung ever sends C-c: on an idle composer it can exit the harness.

import { TapError } from "../context";
import { approvalPrompt, codexHookTrust, CODEX_HOOK_TRUST_REASON, detectAgentState } from "../agent-state";
import { queuePrefix } from "../stuck-sentinel";
import { opencodeSearchPanel, opencodeShellMode } from "../opencode-composer";

const USAGE = "tap help nudge";
const ANSI_RE = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][\s\S]*?(?:\x07|\x1b\\)/g;
export const plain = (frame: string): string => frame.replace(ANSI_RE, "");

/**
 * A blocker rung 1 may dismiss: a fixture-backed recognizer plus its cancel key.
 * Non-confirming keys only (Escape or the dialog's cancel key): never Enter, a
 * digit or an option. Adding a blocker is a captured frame, a fixture test and a row.
 */
export interface KnownBlocker { id: string; harness: string; keys: readonly string[]; matches(frame: string): boolean }

const lastRows = (frame: string, count: number): string[] =>
  frame.split("\n").map(row => row.replace(/\s+$/, "")).filter(row => row.trim() !== "").slice(-count);

export const KNOWN_BLOCKERS: readonly KnownBlocker[] = [{
  // Claude Code's weekly usage-limit modal (2.1.282; the capture behind the recognizer is the fixture under
  // runtime/bun/test/fixtures/usage-limit-modal/). It replaces the composer; Esc cancels it (confirmed 2026-10-03: after a
  // usage limit Escape is safe).
  // Option 3 spends money and options 1-2 park the seat, so only Esc is ever sent.
  // Claude Code 2.1.358 writes the closing hint in lowercase, so its case is not part of the match.
  id: "claude-weekly-usage-limit",
  harness: "claude",
  keys: ["Escape"],
  matches(frame) {
    const rows = lastRows(plain(frame), 12);
    const at = (re: RegExp) => rows.findIndex(row => re.test(row));
    const header = at(/^\s*What do you want to do\?$/);
    // The complete captured option set, in order: a dialog with other choices is not this one.
    const first = at(/^\s*(?:❯\s*)?1\.\s+Stop and wait for limit to reset$/);
    const second = at(/^\s*(?:❯\s*)?2\.\s+Wait here, then continue automatically at .+$/);
    const third = at(/^\s*(?:❯\s*)?3\.\s+Switch to usage credits$/);
    const options = rows.filter(row => /^\s*(?:❯\s*)?\d+\.\s/.test(row)).length;
    return header >= 0 && first > header && second > first && third > second && options === 3
      && /^\s*Enter to confirm · Esc to cancel$/i.test(rows.at(-1) ?? "")
      && rows.slice(0, header).some(row => /You've hit your weekly limit/.test(row));
  },
}, {
  id: "opencode-commands",
  harness: "opencode",
  keys: ["Escape"],
  matches: frame => !opencodeShellMode(frame) && opencodeSearchPanel(frame)?.emptyCommands === true,
}];

export function matchBlocker(harness: string, frame: string, allowPalette = false): KnownBlocker | null {
  return KNOWN_BLOCKERS.find(row => row.harness === harness &&
    (row.id !== "opencode-commands" || allowPalette) && row.matches(frame)) ?? null;
}

function allowedBlocker(opts: LadderOptions, frame: string): KnownBlocker | null {
  return matchBlocker(opts.harness, frame, opts.allowPalette && opts.deliver && !opts.stagedOnly);
}

/** Recognized decisions and unknown modals: rung 1 presses nothing for these. */
export function heldBlocker(harness: string, frame: string): string | null {
  if (harness === "opencode" && opencodeSearchPanel(frame)) return "close the OpenCode search menu with Escape";
  if (codexHookTrust(harness, frame)) return CODEX_HOOK_TRUST_REASON;
  if (approvalPrompt(harness, frame)) return "an approval prompt is waiting for a decision";
  const state = detectAgentState(harness, frame);
  if (state.reason === "context_limit") return "Claude context is full; run tap compact <seat> from the seat's team";
  if (state.agentState === "blocked") return "a dialog TAP does not dismiss is open";
  return null;
}

/**
 * Rung 3's interrupt key per harness. No C-c anywhere. Cursor has no
 * non-exiting interrupt key: its interrupt is message-based, two Enters after
 * the submitted nudge (as of 2026-10-05), a no-op when nothing is queued.
 * Hermes has no interrupt key: its bare submission interrupts, and
 * --no-interrupt types the nudge behind its safe `/queue ` prefix instead.
 */
export const NUDGE_INTERRUPT: Readonly<Record<string, { keys: readonly string[]; messageInterrupt?: { settleMs: number; gapMs: number } }>> = {
  claude: { keys: ["Escape"] },
  codex: { keys: ["Escape"] },
  agy: { keys: ["Escape"] },
  opencode: { keys: ["Escape", "Escape"] },
  cursor: { keys: [], messageInterrupt: { settleMs: 5000, gapMs: 200 } },
  hermes: { keys: [] },
};
export const CURSOR_INTERRUPT_SETTLE_MS = NUDGE_INTERRUPT.cursor!.messageInterrupt!.settleMs;
export const CURSOR_INTERRUPT_GAP_MS = NUDGE_INTERRUPT.cursor!.messageInterrupt!.gapMs;
const familyKey = (harness: string): string => harness.replace(/-.*$/, "");
export const interruptRow = (harness: string) => NUDGE_INTERRUPT[familyKey(harness)] ?? { keys: [] };

/** What rung 3 reads before every key: only `ready` (a readable, empty composer) admits one. */
export type ComposerKind = "ready" | "draft" | "queued" | "sentinel" | "unreadable";
export interface ComposerRead { kind: ComposerKind; detail?: string }

export interface EffectResult {
  /** Keys may have reached the pane (a possible effect); false is a recorded pre-key refusal. */
  sent: boolean;
  /** tmux accepted the keys and the target was re-proved afterwards. */
  ok: boolean;
  /** The effect's own verify read passed. */
  verified: boolean;
  summary: string;
}

/** A refusal an effect raises before it can reach any key (e.g. the run cannot be opened). */
export class PreKeyRefusal extends Error {
  constructor(readonly refusal: unknown) { super(String(refusal)); }
}

export interface LadderIO {
  frame(): string;
  composer(): ComposerRead;
  /** One recorded recovery effect; `gate` is re-read at the key boundary ("" admits). */
  effect(action: string, keys: string[], gate?: () => string, verify?: () => boolean): EffectResult;
  /** Bind the expected staged wire into the run before its Enter. */
  expect(wire: string): void;
  /** Rung 2: a staged sentinel's single Enter (or copy-mode park recovery); null when nothing is staged.
   * `reobserve` asks for a fresh composer read because rung 1 pressed a key. */
  submitStaged(reobserve: boolean): number | null;
  sleep(ms: number): void;
  out(line: string): void;
}

/** Fan-out selection can shrink only before the first possible key. It grants no recovery authority. */
export class FirstKeySelection {
  keyed = false;
  skipped = "";
  constructor(private readonly check: () => string) {}
  gate = (): string => this.keyed ? "" : (this.skipped = this.check());
  record = (sent: boolean): void => { if (sent) this.keyed = true; };
}

export interface LadderOptions {
  harness: string; interrupt: boolean; wire: string; label: string; deliver: boolean;
  /** Only when the operator explicitly picked aggressive recovery in config. */
  allowPalette?: boolean;
  /** Additional readonly admission, repeated inside every recorded key boundary. */
  guard?(keyed: boolean): string;
  selection?: FirstKeySelection;
  /** Complete the selected staged input only; never fall through to a new nudge. */
  stagedOnly?: boolean;
}

export const DISMISS_SETTLE_MS = 400;
export const INTERRUPT_SETTLE_MS = 400;
export const TYPE_SETTLE_MS = 150;

const POSSIBLE = "possible effect; do not re-nudge";

function composerRefusal(read: ComposerRead): string {
  switch (read.kind) {
    case "draft": return "the composer holds a draft; nudge never types over one (tap send preserves drafts)";
    case "queued": return "the seat has queued follow-ups an interrupt key would flush into the composer";
    case "sentinel": return "the composer holds TAP text that is not one complete sentinel";
    default: return `the composer is unreadable${read.detail ? ` (${read.detail})` : ""}`;
  }
}

export function runLadder(opts: LadderOptions, io: LadderIO): number {
  // Once any key may have landed, every later failure, thrown or returned, is a possible effect.
  let keyed = false;
  const tracked: LadderIO = { ...io, effect(action, keys, gate, verify) {
    let result: EffectResult;
    // An effect that throws (e.g. its receipt write failed) cannot prove its keys did not land.
    try { result = io.effect(action, keys, () => opts.selection?.gate() || opts.guard?.(keyed) || gate?.() || "", verify); } catch (error) {
      if (error instanceof PreKeyRefusal) throw error.refusal;
      keyed = true;
      throw error;
    }
    opts.selection?.record(result.sent);
    if (result.sent) keyed = true;
    return result;
  } };
  try {
    const code = ladder(opts, tracked, () => keyed);
    if (opts.selection?.skipped && !opts.selection.keyed) { io.out(`tap nudge: ${opts.label}: skipped: ${opts.selection.skipped}`); return 0; }
    if (!keyed || code === 0 || code === 5) return code;
    io.out(`tap nudge: ${opts.label}: stopped after a key had been sent (exit ${code}) (${POSSIBLE})`);
    return 5;
  } catch (error) {
    if (opts.selection?.skipped && !opts.selection.keyed) { io.out(`tap nudge: ${opts.label}: skipped: ${opts.selection.skipped}`); return 0; }
    // Before any key a refusal is an ordinary refusal; after one, nothing can prove what the pane did.
    if (!keyed) throw error;
    const detail = error instanceof TapError ? error.detail : error instanceof Error ? error.message : String(error);
    io.out(`tap nudge: ${opts.label}: stopped after a key had been sent: ${detail} (${POSSIBLE})`);
    return 5;
  }
}

function ladder(opts: LadderOptions, io: LadderIO, keyed: () => boolean): number {
  const say = (text: string) => io.out(`tap nudge: ${opts.label}: ${text}`);
  const ready = () => io.composer().kind === "ready" ? "" : "the composer changed before the key; no keys sent";
  let dismissed = "";
  const held = (detail: string, errorClass = "nudge_held"): never => {
    throw new TapError(1, errorClass, `tap peek ${opts.label}`, `${dismissed}${detail}; ${keyed() ? "nothing more sent" : "nothing sent"}`);
  };

  // Rung 1: dismiss one allowlisted blocker, then re-observe and continue.
  let frame = io.frame();
  const blocker = allowedBlocker(opts, frame);
  if (blocker) {
    // The license is the match itself, re-proved at the key boundary on two fresh, identical samples.
    const stable = () => {
      const first = io.frame(); const second = io.frame();
      return first === second && blocker.matches(second) ? "" : `${blocker.id} was not stable on two samples; no keys sent`;
    };
    const result = io.effect(`nudge dismiss ${blocker.id}`, [...blocker.keys], stable);
    if (!result.sent) held(`dismissing ${blocker.id} was refused (${result.summary})`, "blocker_held");
    if (!result.ok) { say(`dismissal of ${blocker.id} UNVERIFIED (${result.summary}; ${POSSIBLE})`); return 5; }
    say(`dismissed ${blocker.id} (${blocker.keys.join(" ")})`);
    dismissed = `dismissed ${blocker.id}, then `;
    io.sleep(DISMISS_SETTLE_MS);
    // Only a positively observed dismissal continues; an unreadable post-key frame is not one.
    try { frame = io.frame(); } catch (error) {
      say(`the pane is unreadable after the dismissal (${error instanceof Error ? error.message : String(error)}; ${POSSIBLE})`);
      return 5;
    }
    if (matchBlocker(opts.harness, frame) || heldBlocker(opts.harness, frame)) {
      say(`a blocker is still showing after the dismissal (${POSSIBLE})`);
      return 5;
    }
  } else {
    const hold = heldBlocker(opts.harness, frame);
    if (hold) held(hold, "blocker_held");
  }

  // Rung 2: a staged sentinel gets its one Enter and ends the run.
  const staged = io.submitStaged(dismissed !== "");
  if (staged !== null) return staged;
  if (opts.stagedOnly) held("the selected staged sentinel is no longer present");
  if (!opts.deliver) {
    say(`${dismissed}no staged sentinel; delivery skipped because --pane overrides the registered seat`);
    return 0;
  }

  // Rung 3: interrupt, then type and submit the doorbell once.
  const before = io.composer();
  if (before.kind !== "ready") held(composerRefusal(before));
  const row = interruptRow(opts.harness);
  let keysFell = dismissed !== "";
  const stop = (text: string): number => { say(`${text} (${POSSIBLE})`); return 5; };
  if (opts.interrupt && row.keys.length > 0) {
    const result = io.effect("nudge interrupt", [...row.keys], ready);
    if (!result.sent) held(`the interrupt was refused (${result.summary})`);
    if (!result.ok) return stop(`interrupt UNVERIFIED: ${result.summary}`);
    keysFell = true;
    io.sleep(INTERRUPT_SETTLE_MS);
    const after = io.composer();
    if (after.kind !== "ready") return stop(`interrupted (${row.keys.join(" ")}), but then ${composerRefusal(after)}; nothing typed`);
  }
  // Hermes: the bare submission is its interrupt; --no-interrupt queues it behind `/queue ` (as of 2026-10-05).
  const text = (opts.interrupt ? "" : queuePrefix(opts.harness)) + opts.wire;
  io.expect(text);
  const typed = io.effect("nudge type", ["-l", text], ready);
  if (!typed.sent) {
    if (keysFell) return stop(`typing the nudge was refused after earlier keys (${typed.summary})`);
    held(`typing the nudge was refused (${typed.summary})`);
  }
  if (!typed.ok) return stop(`typing the nudge UNVERIFIED: ${typed.summary}`);
  io.sleep(TYPE_SETTLE_MS);
  const enter = io.effect("nudge Enter", ["Enter"], undefined, () => io.composer().kind === "ready");
  if (!enter.sent) return stop(`the nudge is typed but its Enter was refused (${enter.summary}); inspect the pane before any later nudge submits it`);
  if (!enter.ok || !enter.verified) return stop(`nudge submission UNVERIFIED: ${enter.summary}`);
  const keys = opts.interrupt && row.keys.length > 0 ? `interrupted (${row.keys.join(" ")}) and ` : "";
  const recipe = row.messageInterrupt;
  if (opts.interrupt && recipe) {
    // Cursor's message interrupt: one effect with the submission for the no-retry ceiling.
    io.sleep(recipe.settleMs);
    for (const wait of [0, recipe.gapMs]) {
      if (wait) io.sleep(wait);
      const result = io.effect("cursor message-interrupt Enter", ["Enter"], ready);
      if (!result.sent) return stop(`delivered the nudge; Cursor's message interrupt stopped before its Enter (${result.summary})`);
      if (!result.ok) return stop(`delivered the nudge; Cursor's message interrupt UNVERIFIED: ${result.summary}`);
    }
    say(`delivered the nudge, then Cursor's message interrupt (Enter, Enter)`);
    return 0;
  }
  say(`${keys}delivered the nudge`);
  return 0;
}

/** Why rung 2 keeps Enter back when a staged sentinel is visible but not provably alone. */
export const STAGED_NOT_ALONE = "the composer holds more than the staged message, or TAP does not recognize its footer";

/** The dry run's preview: the same reads, no effects. */
export function previewLadder(opts: LadderOptions, frame: string, composer: ComposerRead, stagedSentinel: boolean, withheld = false): string[] {
  const lines: string[] = [];
  const blocker = allowedBlocker(opts, frame);
  const hold = blocker ? null : heldBlocker(opts.harness, frame);
  if (blocker) lines.push(`rung 1: would dismiss ${blocker.id} (${blocker.keys.join(" ")}), then re-read the pane`);
  else if (hold) return [`rung 1: would hold: ${hold}; nothing would be sent`];
  else lines.push("rung 1: no blocker");
  // The dismissal changes the screen, so this frame cannot say what rung 2 will find.
  if (stagedSentinel && blocker) return [...lines, "rung 2: a staged sentinel is visible; its Enter depends on that re-read"];
  if (stagedSentinel && withheld) return [...lines, `rung 2: would withhold Enter: ${STAGED_NOT_ALONE}`];
  if (stagedSentinel) return [...lines, "rung 2: would press Enter once on the staged sentinel"];
  lines.push("rung 2: no staged sentinel");
  if (!opts.deliver) return [...lines, "rung 3: skipped (--pane overrides the registered seat)"];
  if (!blocker && composer.kind !== "ready") return [...lines, `rung 3: would hold: ${composerRefusal(composer)}`];
  const row = interruptRow(opts.harness);
  const interrupt = !opts.interrupt ? "no interrupt (--no-interrupt)"
    : row.keys.length > 0 ? `interrupt with ${row.keys.join(" ")}`
    : row.messageInterrupt ? `no interrupt key; after the submit, Enter at +${row.messageInterrupt.settleMs} ms and +${row.messageInterrupt.gapMs} ms`
    : "no interrupt key (the submission interrupts)";
  return [...lines, `rung 3: would ${interrupt}, then type and submit ${opts.wire}`];
}

export function refuseUsage(detail: string): never {
  throw new TapError(1, "usage_error", USAGE, detail);
}
