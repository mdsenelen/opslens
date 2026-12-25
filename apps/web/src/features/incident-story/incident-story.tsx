"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import type { Incident } from "@/lib/alerts-client";
import { formatMetricValue, formatUtcDay, formatUtcTime, metricLabel } from "@/lib/metric-format";
import { IncidentPlot } from "./incident-plot";
import { headline, storySteps } from "./story";
import { StorySteps } from "./story-steps";
import styles from "./incident-story.module.css";

const REPLAY_MS = 9_000;
const REDUCED_MOTION_STEP_MS = 1_500;

/**
 * The answer to the product's question, before anyone has to click: which
 * release this alert lines up with, what it did to the metric, and how it
 * ended. The slider (and Replay, which drives it) walks through the same
 * minutes, so the order of events can be watched instead of worked out.
 *
 * Plain SVG rather than the uPlot chart: this has to be readable in the
 * server's first HTML, and it holds about 50 points. The investigation
 * chart, one click away, stays uPlot.
 */
export function IncidentStory({ incident, showAlertLink = false }: { incident: Incident; showAlertLink?: boolean }) {
  const headingId = useId();
  const { alert, impact } = incident;
  const { breach, points } = impact;
  const steps = storySteps(incident);
  const lastIndex = points.length - 1;

  // null means "not replaying": the whole incident is shown.
  const [position, setPosition] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const index = Math.max(0, Math.min(position ?? lastIndex, lastIndex));

  useEffect(() => {
    if (!isPlaying) return;
    const advance = (next: number) => {
      if (next >= lastIndex) {
        setPosition(null);
        setIsPlaying(false);
      } else setPosition(next);
    };
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      // No sweep: jump from event to event instead.
      const stops = steps.map((s) => points.findIndex((p) => Date.parse(p.ts) >= s.at)).filter((i) => i > index);
      const timer = setTimeout(() => advance(stops[0] ?? lastIndex), REDUCED_MOTION_STEP_MS);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => advance(index + 1), REPLAY_MS / lastIndex);
    return () => clearTimeout(timer);
  }, [isPlaying, index, lastIndex, points, steps]);

  if (!breach || points.length < 2) return null;

  const current = points[index]!;
  const now = Date.parse(current.ts);
  const show = (v: number) => formatMetricValue(v, alert.metricName);
  const isOpen = breach.endedAt === null;
  const chartParams = new URLSearchParams({ environment: alert.environmentName, start: points[0]!.ts, end: points[lastIndex]!.ts });

  return (
    <section className={styles.story} aria-labelledby={headingId}>
      <div className={styles.head}>
        <p className={`${styles.eyebrow} ${isOpen ? styles.open : styles.over}`}>
          <span aria-hidden="true">{isOpen ? "●" : "✓"}</span>
          {isOpen ? "Happening now" : "Recovered"}
          <span className={styles.when}>
            {formatUtcDay(breach.startedAt)}, {formatUtcTime(breach.startedAt)} UTC
          </span>
        </p>
        <h2 id={headingId} className={styles.headline}>
          {headline(incident)}
        </h2>
      </div>

      <div className={styles.figure}>
        <IncidentPlot
          metricName={alert.metricName}
          rule={alert.rule}
          points={points}
          index={index}
          top={breach.worst}
          breach={breach}
          markers={steps.filter((s) => s.tone === "release")}
        />

        <div className={styles.controls}>
          <input
            type="range"
            className={styles.slider}
            aria-label="Time in the incident"
            aria-valuetext={`${formatUtcTime(current.ts)} UTC, ${metricLabel(alert.metricName)} ${show(current.value)}`}
            min={0}
            max={lastIndex}
            value={index}
            onChange={(e) => {
              setIsPlaying(false);
              setPosition(Number(e.target.value));
            }}
          />
          <button
            type="button"
            className={styles.replay}
            onClick={() => {
              if (!isPlaying && position === null) setPosition(0);
              setIsPlaying(!isPlaying);
            }}
          >
            <span aria-hidden="true">{isPlaying ? "❚❚" : "▶"}</span>
            {isPlaying ? "Pause" : position === null ? "Replay the incident" : "Continue"}
          </button>
        </div>
      </div>

      <StorySteps steps={steps} now={now} />

      <div className={styles.links}>
        <Link className={styles.primary} href={`/services/${alert.serviceId}/metrics/${alert.rule.metricId}?${chartParams.toString()}`}>
          Inspect the full chart <span aria-hidden="true">→</span>
        </Link>
        {showAlertLink && (
          <Link className={styles.secondary} href={`/alerts/${alert.id}`}>
            See the alert and its rule
          </Link>
        )}
        <span className={styles.caveat}>Matched by time. It shows what changed first, not proof of the cause.</span>
      </div>
    </section>
  );
}
