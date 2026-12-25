import { describe, expect, it } from "vitest";
import { AUTO_ROLLBACK_AT, LAST_MINUTE, PEAK, RULE, runDrill, SPIKE_AFTER } from "./drill";

const T0 = Date.UTC(2026, 0, 1, 12);
const minuteOf = (iso: string) => (Date.parse(iso) - T0) / 60_000;

describe("runDrill", () => {
  it("opens the alert only after the rule's full 3 minutes past the limit", () => {
    const fires = SPIKE_AFTER + RULE.durationSeconds / 60;
    expect(runDrill(T0, SPIKE_AFTER - 1, null).phase).toBe("shipped");
    expect(runDrill(T0, SPIKE_AFTER, null).phase).toBe("failing");
    expect(runDrill(T0, fires - 1, null).incident).toBeNull();
    const { phase, incident } = runDrill(T0, fires, null);
    expect(phase).toBe("alerting");
    expect(minuteOf(incident!.alert.firedAt)).toBe(fires);
    expect(minuteOf(incident!.impact.breach!.startedAt)).toBe(SPIKE_AFTER);
  });

  it("recovers after the rollback, and the length of the failure depends on how fast that was", () => {
    const failedFor = (rolledBackAt: number) => {
      const { phase, incident } = runDrill(T0, rolledBackAt + 5, rolledBackAt);
      expect(phase).toBe("done");
      const breach = incident!.impact.breach!;
      return minuteOf(breach.endedAt!) - minuteOf(breach.startedAt);
    };
    expect(failedFor(6)).toBe(6);
    expect(failedFor(10)).toBe(10);
  });

  it("ends inside the chart even when nobody rolls back in time", () => {
    const { phase, points } = runDrill(T0, LAST_MINUTE, AUTO_ROLLBACK_AT);
    expect(phase).toBe("done");
    expect(Math.max(...points.map((p) => p.value))).toBeLessThanOrEqual(PEAK);
  });
});
