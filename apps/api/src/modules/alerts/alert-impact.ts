import { findBreach, type EvaluationPoint } from "@opslens/alert-rules";
import type { AlertComparator, alertImpactSchema } from "@opslens/shared-types";
import type { z } from "zod";
import type { Database } from "../../infra/db/pool";

type AlertImpact = z.infer<typeof alertImpactSchema>;

const MINUTE = 60_000;

/** A release further than this before the breach is not offered as a suspect. */
export const SUSPECT_LOOKBACK_MS = 60 * MINUTE;
const CONTEXT_MS = 15 * MINUTE;
const FETCH_BEFORE_MS = SUSPECT_LOOKBACK_MS + 45 * MINUTE;
const FETCH_AFTER_MS = 3 * 60 * MINUTE;

type DeploymentRow = { id: string; version: string; deployed_at: Date };
const deployment = (r: DeploymentRow) => ({ id: r.id, version: r.version, deployedAt: r.deployed_at.toISOString() });

export async function loadAlertImpact(db: Database, alertId: string): Promise<AlertImpact | null> {
  const { rows: alerts } = await db.query<{
    service_id: string; environment_id: string; metric_id: string; fired_at: Date;
    comparator: AlertComparator; threshold: number; duration_seconds: number;
  }>(
    `SELECT a.service_id, a.environment_id, a.fired_at, r.metric_id, r.comparator, r.threshold, r.duration_seconds
     FROM alerts a JOIN alert_rules r ON r.id = a.alert_rule_id WHERE a.id = $1`,
    [alertId],
  );
  const alert = alerts[0];
  if (!alert) return null;

  const fired = alert.fired_at.getTime();
  const { rows: points } = await db.query<EvaluationPoint>(
    `SELECT ts, value FROM metric_points
     WHERE metric_id = $1 AND environment_id = $2 AND ts BETWEEN $3 AND $4
     ORDER BY ts ASC LIMIT 1000`,
    [alert.metric_id, alert.environment_id, new Date(fired - FETCH_BEFORE_MS), new Date(fired + FETCH_AFTER_MS)],
  );
  const breach = findBreach({ comparator: alert.comparator, threshold: alert.threshold, durationSeconds: alert.duration_seconds }, points, alert.fired_at);
  if (!breach) return { alertId, breach: null, suspect: null, followUp: null, points: [] };

  const [suspects, followUps] = await Promise.all([
    db.query<DeploymentRow>(
      `SELECT id, version, deployed_at FROM deployments
       WHERE service_id = $1 AND environment_id = $2 AND status = 'success' AND deployed_at BETWEEN $3 AND $4
       ORDER BY deployed_at DESC, id ASC LIMIT 1`,
      [alert.service_id, alert.environment_id, new Date(breach.startedAt.getTime() - SUSPECT_LOOKBACK_MS), breach.startedAt],
    ),
    // Shipped while the metric was still bad. "Rollback" means the version
    // had already run here before the problem started.
    db.query<DeploymentRow & { is_rollback: boolean }>(
      `SELECT d.id, d.version, d.deployed_at,
              EXISTS (SELECT 1 FROM deployments p
                      WHERE p.service_id = d.service_id AND p.environment_id = d.environment_id
                        AND p.version = d.version AND p.deployed_at < $3) AS is_rollback
       FROM deployments d
       WHERE d.service_id = $1 AND d.environment_id = $2 AND d.status = 'success'
         AND d.deployed_at > $3 AND d.deployed_at <= $4
       ORDER BY d.deployed_at DESC, d.id ASC LIMIT 1`,
      [alert.service_id, alert.environment_id, breach.startedAt, breach.endedAt ?? new Date(fired + FETCH_AFTER_MS)],
    ),
  ]);
  const suspect = suspects.rows[0];
  const followUp = followUps.rows[0];

  const from = (suspect?.deployed_at ?? breach.startedAt).getTime() - CONTEXT_MS;
  const to = breach.endedAt ? breach.endedAt.getTime() + CONTEXT_MS : Infinity;
  return {
    alertId,
    breach: { ...breach, startedAt: breach.startedAt.toISOString(), endedAt: breach.endedAt?.toISOString() ?? null },
    suspect: suspect ? deployment(suspect) : null,
    followUp: followUp ? { ...deployment(followUp), isRollback: followUp.is_rollback } : null,
    points: points.filter((p) => p.ts.getTime() >= from && p.ts.getTime() <= to).map((p) => ({ ts: p.ts.toISOString(), value: p.value })),
  };
}
