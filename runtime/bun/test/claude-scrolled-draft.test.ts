import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { completionEnter, submitVerifyLocked } from "../src/courier";
import { clearOwnInjection, clobberBand, type PaneEffects } from "../src/deliver";
import { inputBackupIncomplete, restorePlainDraft } from "../src/input-backup";
import { composerControlWord } from "../src/input-protection";
import { claudeFeedbackCard, classifyPane, toPaneBand } from "../src/pane-state";
import { frameIo, framePairIo, paneRead, pendingInputProbe } from "../src/pane/reader";
import { observedBand } from "../src/spool-readiness";
import { classifySubmitFrame, composerInput, sentinelInputTail } from "../src/submit-frame";
import { idleFrame, nativeApproval } from "./helpers/approval-native";

// Synthetic Claude 2.1.347 geometry. Three rows fit at 44x17. tmux may
// trim an empty continuation to zero cells, even between two typed rows.
const rule = "─".repeat(44);
const title = " fixture ─";
const top = rule.slice(title.length) + title;
const up = (n: number) => `─── ↑ ${n} more `.padEnd(44 - title.length, "─") + title;
const down = (n: number) => `─── ↓ ${n} more `.padEnd(44, "─");
const wire = "[[TAP v0.23 note example]]";
function viewport(above: number, below: number, body = ["private one", "private two", "private three"]) {
  return [above ? up(above) : top,
    ...body.map((row, i) => !above && i === 0 ? "❯ " + row : row ? "  " + row : ""),
    below ? down(below) : rule, "  status"].join("\n");
}

for (const [above, below] of [[1, 0], [12, 0], [5, 4], [0, 9]] as const) {
  test(`peek omits visible input with ${above} above and ${below} below`, () => {
    const frame = "public\n" + viewport(above, below);
    const painted = frame.replace(/([↑↓] \d+ more)/g, "\x1b[38;2;123;123;123m$1\x1b[39m");
    const io = framePairIo(painted, frame, "44");
    const json = JSON.parse(paneRead(io, "%1", "claude", "peer", true));
    expect(json.transcript).toContain("public");
    expect(json.transcript).not.toContain("private");
    expect(json.input_state).toBe("other-text");
    const human = paneRead(io, "%1", "claude", "peer", false);
    expect(human).toStartWith("input_state: other-text\n---\npublic\n");
    expect(human).not.toContain("private");
    expect(classifyPane(painted, "claude", false)).toMatchObject({
      kind: "draft", scrolled: true, columns: 44, rows: ["private one", "private two", "private three"],
    });
  });

  test(`partial input (${above}/${below}) cannot prove a backup, control or staged wire`, () => {
    for (const body of [["", "", ""], ["", "STOP", ""], ["", "START", ""], [wire, "", ""], ["─".repeat(15), "❯ " + wire, ""]]) {
      const frame = `❯ earlier\npublic\n${viewport(above, below, body)}`;
      const band = toPaneBand(classifyPane(frame, "claude", false, 17));
      expect(band).toMatchObject({ state: "busy", scrolled: true, rows: body });
      expect(composerControlWord(band)).toBeNull();
      expect(observedBand({ frame, harness: "claude", paneWidth: "44" })).toBe("unobservable");
      expect(pendingInputProbe(frameIo(frame, "44"), "%1", "claude", 1000))
        .toMatchObject({ state: "blocked", recoverable: false, text: "" });
      expect(sentinelInputTail(frame, "claude")).toBeNull();
      expect(classifySubmitFrame(frame, "claude", wire, "44", true).state).toBe("unobservable");
      expect(composerInput(frame, "claude")).toEqual({ state: "unknown" });
      if (below) expect(composerInput(frame, "claude", true)).toEqual({ state: "unknown" });
      const peek = JSON.parse(paneRead(frameIo(frame, "44"), "%1", "claude", "peer", true));
      expect(peek.input_state).toBe("other-text");
      expect(peek.transcript).toContain("public");
      expect(peek.transcript).not.toContain(wire);
    }
  });
}

