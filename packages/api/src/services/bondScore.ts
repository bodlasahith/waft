// How strong a waft is, 0–1, from what the graph already knows about a pair.
// The Network tab draws stronger bonds tighter, denser and calmer.
//
//   base      0.15  every connection is a real meeting
//   events    0.35  events you both attended, saturating at 3
//   mutuals   0.30  people you're both connected to, saturating at 5
//   recency   0.20  fades with a 90-day time constant
//
// A brand-new connection with nothing shared scores 0.35; a fresh one made at
// an event you both attended with a couple of mutuals lands near 0.6.
// Interaction signals (profile taps, social opens) join this later.

export interface BondInputs {
  sharedEvents: number;
  mutuals: number;
  /** Days since the connection was made; null when unknown (legacy edges). */
  ageDays: number | null;
}

const EVENTS_SATURATE = 3;
const MUTUALS_SATURATE = 5;
const RECENCY_TAU_DAYS = 90;

export function bondScore({ sharedEvents, mutuals, ageDays }: BondInputs): number {
  const events = Math.min(Math.max(sharedEvents, 0), EVENTS_SATURATE) / EVENTS_SATURATE;
  const mutual = Math.min(Math.max(mutuals, 0), MUTUALS_SATURATE) / MUTUALS_SATURATE;
  const recency = ageDays == null ? 0.5 : Math.exp(-Math.max(ageDays, 0) / RECENCY_TAU_DAYS);
  const score = 0.15 + 0.35 * events + 0.3 * mutual + 0.2 * recency;
  return Math.round(Math.min(1, score) * 1000) / 1000;
}

export function ageInDays(createdAt: string | null | undefined, now = Date.now()): number | null {
  if (!createdAt) return null;
  const t = Date.parse(createdAt);
  return Number.isNaN(t) ? null : (now - t) / 86_400_000;
}

/** A hand-set r.bondOverride, if it's a usable 0–1 number. */
export function overrideScore(value: unknown): number | null {
  const n = typeof value === "number" ? value : (value as { toNumber?: () => number })?.toNumber?.();
  return typeof n === "number" && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : null;
}
