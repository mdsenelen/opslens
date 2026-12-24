import { describe, expect, it } from "vitest";
import { findBreach } from "./alert-impact";

const rule = { comparator: "gt", threshold: 5, durationSeconds: 180 } as const;
const t0 = Date.parse("2026-01-01T12:00:00.000Z");
const at = (minute: number) => new Date(t0 + minute * 60_000);
const series = (values: number[]) => values.map((value, i) => ({ ts: at(i), value }));

describe("findBreach", () => {
  it("walks back from the alert to the minute the metric first crossed its limit", () => {
    const breach = findBreach(rule, series([0.4, 0.5, 0.3, 9, 8, 9.5, 9, 0.4, 0.4]), at(6));
    expect(breach).toEqual({ startedAt: at(3), endedAt: at(7), baseline: 0.4, worst: 9.5 });
  });

  it("leaves endedAt empty while the metric is still past its limit", () => {
    expect(findBreach(rule, series([0.4, 9, 9, 9, 9]), at(4))?.endedAt).toBeNull();
  });

  it("does not borrow an earlier, separate breach", () => {
    expect(findBreach(rule, series([0.4, 9, 9, 0.4, 0.4, 0.4, 0.4, 0.4]), at(7))).toBeNull();
  });

  it("treats the lowest value as the worst when the rule watches for a drop", () => {
    const breach = findBreach({ comparator: "lt", threshold: 10, durationSeconds: 60 }, series([50, 4, 2, 3, 50]), at(2));
    expect(breach?.worst).toBe(2);
  });
});
