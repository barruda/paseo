import { describe, expect, it } from "vitest";
import { PhoneLink } from "./phone-link";

describe("PhoneLink", () => {
  it("hands a demand to the app and resolves with its reply", async () => {
    const link = new PhoneLink();
    link.open(true);
    const arrived = link.arrived(5_000);
    const allowed = link.confirm("Tocar em\n\u202e Enviar");
    await arrived;
    const demand = link.current();
    expect(demand).toMatchObject({ kind: "confirm", text: "Tocar em Enviar" });
    link.reply({ id: "another", allow: true });
    expect(link.current()).toBe(demand);
    link.reply({ id: demand?.id ?? "", allow: true });
    expect(await allowed).toBe(true);
    expect(link.current()).toBeNull();
  });

  it("denies without a phone, on a stop, on a new message and on a reply without a yes", async () => {
    const link = new PhoneLink();
    expect(await link.confirm("x")).toBe(false);

    link.open(true);
    const stop = new AbortController();
    const stopped = link.confirm("x", stop.signal);
    stop.abort();
    expect(await stopped).toBe(false);

    const replaced = link.confirm("x");
    link.open(true);
    expect(await replaced).toBe(false);

    const vague = link.confirm("x");
    link.reply({ id: link.current()?.id ?? "" });
    expect(await vague).toBe(false);
  });
});
