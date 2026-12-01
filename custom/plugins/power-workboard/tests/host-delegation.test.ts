import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  hostDelegationFile,
  parseHostDelegation,
  readHostDelegation,
} from "../server/factory/host-delegation";

describe("host delegation settings", () => {
  it("reads the values of the delegation plugin's settings file", async () => {
    const home = await mkdtemp(path.join(tmpdir(), "pwb-host-delegation-"));
    const file = hostDelegationFile({ PASEO_HOME: home });
    expect(file).toBe(
      path.join(home, "plugin-settings", "delegation", "delegation.json"),
    );
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(
      file,
      JSON.stringify({
        version: 1,
        values: { enabled: true, implementerModel: "sonnet", futureKey: 1 },
      }),
    );
    expect(await readHostDelegation(file)).toEqual({
      enabled: true,
      implementerModel: "sonnet",
    });
  });

  it("gives null for a missing file, bad JSON or invalid values", async () => {
    expect(await readHostDelegation("/nonexistent/delegation.json")).toBeNull();
    expect(parseHostDelegation("{")).toBeNull();
    expect(
      parseHostDelegation(JSON.stringify({ values: { enabled: "yes" } })),
    ).toBeNull();
    expect(parseHostDelegation(JSON.stringify({ version: 1 }))).toBeNull();
  });
});
