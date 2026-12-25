import type { Incident } from "@/lib/alerts-client";
import { describeLimit, formatDuration, formatMetricValue, minutesBetween, plural } from "@/lib/metric-format";

export type StoryStep = { key: string; at: number; label: string; detail: string; tone: "release" | "bad" | "good"; /** Short text beside the chart marker. */ markerLabel?: string };

const WENT_WRONG: Record<string, string> = {
  error_rate_pct: "started failing",
  p95_latency_ms: "slowed down",
};

/** The alert in one sentence. States timing, never cause: that is all the data can show. */
export function headline({ alert, impact }: Incident): string {
  const what = `${alert.serviceName} ${WENT_WRONG[alert.metricName] ?? "crossed a limit"}`;
  if (!impact.breach) return `${what}`;
  if (!impact.suspect) return `${what}, with no release in the hour before`;
  const gap = minutesBetween(impact.suspect.deployedAt, impact.breach.startedAt);
  return `${what} ${gap < 1 ? "right" : plural(gap, "minute")} after ${impact.suspect.version} shipped`;
}

export function releaseStep(release: { version: string; deployedAt: string }, environment: string): StoryStep {
  return { key: "release", at: Date.parse(release.deployedAt), label: `${release.version} ships`, detail: `to ${environment}`, markerLabel: release.version, tone: "release" };
}

export function storySteps({ alert, impact }: Incident): StoryStep[] {
  const { breach, suspect, followUp } = impact;
  if (!breach) return [];
  const show = (v: number) => formatMetricValue(v, alert.metricName);
  const steps: StoryStep[] = [];
  if (suspect) {
    steps.push(releaseStep(suspect, alert.environmentName));
  }
  steps.push({
    key: "breach",
    at: Date.parse(breach.startedAt),
    label: alert.metricName === "error_rate_pct" ? "Requests start failing" : "Limit crossed",
    detail: breach.baseline === null ? `up to ${show(breach.worst)}` : `from ${show(breach.baseline)} to ${show(breach.worst)}`,
    tone: "bad",
  });
  steps.push({
    key: "alert",
    at: Date.parse(alert.firedAt),
    label: "Alert opens",
    detail: `${describeLimit(alert.rule, alert.metricName)} for ${formatDuration(alert.rule.durationSeconds)}`,
    tone: "bad",
  });
  if (followUp) {
    steps.push({
      key: "followUp",
      at: Date.parse(followUp.deployedAt),
      label: followUp.isRollback ? `Rolled back to ${followUp.version}` : `${followUp.version} ships`,
      detail: `${plural(minutesBetween(breach.startedAt, followUp.deployedAt), "minute")} into the problem`,
      markerLabel: followUp.isRollback ? "Rollback" : followUp.version,
      tone: "release",
    });
  }
  if (breach.endedAt) {
    steps.push({ key: "recovered", at: Date.parse(breach.endedAt), label: "Back to normal", detail: `after ${plural(minutesBetween(breach.startedAt, breach.endedAt), "minute")}`, tone: "good" });
  }
  return steps.sort((a, b) => a.at - b.at);
}
