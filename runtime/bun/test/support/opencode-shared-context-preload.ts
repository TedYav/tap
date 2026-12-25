// Preloaded before the real session-start.ts entry: a native OpenCode service and
// tmux pane that exist only in this process. Each service read is one look at the
// registry; the row named in `after` replaces the seat row on look `at`.
import { mock } from "bun:test";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const root = process.env.SHARED_CONTEXT_FIXTURE!;
const plan = JSON.parse(readFileSync(join(root, "plan.json"), "utf8"));
let looks = 0;
const native = { ...await import("../../src/opencode-service") };
mock.module("../../src/opencode-service", () => ({ ...native,
  readOpenCodeAncestry: () => new Map([
    [process.pid, { pid: process.pid, ppid: 10, start: 2000, command: "bun", args: "bun" }],
    [10, { pid: 10, ppid: 1, start: 1000, command: "opencode", args: "opencode serve --service" }],
  ]),
  readOpenCodeService: () => {
    looks++; appendFileSync(join(root, "looks"), "x");
    if (looks === plan.at) {
      const doc = JSON.parse(readFileSync(plan.registry, "utf8"));
      doc.seats.alpha = plan.after; writeFileSync(plan.registry, JSON.stringify(doc));
    }
    return plan.service;
  },
  openCodeAPI: () => ({ data: { id: "ses_alpha", location: { directory: root } } }),
}));
const terminal = { ...await import("../../src/tmux") };
const tmux = () => ({ code: 0, stdout: `%1\tt/alpha\t100:200\t${plan.socket}\n`, stderr: "", rateLimited: false });
mock.module("../../src/tmux", () => ({ ...terminal, tmux, tmuxReadOnly: tmux }));
