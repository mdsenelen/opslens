import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Incident } from "@/lib/alerts-client";
import { IncidentStory } from "./incident-story";
import { headline } from "./story";

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 12, minute)).toISOString();

function incident(impact: Partial<Incident["impact"]> = {}): Incident {
  return {
    alert: {
      id: "alert-1",
      alertRuleId: "rule-1",
      serviceId: "service-1",
      environmentId: "env-1",
      status: "resolved",
      firedAt: at(13),
      acknowledgedAt: null,
      resolvedAt: at(21),
      severity: "critical",
      metricName: "error_rate_pct",
      serviceName: "Payments API",
      environmentName: "production",
      rule: { metricId: "metric-1", comparator: "gt", threshold: 5, durationSeconds: 180 },
    },
    impact: {
      alertId: "alert-1",
      breach: { startedAt: at(10), endedAt: at(20), baseline: 0.4, worst: 9 },
      suspect: { id: "d1", version: "v2.14.0", deployedAt: at(6) },
      followUp: { id: "d2", version: "v2.13.9", deployedAt: at(18), isRollback: true },
      points: Array.from({ length: 31 }, (_, i) => ({ ts: at(i), value: i >= 10 && i < 20 ? 9 : 0.4 })),
      ...impact,
    },
  };
}

afterEach(() => vi.useRealTimers());

describe("IncidentStory", () => {
  it("answers the question in its heading and tells the events in order", () => {
    render(<IncidentStory incident={incident()} />);
    expect(screen.getByRole("heading", { name: "Payments API started failing 4 minutes after v2.14.0 shipped" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((li) => li.querySelector("strong")!.textContent)).toEqual([
      "v2.14.0 ships",
      "Requests start failing",
      "Alert opens",
      "Rolled back to v2.13.9",
      "Back to normal",
    ]);
  });

  it("says so when no release explains the problem", () => {
    expect(headline(incident({ suspect: null }))).toBe("Payments API started failing, with no release in the hour before");
  });

  it("renders nothing when the stored data shows no breach", () => {
    const { container } = render(<IncidentStory incident={incident({ breach: null, points: [] })} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("exposes each moment to keyboard and screen-reader users through the slider", () => {
    render(<IncidentStory incident={incident()} />);
    const slider = screen.getByRole("slider", { name: "Time in the incident" });
    fireEvent.change(slider, { target: { value: "12" } });
    expect(slider).toHaveAttribute("aria-valuetext", "12:12 UTC, Error rate 9.0%");
    expect(screen.getByText("past the limit")).toBeInTheDocument();
  });

  it("replays from the start, can be paused, and ends on the full picture", () => {
    vi.useFakeTimers();
    render(<IncidentStory incident={incident()} />);
    const slider = screen.getByRole("slider");
    fireEvent.click(screen.getByRole("button", { name: "Replay the incident" }));
    expect(slider).toHaveValue("0");
    act(() => vi.advanceTimersByTime(1000));
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    const paused = (slider as HTMLInputElement).value;
    expect(Number(paused)).toBeGreaterThan(0);
    act(() => vi.advanceTimersByTime(5000));
    expect(slider).toHaveValue(paused);

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    for (let i = 0; i < 31; i++) act(() => vi.advanceTimersByTime(400));
    expect(slider).toHaveValue("30");
    expect(screen.getByRole("button", { name: "Replay the incident" })).toBeInTheDocument();
  });
});
