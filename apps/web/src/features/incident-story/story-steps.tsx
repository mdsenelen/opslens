import type { CSSProperties } from "react";
import { formatUtcTime } from "@/lib/metric-format";
import type { StoryStep } from "./story";
import styles from "./incident-story.module.css";

export function StorySteps({ steps, now, columns = steps.length }: { steps: StoryStep[]; now: number; columns?: number }) {
  return (
    <ol className={styles.steps} style={{ "--steps": columns } as CSSProperties}>
      {steps.map((step) => (
        <li key={step.key} className={`${styles.step} ${styles[step.tone]}`} data-reached={step.at <= now}>
          <time dateTime={new Date(step.at).toISOString()}>{formatUtcTime(step.at)}</time>
          <strong>{step.label}</strong>
          <span>{step.detail}</span>
        </li>
      ))}
    </ol>
  );
}
