import { detectAgentState } from "./agent-state";
import { AGENT_FAMILIES } from "./harness-families";
import { errorJson } from "./native-error";
import { classifyPane } from "./pane-state";
import { readStdinFrame } from "./terminal-text";

/** One supplied screen through the roster and input readers. No terminal access
 * or journal. Pick report fields explicitly: draft and queued results carry text. */
export async function debugFrame(argv: string[], env: NodeJS.ProcessEnv): Promise<number> {
  const separator = argv.indexOf("--");
  const options = separator < 0 ? argv : argv.slice(0, separator);
  const json = options.includes("--json") || env.TAP_JSON === "1";
  const operands = options.filter(arg => arg !== "--json");
  if (separator >= 0) operands.push(...argv.slice(separator + 1));

  const fail = (detail: string, code = 2) => {
    if (json) process.stdout.write(errorJson(code === 2 ? "usage_error" : "frame_unreadable", "tap help debug", detail));
    else console.error(`tap debug frame: ${detail}; next: tap help debug`);
    return code;
  };
  const [harness] = operands;
  if (operands.length !== 1 || !harness || !AGENT_FAMILIES.has(harness)) {
    return fail(`expected one harness (${[...AGENT_FAMILIES].join(", ")}) and optional --json`);
  }
  let frame: string;
  try { frame = await readStdinFrame(); }
  catch { return fail("could not read the capture from stdin", 1); }
  if (!frame) return fail("redirect a saved screen to stdin");

  const state = detectAgentState(harness, frame);
  const input = classifyPane(frame, harness, false);
  const reason = input.kind === "no-band" ? input.reason : null;
  if (json) {
    console.log(JSON.stringify({ ok: true, harness, agent_state: state.agentState,
      agent_state_reason: state.reason, input: input.kind, input_reason: reason }));
  } else {
    console.log(`${harness} screen (offline)\nActivity  ${state.agentState} (${state.reason})\nInput     ${input.kind}${reason ? " (" + reason + ")" : ""}`);
  }
  return 0;
}
