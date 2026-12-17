import { expect, test } from "bun:test";
import { detectAgentState } from "../src/agent-state";
import { opencodeBoxText, opencodeSearchPanel } from "../src/opencode-composer";
import { classifyPane } from "../src/pane-state";
import { frameIo, paneRead, pendingInputText } from "../src/pane/reader";
import { sentinelSubmitDecision } from "../src/submit-frame";

const FOOTER = "  ┃  Build · OpenCode Fixture · high";

// Ctrl+P in OpenCode 2.x draws over the transcript. The chat input remains
// visible below it, but keystrokes go to the search field. Reduced 74x24 frame.
test("OpenCode Commands overlays hold input even when the chat box below looks ready", () => {
  const header = "     -     Commands                                         esc    red.";
  const box = ["  ┃", "  ┃", "  ┃", FOOTER, "  ╹" + "▀".repeat(69), "  ~/test  ctrl+p commands"];
  const menu = (search: string, first: string) => ["prior output", header, "     -", "           " + search,
    "", "           " + first, "", ...box].join("\n");
  const wire = "[[TAP v0.23 note fixture]]";
  for (const frame of [menu("Search", "Suggested"), menu("abc", "No results found"),
    menu("rename", "Rename session"), menu(wire, "No results found")]) {
    expect(detectAgentState("opencode", frame)).toEqual({ agentState: "blocked", reason: "search_menu" });
    expect(opencodeBoxText(frame)).toBeNull();
    expect(classifyPane(frame, "opencode", false).kind).toBe("no-band");
    expect(pendingInputText(frameIo(frame, "74"), "%7", "opencode").status).toBe("blocked");
    expect(sentinelSubmitDecision(frame, "opencode", wire, true).action).toBe("withhold");
    const peek = JSON.parse(paneRead(frameIo(frame, "74"), "%7", "opencode", "peer", true));
    expect(peek.transcript).toBe("prior output");
    expect(peek.input_state).toBe("other-text");
  }
  for (const text of ["Commands  esc", header + "\n     Another line", "some Commands and esc"]) {
    const closed = [text, "", ...box].join("\n");
    expect(opencodeBoxText(closed)).toBe("");
    expect(detectAgentState("opencode", closed).reason).not.toBe("search_menu");
  }
});

test("OpenCode choosers own the filter even above a ready chat composer", () => {
  const wire = "[[TAP v0.23 note fixture]]";
  for (const [title, size, result] of [
    ["Select model", 60, "No results found"],
    ["Select agent", 60, "No results found"],
    ["Themes", 60, "No results found"],
    ["Sessions", 88, "a private title"],
    ["Sessions for project", 88, "No sessions found"],
    ["Sessions for 研究 notes", 88, "a private title"],
  ] as const) {
    for (const width of [44, 74, 118, 155]) {
      const panel = Math.min(width - 2, size);
      const left = " ".repeat(Math.floor((width - panel) / 2) + 4);
      const header = left + title + " ".repeat(panel - 11 - Bun.stringWidth(title)) + "esc";
      for (const query of ["Search", "unsent", "    ", wire]) {
        const frame = ["prior answer", header, "", left + query, "", left + result, "",
          "  ┃", "  ┃", FOOTER, "  ╹" + "▀".repeat(width - 5), "  ~/test  ctrl+p commands"].join("\n");
        expect(detectAgentState("opencode", frame).agentState).toBe("blocked");
        expect(classifyPane(frame, "opencode", false).kind).toBe("no-band");
        const io = frameIo(frame, String(width));
        expect(pendingInputText(io, "%7", "opencode").status).toBe("blocked");
        expect(sentinelSubmitDecision(frame, "opencode", wire, true).action).toBe("withhold");
        expect(JSON.parse(paneRead(io, "%7", "opencode", "peer", true))).toMatchObject({
          input_state: "other-text", transcript: "prior answer",
        });
      }
    }
  }
});

