import { describe, expect, it } from "vitest";
import { describeLimit, formatDuration, formatUtcDateTime, metricLabel } from "./metric-format";

describe("formatUtcDateTime", () => {
  it("names the time zone and does not depend on the machine's own", () => {
    expect(formatUtcDateTime("2026-12-24T23:05:00.000Z")).toBe("24 Dec 2026, 23:05 UTC");
  });
});

describe("alert rules in words", () => {
  it("says what a rule means instead of printing its fields", () => {
    expect(describeLimit({ comparator: "gt", threshold: 5 }, "error_rate_pct")).toBe("above 5%");
    expect(describeLimit({ comparator: "lte", threshold: 300 }, "p95_latency_ms")).toBe("at or below 300 ms");
    expect(formatDuration(180)).toBe("3 minutes");
    expect(formatDuration(90)).toBe("90 seconds");
  });

  it("keeps the raw name of a metric it does not know", () => {
    expect(metricLabel("queue_depth")).toBe("queue_depth");
  });
});
