// Product metrics, derived entirely from data the app already stores. Pure
// functions only — the reads live in metricsData.ts — so every counting rule
// here is testable without a database.
//
// Scans themselves are never logged: a rescan leaves a trace only when it adds
// a new event to the edge. Numbers that are therefore lower bounds carry a
// `Min` suffix or an entry in CAVEATS.

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;

/**
 * How long before an event's scheduled start a connection may form and still
 * count as made there (early arrivals, setup, a loosely set start time).
 * Anything older means the pair already knew each other and merely rescanned.
 */
export const NEW_CONNECTION_LEAD_MS = 12 * HOUR_MS;

// Written by scripts/seed-demo-event.ts.
export const DEMO_EVENT_ID = "deadbeef-0000-4000-8000-000000000001";
export const DEMO_USER_PREFIX = "demo-";

export const CAVEATS = [
  "wau counts users with a recorded action (signup, check-in, connection, event created). App opens aren't recorded, and checking in to an event again overwrites the earlier check-in time, so weeks can undercount.",
  "scansMin is the number of distinct pairs who scanned at an event. Repeat scans at the same event aren't recorded.",
  "crossEventRescansMin counts already-connected pairs who scanned again at a new event. Rescans at the same event or outside any event aren't recorded.",
  "newConnections at an event is inferred: the event is the pair's first, and they connected no earlier than 12h before its scheduled start.",
  "Deleted accounts take their check-ins and connections with them, so past numbers can go down.",
];

export interface MetricsData {
  users: { id: string; createdAt: string | null }[];
  events: {
    id: string;
    name: string;
    startsAt: string | null;
    createdAt: string | null;
    createdBy: string | null;
  }[];
  attendance: { userId: string; eventId: string; checkedInAt: string | null }[];
  /** WAFT edges without a bondOverride; eventIds in the order they were added. */
  connections: { a: string; b: string; createdAt: string | null; eventIds: string[] }[];
  bondOverrideEdges: number;
}

export interface Metrics {
  generatedAt: string;
  /** Oldest first; the last entry is the current, partial week. */
  wau: { weekStart: string; activeUsers: number }[];
  /** Most recent first. */
  events: {
    id: string;
    name: string;
    startsAt: string | null;
    attendees: number;
    scansMin: number;
    newConnections: number;
    crossEventRescansMin: number;
  }[];
  totals: {
    connections: number;
    newConnections: number;
    crossEventRescansMin: number;
    multiEventConnections: number;
  };
  excluded: { bondOverrideEdges: number; demoUsers: number; configuredUsers: number };
  caveats: string[];
}

function parseTime(value: string | null): number | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : t;
}

/** Midnight UTC on the Monday of the week containing `ms`. */
export function weekStart(ms: number): number {
  const day = Math.floor(ms / DAY_MS);
  // Day 0 (1970-01-01) was a Thursday, three days after a Monday.
  return (day - ((((day + 3) % 7) + 7) % 7)) * DAY_MS;
}

export function computeMetrics(
  data: MetricsData,
  opts: { weeks: number; excludeUserIds?: Iterable<string>; now?: number }
): Metrics {
  const now = opts.now ?? Date.now();
  const configured = new Set(opts.excludeUserIds ?? []);
  const isDemo = (id: string) => id.startsWith(DEMO_USER_PREFIX);
  const keepUser = (id: string) => !isDemo(id) && !configured.has(id);

  const demoUsers = new Set(
    [
      ...data.users.map((u) => u.id),
      ...data.attendance.map((a) => a.userId),
      ...data.connections.flatMap((c) => [c.a, c.b]),
    ].filter(isDemo)
  );

  const users = data.users.filter((u) => keepUser(u.id));
  const events = data.events.filter((e) => e.id !== DEMO_EVENT_ID);
  const attendance = data.attendance.filter(
    (a) => keepUser(a.userId) && a.eventId !== DEMO_EVENT_ID
  );
  const connections = data.connections
    .filter((c) => keepUser(c.a) && keepUser(c.b))
    .map((c) => ({
      ...c,
      eventIds: [...new Set(c.eventIds)].filter((id) => id !== DEMO_EVENT_ID),
    }));

  // --- Weekly active users ---
  const thisWeek = weekStart(now);
  const active = new Map<number, Set<string>>();
  for (let i = opts.weeks - 1; i >= 0; i--) active.set(thisWeek - i * WEEK_MS, new Set());
  const markActive = (userId: string | null, at: string | null) => {
    const t = parseTime(at);
    if (userId && t !== null && keepUser(userId)) active.get(weekStart(t))?.add(userId);
  };
  for (const u of users) markActive(u.id, u.createdAt);
  for (const a of attendance) markActive(a.userId, a.checkedInAt);
  for (const e of events) markActive(e.createdBy, e.createdAt);
  for (const c of connections) {
    markActive(c.a, c.createdAt);
    markActive(c.b, c.createdAt);
  }

  // --- Per event ---
  const perEvent = new Map(
    events.map((e) => [
      e.id,
      { attendees: new Set<string>(), scansMin: 0, newConnections: 0, crossEventRescansMin: 0 },
    ])
  );
  for (const a of attendance) perEvent.get(a.eventId)?.attendees.add(a.userId);

  const startsAt = new Map(events.map((e) => [e.id, parseTime(e.startsAt)]));
  let newConnections = 0;
  let crossEventRescansMin = 0;
  for (const c of connections) {
    const createdAt = parseTime(c.createdAt);
    c.eventIds.forEach((eventId, i) => {
      const row = perEvent.get(eventId);
      if (row) row.scansMin++;

      // Every event after the first is by definition a rescan. The first is a
      // new connection unless the pair connected well before the event; with
      // either time unknown we can't tell, so it counts as neither.
      const start = startsAt.get(eventId) ?? null;
      if (i === 0 && (createdAt === null || start === null)) return;
      if (i > 0 || createdAt! < start! - NEW_CONNECTION_LEAD_MS) {
        crossEventRescansMin++;
        if (row) row.crossEventRescansMin++;
      } else {
        newConnections++;
        if (row) row.newConnections++;
      }
    });
  }

  return {
    generatedAt: new Date(now).toISOString(),
    wau: [...active].map(([start, ids]) => ({
      weekStart: new Date(start).toISOString().slice(0, 10),
      activeUsers: ids.size,
    })),
    events: events
      .map((e) => {
        const row = perEvent.get(e.id)!;
        return {
          id: e.id,
          name: e.name,
          startsAt: e.startsAt,
          attendees: row.attendees.size,
          scansMin: row.scansMin,
          newConnections: row.newConnections,
          crossEventRescansMin: row.crossEventRescansMin,
        };
      })
      .sort((x, y) => (parseTime(y.startsAt) ?? 0) - (parseTime(x.startsAt) ?? 0)),
    totals: {
      connections: connections.length,
      newConnections,
      crossEventRescansMin,
      multiEventConnections: connections.filter((c) => c.eventIds.length > 1).length,
    },
    excluded: {
      bondOverrideEdges: data.bondOverrideEdges,
      demoUsers: demoUsers.size,
      configuredUsers: configured.size,
    },
    caveats: CAVEATS,
  };
}