test("the project name wraps beside Sessions in a narrow OpenCode chooser", () => {
  for (const [width, title] of [
    [32, ["Sessiofor Orchard  esc", "ns   with long", "     words ＡＢ", "     ＣＤ mixed-", "     screen studies", ""]],
    [44, ["Sessionfor Orchard with long   esc", "s     words ＡＢ ＣＤ mixed-", "      screen studies"]],
  ] as const) {
    for (const search of ["Search", "private", "    "]) {
      const frame = ["prior", ...title.map(line => "     " + line), "", "     " + search, "", "     Today", "   ● a private title"].join("\n");
      expect(opencodeSearchPanel(frame)).toEqual({ top: 1, emptyCommands: false });
      expect(JSON.parse(paneRead(frameIo(frame, String(width)), "%7", "opencode", "peer", true)))
        .toMatchObject({ transcript: "prior", input_state: "other-text" });
    }
  }
});

test("an ordinary mention of a menu cannot hide the chat input", () => {
  for (const text of [
    "Select model esc", "     Sessions for project", "     Select agent   esc is the shortcut",
    "     Other                                          esc",
    "     Sessiofor example  esc\n     unrelated row",
  ]) {
    const frame = [text, "", "     text", "", "     result", "  ┃", FOOTER, "  ╹▀▀▀▀"].join("\n");
    expect(opencodeSearchPanel(frame)).toBeNull();
  }
});

test("two matching panels hide everything from the first and never authorize Escape", () => {
  const left = " ".repeat(11);
  const screen = ["answer", left + "Select model" + " ".repeat(37) + "esc", "", left + "private", "",
    left + "No results found", "", left + "Commands" + " ".repeat(41) + "\x1b[90mesc\x1b[0m", "",
    left + "\x1b[90mSearch\x1b[0m", "", left + "Suggested", "", "  ┃", FOOTER, "  ╹▀▀▀▀▀▀▀▀▀"].join("\n");
  expect(opencodeSearchPanel(screen)).toEqual({ top: 1, emptyCommands: false });
  expect(JSON.parse(paneRead(frameIo(screen, "74"), "%7", "opencode", "peer", true)).transcript).toBe("answer");
});

test("the OpenCode palette spans the terminal even with a sidebar beside the chat", () => {
  // Reduced 160x42 capture. The sidebar takes 42 columns from the chat.
  const frame = [
    "  ┃  previous reply", "  ┃" + " ".repeat(51) + "Commands" + " ".repeat(41) + "esc",
    "", "  ┃" + " ".repeat(51) + "private search", "  ┃  more transcript",
    "  ┃" + " ".repeat(51) + "No results found", "", "  ┃", "  ┃",
    "  ┃  Build · model · high", "  ╹" + "▀".repeat(113), "  ~/project   ctrl+p commands",
  ].join("\n");
  expect(detectAgentState("opencode", frame).reason).toBe("search_menu");
  expect(classifyPane(frame, "opencode", false).kind).toBe("no-band");
  expect(paneRead(frameIo(frame, "160"), "%7", "opencode", "peer", false)).not.toContain("private search");
});

test("a short OpenCode window can lose the entire composer under Commands", () => {
  for (const width of [25, 40, 44, 64]) {
    const left = " ".repeat(Math.max(1, Math.floor((width - 60) / 2)) + 4);
    const title = left + "Commands" + " ".repeat(Math.min(41, width - 21)) + "\x1b[90mesc\x1b[39m";
    const make = (query: string, first: string) =>
      ["prior output", title, "", left + query, "", left + first, "", ""].join("\n");
    for (const frame of [make("private search", "No results found"), make("help", "Help"), make("\x1b[90mSearch\x1b[39m", "Suggested")]) {
      expect(opencodeSearchPanel(frame)).toEqual({ top: 1, emptyCommands: false });
      expect(detectAgentState("opencode", frame).reason).toBe("search_menu");
      expect(classifyPane(frame, "opencode", false).kind).toBe("no-band");
      const peek = JSON.parse(paneRead(frameIo(frame, String(width)), "%7", "opencode", "peer", true));
      expect(peek).toMatchObject({ transcript: "prior output", input_state: "other-text" });
    }
    expect(opencodeSearchPanel([title, "", "  ┃", "  ┃", FOOTER, "  ╹▀▀▀"].join("\n"))).toBeNull();
  }
});
