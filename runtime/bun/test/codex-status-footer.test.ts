// tap-21bdj: a Codex auto seat held a complete staged TAP sentinel and the courier never pressed Enter
// (`enter_count 0`, `verify-result unverified`); `tap nudge` refused "staged sentinel changed". Codex 0.160
// paints a status row `<model> <reasoning label> · <cwd> · <thread title>` with no Context item, which the
// footer grammar did not know, so the strict reader counted it (and the warning row under it) as input.
// The fixture is the real capture, genericized (see its README).
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  classifySubmitFrame, composerHoldsExactly, composerMatches, enterReady, readComposerFrame, readFrame, sentinelSubmitDecision, visibleSentinel,
} from "../src/submit-frame";
import { parseNudgeWire } from "../src/nudge-wire";
import { classifyPane } from "../src/pane-state";

const frame = readFileSync(new URL("./fixtures/codex-status-footer/idle-staged-default.txt", import.meta.url), "utf8");
const wire = "[[TAP v0.23 ask north-20261003T053803Z-1a71a0446e42]]";
const STATUS = "GPT-6.1-Sol default · ~/project · Run identity check";
const WARNING = "⚠ 1 warning · f2 to view";

/** The captured frame with its sentinel row, status row or warning row replaced (a line prefix identifies each). */
function edit(change: { sentinel?: string; status?: string | null; warning?: string | null; after?: string }): string {
  return frame.split("\n").map(line => {
    if (line.startsWith("› [[TAP")) return `${change.sentinel === undefined ? line : `› ${change.sentinel}`}${change.after === undefined ? "" : `\n  ${change.after}`}`;
    if (line.includes(STATUS)) return change.status === undefined ? line : change.status === null ? "" : `  ${change.status}`;
    if (line.includes(WARNING)) return change.warning === undefined ? line : change.warning === null ? "" : `  ${change.warning}`;
    return line;
  }).join("\n");
}
const strict = (f: string) => readFrame(f, "codex", wire).state;
const enter = (f: string, permissions: string) => enterReady(f, f, "codex", wire, "id", false, false, true, permissions, true, true);

test("the captured 0.160 frame really carries the status and warning rows the old grammar did not know", () => {
  expect(frame).toContain(STATUS);
  expect(frame).toContain(WARNING);
  expect(frame).toContain(wire);
});

test("sentinel + 0.160 status row + warning row is staged, so every Enter license passes", () => {
  const composer = readComposerFrame(frame, "codex")!;
  expect(composer).toBe(wire);
  expect(strict(frame)).toBe("staged");
  expect(classifySubmitFrame(frame, "codex", wire, "unknown", true, true).state).toBe("staged");
  expect(composerHoldsExactly(frame, "codex", wire)).toBe(true);
  expect(sentinelSubmitDecision(frame, "codex", wire, true).action).toBe("submit");
  // The AUTO Enter gate (sole content) and the bypass gate (containment) both license Enter.
  expect(enter(frame, "auto")).toBe("ready");
  expect(enter(frame, "bypass")).toBe("ready");
});

test("the status row alone, without a warning row, is chrome as well", () => {
  const frameWithoutWarning = edit({ warning: null });
  expect(readComposerFrame(frameWithoutWarning, "codex")).toBe(wire);
  expect(strict(frameWithoutWarning)).toBe("staged");
  expect(enter(frameWithoutWarning, "auto")).toBe("ready");
});

test("persistent effort is recognized with a directory and an optional title", () => {
  for (const title of ["", " · Inspect project"]) {
    const screen = edit({ status: `model persistent · ~/project${title}` });
    expect(composerHoldsExactly(screen, "codex", wire)).toBe(true);
    expect(readComposerFrame(screen.replace(wire, "/compact"), "codex")).toBe("/compact");
  }
});

test("the reasoning label, a missing title and extra items all read as the same footer", () => {
  for (const status of ["GPT-6.1-Sol default · ~/project", "gpt-6-astra high · ~/project · Fix the bug", "GPT-6.1-Sol low fast · /work/tree · A · B", "x default · ~/p-1 · Ünïcode title"]) {
    expect(readComposerFrame(edit({ status }), "codex"), status).toBe(wire);
  }
});

