import { afterEach, expect, spyOn, test } from "bun:test";
import * as procRow from "../src/proc-row";
import * as childProcess from "node:child_process";
import { gitCommonDir } from "../src/context";
import { withReportingMemo } from "../src/invocation-memo";
import { ancestryState, parentPid, processRow } from "../src/process-ancestry";

const restores: Array<() => void> = [];
afterEach(() => { for (const restore of restores.splice(0)) restore(); });

for (const probe of ["row", "parent", "reporting-row", "git"] as const)
test(`identity ${probe} bounds and kills its child and refuses timeout evidence`, () => {
  const timeout = Object.assign(new Error("probe timed out"), { code: "ETIMEDOUT" });
  const calls: Array<{ command: string; options: childProcess.SpawnSyncOptions }> = [];
  const spawn = spyOn(childProcess, "spawnSync").mockImplementation(((command: string, _args: string[], options: childProcess.SpawnSyncOptions) => {
    calls.push({ command, options });
    return { error: timeout, status: null, signal: "SIGKILL", pid: 0,
      stdout: probe === "git" ? "/tmp\n" : `${process.ppid} tty-timeout\n`, stderr: "", output: [] };
  }) as unknown as typeof childProcess.spawnSync);
  restores.push(() => spawn.mockRestore());
  if (probe === "reporting-row" && process.platform === "darwin") {
    // A failed native observation still takes the bounded ps path. Only the
    // first lookup fails so the existing timeout fallback can answer.
    const missing = spyOn(procRow, "libprocRow").mockReturnValueOnce(null);
    restores.push(() => missing.mockRestore());
  }
  // A live pid makes a mistaken kernel fallback observable, rather than looking absent.
  const result = probe === "git" ? gitCommonDir("/tmp", process.env)
    : probe === "parent" ? parentPid(process.pid)
    : probe === "reporting-row" ? withReportingMemo(() => processRow(process.pid, { ...process.env, PATH: "/bin" })) : processRow(process.pid);
  const kernel = procRow.libprocRow(process.pid);
  const fields = kernel?.split(/[ \t]+/);
  const expected = probe === "git" ? null : probe === "parent" ? String(procRow.libprocParentPid(process.pid) ?? "")
    : fields ? { ppid: fields[0] ?? "", tty: fields[1] ?? "" } : undefined;
  expect(result).toEqual(expected);
  expect(calls).toHaveLength(1);
  expect(calls[0]!.command).toBe(probe === "git" ? "git" : "ps");
  expect(calls[0]!.options.timeout).toBeGreaterThan(0);
  expect(calls[0]!.options.timeout).toBeLessThanOrEqual(5000);
  expect(calls[0]!.options.killSignal).toBe("SIGKILL");
});

test("an unavailable ps can still prove a parent without observing its tty", () => {
  const missing = Object.assign(new Error("cannot run ps"), { code: "ENOENT" });
  const ps = spyOn(childProcess, "spawnSync").mockReturnValue({
    error: missing, status: null, signal: null, pid: 0, stdout: "", stderr: "", output: [],
  });
  const row = spyOn(procRow, "libprocRow").mockReturnValue(null);
  const parent = spyOn(procRow, "libprocParentPid").mockReturnValue(128);
  restores.push(() => ps.mockRestore(), () => row.mockRestore(), () => parent.mockRestore());
  expect(processRow(178)).toBeNull();
  expect(parentPid(178)).toBe("128");
  expect(ancestryState(178, "128")).toBe("descendant");
  parent.mockReturnValue(null);
  expect(ancestryState(178, "128")).toBe("unobservable");
});

test.skipIf(process.platform !== "darwin")("a cold report reads real ancestor ttys without enumerating the host", () => {
  const env = { ...process.env, PATH: "/bin" };
  const expected = [process.pid, process.ppid].map(pid => processRow(pid, env));
  const spawn = spyOn(childProcess, "spawnSync");
  restores.push(() => spawn.mockRestore());
  const actual = withReportingMemo(() => [process.pid, process.ppid].map(pid => processRow(pid, env)));
  expect(actual[0]?.ppid).toBe(String(process.ppid));
  expect(actual).toEqual(expected);
  expect(spawn).not.toHaveBeenCalled();
});

test.skipIf(process.platform !== "darwin")("an incomplete kernel climb falls back as a unit", () => {
  const env = { ...process.env, PATH: "/bin" };
  const expected = processRow(process.pid, env);
  const partial = spyOn(procRow, "libprocRow")
    .mockReturnValueOnce(process.ppid + " discarded-tty").mockReturnValueOnce(null);
  restores.push(() => partial.mockRestore());
  const observed = withReportingMemo(() => processRow(process.pid, env));
  expect(partial).toHaveBeenCalledTimes(2);
  expect(observed?.ppid).toBe(String(process.ppid));
  expect(observed).toEqual(expected);
});
