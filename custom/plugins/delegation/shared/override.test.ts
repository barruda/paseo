import { describe, expect, it, vi } from "vitest";
import { DEFAULT_DELEGATION, type DelegationSettings } from "@getpaseo/protocol/delegation";
import { DELEGATION_OVERRIDE_ENV, effectiveDelegation, parseDelegationOverride } from "./override";

const host = {
  ...DEFAULT_DELEGATION,
  implementerModel: "opus",
  review: false,
} as DelegationSettings;
const env = (value: unknown) => ({ [DELEGATION_OVERRIDE_ENV]: JSON.stringify(value) });

describe("delegation override", () => {
  it("is null without the env var", () => {
    expect(parseDelegationOverride({})).toBeNull();
    expect(parseDelegationOverride(undefined)).toBeNull();
    expect(effectiveDelegation(host, null)).toEqual(host);
  });

  it("merges a partial override field by field", () => {
    const override = parseDelegationOverride(env({ implementerEffort: "high" }));
    expect(override).toEqual({ implementerEffort: "high" });
    expect(effectiveDelegation(host, override)).toEqual({ ...host, implementerEffort: "high" });
  });

  it("turns delegation on over a host that is off", () => {
    const override = parseDelegationOverride(env({ enabled: true }));
    expect(effectiveDelegation({ ...host, enabled: false }, override).enabled).toBe(true);
  });

  it("keeps delegation off over a host that is on", () => {
    const override = parseDelegationOverride(env({ enabled: false }));
    expect(effectiveDelegation({ ...host, enabled: true }, override).enabled).toBe(false);
  });

  it("uses the defaults as base when the host settings are not ready", () => {
    const override = parseDelegationOverride(env({ enabled: true }));
    expect(effectiveDelegation(null, override)).toEqual({ ...DEFAULT_DELEGATION, enabled: true });
  });

  it("ignores invalid JSON and reports it", () => {
    const onInvalid = vi.fn();
    expect(parseDelegationOverride({ [DELEGATION_OVERRIDE_ENV]: "{nope" }, onInvalid)).toBeNull();
    expect(onInvalid).toHaveBeenCalledOnce();
  });

  it("ignores the whole override when a field is invalid", () => {
    const onInvalid = vi.fn();
    expect(
      parseDelegationOverride(env({ enabled: true, implementerModel: "gpt-9" }), onInvalid),
    ).toBeNull();
    expect(onInvalid).toHaveBeenCalledOnce();
    expect(parseDelegationOverride(env([1, 2]))).toBeNull();
  });

  it("strips unknown keys", () => {
    expect(parseDelegationOverride(env({ enabled: true, bogus: 1 }))).toEqual({ enabled: true });
  });
});
