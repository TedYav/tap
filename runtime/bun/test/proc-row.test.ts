// The libproc process-row fallback used when `ps` cannot run (Codex auto sandbox; tap-21bdj).
import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { libprocRow, libprocIdentity, libprocParentPid, type Libc } from "../src/proc-row";
import { toArrayBuffer } from "bun:ffi";
import { basename } from "node:path";
import { observeCallingPane } from "../src/context";

const darwin = process.platform === "darwin";

test.skipIf(!darwin)("kernel identity returns executable, parent and birth without ps", () => {
  const own = libprocIdentity(process.pid);
  expect(own?.ppid).toBe(process.ppid);
  expect(own?.command).toBe(basename(process.execPath));
  expect(own?.start).toBeGreaterThan(0);
  expect(own?.start).toBeLessThanOrEqual(Date.now());
  expect(libprocIdentity(0x7ffffff0)).toBeNull();
});

test.skipIf(!darwin)("libprocRow matches `ps` for this process and its parent", () => {
  for (const pid of [process.pid, process.ppid]) {
    const ps = spawnSync("ps", ["-o", "ppid=", "-o", "tty=", "-p", String(pid)], { encoding: "utf8" }).stdout.trim().split(/\s+/);
    expect(libprocRow(pid)).toBe(`${ps[0]} ${ps[1]}`);
  }
});

test.skipIf(!darwin)("libprocRow refuses a pid that does not exist", () => {
  expect(libprocRow(0x7ffffff0)).toBeNull();
});

test("libprocRow is null off Darwin", () => {
  if (darwin) return;
  expect(libprocRow(process.pid)).toBeNull();
});

test.skipIf(!darwin)("the caller-pane walk survives a `ps` that cannot run", () => {
  // An empty PATH makes spawning `ps` fail outright, as the sandbox's setuid-exec denial does.
  const seen = observeCallingPane({ PATH: "/nonexistent" });
  const refusal = seen.state === "unobservable" ? seen.refusal : "";
  expect(refusal).not.toContain("process observation unavailable");
});

test("a throwing or failing native call yields null, never a throw", () => {
  const throwing: Libc = { pidinfo: () => { throw new Error("ffi"); }, devname: () => { throw new Error("ffi"); } };
  expect(libprocRow(process.pid, throwing)).toBeNull();
  // pidinfo succeeds with an all-zero record (tdev 0 is a real device, not NODEV), then devname throws.
  const half: Libc = { pidinfo: () => 136, devname: () => { throw new Error("devname"); } };
  expect(libprocRow(0, half)).toBeNull();
  expect(libprocRow(process.pid, { pidinfo: () => -1, devname: () => 0 })).toBeNull();
  expect(libprocRow(process.pid, null)).toBeNull();
});

test("a missing device name is not evidence that the process has no controlling terminal", () => {
  // The zero-filled record names pid 0 and device 0, distinct from NODEV.
  let calls = 0;
  const lib: Libc = { pidinfo: () => 136, devname: () => { calls++; return 0; } };
  expect(libprocRow(process.pid, lib)).toBeNull();
  expect(calls).toBe(0); // wrong pid
  expect(libprocRow(0, lib)).toBeNull();
  expect(calls).toBe(1);
});

test("parent-only lookup checks the kernel pid and never calls devname", () => {
  let deviceReads = 0;
  const lib: Libc = {
    pidinfo(_pid, _flavor, _arg, buffer, size) {
      const info = new DataView(toArrayBuffer(buffer, 0, size));
      info.setUint32(12, 178, true);
      info.setUint32(16, 128, true);
      info.setUint32(108, 456, true);
      return size;
    },
    devname() { deviceReads++; return 0; },
  };
  expect(libprocRow(178, lib)).toBeNull();
  expect(deviceReads).toBe(1);
  expect(libprocParentPid(178, lib)).toBe(128);
  expect(libprocParentPid(179, lib)).toBeNull();
  expect(libprocParentPid(178, { ...lib, pidinfo: () => -1 })).toBeNull();
  expect(deviceReads).toBe(1);
});
