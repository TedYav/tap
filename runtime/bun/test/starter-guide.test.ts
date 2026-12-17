import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { HARNESSES } from "../src/launcher/catalog";
import { selectSetupPresets, type SetupCatalog } from "../src/verbs/machine-choices";
import { expectFrozenFixture } from "./support/frozen-fixture";

test("the starter guide shows the wizard’s simple choices", () => {
  const root = resolve(import.meta.dir, "../../..");
  const catalog = Bun.TOML.parse(readFileSync(resolve(root, "skills/tap/config/config.v3.toml"), "utf8")) as SetupCatalog;
  const harnesses = Object.fromEntries(HARNESSES.map(h => [h, { presets: "simple" as const }]));
  const { chosen } = selectSetupPresets({ harnesses }, {}, catalog);
  const rows = Object.keys(catalog.presets).filter(name => Object.hasOwn(chosen, name)).map(name => {
    const { harness, params } = chosen[name];
    const parts = params.model.toLowerCase().split(/[^a-z]+/);
    if (!parts.includes(name)) throw new Error(`Check the display name for starter ${name}`);
    const family = name[0]!.toUpperCase() + name.slice(1) + (parts.includes("flash") ? " Flash" : "");
    return `<tr><th scope="row"><code>${Bun.escapeHTML(name)}</code></th><td>${Bun.escapeHTML(harness)}</td><td>Latest ${Bun.escapeHTML(family)}</td></tr>`;
  });
  expect(rows.length).toBeGreaterThan(0);

  // Only the rows between the markers belong to the generator. Keep the rest as written.
  const guide = resolve(root, "docs/cheatsheet-harnesses.html");
  const marker = "<!-- starter rows -->";
  const sections = readFileSync(guide, "utf8").split(marker);
  expect(sections).toHaveLength(3);
  sections[1] = "\n" + rows.join("\n") + "\n";
  expectFrozenFixture(guide, sections.join(marker));
});
