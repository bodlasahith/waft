import { createHash, timingSafeEqual } from "node:crypto";
import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { getMetrics } from "../services/metricsData.js";

const sha256 = (value: string) => createHash("sha256").update(value).digest();

/**
 * Static operator token, not a user JWT: those expire hourly and are awkward
 * to fetch by hand. With no token configured the route doesn't exist (404), so
 * a deploy that forgets the env var is closed rather than open.
 */
async function requireMetricsToken(req: FastifyRequest, reply: FastifyReply) {
  const expected = process.env.METRICS_ADMIN_TOKEN?.trim();
  if (!expected) return reply.status(404).send({ error: "not_found" });

  const header = req.headers.authorization;
  const given = header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  // Hash first: timingSafeEqual needs equal lengths.
  if (!timingSafeEqual(sha256(given), sha256(expected))) {
    return reply.status(401).send({ error: "invalid_token" });
  }
}

const querySchema = z.object({
  weeks: z.coerce.number().int().min(1).max(52).default(12),
});

export async function adminRoutes(app: FastifyInstance) {
  app.get(
    "/admin/metrics",
    {
      preHandler: requireMetricsToken,
      config: {
        rateLimit: {
          max: 30,
          timeWindow: "1 minute",
          // The global limiter keys on the bearer token, which would give
          // every guessed token a fresh bucket. Key on IP here.
          keyGenerator: (req: FastifyRequest) => "ip:" + req.ip,
        },
      },
    },
    async (req, reply) => {
      const { weeks } = querySchema.parse(req.query);
      return reply.header("cache-control", "no-store").send(await getMetrics(weeks));
    }
  );
}
