import type { AlertComparator } from "@opslens/shared-types";

/** Plain-language names for the metrics the demo fleet reports. Unknown metrics keep their own name. */
const METRIC_LABEL: Record<string, string> = {
  error_rate_pct: "Error rate",
  p95_latency_ms: "Response time (p95)",
};

export function metricLabel(name: string): string {
  return METRIC_LABEL[name] ?? name;
}

const METRIC_MEANING: Record<string, string> = {
  error_rate_pct: "The share of requests that failed.",
  p95_latency_ms: "95 out of 100 requests were answered at least this fast.",
};

/** One sentence for someone who has never seen this metric, or undefined for an unknown one. */
export function metricMeaning(name: string): string | undefined {
  return METRIC_MEANING[name];
}

/** A configured limit, shown as written in the rule: "5%", not the "5.0%" a measured value gets. */
export function formatLimit(threshold: number, metricName: string): string {
  if (metricName.endsWith("_pct")) return `${threshold}%`;
  if (metricName.endsWith("_ms")) return `${threshold} ms`;
  return String(threshold);
}

const COMPARATOR_WORDS: Record<AlertComparator, string> = { gt: "above", gte: "at or above", lt: "below", lte: "at or below" };

/** "above 5%" */
export function describeLimit(rule: { comparator: AlertComparator; threshold: number }, metricName: string): string {
  return `${COMPARATOR_WORDS[rule.comparator]} ${formatLimit(rule.threshold, metricName)}`;
}

/** "3 minutes", or seconds when it is not a whole number of minutes. */
export function formatDuration(seconds: number): string {
  return seconds % 60 === 0 ? plural(seconds / 60, "minute") : plural(seconds, "second");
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
