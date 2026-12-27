import neo4j from "neo4j-driver";
import { getDriver } from "../lib/neo4j.js";
import { supabase } from "../lib/supabase.js";
import { computeMetrics, type Metrics, type MetricsData } from "./metrics.js";

// PostgREST silently caps a response at 1000 rows, so page explicitly.
const PAGE_SIZE = 1000;

async function selectAll<T>(table: string, columns: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    // A failed read must not look like zero users.
    if (error) throw new Error(`metrics: reading ${table} failed: ${error.message}`);
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

async function readGraph(): Promise<
  Pick<MetricsData, "attendance" | "connections" | "bondOverrideEdges">
> {
  // READ access mode: the server rejects any write in this session.
  const session = getDriver().session({ defaultAccessMode: neo4j.session.READ });
  try {
    const attended = await session.run(
      `MATCH (p:Person)-[a:ATTENDED]->(e:Event)
       RETURN p.id AS userId, e.id AS eventId, toString(a.checkedInAt) AS checkedInAt`
    );
    // r.bondOverride marks hand-tuned test edges — never real connections.
    // The CASE tolerates legacy edges tagged with a scalar eventId.
    const edges = await session.run(
      `MATCH (a:Person)-[r:WAFT]->(b:Person)
       WHERE r.bondOverride IS NULL
       RETURN a.id AS a, b.id AS b, toString(r.createdAt) AS createdAt,
              coalesce(r.eventIds, CASE WHEN r.eventId IS NULL THEN [] ELSE [r.eventId] END) AS eventIds`
    );
    const overridden = await session.run(
      `MATCH (:Person)-[r:WAFT]->(:Person)
       WHERE r.bondOverride IS NOT NULL
       RETURN count(r) AS count`
    );
    return {
      attendance: attended.records.map((r) => ({
        userId: r.get("userId"),
        eventId: r.get("eventId"),
        checkedInAt: r.get("checkedInAt"),
      })),
      connections: edges.records.map((r) => ({
        a: r.get("a"),
        b: r.get("b"),
        createdAt: r.get("createdAt"),
        eventIds: r.get("eventIds"),
      })),
      bondOverrideEdges: overridden.records[0].get("count").toNumber(),
    };
  } finally {
    await session.close();
  }
}

/** Reads both stores (never writes) and aggregates. Throws if either is down. */
export async function getMetrics(weeks: number): Promise<Metrics> {
  const [users, events, graph] = await Promise.all([
    selectAll<{ id: string; created_at: string | null }>("users", "id, created_at"),
    selectAll<{
      id: string;
      name: string;
      starts_at: string | null;
      created_at: string | null;
      created_by: string | null;
    }>("events", "id, name, starts_at, created_at, created_by"),
    readGraph(),
  ]);

  const excludeUserIds = (process.env.METRICS_EXCLUDE_USER_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  return computeMetrics(
    {
      users: users.map((u) => ({ id: u.id, createdAt: u.created_at })),
      events: events.map((e) => ({
        id: e.id,
        name: e.name,
        startsAt: e.starts_at,
        createdAt: e.created_at,
        createdBy: e.created_by,
      })),
      ...graph,
    },
    { weeks, excludeUserIds }
  );
}
