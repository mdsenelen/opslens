import type { serviceHealthSchema } from "@opslens/shared-types";
import type { z } from "zod";
import type { Database } from "../../infra/db/pool";

type ServiceHealth = z.infer<typeof serviceHealthSchema>["items"][number];

/**
 * One request for the whole fleet table, instead of one points request per
 * service and metric. Each 10-minute bucket keeps its worst (highest) value:
 * an average would flatten a 15-minute spike, which is the one thing the
 * sparkline has to show.
 */
export async function loadServiceHealth(db: Database): Promise<ServiceHealth[]> {
  const [metrics, deployments] = await Promise.all([
    db.query<{ service_id: string; metric_id: string; name: string; unit: string; threshold: number | null; latest: number; buckets: number[] }>(
      `WITH buckets AS (
         SELECT p.metric_id,
                date_bin('10 minutes', p.ts, now()) AS bucket,
                max(p.value) AS worst,
                (array_agg(p.value ORDER BY p.ts DESC))[1] AS last_value
         FROM metric_points p
         JOIN environments e ON e.id = p.environment_id AND e.name = 'production'
         WHERE p.ts > now() - interval '12 hours' AND p.ts <= now()
         GROUP BY 1, 2
       )
       SELECT m.service_id, m.id AS metric_id, m.name, m.unit,
              (SELECT r.threshold FROM alert_rules r WHERE r.metric_id = m.id AND r.enabled ORDER BY r.id LIMIT 1) AS threshold,
              (array_agg(b.last_value ORDER BY b.bucket DESC))[1] AS latest,
              array_agg(b.worst ORDER BY b.bucket) AS buckets
       FROM metrics m JOIN buckets b ON b.metric_id = m.id
       GROUP BY m.id
       ORDER BY m.name, m.id`,
    ),
    db.query<{ service_id: string; id: string | null; version: string; deployed_at: Date }>(
      `SELECT s.id AS service_id, d.id, d.version, d.deployed_at
       FROM services s
       LEFT JOIN LATERAL (
         SELECT d.id, d.version, d.deployed_at FROM deployments d
         JOIN environments e ON e.id = d.environment_id AND e.name = 'production'
         WHERE d.service_id = s.id AND d.status = 'success'
         ORDER BY d.deployed_at DESC, d.id ASC LIMIT 1
       ) d ON true
       ORDER BY s.name, s.id`,
    ),
  ]);
  return deployments.rows.map((d) => ({
    serviceId: d.service_id,
    metrics: metrics.rows
      .filter((m) => m.service_id === d.service_id)
      .map((m) => ({ metricId: m.metric_id, name: m.name, unit: m.unit, threshold: m.threshold, latest: m.latest, buckets: m.buckets })),
    lastDeployment: d.id ? { id: d.id, version: d.version, deployedAt: d.deployed_at.toISOString() } : null,
  }));
}
