/** Codex 0.172 draws both views into one terminal grid. The right-hand tab
 * strip ends in a + button, with a divider at the same cell on every row.
 * Only the focused main composer paints its prompt glyph bold. */
export const CODEX_SIDEBAR_HOLD = "Codex sidebar has focus or the main composer is unreadable";

export function codexMainPane(frame: string): string | null {
  if (!frame.includes("│")) return frame;
  const rows = frame.replace(/\n+$/, "").split("\n");
  const header = rows[0]!;
  const divider = header.lastIndexOf("│");
  if (divider < 0 || !/^\s*(?:.*×\s+)?\+\s*$/.test(Bun.stripANSI(header.slice(divider + 1)))) return frame;
  const column = Bun.stringWidth(header.slice(0, divider));
  const dividerAt = (row: string): number => {
    let cut = row.indexOf("│");
    while (cut >= 0 && Bun.stringWidth(row.slice(0, cut)) !== column) cut = row.indexOf("│", cut + 1);
    return cut;
  };
  // A line of transcript can itself end in “│ +”.
  if (!rows.slice(1, 4).some(row => dividerAt(row) >= 0)) return frame;
  const left: string[] = [];
  for (const row of rows) {
    const cut = dividerAt(row);
    if (cut < 0) return null;
    // The divider's pen may start before the glyph. Remove trailing pen
    // changes and padding without stripping the styling of the composer.
    left.push(row.slice(0, cut).replace(/(?:[ \t]|\x1b\[[0-9;]*m)+$/, ""));
  }
  const promptIndex = left.findLastIndex(row => /^[ \t]*[›❯»]/.test(Bun.stripANSI(row)));
  if (promptIndex < 0 || !/^[ \t]*(?:\x1b\[0m)*\x1b\[(?:0;)?1m(?:\x1b\[(?:38;[0-9;]+|39)m)*[›❯»]/.test(left[promptIndex]!)) return null;
  // The split makes the 0.172 keyboard legend share its row with warnings.
  // Its painted key labels identify that final row; the normal Codex reader
  // can then remove the wrapped model/status footer above it.
  const last = left.at(-1)!;
  if (/^  (?:\x1b\[0m)?\x1b\[1m(?:enter\/esc|←|\?|⌃\/)/.test(last)
    && /^\s*(?:(?:enter\/esc latest|← for agents|\? (?:for )?shortcuts|⌃\/ for side)(?:\s*·\s*|\s+|$))+(?:⚠ \d+ warnings? · f2 to view)?\s*$/.test(Bun.stripANSI(last))) {
    left.pop();
  }
  // A colored model/effort label after the composer separator starts the
  // status line. A narrow main pane can wrap its configured fields several times.
  const status = left.findLastIndex((row, i) => i > promptIndex && i >= left.length - 4 && !Bun.stripANSI(left[i - 1]!).trim()
    && /^  (?:\x1b\[0m)?\x1b\[38;(?:2;\d+;\d+;\d+|5;\d+)m[^\x1b·]+ (?:default|low|medium|high|xhigh|max|ultra|persistent)(?: fast)?\x1b\[(?:0|39)m ·/.test(row));
  if (status >= 0 && left.slice(status + 1).every(row => {
    const line = Bun.stripANSI(row);
    return /^  \S/.test(line) && !/^\s*(?:shift\s*\+|tab to queue|↳)/i.test(line);
  })) left.length = status;
  return left.join("\n");
}
