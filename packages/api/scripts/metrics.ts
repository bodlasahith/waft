/**
 * Print product metrics as JSON — the same numbers as GET /admin/metrics.
 * Read-only against whichever Supabase + Neo4j the env points at.
 *
 * Usage (run OFF the office network — it blocks Aura's 7687):
 *   cd packages/api
 *   npm run metrics            # last 12 weeks
 *   npm run metrics -- 26      # last 26 weeks
 */
import { closeDriver } from "../src/lib/neo4j.js";
import { getMetrics } from "../src/services/metricsData.js";

const weeks = Number(process.argv[2] ?? 12);
if (!Number.isInteger(weeks) || weeks < 1 || weeks > 52) {
  console.error("weeks must be a whole number from 1 to 52");
  process.exit(1);
}

try {
  console.log(JSON.stringify(await getMetrics(weeks), null, 2));
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await closeDriver();
}