test("human text beside the sentinel is still input: AUTO withholds Enter, nudge's equality refuses", () => {
  for (const [label, f] of [
    ["text on the sentinel row", edit({ sentinel: `${wire} please also add a README` })],
    ["text before the sentinel", edit({ sentinel: `my draft ${wire}` })],
    ["a continuation row under the sentinel", edit({ after: "human tail" })],
    ["a draft instead of the sentinel", edit({ sentinel: "please keep this draft" })],
    ["text after the warning row", frame.replace(WARNING, `${WARNING} x`)],
    ["a second wire", edit({ after: "[[TAP v0.23 ask south-20261003T053900Z-aaaaaaaaaaaa]]" })],
  ] as const) {
    expect(strict(f), label).toBe("changed");
    expect(composerHoldsExactly(f, "codex", wire), label).toBe(false);
    expect(enter(f, "auto"), label).toBe("withhold");
  }
  expect(classifyPane(edit({ sentinel: "please keep this draft" }), "codex", false)).toEqual({ kind: "draft", text: "please keep this draft" });
});

test("a row that is not the status shape stays input: no path-like cwd, no known label, or wrapped across rows", () => {
  for (const status of [
    "GPT-6.1-Sol default · project · Run identity check", // cwd without ~ or /
    "GPT-6.1-Sol fancy · ~/project · Run identity check", // unknown reasoning label
    "just some typed words · ~/project",                  // not model + label
    "GPT-6.1-Sol default ~/project",                      // no separator
  ]) {
    expect(readComposerFrame(edit({ status }), "codex"), status).toContain(status);
    expect(strict(edit({ status })), status).toBe("changed");
  }
  // Wrapped over two rows: not recognized (single physical row only), so the second row stays input.
  const wrapped = edit({ status: "GPT-6.1-Sol default · ~/project ·\n  Run identity check" });
  expect(strict(wrapped)).toBe("changed");
});

test("a status-shaped row typed directly under the wire, with no real footer, is input", () => {
  // The reviewer's literal frame: no blank separator, no genuine footer. Codex paints a blank row before its status.
  const bare = `› ${wire}\n  GPT-6.1-Sol default · ~/project · please keep this draft\n`;
  expect(strict(bare)).toBe("changed");
  expect(composerHoldsExactly(bare, "codex", wire)).toBe(false);
  expect(enter(bare, "auto")).toBe("withhold");
  // The same row below the blank separator is the footer shape this fix recognizes.
  expect(strict(`› ${wire}\n\n  GPT-6.1-Sol default · ~/project · Run identity check\n`)).toBe("staged");
});

test("why bypass passed and AUTO did not: containment versus sole content on the same unrecognized footer", () => {
  // An unrecognized footer shape (not the 0.160 shape), so it is kept as input by the reader.
  const unknown = edit({ status: "Some Future Footer 1 2 3" });
  expect(strict(unknown)).toBe("changed");
  expect(enter(unknown, "auto")).toBe("withhold");
  // Bypass's composerMatches/sentinelSubmitDecision only needs the wire visible in the input tail.
  expect(composerMatches(unknown, "codex", wire, false, undefined, true)).toBe(true);
  expect(enter(unknown, "bypass")).toBe("ready");
});

// Synthetic 0.177.3 geometry. The visible draft ends above a colored
// separator, then two status rows. Neither belongs in the retained text.
test("bordered Codex backup excludes the model row and right-aligned F2 warning", () => {
  const draft = "sample text for the meeting";
  const edge = "\x1b[38;2;112;112;112m" + "─".repeat(200);
  const prompt = "\x1b[1m\x1b[39m›\x1b[0m " + draft.padEnd(198);
  const status = "\x1b[39m  \x1b[38;2;120;203;215mModel medium fast\x1b[39m · Context 89% left · sample";
  const warning = " ".repeat(175) + "⚠ \x1b[38;2;217;200;12m2 warnings\x1b[39m · \x1b[1mf2\x1b[0m to view";
  const view = [edge, prompt, " ".repeat(200), edge, status, warning].join("\n");
  expect(readComposerFrame(view, "codex")).toBe(draft);
  expect(classifyPane(view, "codex", false)).toMatchObject({text:draft});
  expect(readComposerFrame(view.replace(prompt, prompt + "\n  keep this line"), "codex")).toContain("keep this line");
  const staged = view.replace(draft, wire);
  expect(composerHoldsExactly(staged, "codex", wire)).toBe(true);
  for (const changed of [
    staged + "\n  more to type", staged.replace(wire, wire + "x"),
    staged.replace(wire, wire + "\n  extra line"), staged.replace(edge, ""),
    staged.replace(status, "  plain text"), staged.replace(edge, edge.slice(0, -1)),
  ]) expect(composerHoldsExactly(changed, "codex", wire)).toBe(false);
});

