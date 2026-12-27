import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Fastify, { FastifyInstance } from "fastify";
import { ZodError } from "zod";
import type { SupabaseChain, SupabaseState } from "./supabaseMock";

const state = vi.hoisted(
  () =>
    ({
      resolver: () => ({ data: [], error: null }),
      authDeleteUser: async () => ({ error: null }),
      calls: [],
    }) as SupabaseState
);
const graph = vi.hoisted(() => ({
  session: vi.fn(),
  run: vi.fn(),
  close: vi.fn(async () => {}),
}));

vi.mock("../src/lib/supabase.js", async () => {
  const { createSupabaseProxy } = await import("./supabaseMock");
  return { supabase: createSupabaseProxy(state) };
});
vi.mock("../src/lib/neo4j.js", () => ({ getDriver: () => ({ session: graph.session }) }));

import { adminRoutes } from "../src/routes/admin.js";

const TOKEN = "test-metrics-token";
const record = (fields: Record<string, unknown>) => ({ get: (key: string) => fields[key] });

let app: FastifyInstance;

beforeEach(async () => {
  vi.stubEnv("METRICS_ADMIN_TOKEN", TOKEN);
  vi.stubEnv("METRICS_EXCLUDE_USER_IDS", "");
  state.calls = [];
  state.resolver = () => ({ data: [], error: null });
  graph.close.mockClear();
  graph.session.mockReset().mockReturnValue({ run: graph.run, close: graph.close });
  graph.run.mockReset().mockImplementation(async (cypher: string) => ({
    records: cypher.includes("count(r)") ? [record({ count: { toNumber: () => 17 } })] : [],
  }));
  app = Fastify();
  app.setErrorHandler((err, _req, reply) =>
    reply.status(err instanceof ZodError ? 400 : 500).send({ error: "failed" })
  );
  await app.register(adminRoutes);
  await app.ready();
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await app.close();
});

const get = (url = "/admin/metrics", token: string | null = TOKEN) =>
  app.inject({ url, headers: token === null ? {} : { authorization: `Bearer ${token}` } });

const expectNoReads = () => {
  expect(graph.session).not.toHaveBeenCalled();
  expect(state.calls).toHaveLength(0);
};

describe("GET /admin/metrics auth", () => {
  it.each(["", "   "])("404s when the token env var is %j, even for an empty bearer", async (v) => {
    vi.stubEnv("METRICS_ADMIN_TOKEN", v);
    expect((await get("/admin/metrics", "")).statusCode).toBe(404);
    expect((await get()).statusCode).toBe(404);
    expectNoReads();
  });

  it("401s on a missing or wrong token without touching either store", async () => {
    expect((await get("/admin/metrics", null)).statusCode).toBe(401);
    expect((await get("/admin/metrics", "wrong")).statusCode).toBe(401);
    expect((await get("/admin/metrics", TOKEN + "x")).statusCode).toBe(401);
    expectNoReads();
  });
});

describe("GET /admin/metrics", () => {
  it.each(["0", "53", "1.5", "abc"])("rejects weeks=%s", async (weeks) => {
    expect((await get(`/admin/metrics?weeks=${weeks}`)).statusCode).toBe(400);
    expectNoReads();
  });

  it("returns metrics using only read operations", async () => {
    const res = await get("/admin/metrics?weeks=4");
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.json().wau).toHaveLength(4);
    expect(res.json().excluded.bondOverrideEdges).toBe(17);
    expect(res.json().caveats.length).toBeGreaterThan(0);

    for (const [config] of graph.session.mock.calls) {
      expect(config).toEqual({ defaultAccessMode: "READ" });
    }
    for (const [cypher] of graph.run.mock.calls) {
      expect(cypher).not.toMatch(/\b(CREATE|MERGE|SET|DELETE|REMOVE)\b/);
    }
    for (const chain of state.calls) {
      expect(chain.ops.map((o) => o.method)).toEqual(["select", "order", "range"]);
    }
    expect(graph.close).toHaveBeenCalledTimes(1);
  });

  it("filters bondOverride edges in the query", async () => {
    await get();
    const edgeQuery = graph.run.mock.calls.map(([c]) => c).find((c) => c.includes("AS eventIds"));
    expect(edgeQuery).toContain("r.bondOverride IS NULL");
  });

  it("never returns user ids or anything else about a person", async () => {
    const id = "77777777-7777-7777-7777-777777777777";
    state.resolver = (chain: SupabaseChain) => ({
      data: chain.table === "users" ? [{ id, created_at: new Date().toISOString() }] : [],
    });
    const res = await get();
    expect(res.json().wau.at(-1).activeUsers).toBe(1);
    expect(res.body).not.toContain(id);
  });

  it("reads past the 1000-row page limit", async () => {
    const all = Array.from({ length: 1001 }, (_, i) => ({
      id: `u${i}`,
      created_at: new Date().toISOString(),
    }));
    state.resolver = (chain: SupabaseChain) => {
      if (chain.table !== "users") return { data: [] };
      const [from, to] = chain.ops.find((o) => o.method === "range")!.args as [number, number];
      return { data: all.slice(from, to + 1) };
    };
    expect((await get()).json().wau.at(-1).activeUsers).toBe(1001);
  });

  it("honours METRICS_EXCLUDE_USER_IDS, spaces and all", async () => {
    vi.stubEnv("METRICS_EXCLUDE_USER_IDS", "u1, u2,");
    const created_at = new Date().toISOString();
    state.resolver = (chain: SupabaseChain) => ({
      data: chain.table === "users" ? ["u1", "u2", "u3"].map((id) => ({ id, created_at })) : [],
    });
    expect((await get()).json().wau.at(-1).activeUsers).toBe(1);
  });

  it("fails rather than reporting zeros when a store is down", async () => {
    state.resolver = () => ({ data: null, error: { message: "down" } });
    expect((await get()).statusCode).toBe(500);

    state.resolver = () => ({ data: [] });
    graph.run.mockRejectedValue(new Error("ServiceUnavailable"));
    expect((await get()).statusCode).toBe(500);
  });
});