test("a tray selection below a scrolled composer does not expose the draft", () => {
  const frame = viewport(4, 0) + "\n  ⏺ group\n❯ ◯ worker  indexing  2m · ↓ 20 tokens";
  expect(paneRead(frameIo(frame, "44"), "%1", "claude", "peer", false)).not.toContain("private");
  expect(classifyPane(frame, "claude", false)).toMatchObject({ kind: "draft", scrolled: true });
  expect(classifyPane(frame + "\n❯ newer", "claude", false).kind).toBe("no-band");
});

test("a newer composer wins over transcript examples and quoted markers", () => {
  for (const quote of [viewport(1, 0), viewport(5, 4), viewport(0, 9), "quoted " + up(3), "  " + up(2)]) {
    const frame = `${quote}\npublic\n${top}\n❯ \n${rule}`;
    expect(classifyPane(frame, "claude", false)).toEqual({ kind: "ready" });
    expect(JSON.parse(paneRead(frameIo(frame, "44"), "%1", "claude", "peer", true)))
      .toMatchObject({ input_state: "empty", transcript: `${quote}\npublic\n${top}` });
  }
});

test("mismatched rules, zero counts and unindented prose cannot establish a scrolled draft", () => {
  const frame = viewport(1, 0);
  for (const unrelated of [frame.replace(rule, rule + "─"), frame.replace("1 more", "0 more"),
    frame.replace("  private two", "private two"), frame + "\n❯ new prompt"]) {
    expect(classifyPane(unrelated, "claude", false).kind).toBe("no-band");
    expect(composerInput(unrelated, "claude", true)).toEqual({ state: "unknown" });
  }
});

const bound = { paneId: "%1", serverEpoch: "srv:1:1", harness: "claude" };
const partialBand = (body: string[]) => toPaneBand(classifyPane(viewport(0, 2, body), "claude", false));

function effects(paneState: PaneEffects["paneState"]) {
  const keys: string[] = [];
  const key = (name: string) => () => { keys.push(name); return true as const; };
  const fx: PaneEffects = {
    observePane: () => ({ ...bound, session: "fixture", panePid: "42", currentCommand: "claude" }),
    harnessEvidence: () => "alive", paneState,
    pressKeys: key("interrupt"), clearInput: key("C-u"), backspace: key("BSpace"),
    injectText: key("inject"), pressEnter: key("Enter"),
    clobber: () => { throw new Error("partial draft reached clobber"); },
    inputHasId: () => false, settle: () => {},
  };
  return { keys, fx };
}

for (const urgent of [false, true]) test(`partial draft holds even under forced delivery (urgent=${urgent})`, () => {
  const frame = viewport(2, 0, ["─".repeat(15), "❯ [[TAP v0.23 nudge]]", ""]);
  const { keys, fx } = effects(() => toPaneBand(classifyPane(frame, "claude", false, 17)));
  fx.captureEscaped = () => ({ ok: true, frame });
  let attempts = 0;
  const result = submitVerifyLocked("%1", "example", wire, bound, fx,
    { registryPath: "", scriptsDir: "", agentFamilies: new Set(["claude"]), busHome: process.env.TAP_HOME, recipient: "peer",
      attemptLicense: () => { attempts++; return "created"; },
      preserveDraft: false, forceNoPrompt: true, deliveryFacts: { harness: "claude", urgent, noSpool: true, recipientBound: true } });
  expect(keys).toEqual([]);
  expect(attempts).toBe(0);
  expect(result).toMatchObject({ status: "band_busy", bandState: "busy" });
});

test("an urgent interrupt or forced paste rechecks a newly scrolled composer", () => {
  for (const urgent of [0, 1]) {
    const result = nativeApproval("claude", idleFrame("claude", ""), urgent, "TAP_SUBMIT_NO_SPOOL", false, viewport(3, 1));
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("status=band_busy\n");
  }
});

const feedback = (hint: string) => [
  "╭" + "─".repeat(42) + "╮", "│ ✻ Feedback drafted: example".padEnd(43) + "│",
  "│ " + hint.padEnd(40) + " │", "╰" + "─".repeat(42) + "╯", "",
].join("\n");

