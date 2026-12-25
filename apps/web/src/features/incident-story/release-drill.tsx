"use client";

import { useEffect, useId, useState } from "react";
import { minutesBetween, plural } from "@/lib/metric-format";
import { AUTO_ROLLBACK_AT, BAD_VERSION, GOOD_VERSION, LAST_MINUTE, PEAK, RULE, runDrill, type DrillPhase } from "./drill";
import { IncidentPlot } from "./incident-plot";
import { headline, releaseStep, storySteps } from "./story";
import { StorySteps } from "./story-steps";
import styles from "./incident-story.module.css";

/** One second on the page is one minute in the shop. The alert rule still needs its full 3 minutes. */
const MS_PER_MINUTE = 1_000;
const STEP_COUNT = 5;

type Run = { startedAt: number; minute: number; rolledBackAt: number | null };

const ACTION: Record<DrillPhase | "idle", string> = {
  idle: "Ship a bad release",
  shipped: "Watching the numbers…",
  failing: "Watching the numbers…",
  alerting: `Roll back to ${GOOD_VERSION}`,
  rolledBack: "Rolling back…",
  done: "Try it again",
};

/** Lets a visitor cause an incident and end it. See drill.ts for what is real in it. */
export function ReleaseDrill() {
  const headingId = useId();
  const [run, setRun] = useState<Run | null>(null);
  const drill = runDrill(run?.startedAt ?? 0, run?.minute ?? 0, run?.rolledBackAt ?? null);
  const phase = run ? drill.phase : "idle";
  const isRunning = phase !== "idle" && phase !== "done";

  useEffect(() => {
    if (!isRunning) return;
    const timer = setInterval(() => {
      setRun((r) => {
        if (!r) return r;
        const minute = r.minute + 1;
        return { ...r, minute, rolledBackAt: r.rolledBackAt ?? (minute >= AUTO_ROLLBACK_AT ? minute : null) };
      });
    }, MS_PER_MINUTE);
    return () => clearInterval(timer);
  }, [isRunning]);

  const act = () => {
    if (phase === "alerting") setRun((r) => r && { ...r, rolledBackAt: r.minute });
    else if (!isRunning) setRun({ startedAt: Math.floor(Date.now() / 60_000) * 60_000, minute: 0, rolledBackAt: null });
  };

  const { incident, points } = drill;
  const breach = incident?.impact.breach ?? null;
  const startedAt = run?.startedAt ?? 0;
  const shipped = releaseStep({ version: BAD_VERSION, deployedAt: new Date(startedAt).toISOString() }, "production");
  const steps = !run ? [] : incident ? storySteps(incident) : [shipped];
  const isWaiting = phase === "shipped" || phase === "failing" || phase === "rolledBack";

  const message: Record<DrillPhase | "idle", string> = {
    idle: `You are on call for the shop's checkout. Put ${BAD_VERSION} live, see what the alert tells you, then decide what to do. One second here is one minute in the shop.`,
    shipped: `${BAD_VERSION} is live. Everything still looks normal.`,
    failing: "Checkout requests are failing. The alert opens once the error rate has stayed above 5% for 3 minutes, so a short blip wakes nobody up.",
    alerting: incident ? `Alert: ${headline(incident)}. Roll it back?` : "",
    rolledBack: breach?.endedAt ? "The errors have stopped." : `${GOOD_VERSION} is going back out. Waiting for the errors to stop.`,
    done: breach?.endedAt
      ? `Checkout failed for ${plural(minutesBetween(breach.startedAt, breach.endedAt), "minute")}. ${
          run?.rolledBackAt === AUTO_ROLLBACK_AT ? "A colleague rolled it back in the end." : "You knew which release to roll back without opening a log."
        }`
      : "",
  };

  return (
    <section id="try-it" className={styles.story} aria-labelledby={headingId}>
      <div className={styles.drillIntro}>
        <h2 id={headingId}>Break it yourself</h2>
        <p role="status">{message[phase]}</p>
        <button type="button" className={`${styles.replay} ${phase === "alerting" ? styles.urgent : ""}`} aria-disabled={isWaiting} onClick={act}>
          {ACTION[phase]}
        </button>
      </div>

      <div>
        <IncidentPlot
          metricName="error_rate_pct"
          rule={RULE}
          points={points}
          index={points.length - 1}
          end={startedAt + LAST_MINUTE * 60_000}
          top={PEAK}
          breach={breach}
          markers={steps.filter((s) => s.tone === "release")}
          isIdle={!run}
        />
      </div>

      {run && <StorySteps steps={steps} now={startedAt + run.minute * 60_000} columns={STEP_COUNT} />}

      <p className={styles.drillNote}>
        This runs in your browser and only you see it. The traffic is made up; the alert is decided by the same code the server uses.
      </p>
    </section>
  );
}
