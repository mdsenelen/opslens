# OpsLens: case study

![The metric chart: Payments API error rate in production, with the v2.14.0 deployment marker just before the spike and the alert threshold overlaid](screenshots/metric-chart.png)

## The problem

A small platform team gets an alert. The first question is almost always the
same: did something we shipped cause this? Answering it usually means four
browser tabs: the alerting tool, a metrics dashboard, the deploy log, and the
service catalogue, lined up by hand on timestamps.

OpsLens answers that one question for a small fleet. It shows which service
is in trouble, the metric that crossed its threshold in a given environment,
and the deployments in the same window, drawn on the same chart. It is
deliberately not a general observability platform: no log search, no
tracing, no query language, no multi-tenant auth.

## The demo path

The seed builds one deterministic scenario every time it runs. Payments API's
error rate in production jumps from about 2% to about 9% four
minutes after `v2.14.0` ships, crosses the alert's `> 5%` rule, and an alert opens.

1. **Fleet overview.** The incident as a story that can be replayed, then all four services; Payments API is the one with an active alert.
2. **Service detail.** Its metrics, each with the environments it has data in.
3. **Metric chart.** `error_rate_pct` in production: the spike, a dashed marker labelled `v2.14.0` just before it, and the threshold as a dotted line.
4. **Alert detail.** The rule ("Error rate above 5% for 3 minutes"), when it fired, and a link back to the chart centred on the alert.

The walk is also the main Playwright test, run once with the mouse and once
keyboard-only.

| Fleet overview | Alert detail |
| --- | --- |
| ![Fleet overview with summary tiles and the service table](screenshots/fleet-overview.png) | ![Alert detail with status, rule, and an Investigate panel](screenshots/alert-detail.png) |

## Decisions, and what was rejected

Each of these is written up in full in [`docs/spec/`](spec/00-overview.md),
the planning blueprint written before most of the code.

**Fastify over NestJS.** Five resources with no cross-module dependencies
do not need a DI container. A `routes → SQL` layout per module, with
`eslint-plugin-boundaries` stopping modules from importing each other, gives
the same separation with less to explain.

**Raw SQL with `pg` and `node-pg-migrate` over an ORM.** The interesting
queries (the open-alert dedup index, time-bounded point reads, pagination
with an explicit sort allowlist) are easier to review, `EXPLAIN`, and
defend as SQL than as ORM calls.

**The practice run has no endpoint.** On the landing page a visitor can ship
a bad release and roll it back. The obvious version, a public POST that
writes an incident, was rejected: it needs rate limits, clean-up and a way to
keep visitors' incidents apart, and it fails while the free server sleeps.
Instead the alert code moved to `@opslens/alert-rules`, and the run happens in
the browser with made-up traffic. One second stands for one minute, so the
3-minute rule is kept and the alert still opens about 5 seconds after the
release.

**One set of zod schemas for both apps.** `@opslens/shared-types` holds the
wire contracts. Fastify validates requests and responses with them, and the
web client parses every response with the same schemas. Adding `metricId` to
the alert detail this phase meant editing the schema first; the compiler then
pointed at every place that needed to change.

**uPlot over ECharts or Recharts.** The only chart is a time series of at
most 1,000 points. uPlot is small and canvas-based, and it is updated
imperatively. The chart component creates its instance once and only ever
calls `setData`/`redraw` afterwards. A regression test fails if the
constructor runs a second time.

**A hand-rolled `useApiResource` over TanStack Query.** Every screen has the
same four states: loading, error with retry, empty with a reason, and ready.
Writing that state machine once, and testing it, was the point. A query
cache would have hidden it.

**Server-Sent Events over WebSockets.** Updates only flow from server to
browser. SSE gives reconnection for free and needs no extra protocol.

**URL search params as filter state.** An investigation is a link: the
environment, filters, and time range all survive a refresh and can be
pasted into a ticket.

**Live data as a pure function of time.** The hosted demo writes its own
data every minute (`SIMULATION_ENABLED=true`). Every value, deployment and
incident is computed from the timestamp alone, and alerts still come only
from the real evaluator reading those points. The free API host stops idle
services, so being stateless is what makes that workable: on start, the API
writes the exact minutes it missed and replays the evaluator over any
incident in that gap. Rejected: re-running the seed on a schedule (the lines
would move, but no alert would ever fire live); a random walk like the
seed's (it needs the previous value, so a gap cannot be filled
consistently); a separate ingestion endpoint and worker process (a second
service to host and secure for a demo that has no real data source).
Locally, and in the E2E suite, the simulation stays off and the seed's
fixed scenario is unchanged.

**The answer comes first, not the dashboard.** The first version opened on a
table of four services and left the visitor to find the spike and the
deployment marker beside it. Now the API matches the release to the alert and
the landing page states the result in a sentence. Two choices matter there.
The gap is measured from the first reading past the limit, not from when the
alert opened, because a rule only fires after several bad minutes. And the
wording is about timing ("4 minutes after"), because timing is all the data
shows. The landing chart is plain SVG, so it is in the first HTML the server
sends; uPlot stays on the investigation chart.

