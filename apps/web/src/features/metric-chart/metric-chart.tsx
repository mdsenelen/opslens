"use client";

import type { EnvironmentName, MetricPoint } from "@opslens/shared-types";
import { useCallback, useEffect, useState } from "react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { PageHeader } from "@/components/page-header/page-header";
import { Panel } from "@/components/panel/panel";
import { EmptyState, ErrorState, LoadingState } from "@/components/resource-status/resource-status";
import { DeploymentStatusBadge } from "@/components/status-badge/status-badge";
import { getAlert, getAlerts } from "@/lib/alerts-client";
import { describeApiError, isApiError, type ApiError } from "@/lib/api-client";
import { describeLimit, formatMetricValue, formatUtcDateTime, metricLabel, metricMeaning } from "@/lib/metric-format";
import { getDeployments, type DeploymentListItem } from "@/lib/deployments-client";
import { getMetricPoints, METRIC_POINT_LIMIT, type MetricPointsResponse } from "@/lib/metrics-client";
import { defaultTimeRange, presetHours, TIME_RANGE_PRESETS, type TimeRangePreset } from "@/lib/time-range";
import { useApiResource } from "@/lib/use-api-resource";
import { useUrlState } from "@/lib/url-state";
import { MetricPointsChart, type Threshold } from "./metric-points-chart";
import styles from "./metric-chart.module.css";

const LIVE_REFRESH_MS = 60_000;

/**
 * The canvas chart is never the only way to get the data
 * (docs/spec/11-accessibility.md's "Metric chart" section) — this computes
 * the same min/max/latest a sighted user reads off the chart's axes and
 * cursor tooltip, stated as plain text instead.
 */
function summarizePoints(points: MetricPoint[]): { count: number; earliest: MetricPoint; latest: MetricPoint; min: MetricPoint; max: MetricPoint } | undefined {
  if (points.length === 0) return undefined;
  let earliest = points[0]!;
  let latest = points[0]!;
  let min = points[0]!;
  let max = points[0]!;
  for (const p of points) {
    if (new Date(p.ts) < new Date(earliest.ts)) earliest = p;
    if (new Date(p.ts) > new Date(latest.ts)) latest = p;
    if (p.value < min.value) min = p;
    if (p.value > max.value) max = p;
  }
  return { count: points.length, earliest, latest, min, max };
}

function MetricSummary({ points, metricName }: { points: MetricPoint[]; metricName: string }) {
  const summary = summarizePoints(points);
  if (!summary) return null;
  const { count, earliest, latest, min, max } = summary;
  return (
    <p className={styles.summary}>
      {count} points from {formatUtcDateTime(earliest.ts)} to {formatUtcDateTime(latest.ts)}, between {formatMetricValue(min.value, metricName)} and{" "}
      {formatMetricValue(max.value, metricName)}. Latest value:{" "}
      <strong>
        {formatMetricValue(latest.value, metricName)}
      </strong>
      .
    </p>
  );
}

/**
 * Screen 3 of the primary journey: the metric's time series with the
 * deployment that likely caused a spike overlaid, and — when an alert
 * already exists for this metric/environment — the threshold that fired it
 * (docs/spec/02-user-journeys.md). Against the seeded scenario this is
 * where the v2.14.0 deploy sits just before the payments-api error-rate
 * spike (apps/api/src/infra/db/seed.ts).
 */
