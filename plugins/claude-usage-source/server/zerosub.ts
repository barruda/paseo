// CUSTOM(zerosub-usage): the extra Claude accounts ZeroSub signs in live in their own homes,
// so usage has to look there as well as at the CLI's main login.
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

const stateSchema = z.object({ accounts: z.array(z.unknown()) });
const accountSchema = z.object({ family: z.literal("claude"), home: z.string().min(1) });

export async function zerosubHomes(env: NodeJS.ProcessEnv, home = homedir()): Promise<string[]> {
  const paseoHome = env.PASEO_HOME?.trim() || join(home, ".paseo");
  try {
    const state = stateSchema.parse(
      JSON.parse(await readFile(join(paseoHome, "zerosub", "state.json"), "utf8")),
    );
    return state.accounts.flatMap((entry) => {
      const account = accountSchema.safeParse(entry);
      return account.success ? [account.data.home] : [];
    });
  } catch {
    return [];
  }
}