**CSS Modules and design tokens, no component library.** The visual layer is
one token set in `globals.css` with a separate dark-mode block, and six small
primitives (`PageHeader`, `Panel`, `Sparkline`, `LiveIndicator`,
`NavLink`, `DataTable`). The chart reads the same tokens, so it follows the
theme.

## Evidence

Everything below comes from a run that actually happened. Method and machine
are recorded in the linked reports.

**Live simulation.** On an empty local database, the API's first tick
wrote 24 hours of data (13,824 points and 40 deployments) and replayed 88
evaluations, producing 16 resolved alerts for the 8 incidents in that
window, 860 ms after start. An integration test fails if the replay is
removed.

**Performance** ([report](performance-report.md)).
- The services environment filter does a full `metric_points` scan: 6.0 ms
  at the real 13,840 rows, 64.7 ms at 10x, 223.5 ms at 100x. It was left
  alone, because 6 ms is not a problem at this scale. The fix it would
  justify is recorded for when it becomes one.
- In a production build, the 58.5 KB (uncompressed) uPlot chunk loads on the
  metric chart route and on none of the other five.
- Table virtualisation was not added: every list endpoint caps pages at 100
  rows, so there is nothing for it to solve.

**Accessibility** ([report](accessibility-report.md)).
- Two automated checks are part of the Playwright suite: a keyboard-only
  pass through the demo path, and axe scans (WCAG 2 A/AA rules) of all six
  screens in both light and dark mode. The CI workflow runs that suite on
  every pull request. All 11 E2E tests passed locally, and the `e2e` job
  passed on [pull request #2](https://github.com/mdsenelen/opslens/pull/2).
- A one-off axe sweep also covered phone width (24 scans across the six
  screens, light and dark, desktop and phone, 0 violations). It is not part
  of the suite and does not run in CI.
- The chart has a text summary and an opt-in data table. Every status badge
  pairs its color with an icon and a word.
- Live updates are announced through a throttled, polite live region.
- No conformance claim is made, and no screen-reader session was run.

**Bugs that tests or measurement found, not users.**
- *CORS on the SSE stream.* The realtime route hijacks the socket, which
  skips Fastify's CORS hook, so every cross-origin browser connection failed
  and retried forever. The reconnection E2E test found it. `app.inject()`
  can't reproduce it, so the regression test runs a real listening server.
- *A shared-database race in the integration suite.* Two test files
  truncated and re-seeded the same database in parallel. A probe reproduced
  it 140 times in 300, and running the suite serially fixed it.
- *The demo alert resolved itself.* The seed inserted the alert as
  "firing", but the spike had ended hours before seed time. A minute after
  the API started, the evaluator correctly resolved it, and the last step of
  the demo showed "resolved". E2E never noticed, because the suite finishes
  inside that first minute. The alert is now seeded as acknowledged, which
  the evaluator by design never auto-resolves.
- *Browser requests went to localhost.* The web app's API client read only
  `OPSLENS_API_URL`, a variable Next.js never exposes to the browser, so
  every client-side fetch fell back to `localhost:4000`. Locally the API
  really is there, which hid it; deployed, every filter and refresh would
  have called the visitor's own machine. It showed up as CORS errors when a
  production build was pointed at an API on another port, before the first
  deploy. A unit test now pins which URL each side uses.
- *The "24h" chart showed 8 hours.* The client never passed `limit`, so
  the API's default of 500 points applied. The chart now requests the
  maximum and says so in text when a window is still larger than one
  request returns.

## Where the build diverged from the plan

The spec is frozen as written, so these differences stay visible on purpose.

- **The SSE stream carries alert status changes, not metric points.** The
  plan had new points pushed into open charts. In the build, REST stays the
  source of truth and the stream only says "this alert changed". The client
  refetches what that affects. That is fewer moving parts, and an event that
  arrives out of order is fixed by the next fetch.
- **Local Postgres runs on Homebrew, not Docker.** Docker did not run on
  the development machine. `docker-compose.yml` is kept as the reference,
  and CI uses the same `postgres:16-alpine` image.
- **The seeded alert is acknowledged, not firing**, for the reason above.

## Limits, stated plainly

- **All data is simulated.** Nothing ingests real metrics. The hosted demo
  generates its data on a fixed schedule; a local seeded database stops
  growing after the seed runs, unless the simulation is turned on.
- **One request is 1,000 points.** At production's one-point-per-minute
  cadence, that is about 16 hours. Longer windows show their most recent
  part, with a notice. Server-side downsampling is the real fix and was not
  built.
- **Single-process evaluator and simulation.** Both run on a `setInterval`
  in the API process, with no coordination between instances. Two API
  instances would write every simulated point twice.
- **Read-mostly.** There is no write UI: alerts can't be acknowledged from
  the browser, and rules can't be edited.
- **No auth**, by scope.

At real scale, the first things to change would be the services filter
query (the measurement above already shows the trend), ingestion and
downsampling for `metric_points`, and moving the evaluator out of the API
process.
