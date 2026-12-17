import { expect, test } from "bun:test";
import { classifyPane } from "../src/pane-state";
import { classifySubmitFrame, composerHoldsExactly, readComposerFrame, visibleSentinelId } from "../src/submit-frame";
import { observedBand } from "../src/spool-readiness";
import { inputHasId, pendingInputText, frameIo } from "../src/pane/reader";

const bold = "\x1b[1m", dim = "\x1b[2m", reset = "\x1b[0m", tint = "\x1b[38;2;90;195;220m";
const wire = "[[TAP v0.23 note demo/peer-20261126T022611Z-35f9718d1a89]]";
const placeholder = dim + "Ask Codex to do anything" + reset;

// Layouts captured on Codex 0.172: the left prompt is bold with focus and dim
// without it. The + tab button and continuous divider persist in both layouts.
function split(input: string, options: { side?: string; focus?: boolean; chooser?: boolean; continuation?: string } = {}) {
  const prompt = (options.focus === false ? dim : bold) + "»" + reset;
  const rows = [
    ["", options.chooser ? "      +" : " Side chat ×      +"],
    ["界 Transcript │ text", options.chooser ? " Open in sidebar" : " Side conversation"],
    [prompt + " " + input, options.side ?? " Side chat 1"],
    ...(options.continuation ? [[options.continuation, " sidebar label"]] : []),
    ["", ""],
    ["  " + tint + "GPT-6.2-Astra ultra fast" + reset + " · Context 40% left ·", ""],
    ["  weekly 89% left · Main [default]", ""],
    ["  " + bold + "enter/esc" + reset + " latest · " + bold + "?" + reset + " shortcuts", " enter open · esc back …"],
  ];
  return rows.map(([left = "", right]) => left + " ".repeat(76 - Bun.stringWidth(left)) + dim + "│" + reset + right).join("\n");
}

test("open sidebar chrome is neither pending input nor a backup candidate", () => {
  for (const chooser of [true, false]) {
    const frame = split(placeholder, { chooser, side: wire });
    expect(classifyPane(frame, "codex", false).kind).toBe("ready");
    expect(observedBand({ harness: "codex", frame, paneWidth: "118" })).toBe("bare");
    expect(pendingInputText(frameIo(frame, "118"), "", "codex")).toEqual({ status: "text", text: "" });
    expect(visibleSentinelId(frame, "codex", true)).toBeNull();
    expect(inputHasId(frameIo(frame, "118"), "", "codex", wire)).toBe(false);
  }
});

test("read the main draft and verify only the main wire", () => {
  const draft = split("keep │ these bytes", { side: wire });
  expect(readComposerFrame(draft, "codex")).toBe("keep │ these bytes");
  expect(classifySubmitFrame(draft, "codex", wire, "118", true).state).toBe("changed");
  expect(composerHoldsExactly(split(wire), "codex", wire)).toBe(true);
  expect(classifySubmitFrame(split(wire), "codex", wire, "118", true).state).toBe("staged");
  expect(composerHoldsExactly(split(wire).replace("ultra fast", "persistent"), "codex", wire)).toBe(true);
});

test("sidebar keyboard focus withholds delivery including a wire shown in the side chat", () => {
  const frame = split("", { focus: false, side: wire });
  expect(classifyPane(frame, "codex", false).kind).toBe("no-band");
  expect(classifySubmitFrame(frame, "codex", wire, "118", true)).toMatchObject({ state: "unobservable", held: "sidebar" });
  expect(visibleSentinelId(frame, "codex", true)).toBeNull();
});

test("a wire wrapped across the divider rows verifies, and adjacent human text withholds Enter", () => {
  const wrap = split(wire.slice(0, 42), { continuation: "  " + wire.slice(42) });
  expect(classifySubmitFrame(wrap, "codex", wire).state).toBe("staged");
  expect(classifySubmitFrame(split(wire, { continuation: "  keep this" }), "codex", wire)).toMatchObject({ state: "changed", fused: true });
});

test("a divider and plus in the transcript leave a single-pane composer readable", () => {
  expect(readComposerFrame("transcript │ +\n\n» my draft", "codex")).toBe("my draft");
});
