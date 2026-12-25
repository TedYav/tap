// A process's argument vector and environment, entry-exact, without running `ps`.
//
// `ps -o command=` joins arguments with spaces, so `claude "fix --autocompact 900k"` and
// `claude fix --autocompact 900k` print the same text, and `ps -E` takes seconds on a busy
// host. The kernel keeps the boundaries: Linux in /proc/<pid>/cmdline and /proc/<pid>/environ,
// Darwin in one KERN_PROCARGS2 sysctl that holds both. Any other host, an unreadable process or
// a malformed or cut buffer returns null; callers treat that as unknown.
import { readFileSync } from "node:fs";
import { dlopen, FFIType, ptr } from "bun:ffi";
import { libprocParentPid } from "./proc-row";

const CTL_KERN = 1, KERN_ARGMAX = 8, KERN_PROCARGS2 = 49;

/** The arguments and environment a process was started with. Environment entries stay inside the reader. */
export type ProcessImage = { argv: string[]; env: string[] };
export type Sysctl = (mib: number[], size: number) => Uint8Array | null;
let sysctl: Sysctl | null | undefined;

/**
 * KERN_PROCARGS2 layout (Apple XNU bsd/kern/kern_sysctl.c, sysctl_procargsx): a native-endian int argc,
 * the executable path, NUL padding to the next 8-byte boundary (exec_extract_strings pads the path for a
 * 64-bit process), argc NUL-terminated arguments, the NUL-terminated environment, an empty string, then the
 * kernel's own `key=value` strings, which are not environment. The arguments start at that computed
 * boundary, not after a run of NULs, so an empty argv[0] stays an argument; nonzero padding reads null.
 * `capacity` is the size asked for. A buffer that filled it may be cut, and one that ends inside the
 * arguments or before the empty string is cut or withheld (observed: Darwin returns no environment at all for
 * system binaries such as /bin/sh), so each reads null rather than an environment missing its tail.
 */
export function parseProcargs2(buffer: Uint8Array, capacity: number): ProcessImage | null {
  if (buffer.length < 4 || buffer.length >= capacity) return null;
  const argc = new DataView(buffer.buffer, buffer.byteOffset, buffer.length).getInt32(0, true);
  if (argc < 1 || argc > buffer.length) return null;
  const pathEnd = buffer.indexOf(0, 4);
  if (pathEnd < 0) return null;
  let at = 4 + Math.ceil((pathEnd - 4 + 1) / 8) * 8;
  if (at > buffer.length || buffer.subarray(pathEnd, at).some(byte => byte !== 0)) return null;
  const decoder = new TextDecoder("utf-8", {ignoreBOM: true}), argv: string[] = [], env: string[] = [];
  for (let i = 0; i < argc; i++) {
    const end = buffer.indexOf(0, at);
    if (end < 0) return null;
    argv.push(decoder.decode(buffer.subarray(at, end)));
    at = end + 1;
  }
  for (;;) {
    const end = at < buffer.length ? buffer.indexOf(0, at) : -1;
    if (end < 0) return null;
    if (end === at) return {argv, env};
    env.push(decoder.decode(buffer.subarray(at, end)));
    at = end + 1;
  }
}

/** /proc/<pid>/cmdline or /environ: NUL-terminated entries. An empty cmdline (a zombie or kernel thread) has no argv. */
export function parseCmdline(text: string): string[] | null {
  if (!text) return null;
  return (text.endsWith("\0") ? text.slice(0, -1) : text).split("\0");
}

type ReadProc = (path: string) => Uint8Array;
const procText = (read: ReadProc, path: string) => new TextDecoder("utf-8", {ignoreBOM: true}).decode(read(path));
/** /proc/<pid>/stat's parent and start time (fields 4 and 22, counted after the parenthesised command). */
function procStat(pid: string, read: ReadProc): { parent: string; start: string } | null {
  const text = procText(read, `/proc/${pid}/stat`), fields = text.slice(text.lastIndexOf(")") + 2).split(" ");
  return fields.length > 19 ? {parent: fields[1]!, start: fields[19]!} : null;
}

function loadSysctl(): Sysctl | null {
  if (sysctl !== undefined) return sysctl;
  try {
    const lib = dlopen("/usr/lib/libSystem.B.dylib", {
      sysctl: { args: [FFIType.ptr, FFIType.u32, FFIType.ptr, FFIType.ptr, FFIType.ptr, FFIType.u64], returns: FFIType.i32 },
    });
    sysctl = (mib, size) => {
      const name = new Int32Array(mib), out = new Uint8Array(size), length = new BigUint64Array([BigInt(size)]);
      if (lib.symbols.sysctl(ptr(name), mib.length, ptr(out), ptr(length), null, 0) !== 0) return null;
      return out.subarray(0, Number(length[0]));
    };
  } catch {
    sysctl = null;
  }
  return sysctl;
}

/** What `pid` was started with, or null when it cannot be read exactly. `call` and `read` are injectable for tests.
 * Linux reads two files, so the process's start time must be the same before and after them: a pid reused in
 * between would otherwise mix two processes. */
export function processImage(pid: string, platform = process.platform, call: Sysctl | null = platform === "darwin" ? loadSysctl() : null,
  read: ReadProc = readFileSync): ProcessImage | null {
  if (!/^\d+$/.test(pid)) return null;
  if (platform === "linux") {
    try {
      const before = procStat(pid, read);
      const argv = parseCmdline(procText(read, `/proc/${pid}/cmdline`)), environ = procText(read, `/proc/${pid}/environ`);
      const after = procStat(pid, read);
      if (!argv || !before || before.start !== after?.start) return null;
      return {argv, env: environ ? parseCmdline(environ)! : []};
    } catch { return null; }
  }
  if (platform !== "darwin" || !call) return null;
  try {
    const max = call([CTL_KERN, KERN_ARGMAX], 4);
    if (!max || max.length !== 4) return null;
    const size = new DataView(max.buffer, max.byteOffset, 4).getInt32(0, true);
    if (size <= 0) return null;
    const buffer = call([CTL_KERN, KERN_PROCARGS2, Number(pid)], size);
    return buffer ? parseProcargs2(buffer, size) : null;
  } catch {
    return null;
  }
}

/** The current parent of `pid`, or null when unreadable: libproc on Darwin, /proc/<pid>/stat on Linux. */
export function processParent(pid: string, platform = process.platform, read: ReadProc = readFileSync): string | null {
  if (!/^\d+$/.test(pid)) return null;
  if (platform === "darwin") { const parent = libprocParentPid(Number(pid)); return parent === null ? null : String(parent); }
  if (platform !== "linux") return null;
  try { return procStat(pid, read)?.parent ?? null; } catch { return null; }
}
