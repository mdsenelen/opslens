import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header/page-header";
import { Panel } from "@/components/panel/panel";
import styles from "./about.module.css";

export const metadata: Metadata = { title: "How it works" };

const REPO = "https://github.com/mdsenelen/opslens";

const DECISIONS = [
  { title: "The practice run has no server", why: "Break it yourself runs in your browser with the same alert code as the API. A public button that writes data would need limits against abuse, and visitors would see each other's incidents." },
  { title: "Show saved data first, live data second", why: "The free server sleeps when nobody visits. The first page shows the last good answer at once and replaces it when the server is awake." },
  { title: "Live updates over Server-Sent Events, not WebSockets", why: "Updates only travel from server to browser, and the browser reconnects by itself." },
  { title: "Hand-written SQL, not an ORM", why: "The interesting queries, such as matching a release to an alert, are easier to review and measure as SQL." },
  { title: "One set of schemas for both apps", why: "The API validates its answers and the web app checks them against the same definitions, so the two cannot drift apart." },
  { title: "Filters live in the URL", why: "Any view can be refreshed, bookmarked or pasted into a ticket." },
];

export default function AboutPage() {
  return (
    <div className={styles.page}>
      <PageHeader
        title="How it works"
        description="When something breaks, the first question is usually whether the latest release caused it. OpsLens puts the alert, the metric and the release on one timeline to answer that."
      />

      <ol className={styles.flow}>
        <li>
          <h2>Data arrives</h2>
          <p>Every minute, each service reports its error rate and response time. Releases are recorded as they ship.</p>
        </li>
        <li>
          <h2>An alert opens</h2>
          <p>Each metric has a limit. If every reading stays past it for a few minutes, an alert opens and appears on screen without a reload.</p>
        </li>
        <li>
          <h2>The release is matched</h2>
          <p>OpsLens finds the minute the problem really began, then looks back up to an hour for the release that went out just before.</p>
        </li>
      </ol>

      <div className={styles.columns}>
        <Panel title="What is simulated">
          <p>
            The online shop, its traffic and its releases. On the hosted demo a bad release ships every three hours, is rolled back, and a healthy release follows, so not
            every release is guilty. In Break it yourself, only the traffic is made up.
          </p>
        </Panel>
        <Panel title="What is real">
          <p>The database, the API, the alert detection, the matching and the live updates. Nothing in the demo script opens an alert: the detector reads the numbers and decides.</p>
        </Panel>
      </div>

      <Panel title="Choices behind it">
        <dl className={styles.decisions}>
          {DECISIONS.map((d) => (
            <div key={d.title}>
              <dt>{d.title}</dt>
              <dd>{d.why}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <p className={styles.links}>
        <a href={`${REPO}/blob/main/docs/case-study.md`}>Read the case study</a>
        <a href={REPO}>Source code on GitHub</a>
      </p>
    </div>
  );
}
