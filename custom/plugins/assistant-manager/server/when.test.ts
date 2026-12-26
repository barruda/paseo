import { expect, it } from "vitest";
import { nowLine, parseWhen, sayWhen } from "./when";

const now = new Date(2026, 11, 26, 13, 5); // A Saturday.

it.each([
  ["hoje", "2026-12-26"],
  ["Amanhã", "2026-12-27"],
  ["depois de amanhã", "2026-12-28"],
  ["sábado", "2027-01-02"],
  ["terça-feira", "2026-12-29"],
  ["2026-12-30", "2026-12-30"],
  ["amanhã às 18h", "2026-12-27T18:00:00"],
  ["sexta 9h30", "2027-01-01T09:30:00"],
  ["2026-12-30T09:30", "2026-12-30T09:30:00"],
])("reads %s", (text, start) => {
  expect(parseWhen(text, now)).toEqual({ start, timed: start.includes("T") });
});

it.each(["2026-02-30", "logo mais", "hoje 25:00", ""])("refuses %s", (text) => {
  expect(() => parseWhen(text, now)).toThrow("Não entendi a data");
});

it("says a date in words, and what is late", () => {
  expect(nowLine(now)).toBe("[Now: sabado, 2026-12-26 13:05]");
  expect(sayWhen(null, now)).toBe("sem data");
  expect(sayWhen("2026-12-26", now)).toBe("hoje");
  expect(sayWhen("2026-12-25", now)).toBe("ontem, atrasada");
  expect(sayWhen(new Date(2026, 11, 26, 12, 0).toISOString(), now)).toBe("hoje 12:00, atrasada");
  expect(sayWhen(new Date(2026, 11, 27, 18, 0).toISOString(), now)).toBe("amanhã 18:00");
});
