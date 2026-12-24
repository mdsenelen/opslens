"use client";

import Link from "next/link";
import { useEffect, useId, useState, type CSSProperties } from "react";
import type { Incident } from "@/lib/alerts-client";
import { formatLimit, formatMetricValue, formatUtcDay, formatUtcTime, metricLabel } from "@/lib/metric-format";
import { headline, storySteps } from "./story";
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

  const start = Date.parse(points[0]!.ts);
  const end = Date.parse(points[lastIndex]!.ts);
  const current = points[index]!;
  const now = Date.parse(current.ts);
  const top = Math.max(breach.worst, alert.rule.threshold) * 1.15;
  const x = (t: number) => ((t - start) / (end - start)) * 100;
  const y = (v: number) => 100 - (v / top) * 100;
  const line = points.slice(0, index + 1).map((p, i) => `${i ? "L" : "M"}${x(Date.parse(p.ts)).toFixed(2)} ${y(p.value).toFixed(2)}`).join("");
  const isOver = alert.rule.comparator.startsWith("g") ? current.value > alert.rule.threshold : current.value < alert.rule.threshold;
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
        <div className={styles.readout}>
          <span className={styles.readoutLabel}>
            {metricLabel(alert.metricName)} at {formatUtcTime(current.ts)}
          </span>
          <span className={`${styles.readoutValue} ${isOver ? styles.isOver : ""}`}>
            {show(current.value)} <span className={styles.readoutState}>{isOver ? "past the limit" : "normal"}</span>
          </span>
        </div>

        <div className={styles.plot} aria-hidden="true">
          <svg className={styles.svg} viewBox="0 0 100 100" preserveAspectRatio="none">
            <rect className={styles.breach} x={x(Date.parse(breach.startedAt))} y="0" height="100" width={Math.max(0, Math.min(x(now), x(breach.endedAt ? Date.parse(breach.endedAt) : end)) - x(Date.parse(breach.startedAt)))} />
            <line className={styles.limit} x1="0" x2="100" y1={y(alert.rule.threshold)} y2={y(alert.rule.threshold)} />
            {steps.filter((s) => s.tone === "release" && s.at <= now).map((s) => (
              <line key={s.key} className={styles.marker} x1={x(s.at)} x2={x(s.at)} y1="0" y2="100" />
            ))}
            <path className={styles.line} d={line} />
          </svg>
          <span className={styles.limitLabel} style={{ top: `${y(alert.rule.threshold)}%` }}>
            Alert limit {formatLimit(alert.rule.threshold, alert.metricName)}
          </span>
          {steps.filter((s) => s.tone === "release" && s.at <= now).map((s) => (
            <span key={s.key} className={`${styles.markerLabel} ${s.key === "release" ? styles.before : ""}`} style={{ left: `${x(s.at)}%` }}>
              {s.markerLabel}
            </span>
          ))}
          <span className={`${styles.dot} ${isOver ? styles.dotOver : ""}`} style={{ left: `${x(now)}%`, top: `${y(current.value)}%` }} />
        </div>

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

      <ol className={styles.steps} style={{ "--steps": steps.length } as CSSProperties}>
        {steps.map((step) => (
          <li key={step.key} className={`${styles.step} ${styles[step.tone]}`} data-reached={step.at <= now}>
            <time dateTime={new Date(step.at).toISOString()}>{formatUtcTime(step.at)}</time>
            <strong>{step.label}</strong>
            <span>{step.detail}</span>
          </li>
        ))}
      </ol>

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