test("bordered Codex keeps the model and warning out across a painted status wrap", () => {
  const edge = "\x1b[38;2;99;99;99m" + "─".repeat(42);
  const color = "\x1b[38;2;171;133;240m", end = "\x1b[39m";
  const short = "\x1b[49m  " + color + "model high" + end + " · " + color + "Context 90%" + end;
  const page = [edge, "› /compact", edge, short, "  " + color + "left · 22K window · app ·" + end,
    "  " + color + "weekly 80% left" + end, "  ⚠ 1 warning · f2 to view"].join("\n");
  expect(readComposerFrame(page, "codex")).toBe("/compact");
  expect(readComposerFrame(page.replace("  " + color + "left", "  left"), "codex")).not.toBe("/compact");
  expect(readComposerFrame(page + "\n  extra", "codex")).not.toBe("/compact");
});

test("bordered Codex ignores Braille paint but retains edits on the staged row", () => {
  const edge = "\x1b[38;5;243m" + "─".repeat(100);
  const page = [edge, "› " + wire + " ⡀", "  ⠂", edge, "  \x1b[38;5;123mmodel high\x1b[39m · Context 97% left"].join("\n");
  expect(readComposerFrame(page, "codex")).toBe(wire);
  expect(enter(page, "auto")).toBe("ready");
  expect(enter(page.replace("⡀", "⡀X"), "auto")).not.toBe("ready");
});

test("bordered Codex accepts the shortcuts hint only after a painted status", () => {
  const edge = "\x1b[38;5;243m" + "─".repeat(100);
  const hint = "  \x1b[1m?\x1b[0m for shortcuts";
  const status = "  \x1b[38;5;123mmodel high\x1b[39m · Context 97% left";
  const page = [edge, "› " + wire, edge, status, hint].join("\n");
  expect(readComposerFrame(page, "codex")).toBe(wire);
  expect(enter(page, "auto")).toBe("ready");
  expect(readComposerFrame(page.replace(status, "  unknown"), "codex")).not.toBe(wire);
  expect(readComposerFrame(page.replace(wire, wire + "\n  ? for shortcuts"), "codex")).toContain("? for shortcuts");
});

test("only proven Codex borders distinguish a mixed wire from unknown chrome", () => {
  const edge = "\x1b[38;5;243m" + "─".repeat(100);
  const view = (input: string) => [edge, "› " + input, edge, "  \x1b[38;5;123mmodel high\x1b[39m · Context 97% left"].join("\n");
  for (const extra of ["x" + wire, wire + "xy", wire + "\n  still typing"]) {
    expect(classifySubmitFrame(view(extra), "codex", wire, "100", true)).toMatchObject({ state: "changed", fused: true });
    expect(enter(view(extra), "bypass")).toBe("withhold");
  }
  const wrapped = view(wire.slice(0, 38) + "\n  " + wire.slice(38));
  expect(classifySubmitFrame(wrapped, "codex", wire, "100", true).state).toBe("staged");
  expect(enter(wrapped, "bypass")).toBe("ready");
  expect(classifySubmitFrame("› " + wire + "\n  unrecognized footer", "codex", wire, "100", true).state).toBe("staged");
});

test("new Codex footer text cannot hide an edit inside the two painted rules", () => {
  const edge = "\x1b[38;5;243m" + "─".repeat(64);
  const status = "  \x1b[38;5;123mmodel high\x1b[39m · Context 97% left";
  const note = wire.replace("]]", ' preview="⠋ work"]]');
  for (const footer of [status + "\n  new hint", "  another status", ""]) {
    const page = (input: string) => [edge, "› " + input, edge, footer].join("\n");
    for (const [text, draft] of [
      [wire, wire + "x"], [wire, "x" + wire], [note, note + "\n  ? for shortcuts"],
      [wire, "my note\n  › " + wire], [wire, wire + "\n  › extra"],
    ] as const) {
      expect(classifySubmitFrame(page(draft), "codex", text, "64", true))
        .toMatchObject({ state: "changed", held: "mixed_input", fused: true });
      expect(sentinelSubmitDecision(page(draft), "codex", text, true).action).toBe("withhold");
      expect(classifySubmitFrame(page(draft), "codex", text, "64", true, true).state).toBe("changed");
    }
    // The rules can veto extra input. They cannot establish who owns Enter.
    expect(classifySubmitFrame(page(wire), "codex", wire, "64", true, true).state).not.toBe("staged");
    expect(classifySubmitFrame(page("/compact"), "codex", "/compact").state).not.toBe("staged");
    expect(composerHoldsExactly(page(wire), "codex", wire)).toBe(false);
    expect(classifySubmitFrame(page(wire), "codex", wire, "64", true).state).toBe("staged");
  }
  const closed = [edge, "› my note", edge].join("\n");
  const current = closed + "\n› " + wire + "\n  new hint";
  expect(classifySubmitFrame(current, "codex", wire, "64", true).state).toBe("staged");
  const dialog = readFileSync(new URL("./fixtures/agent-state/codex/hook-trust.txt", import.meta.url), "utf8");
  const covered = [edge, "› " + wire, edge, status, "  new hint", dialog].join("\n");
  expect(classifySubmitFrame(covered, "codex", wire, "64", true).held).toBe("approval");
});

