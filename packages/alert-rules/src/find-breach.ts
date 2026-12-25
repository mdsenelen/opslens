import { violates, type EvaluationPoint, type EvaluationRule } from "./evaluate-rule";

export type Breach = { startedAt: Date; endedAt: Date | null; baseline: number | null; worst: number };

const BASELINE_MS = 30 * 60_000;

/**
 * The run of points past the limit that made this alert fire.
 *
 * An alert fires only after the rule's whole window has been violated, so
 * firedAt trails the real start of the problem. Comparing a deployment with
 * firedAt would overstate the gap, which is why the run is walked back to
 * its first violating point. Returns null when the stored points show no
 * violation around firedAt.
 */
export function findBreach(rule: EvaluationRule, points: EvaluationPoint[], firedAt: Date): Breach | null {
  const isBad = (i: number) => violates(rule, points[i]!.value);
  const earliest = firedAt.getTime() - rule.durationSeconds * 1000;
  let anchor = -1;
  for (let i = 0; i < points.length && points[i]!.ts <= firedAt; i++) {
    if (points[i]!.ts.getTime() >= earliest && isBad(i)) anchor = i;
  }
  if (anchor === -1) return null;

  let first = anchor;
  while (first > 0 && isBad(first - 1)) first--;
  let last = anchor;
  while (last < points.length - 1 && isBad(last + 1)) last++;

  const startedAt = points[first]!.ts;
  const before = points
    .slice(0, first)
    .filter((p) => p.ts.getTime() >= startedAt.getTime() - BASELINE_MS)
    .map((p) => p.value)
    .sort((a, b) => a - b);
  const values = points.slice(first, last + 1).map((p) => p.value);
  const higherIsWorse = rule.comparator === "gt" || rule.comparator === "gte";
  return {
    startedAt,
    endedAt: points[last + 1]?.ts ?? null,
    // The median, so one noisy minute does not move "normal".
    baseline: before.length ? before[Math.floor(before.length / 2)]! : null,
    worst: higherIsWorse ? Math.max(...values) : Math.min(...values),
  };
}
