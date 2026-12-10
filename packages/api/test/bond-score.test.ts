import { describe, it, expect } from "vitest";
import { ageInDays, bondScore } from "../src/services/bondScore";

describe("bondScore", () => {
  it("gives a fresh connection with nothing shared a modest score", () => {
    expect(bondScore({ sharedEvents: 0, mutuals: 0, ageDays: 0 })).toBe(0.35);
  });

  it("grows with shared events and mutuals, saturating at 1", () => {
    const weak = bondScore({ sharedEvents: 0, mutuals: 0, ageDays: 0 });
    const met = bondScore({ sharedEvents: 1, mutuals: 2, ageDays: 0 });
    const max = bondScore({ sharedEvents: 10, mutuals: 50, ageDays: 0 });
    expect(met).toBeGreaterThan(weak);
    expect(max).toBe(1);
  });

  it("fades with age but never below the base plus what's shared", () => {
    const fresh = bondScore({ sharedEvents: 1, mutuals: 1, ageDays: 0 });
    const old = bondScore({ sharedEvents: 1, mutuals: 1, ageDays: 3650 });
    expect(old).toBeLessThan(fresh);
    expect(old).toBeCloseTo(0.15 + 0.35 / 3 + 0.3 / 5, 2);
  });

  it("treats unknown age as middling, and ignores negative inputs", () => {
    expect(bondScore({ sharedEvents: 0, mutuals: 0, ageDays: null })).toBe(0.25);
    expect(bondScore({ sharedEvents: -2, mutuals: -1, ageDays: -5 })).toBe(0.35);
  });
});

describe("ageInDays", () => {
  it("parses Neo4j datetime strings and tolerates junk", () => {
    const now = Date.parse("2026-12-10T00:00:00Z");
    expect(ageInDays("2026-12-09T00:00:00Z", now)).toBeCloseTo(1, 5);
    expect(ageInDays("2026-12-09T23:38:35.944Z", now)).toBeLessThan(1);
    expect(ageInDays(null, now)).toBeNull();
    expect(ageInDays("not a date", now)).toBeNull();
  });
});
