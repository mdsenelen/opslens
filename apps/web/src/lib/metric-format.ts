/** Plain-language names for the metrics the demo fleet reports. Unknown metrics keep their own name. */
const METRIC_LABEL: Record<string, string> = {
  error_rate_pct: "Error rate",
  p95_latency_ms: "Response time (p95)",
};

export function metricLabel(name: string): string {
  return METRIC_LABEL[name] ?? name;
}

export function formatMetricValue(value: number, metricName: string): string {
  if (metricName.endsWith("_pct")) return `${value.toFixed(1)}%`;
  if (metricName.endsWith("_ms")) return `${Math.round(value)} ms`;
  return String(Number(value.toFixed(2)));
}

// Fixed locale and time zone: the server and the browser must render the
// same text, or React reports a hydration mismatch.
const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const formatUtcTime = (iso: string | number) => TIME.format(new Date(iso));
export const formatUtcDay = (iso: string | number) => DAY.format(new Date(iso));
/** "24 Dec 2026, 09:48 UTC". Use this instead of toLocaleString(), which differs between server and browser. */
export const formatUtcDateTime = (iso: string) => `${DATE.format(new Date(iso))}, ${formatUtcTime(iso)} UTC`;

export function minutesBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 60_000);
}

export function plural(n: number, unit: string): string {
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}