export function MetricChart({
  serviceId,
  metricId,
  environment,
  range,
  start,
  end,
  initialData,
}: {
  serviceId: string;
  metricId: string;
  environment: EnvironmentName;
  /** Set for a live view: the window ends at "now" and refreshes every minute. */
  range?: TimeRangePreset;
  /** The window the server rendered: fixed, or the live range's window at render time. */
  start: string;
  end: string;
  initialData: MetricPointsResponse | ApiError;
}) {
  const { set } = useUrlState();

  // A relative range is recomputed at each fetch, so the request always
  // ends at the current minute; a fixed start/end (an alert's
  // "Open the metric chart" link) is used as given and never moves.
  const currentWindow = useCallback(() => (range ? defaultTimeRange(presetHours(range)) : { start, end }), [range, start, end]);

  // order: "desc" — the API caps points at 1000 per request
  // (metricPointsQuerySchema), and production's seeded cadence is one
  // point per minute (apps/api/src/infra/db/seed.ts), so a 24h window
  // alone is 1,440 points. Requesting ascending order (the API's default)
  // would silently return the *oldest* 1000 and truncate away the most
  // recent several hours — exactly where a regression is. Points are
  // re-sorted ascending below before rendering, since the chart needs
  // chronological order regardless of fetch order.
  const fetcher = useCallback(
    () => getMetricPoints(metricId, { environment, ...currentWindow(), order: "desc", limit: METRIC_POINT_LIMIT }),
    [metricId, environment, currentWindow],
  );
  const [state, retry, refresh] = useApiResource(fetcher, initialData);

  // Live views refresh in the background (no loading state, so the uPlot
  // instance is updated in place rather than remounted). tick re-runs the
  // deployments and threshold effects below on the same beat.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!range) return;
    const id = setInterval(() => {
      refresh();
      setTick((t) => t + 1);
    }, LIVE_REFRESH_MS);
    return () => clearInterval(id);
  }, [range, refresh]);

  const [deployments, setDeployments] = useState<DeploymentListItem[]>([]);
  useEffect(() => {
    let cancelled = false;
    void getDeployments({ serviceId, environment, ...currentWindow(), limit: 100 }).then((result) => {
      if (!cancelled && !isApiError(result)) setDeployments(result.items);
    });
    return () => {
      cancelled = true;
    };
  }, [serviceId, environment, currentWindow, tick]);

  const metricName = state.status === "ready" ? state.data.metric.name : undefined;
  // Tagged with the metricName it was fetched for, so a stale threshold
  // from the previous metric is simply filtered out at render time below
  // instead of needing an unconditional setState(undefined) at the top of
  // the effect (which eslint's react-hooks/set-state-in-effect flags as an
  // avoidable synchronous setState in an effect body).
  const [threshold, setThreshold] = useState<(Threshold & { metricName: string }) | undefined>();
  useEffect(() => {
    if (!metricName) return;
    let cancelled = false;
    // Best-effort only: there is no dedicated "alert rule for this metric"
    // endpoint, so a threshold line shows up only when an alert already
    // exists for this exact metric/environment (docs/spec/05-visualization.md).
    // Finding none is not an error state.
    void (async () => {
      const alerts = await getAlerts({ serviceId, environment, limit: 100 });
      if (cancelled || isApiError(alerts)) return;
      const match = alerts.items.find((a) => a.metricName === metricName);
      if (!match) return;
      const detail = await getAlert(match.id);
      if (cancelled || isApiError(detail)) return;
      setThreshold({ value: detail.rule.threshold, label: describeLimit(detail.rule, metricName), metricName });
    })();
    return () => {
      cancelled = true;
    };
  }, [serviceId, environment, metricName, tick]);
  const displayedThreshold = threshold?.metricName === metricName ? threshold : undefined;

  // The table alternative below is lazy-rendered — building up to 1,000
  // rows (metricPointsQuerySchema's cap) costs nothing until a keyboard/
  // screen-reader user actually opens the <details>.
  const [tableOpen, setTableOpen] = useState(false);
  const label = metricName ? metricLabel(metricName) : "Metric";
  const unit = state.status === "ready" ? state.data.metric.unit : "";
  // Which preset (if any) the current window corresponds to, so the
  // segmented control can show it as pressed. Derived from the URL-backed
  // start/end, not stored separately, so it can never disagree with them.
  const windowHours = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 3600_000);

  const pointColumns: Column<MetricPoint>[] = [
    { key: "ts", header: "Timestamp", render: (p) => formatUtcDateTime(p.ts) },
    { key: "value", header: `Value (${unit})`, render: (p) => String(p.value) },
  ];

  return (
    <div className={styles.page}>
      <PageHeader
        back={{ href: `/services/${serviceId}`, label: "Back to service" }}
        title={label}
        description={metricName && metricMeaning(metricName)}
        meta={
          <>
            <span className={styles.envChip}>{environment}</span>
            {state.status === "ready" && <code>{state.data.metric.name}</code>}
            {range && <span>Updates every minute</span>}
          </>
        }
        actions={
          <div className={styles.presets} role="group" aria-label="Time range">
            {TIME_RANGE_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                aria-pressed={range ? range === preset.label : windowHours === preset.hours}
                onClick={() => set({ range: preset.label, start: undefined, end: undefined })}
              >
                {preset.label}
              </button>
            ))}
          </div>
        }
      />

      <Panel>
        {state.status === "loading" && <LoadingState label="Loading metric data…" />}
        {state.status === "error" && <ErrorState message={describeApiError(state.error)} onRetry={retry} />}
        {state.status === "ready" && state.data.points.length === 0 && (
          <EmptyState message={`No data points for this metric in ${environment} in the selected window.`} />
        )}
        {state.status === "ready" && state.data.points.length > 0 && (
          <>
            {/* The legend doubles as the text form of each overlay: the
                line styles are described in words, so solid/dashed/dotted
                carry the distinction rather than color alone. */}
            <ul className={styles.legend}>
              <li>
                <span aria-hidden="true" className={`${styles.swatch} ${styles.swatchSeries}`} />
                {label} <span className={styles.legendHint}>(solid line)</span>
              </li>
              {deployments.length > 0 && (
                <li>
                  <span aria-hidden="true" className={`${styles.swatch} ${styles.swatchDeploy}`} />
                  Deployment <span className={styles.legendHint}>(dashed vertical line)</span>
                </li>
              )}
              {displayedThreshold && (
                <li>
                  <span aria-hidden="true" className={`${styles.swatch} ${styles.swatchThreshold}`} />
                  Alert limit: <strong>{displayedThreshold.label}</strong>{" "}
                  <span className={styles.legendHint}>(dotted horizontal line)</span>
                </li>
              )}
            </ul>
            <MetricPointsChart
              points={state.data.points.map((p) => ({ ts: new Date(p.ts).getTime(), value: p.value })).sort((a, b) => a.ts - b.ts)}
              deployments={deployments.map((d) => ({ id: d.id, ts: new Date(d.deployedAt).getTime(), version: d.version, status: d.status }))}
              threshold={displayedThreshold}
              unit={state.data.metric.unit}
            />
            <MetricSummary points={state.data.points} metricName={state.data.metric.name} />
            {state.data.points.length >= METRIC_POINT_LIMIT && (
              // Said out loud rather than leaving the axis to imply the whole
              // window is shown: at the cap, the oldest part of the range is
              // missing (points are fetched newest-first).
              <p className={styles.truncated}>
                Showing the most recent {METRIC_POINT_LIMIT} points. The start of this window is not shown; pick a shorter range to see all of it.
              </p>
            )}
            {/* Same series as the canvas chart above, as a real <table>,
                lazy-rendered (see tableOpen above) since opening it can mean
                up to 1,000 rows. */}
            <details className={styles.pointsTable} onToggle={(e) => setTableOpen(e.currentTarget.open)}>
              <summary>Show data as a table ({state.data.points.length} points)</summary>
              {tableOpen && (
                // tabIndex/role/aria-label: axe's scrollable-region-focusable
                // rule (WCAG 2.1.1/2.1.3): a div with overflow-y: auto and no
                // other focusable content inside has no keyboard way to
                // scroll it. This gets the same :focus-visible outline as
                // every other focusable element (globals.css's
                // [tabindex]:focus-visible rule).
                <div className={styles.tableScroll} tabIndex={0} role="region" aria-label={`${label} data table, scrollable`}>
                  <DataTable
                    columns={pointColumns}
                    rows={[...state.data.points].sort((a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime())}
                    caption={`${label} in ${environment}, chronological`}
                  />
                </div>
              )}
            </details>
          </>
        )}
      </Panel>

      {deployments.length > 0 && (
        <Panel title="Deployments in this window" description="Each one is drawn on the chart as a dashed line at the moment it shipped.">
          {/* Deployment markers are drawn on the chart's canvas, which isn't
              screen-reader-navigable; this list is the same data as plain
              text, per docs/spec/11-accessibility.md. */}
          <ul className={styles.deploymentList}>
            {deployments.map((d) => (
              <li key={d.id}>
                <code className={styles.version}>{d.version}</code>
                <DeploymentStatusBadge status={d.status} />
                <time dateTime={d.deployedAt} className={styles.deployedAt}>
                  {formatUtcDateTime(d.deployedAt)}
                </time>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
