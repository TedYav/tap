// Install spies before health loads, independently of the parent suite's import order.
import { spyOn } from "bun:test";
import * as fs from "node:fs";
import { tapScriptsDir } from "../../src/scripts-dir";

const files = spyOn(fs, "readFileSync");
const chunks = spyOn(fs, "readSync");
const { cmdHealth } = await import("../../src/verbs/health");
process.exitCode = cmdHealth(["--json"], tapScriptsDir());
const whole = files.mock.calls.filter(([path]) => String(path).includes("/payloads/")).length;
const bytes = chunks.mock.results.reduce((total, r) => total + (r.type === "return" ? r.value : 0), 0);
process.stderr.write(JSON.stringify({ whole, bytes }));
