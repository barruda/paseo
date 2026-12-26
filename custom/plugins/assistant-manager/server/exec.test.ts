import { expect, it } from "vitest";
import { exec, stdoutOf } from "./exec";

it("keeps the output of a program that fails", async () => {
  const error: unknown = await exec(process.execPath, [
    "-e",
    "console.log('ack'); process.exitCode = 2",
  ]).catch((failure: unknown) => failure);
  expect(stdoutOf(error)).toBe("ack\n");
});
