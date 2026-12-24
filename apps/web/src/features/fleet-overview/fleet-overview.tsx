"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, type ReactNode } from "react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { FilterBar, FilterField } from "@/components/filter-bar/filter-bar";
import { LiveIndicator } from "@/components/live-indicator/live-indicator";
import { PageHeader } from "@/components/page-header/page-header";
import { Panel } from "@/components/panel/panel";
import { EmptyState, ErrorState, LoadingState } from "@/components/resource-status/resource-status";
import { Sparkline } from "@/components/sparkline/sparkline";
import { AlertCountBadge } from "@/components/status-badge/status-badge";
import { describeApiError, type ApiError } from "@/lib/api-client";
import { formatMetricValue, formatUtcDay, formatUtcTime } from "@/lib/metric-format";
import { useConnectionAnnouncements, useRealtimeAlerts } from "@/lib/realtime-client";
import { getServiceHealth, getServices, type ServiceHealth, type ServiceListItem, type ServiceListResponse } from "@/lib/services-client";
import { useApiResource } from "@/lib/use-api-resource";
import { useLiveAnnouncer } from "@/lib/use-live-announcer";
import { useUrlState } from "@/lib/url-state";
import styles from "./fleet-overview.module.css";

const LIVE_REFRESH_MS = 60_000;
const ENVIRONMENTS = ["production", "staging", "development"] as const;

/**
 * The landing screen. It leads with the newest incident told as a story
 * (passed in by the route, because features do not import each other), then
 * the whole fleet with enough numbers to see who is healthy.
 *
 * Counts, sparklines and story refresh when an alert changes, and once a
 * minute, which is how often the API writes new points. No per-event
 * announcement here; the alerts list is where individual transitions are
 * announced.
 */
export function FleetOverview({
  initialData,
  initialHealth,
  story,
}: {
  initialData: ServiceListResponse | ApiError;
  initialHealth?: ServiceHealth | ApiError;
  story?: ReactNode;
}) {
  const router = useRouter();
  const { get, set } = useUrlState();
  const q = get("q");
  const environment = get("environment") as (typeof ENVIRONMENTS)[number] | undefined;

  const fetcher = useCallback(() => getServices({ q, environment }), [q, environment]);
  const [state, retry, refresh] = useApiResource(fetcher, initialData);

  const [liveAnnouncement, announce] = useLiveAnnouncer();
  const [health, , refreshHealth] = useApiResource(getServiceHealth, initialHealth);
  const refreshAll = useCallback(() => {
    refresh();
    refreshHealth();
    router.refresh();
  }, [refresh, refreshHealth, router]);
  const connectionState = useRealtimeAlerts(undefined, refreshAll, refreshAll);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refreshAll();
    }, LIVE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [refreshAll]);
  useConnectionAnnouncements(connectionState, announce);

  const healthOf = (s: ServiceListItem) => (health.status === "ready" ? health.data.items.find((h) => h.serviceId === s.id) : undefined);
  const metricColumn = (name: string, header: string): Column<ServiceListItem> => ({
    key: name,
    header,
    render: (s) => {
      const metric = healthOf(s)?.metrics.find((m) => m.name === name);
      if (!metric) return <span className={styles.description}>No data</span>;
      return (
        <span className={styles.metric}>
          <span className={styles.metricValue}>{formatMetricValue(metric.latest, name)}</span>
          <Sparkline values={metric.buckets} limit={metric.threshold} />
        </span>
      );
    },
  });

  const columns: Column<ServiceListItem>[] = [
    {
      key: "name",
      header: "Service",
      render: (s) => s.name,
      renderNote: (s) => s.description && <p className={styles.description}>{s.description}</p>,
    },
    {
      key: "activeAlertCount",
      header: "Active alerts",
      render: (s) => <AlertCountBadge count={s.activeAlertCount} />,
    },
    metricColumn("error_rate_pct", "Error rate"),
    metricColumn("p95_latency_ms", "Response time (p95)"),
    {
      key: "lastDeployment",
      header: "Last release",
      render: (s) => {
        const last = healthOf(s)?.lastDeployment;
        if (!last) return <span className={styles.description}>No data</span>;
        return (
          <>
            <code>{last.version}</code>{" "}
            <span className={styles.releasedAt}>
              {formatUtcDay(last.deployedAt)}, {formatUtcTime(last.deployedAt)} UTC
            </span>
          </>
        );
      },
    },
  ];

  return (
    <div className={styles.page}>
      <PageHeader
        title="Did a release just break something?"
        description="OpsLens matches every alert with the release that went out just before it, so a small team can decide quickly whether to roll back."
        actions={<LiveIndicator state={connectionState} />}
      />

      <div aria-live="polite" className="srOnly">
        {liveAnnouncement}
      </div>

      <p className={styles.demoNote}>
        <strong>This is a demo.</strong> The online shop below and its releases are simulated; the alerts are detected from that data as it arrives.{" "}
        <Link href="/about">How it works</Link>
      </p>

      {story}

      <Panel flush title="Fleet overview" description="Production right now, with the last 12 hours beside it. A red dot marks a value past its alert limit.">
        <div className={styles.filters}>
          <FilterBar>
            <FilterField label="Search" htmlFor="fleet-search">
              <input
                id="fleet-search"
                type="search"
                defaultValue={q ?? ""}
                onChange={(e) => set({ q: e.target.value || undefined })}
                placeholder="Service name…"
              />
            </FilterField>
            <FilterField label="Environment" htmlFor="fleet-environment">
              <select id="fleet-environment" defaultValue={environment ?? ""} onChange={(e) => set({ environment: e.target.value || undefined })}>
                <option value="">All environments</option>
                {ENVIRONMENTS.map((env) => (
                  <option key={env} value={env}>
                    {env}
                  </option>
                ))}
              </select>
            </FilterField>
          </FilterBar>
        </div>
        {state.status === "loading" && <LoadingState label="Loading services…" />}
        {state.status === "error" && (
          <div className={styles.inset}>
            <ErrorState message={describeApiError(state.error)} onRetry={retry} />
          </div>
        )}
        {state.status === "ready" && state.data.items.length === 0 && <EmptyState message="No services match these filters." />}
        {state.status === "ready" && state.data.items.length > 0 && (
          <div className={styles.tableScroll}>
            <DataTable columns={columns} rows={state.data.items} getRowHref={(s) => `/services/${s.id}`} />
          </div>
        )}
      </Panel>
    </div>
  );
}
