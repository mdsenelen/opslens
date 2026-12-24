import { describe, expect, it } from "vitest";
import { formatUtcDateTime } from "./metric-format";

describe("formatUtcDateTime", () => {
  it("names the time zone and does not depend on the machine's own", () => {
    expect(formatUtcDateTime("2026-12-24T23:05:00.000Z")).toBe("24 Dec 2026, 23:05 UTC");
  });
});
