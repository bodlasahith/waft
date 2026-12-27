import { describe, it, expect } from "vitest";
import {
  computeMetrics,
  weekStart,
  DEMO_EVENT_ID,
  type MetricsData,
} from "../src/services/metrics.js";

// Wednesday; its week starts Monday 2026-12-21.
const NOW = Date.parse("2026-12-23T12:00:00Z");

const event = (id: string, startsAt: string | null, extra = {}) => ({
  id,
  name: `Event ${id}`,
  startsAt,
  createdAt: null,
  createdBy: null,
  ...extra,
});

const run = (data: Partial<MetricsData>, opts: { weeks?: number; excludeUserIds?: string[] } = {}) =>
  computeMetrics(
    { users: [], events: [], attendance: [], connections: [], bondOverrideEdges: 0, ...data },
    { weeks: 2, now: NOW, ...opts }
  );

describe("weekStart", () => {
  it("is Monday 00:00 UTC, on both edges of the week", () => {
    const monday = Date.parse("2026-12-21T00:00:00Z");
    expect(weekStart(monday)).toBe(monday);
    expect(weekStart(Date.parse("2026-12-27T23:59:59.999Z"))).toBe(monday);
    expect(weekStart(monday - 1)).toBe(Date.parse("2026-12-14T00:00:00Z"));
  });
});

describe("weekly active users", () => {
  it("counts each user once per week across all activity types", () => {
    const m = run({
      users: [
        { id: "a", createdAt: "2026-12-15T10:00:00Z" },
        { id: "idle", createdAt: "2026-01-01T00:00:00Z" },
      ],
      events: [
        event("E", "2026-12-22T18:00:00Z", { createdAt: "2026-12-16T00:00:00Z", createdBy: "host" }),
      ],
      attendance: [{ userId: "a", eventId: "E", checkedInAt: "2026-12-22T18:05:00.123456789Z" }],
      connections: [{ a: "a", b: "b", createdAt: "2026-12-22T18:30:00Z", eventIds: ["E"] }],
    });
    expect(m.wau).toEqual([
      { weekStart: "2026-12-14", activeUsers: 2 }, // a signed up, host created
      { weekStart: "2026-12-21", activeUsers: 2 }, // a and b
    ]);
  });

  it("returns empty weeks as zeros", () => {
    expect(run({}, { weeks: 3 }).wau.map((w) => w.activeUsers)).toEqual([0, 0, 0]);
  });
});

describe("per-event scans and connections", () => {
  const E = event("E", "2026-12-10T18:00:00Z");
  const F = event("F", "2026-12-20T18:00:00Z");

  it("counts a pair that met at the event as new", () => {
    const m = run({
      events: [E],
      connections: [{ a: "a", b: "b", createdAt: "2026-12-10T19:00:00Z", eventIds: ["E"] }],
    });
    expect(m.events[0]).toMatchObject({ scansMin: 1, newConnections: 1, crossEventRescansMin: 0 });
  });

  it("counts a pair that met earlier in the wild as a rescan, not new", () => {
    const m = run({
      events: [E],
      connections: [{ a: "a", b: "b", createdAt: "2026-12-01T09:00:00Z", eventIds: ["E"] }],
    });
    expect(m.events[0]).toMatchObject({ scansMin: 1, newConnections: 0, crossEventRescansMin: 1 });
    expect(m.totals.multiEventConnections).toBe(0);
  });

  it("treats exactly 12h before the start as new, and a moment earlier as not", () => {
    const at = (createdAt: string) =>
      run({ events: [E], connections: [{ a: "a", b: "b", createdAt, eventIds: ["E"] }] }).totals
        .newConnections;
    expect(at("2026-12-10T06:00:00Z")).toBe(1);
    expect(at("2026-12-10T05:59:59Z")).toBe(0);
  });

  it("credits a multi-event pair as new at the first event and a rescan at the next", () => {
    const m = run({
      events: [E, F],
      connections: [{ a: "a", b: "b", createdAt: "2026-12-10T19:00:00Z", eventIds: ["E", "F"] }],
    });
    expect(m.events.map((e) => [e.id, e.newConnections, e.crossEventRescansMin])).toEqual([
      ["F", 0, 1], // most recent first
      ["E", 1, 0],
    ]);
    expect(m.totals).toEqual({
      connections: 1,
      newConnections: 1,
      crossEventRescansMin: 1,
      multiEventConnections: 1,
    });
  });

  it("counts neither new nor rescan when a time is unknown", () => {
    const m = run({
      events: [E, event("G", null)],
      connections: [
        { a: "a", b: "b", createdAt: null, eventIds: ["E"] },
        { a: "a", b: "c", createdAt: "2026-12-10T19:00:00Z", eventIds: ["G"] },
      ],
    });
    expect(m.totals).toMatchObject({ connections: 2, newConnections: 0, crossEventRescansMin: 0 });
    expect(m.events.map((e) => e.scansMin)).toEqual([1, 1]);
  });

  it("counts connections made outside events in the total only", () => {
    const m = run({
      events: [E],
      connections: [{ a: "a", b: "b", createdAt: "2026-12-10T19:00:00Z", eventIds: [] }],
    });
    expect(m.totals).toMatchObject({ connections: 1, newConnections: 0 });
    expect(m.events[0].scansMin).toBe(0);
  });
});

describe("exclusions", () => {
  it("drops the demo event, demo people and configured users everywhere", () => {
    const at = "2026-12-22T18:30:00Z";
    const m = run(
      {
        users: [
          { id: "tester", createdAt: at },
          { id: "real", createdAt: at },
        ],
        events: [
          event(DEMO_EVENT_ID, "2026-12-22T18:00:00Z"),
          event("E", "2026-12-22T18:00:00Z", { createdAt: at, createdBy: "tester" }),
        ],
        attendance: [
          { userId: "demo-00", eventId: DEMO_EVENT_ID, checkedInAt: at },
          { userId: "tester", eventId: "E", checkedInAt: at },
          { userId: "real", eventId: "E", checkedInAt: at },
        ],
        connections: [
          { a: "demo-00", b: "demo-01", createdAt: at, eventIds: [DEMO_EVENT_ID] },
          { a: "tester", b: "real", createdAt: at, eventIds: ["E"] },
          { a: "real", b: "other", createdAt: at, eventIds: [DEMO_EVENT_ID, "E"] },
        ],
        bondOverrideEdges: 17,
      },
      { excludeUserIds: ["tester"] }
    );
    expect(m.wau[1].activeUsers).toBe(2); // real, other
    expect(m.events).toHaveLength(1);
    expect(m.events[0]).toMatchObject({ id: "E", attendees: 1, scansMin: 1, newConnections: 1 });
    expect(m.totals).toMatchObject({ connections: 1, multiEventConnections: 0 });
    expect(m.excluded).toEqual({ bondOverrideEdges: 17, demoUsers: 2, configuredUsers: 1 });
  });
});
