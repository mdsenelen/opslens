import { evaluateRule, findBreach } from "@opslens/alert-rules";
import type { Incident } from "@/lib/alerts-client";

/**
 * A practice incident, as a pure function of how many minutes have passed
 * and when the visitor rolled back. Nothing is sent to the server, so there
 * is nothing to abuse, visitors cannot affect each other, and it works while
 * the API is asleep.
 *
 * Only the readings are made up. The alert and the start of the problem come
 * from the code the API runs (@opslens/alert-rules).
 */

const MINUTE = 60_000;
/** Minutes of normal traffic already on the chart before the release. */
const HISTORY = 15;
/** Release to first failed requests. */
export const SPIKE_AFTER = 2;
/** Rollback to recovery, as in the hosted demo's script. */
const RECOVERY_AFTER = 2;
/** Someone else rolls back if the visitor has not by now, so every run ends. */
export const AUTO_ROLLBACK_AT = 17;
/** Normal minutes shown after recovery. */
const TAIL = 3;
export const LAST_MINUTE = AUTO_ROLLBACK_AT + RECOVERY_AFTER + TAIL;

export const BAD_VERSION = "v2.15.0";
export const GOOD_VERSION = "v2.14.3";
export const PEAK = 9.6;
// The rule the demo shop has for error rate (apps/api/src/infra/simulation/catalog.ts).
export const RULE = { comparator: "gt", threshold: 5, durationSeconds: 180 } as const;

export type DrillPhase = "shipped" | "failing" | "alerting" | "rolledBack" | "done";
export type Drill = { phase: DrillPhase; points: { ts: string; value: number }[]; incident: Incident | null };

// Fixed small variations, so the line looks like traffic and every run is the same.
const WOBBLE = [0, 0.12, -0.08, 0.05, -0.13, 0.09, 0.02, -0.05, 0.14, -0.1, 0.06];

export function runDrill(startedAt: number, minute: number, rolledBackAt: number | null): Drill {
  const at = (m: number) => new Date(startedAt + m * MINUTE);
  const isFailing = (m: number) => m >= SPIKE_AFTER && (rolledBackAt === null || m < rolledBackAt + RECOVERY_AFTER);
  const readings = Array.from({ length: HISTORY + minute + 1 }, (_, i) => {
    const m = i - HISTORY;
    return { ts: at(m), value: (isFailing(m) ? 9.3 : 0.5) + WOBBLE[i % WOBBLE.length]! };
  });
  const points = readings.map((p) => ({ ts: p.ts.toISOString(), value: p.value }));

  // The API's evaluator runs once a minute; so does this.
  let firedAt: number | null = null;
  let resolvedAt: number | null = null;
  for (let m = 0; m <= minute; m++) {
    const isPastLimit = evaluateRule(RULE, readings, at(m));
    if (isPastLimit) firedAt ??= m;
    else if (firedAt !== null) resolvedAt ??= m;
  }
  if (firedAt === null) return { phase: isFailing(minute) ? "failing" : "shipped", points, incident: null };

  const breach = findBreach(RULE, readings, at(firedAt));
  const incident: Incident = {
    alert: {
      id: "drill",
      alertRuleId: "drill",
      serviceId: "drill",
      environmentId: "drill",
      status: resolvedAt === null ? "firing" : "resolved",
      firedAt: at(firedAt).toISOString(),
      acknowledgedAt: null,
      resolvedAt: resolvedAt === null ? null : at(resolvedAt).toISOString(),
      severity: "critical",
      metricName: "error_rate_pct",
      serviceName: "Checkout API",
      environmentName: "production",
      rule: { metricId: "drill", ...RULE },
    },
    impact: {
      alertId: "drill",
      breach: breach && { ...breach, startedAt: breach.startedAt.toISOString(), endedAt: breach.endedAt?.toISOString() ?? null },
      suspect: { id: "bad", version: BAD_VERSION, deployedAt: at(0).toISOString() },
      followUp: rolledBackAt === null ? null : { id: "good", version: GOOD_VERSION, deployedAt: at(rolledBackAt).toISOString(), isRollback: true },
      points,
    },
  };
  const phase = resolvedAt !== null ? (minute >= resolvedAt + TAIL ? "done" : "rolledBack") : rolledBackAt !== null ? "rolledBack" : "alerting";
  return { phase, points, incident };
}
