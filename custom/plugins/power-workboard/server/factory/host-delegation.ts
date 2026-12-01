// CUSTOM(factory): the delegation plugin's host settings, for the editors' "Inherit · … (host)"
// labels. The host gives a plugin no read of another plugin's settings, so this reads the file the
// daemon keeps them in (`$PASEO_HOME/plugin-settings/delegation/delegation.json`, `{version,
// values}`), read only. Agents never depend on it: the delegation plugin resolves the real values
// when it creates them. A missing or unreadable file gives null and the editor shows the protocol
// defaults.
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { z } from "zod";
import {
  factoryDelegationSchema,
  type FactoryDelegation,
} from "../../shared/factory/delegation";

/** Unknown or newer keys are dropped instead of failing the whole read. */
const hostValuesSchema = z.object(factoryDelegationSchema.shape);

export function hostDelegationFile(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const raw = env.PASEO_HOME || "~/.paseo";
  const home = raw.startsWith("~") ? path.join(homedir(), raw.slice(1)) : raw;
  return path.join(
    path.resolve(home),
    "plugin-settings",
    "delegation",
    "delegation.json",
  );
}

export function parseHostDelegation(text: string): FactoryDelegation | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const values =
    json && typeof json === "object" && "values" in json
      ? (json as { values: unknown }).values
      : null;
  const parsed = hostValuesSchema.safeParse(values);
  return parsed.success ? parsed.data : null;
}

export async function readHostDelegation(
  file: string = hostDelegationFile(),
): Promise<FactoryDelegation | null> {
  try {
    return parseHostDelegation(await readFile(file, "utf8"));
  } catch {
    return null;
  }
}