for (const hint of ["", "clear text to review, send, or dismiss", "2 to send · 0 to dismiss"]) {
  test(`clipped scroll marker protects input with ${hint || "no card"}`, () => {
    const prefix = hint ? feedback(hint) : "";
    for (const tail of ["", "\n  private", "\n  private\n  ❯ [[TAP v0.23 nudge]]"]) {
      const frame = "public\n" + prefix + up(3) + tail;
      const io = frameIo(frame, "44");
      const view = JSON.parse(paneRead(io, "%1", "claude", "peer", true));
      expect(view.input_state).toBe("other-text");
      expect(view.transcript).toContain("public");
      expect(view.transcript).not.toMatch(/private|nudge/);
      expect(paneRead(io, "%1", "claude", "peer", false)).not.toMatch(/private|nudge/);
      expect(pendingInputProbe(io, "%1", "claude", 1024).state).toBe("blocked");
      expect(sentinelInputTail(frame, "claude")).toBeNull();
      expect(composerInput(frame, "claude", true).state).not.toBe("text");
      if (prefix) expect(claudeFeedbackCard(frame)?.composer).toBe("text");
      // A feedback hint on a clipped draft cannot prove our own paste.
      expect(classifySubmitFrame(frame, "claude", wire).card).toBeUndefined();
      const { keys, fx } = effects(() => toPaneBand(classifyPane(frame, "claude", false)));
      fx.captureEscaped = () => ({ ok: true, frame });
      const result = submitVerifyLocked("%1", "example", wire, bound, fx, {
        registryPath: "", scriptsDir: "", agentFamilies: new Set(["claude"]), busHome: process.env.TAP_HOME,
        forceNoPrompt: true, deliveryFacts: { harness: "claude", urgent: true, noSpool: true, recipientBound: true },
      });
      expect(result.status).toBe("band_busy");
      expect(keys).toEqual([]);
    }
  });
}

test("completion Enter cannot submit a wire with hidden rows below it", () => {
  const { keys, fx } = effects(() => partialBand([wire, "", ""]));
  const prior = { status: "unverified" as const, detail: "landing unknown" };
  const result = completionEnter("%1", wire, prior, { textAttempted: true, pretypeDraft: false },
    bound, fx, undefined, () => {}, () => {}, () => {});
  expect(keys).toEqual([]);
  expect(result).toEqual(prior);
});

test("a visible wire cannot authorize a take-back clear on a partial composer", () => {
  const { keys, fx } = effects(() => partialBand([wire, "", ""]));
  expect(clearOwnInjection("%1", "claude", bound, fx, "example", wire)).toBe("unread");
  expect(keys).toEqual([]);
});

test("a restored line does not prove a partial composer is safe for the next line", () => {
  let keys = 0;
  expect(restorePlainDraft("%1", "first\nsecond", "claude", "claude", {
    paneState: () => keys ? partialBand(["first", ""]) : { state: "ready" },
    restoreInput: () => { keys++; return true; }, settle: () => {},
  }, () => true)).toBe(false);
  expect(keys).toBe(1);
});

for (const stop of [1, 2]) test(`a scroll after clear key ${stop} stops the chain with an incomplete backup`, () => {
  const { keys, fx } = effects(() => keys.length >= stop ? partialBand(["first", "", ""]) : toPaneBand(classifyPane(
    `${top}\n❯ first\n  ${keys.length ? "" : "second"}\n${rule}`, "claude", false)));
  const verdict = clobberBand("%1", "claude", bound, fx,
    { directory: join(process.env.TAP_HOME!, "scroll-backups"), handle: "peer", payloadId: "draft-" + stop, pane: "%1" }, "");
  expect(keys).toEqual(["C-u", "BSpace"].slice(0, stop));
  expect(verdict.kind).toBe("possible-failure");
  if (verdict.kind === "possible-failure") expect(inputBackupIncomplete(readFileSync(verdict.backupPath!, "utf8"))).toBe(true);
});
