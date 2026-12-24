import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../app";
import { createTestDatabase, truncateAll } from "../../infra/db/test-db";
import { ensureAlertRules, upsertReferenceData } from "../../infra/db/reference-data";
import { runLiveTick } from "../../live-simulation";
import { incidentForPeriod, PERIOD_MS } from "../../infra/simulation/scenario";

const db = createTestDatabase();
const app = buildApp({ db });

afterAll(async () => {
  await app.close();
  await db.end();
});

beforeEach(async () => {
  await truncateAll(db);
});

describe("alert impact and fleet health against the live scenario", () => {
  it("names the bad release, the rollback and the recovery for a real evaluated alert", async () => {
    const { metricIds } = await upsertReferenceData(db);
    await ensureAlertRules(db, metricIds);
    // The most recent incident that is completely over.
    let incident = incidentForPeriod(Math.floor(Date.now() / PERIOD_MS));
    if (incident.spikeEnd + 30 * 60_000 > Date.now()) incident = incidentForPeriod(incident.period - 1);
    await runLiveTick(db, new Date());

    const { items } = (await app.inject("/api/alerts?severity=critical&environment=production")).json();
    const alert = items.find((a: { firedAt: string }) => Date.parse(a.firedAt) > incident.releasedAt && Date.parse(a.firedAt) < incident.spikeEnd);
    const impact = (await app.inject(`/api/alerts/${alert.id}/impact`)).json();

    expect(impact.suspect.deployedAt).toBe(new Date(incident.releasedAt).toISOString());
    expect(impact.breach.startedAt).toBe(new Date(incident.spikeStart).toISOString());
    expect(impact.breach.endedAt).toBe(new Date(incident.spikeEnd).toISOString());
    expect(impact.breach.baseline).toBeLessThan(1);
    expect(impact.breach.worst).toBeGreaterThan(5);
    expect(impact.followUp).toMatchObject({ deployedAt: new Date(incident.rolledBackAt).toISOString(), isRollback: true });

    const health = (await app.inject("/api/services/health")).json();
    expect(health.items).toHaveLength(4);
    for (const service of health.items) {
      expect(service.metrics.map((m: { name: string }) => m.name)).toEqual(["error_rate_pct", "p95_latency_ms"]);
      expect(service.lastDeployment).not.toBeNull();
    }
  });

  it("returns 404 for an unknown alert", async () => {
    expect((await app.inject("/api/alerts/11111111-1111-4111-8111-111111111111/impact")).statusCode).toBe(404);
  });
});