test("a bordered Codex preview quoting spinner paint can land but a new edit still withholds Enter", () => {
  const note = wire.replace("]]", ' preview="⠋ Codex is working"]]');
  const edge = "\x1b[38;5;243m" + "─".repeat(132);
  const view = (input: string) => [edge, "› " + input, edge, "  \x1b[38;5;123mmodel high\x1b[39m · Context 97% left"].join("\n");
  expect(classifySubmitFrame(view(note), "codex", note, "132", true).state).toBe("staged");
  expect(classifySubmitFrame(view(note), "codex", note, "132", true, true).state).toBe("staged");
  expect(composerHoldsExactly(view(note), "codex", note)).toBe(true);
  expect(sentinelSubmitDecision(view(note), "codex", note, true).action).toBe("submit");
  expect(classifySubmitFrame(view(note + "e"), "codex", note, "132", true)).toMatchObject({ state: "changed", fused: true });
  expect(classifySubmitFrame(view(note.replace("working", "typing")), "codex", note, "132", true).state).not.toBe("staged");
});

// Two real Codex 0.179.0 screens at `persistent` effort, each holding a staged nudge (see the fixture README).
// Unlike an ask or note, a nudge is compared exactly: any footer row read as input withholds its Enter.
for (const name of ["activity-and-warnings", "wrapped-separator"]) {
  const screen = readFileSync(new URL(`./fixtures/codex-persistent-footer/${name}.ansi`, import.meta.url), "utf8");
  const rows = screen.split("\n");
  const nudge = visibleSentinel(screen, "codex")!;
  /** The same screen with other text in the box. */
  const holding = (text: string) => [rows[0], `\x1b[1m\x1b[39m›\x1b[0m ${text}`, ...rows.slice(3)].join("\n");
  const submits = (page: string, text: string, auto = false) => classifySubmitFrame(page, "codex", text, "96", true, auto).state;

  test(`bordered Codex reads only the box above a ${name} footer`, () => {
    expect(parseNudgeWire(nudge)).not.toBeNull();
    expect(submits(screen, nudge)).toBe("staged");
    expect(composerHoldsExactly(screen, "codex", nudge)).toBe(true);
    // An auto seat compares ordinary mail exactly too, and every seat compares /compact exactly.
    expect(submits(holding(wire), wire, true)).toBe("staged");
    expect(enter(holding(wire), "auto")).toBe("ready");
    expect(submits(holding("/compact"), "/compact")).toBe("staged");
    // A draft is read, and so backed up, without the footer.
    expect(classifyPane(holding("sample draft"), "codex", false)).toMatchObject({ kind: "draft", text: "sample draft" });
  });

  test(`text beside the message in the box still withholds Enter above a ${name} footer`, () => {
    // The last rows are copies of the footer itself: inside the box they are typed text.
    for (const extra of ["and one more thing", "  ∞ Persistent (1m 27s)", rows.at(-2)!, rows.at(-3)!]) {
      const mixed = [...rows.slice(0, 3), extra, ...rows.slice(3)].join("\n");
      expect(submits(mixed, nudge), extra).toBe("changed");
      expect(composerHoldsExactly(mixed, "codex", nudge), extra).toBe(false);
      expect(submits(holding(`${wire}\n${extra}`), wire, true), extra).toBe("changed");
      // A bypass seat needs the box's own bounds to notice the extra text.
      expect(classifySubmitFrame(holding(`${wire}\n${extra}`), "codex", wire, "96", true), extra).toMatchObject({ state: "changed", held: "mixed_input" });
      expect(enter(holding(`${wire}\n${extra}`), "bypass"), extra).toBe("withhold");
    }
  });

  test(`an unknown row in a ${name} footer is not guessed to be chrome`, () => {
    const last = rows.at(-2)!, wrapped = rows.at(-3)!;
    for (const [row, other] of [[last, "  some future row"], [last, last.replace("∞ Persistent", "∞ Persistent typed words")],
      [wrapped, "  · typed words"]] as const) {
      expect(composerHoldsExactly(screen.replace(row, other), "codex", nudge), other).toBe(false);
    }
  });
}
