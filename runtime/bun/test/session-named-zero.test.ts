// A plain `tmux` names its first session 0. As a bare window target, tmux reads "0" as window index 0,
// not as the session, so opening a window there needs the colon form ("0:").
import { expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { crewFixture } from "./support/crew-fixture";

/** The crew fixture with its parent seat's session renamed. */
function inSession(name: string) {
  const f = crewFixture();
  expect(f.tmux("rename-session", "-t", "Adopt/parent", name).status).toBe(0);
  const doc = JSON.parse(readFileSync(f.registry, "utf8"));
  Object.assign(doc.seats.parent, { session: name, pane: `${name}:0.0` });
  writeFileSync(f.registry, JSON.stringify(doc));
  const windows = () => f.read("list-windows", "-a", "-F", "#{session_name}:#{window_index}=#{window_name}").split("\n");
  return { f, windows };
}

test.each(["0", "work"])("tap crew add opens its window in a session named %s", async name => {
  const { f, windows } = inSession(name);
  try {
    const add = f.run(["crew", "add", "claude", "helper", "--model", "fixture"]);
    expect(add.status, add.stdout + add.stderr).toBe(0);
    expect(windows()).toEqual([`${name}:0=parent`, `${name}:1=helper`]);
    expect(f.seats().helper).toMatchObject({ session: name, crew_owner: "parent" });
  } finally { await f.close(); }
}, 45000);

test.each(["0", "work"])("tap remind starts its runner in a session named %s", async name => {
  const { f, windows } = inSession(name);
  try {
    const body = join(f.root, "body.md"); writeFileSync(body, "check the build\n");
    const remind = f.run(["remind", "me", "--in", "1h", "-f", body]);
    expect(remind.status, remind.stdout + remind.stderr).toBe(0);
    expect(remind.stdout).toContain(`sidecar started in session '${name}'`);
    expect(windows()).toEqual([`${name}:0=parent`, `${name}:1=watch`]);
  } finally { await f.close(); }
}, 45000);

test.each(["0", "work"])("tap goalie on starts its runner in a session named %s", async name => {
  const { f, windows } = inSession(name);
  try {
    const on = f.run(["goalie", "on", "--by", "parent", "--goalie", "parent"]);
    expect(on.status, on.stdout + on.stderr).toBe(0);
    expect(on.stdout, on.stderr).toContain(`sidecar started in session '${name}'`);
    expect(windows()).toEqual([`${name}:0=parent`, `${name}:1=goalie-sidecar`]);
  } finally { await f.close(); }
}, 45000);
