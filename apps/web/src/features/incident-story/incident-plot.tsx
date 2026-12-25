import { violates } from "@opslens/alert-rules";
import type { AlertComparator } from "@opslens/shared-types";
import { formatLimit, formatMetricValue, formatUtcTime, metricLabel } from "@/lib/metric-format";
import type { StoryStep } from "./story";
import styles from "./incident-story.module.css";

/**
 * The picture shared by a recorded incident and a practice run: the metric
 * up to `index`, its limit, the releases reached so far and the time spent
 * past the limit. The SVG is hidden from assistive technology; the readout
 * above it and the steps below it say the same in text.
 */
export function IncidentPlot({
  metricName,
  rule,
  points,
  index,
  end,
  top,
  breach,
  markers,
  isIdle = false,
}: {
  metricName: string;
  rule: { comparator: AlertComparator; threshold: number };
  points: { ts: string; value: number }[];
  index: number;
  /** Right edge of the time axis, when it lies beyond the last point. */
  end?: number;
  /** The highest value the axis has to fit. */
  top: number;
  breach: { startedAt: string; endedAt: string | null } | null;
  markers: StoryStep[];
  /** Nothing is running, so there is no time to show. */
  isIdle?: boolean;
}) {
  const start = Date.parse(points[0]!.ts);
  const right = end ?? Date.parse(points.at(-1)!.ts);
  const current = points[index]!;
  const now = Date.parse(current.ts);
  const max = Math.max(top, rule.threshold) * 1.15;
  const x = (t: number) => ((t - start) / (right - start)) * 100;
  const y = (v: number) => 100 - (v / max) * 100;
  const line = points.slice(0, index + 1).map((p, i) => `${i ? "L" : "M"}${x(Date.parse(p.ts)).toFixed(2)} ${y(p.value).toFixed(2)}`).join("");
  const isOver = violates(rule, current.value);
  const reached = markers.filter((m) => m.at <= now);
  const breachX = breach ? x(Date.parse(breach.startedAt)) : 0;
  const breachEnd = breach ? Math.min(x(now), x(breach.endedAt ? Date.parse(breach.endedAt) : right)) : 0;

  return (
    <>
      <div className={styles.readout}>
        <span className={styles.readoutLabel}>
          {metricLabel(metricName)}
          {!isIdle && ` at ${formatUtcTime(current.ts)}`}
        </span>
        <span className={`${styles.readoutValue} ${isOver ? styles.isOver : ""}`}>
          {formatMetricValue(current.value, metricName)} <span className={styles.readoutState}>{isOver ? "past the limit" : "normal"}</span>
        </span>
      </div>

      <div className={styles.plot} aria-hidden="true">
        <svg className={styles.svg} viewBox="0 0 100 100" preserveAspectRatio="none">
          <rect className={styles.breach} x={breachX} y="0" height="100" width={Math.max(0, breachEnd - breachX)} />
          <line className={styles.limit} x1="0" x2="100" y1={y(rule.threshold)} y2={y(rule.threshold)} />
          {reached.map((m) => (
            <line key={m.key} className={styles.marker} x1={x(m.at)} x2={x(m.at)} y1="0" y2="100" />
          ))}
          <path className={styles.line} d={line} />
        </svg>
        <span className={styles.limitLabel} style={{ top: `${y(rule.threshold)}%` }}>
          Alert limit {formatLimit(rule.threshold, metricName)}
        </span>
        {reached.map((m) => (
          <span key={m.key} className={`${styles.markerLabel} ${m.key === "release" ? styles.before : ""}`} style={{ left: `${x(m.at)}%` }}>
            {m.markerLabel}
          </span>
        ))}
        <span className={`${styles.dot} ${isOver ? styles.dotOver : ""}`} style={{ left: `${x(now)}%`, top: `${y(current.value)}%` }} />
      </div>
    </>
  );
}
