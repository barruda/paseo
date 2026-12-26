import { homedir } from "node:os";
import path from "node:path";

export function paseoHome(env: NodeJS.ProcessEnv = process.env): string {
  return path.resolve(env.PASEO_HOME || path.join(homedir(), ".paseo"));
}

/** `<PASEO_HOME>/plugin-data/assistant-manager`. */
export function dataDirectory(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(paseoHome(env), "plugin-data", "assistant-manager");
}
