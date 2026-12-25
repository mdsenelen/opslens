# Deploying the live demo

The hosted demo is three free services:

| Part | Host | Config in this repo |
| --- | --- | --- |
| Postgres | [Neon](https://neon.tech) | none (created in the dashboard) |
| API (Fastify) | [Render](https://render.com) | `render.yaml` |
| Web (Next.js) | [Vercel](https://vercel.com) | `apps/web/vercel.json` |

With `SIMULATION_ENABLED=true` the API writes its own data every minute, so
nothing needs seeding. Its start command runs the migrations and
`bootstrap` (services, metrics and alert rules, never deletes anything),
then starts the server, which fills in the last 24 hours on first boot.

Order matters a little: the API needs the database URL, the web app needs
the API URL, and the API's CORS setting needs the web app's URL.

## 1. Database (Neon)

1. Create a project. Pick a region near the API (Frankfurt if you keep
   `region: frankfurt` in `render.yaml`).
2. Copy the connection string. Use the **direct** one rather than the
   pooled one, and keep `?sslmode=require` at the end.

## 2. API (Render)

1. **New > Blueprint**, connect the GitHub repository, and select
   `render.yaml`.
2. Fill in the two variables it asks for:
   - `DATABASE_URL`: the Neon connection string.
   - `WEB_ORIGIN`: for now, `https://example.com`. You will set the real
     value in step 4, once Vercel has given you a URL.
3. Deploy, then open `https://<your-service>.onrender.com/api/ping`. It
   should answer with `"message":"opslens api is up"`. The deploy log should include
   `Bootstrap: 4 services, 8 metrics, 8 new alert rules.` and, shortly
   after start, `simulation caught up`.

## 3. Web (Vercel)

1. **Add New > Project**, import the repository.
2. Set **Root Directory** to `apps/web`. The install and build commands
   come from `apps/web/vercel.json`.
3. Add two environment variables, both set to the Render URL with no
   trailing slash (for example `https://opslens-api.onrender.com`):
   - `NEXT_PUBLIC_OPSLENS_API_URL`, used by the browser.
   - `OPSLENS_API_URL`, used by server rendering.
4. Deploy. `NEXT_PUBLIC_` values are baked in at build time, so changing
   them later needs a redeploy.

## 4. Connect the two

In Render, set `WEB_ORIGIN` to the Vercel production URL (for example
`https://opslens.vercel.app`, no trailing slash) and redeploy. It is the
only origin the API accepts, for normal requests and for the live SSE
stream.

## 5. How the site opens while the API sleeps

The landing page asks for its data with `savedCopy()`
(`apps/web/src/lib/api-client.ts`): Next.js answers with the last good
response and fetches a newer one in the background. When the API answers
the browser, the page replaces the saved numbers with live ones. Until then
the badge says so. This is on when `VERCEL` is set, or locally with
`OPSLENS_SAVED_COPY=1`. Other pages still wait for the API and show the
loading screen.

Measured on 25 December 2026 with a local production build and a proxy that
held every API request for 20 seconds: the incident appeared after 0.6 s
with the saved copy and after 20.2 s without it (one run each). The hosted
page took 43.7 s on its first request that day, before this change.

`vercel.json` runs the server rendering in Frankfurt (`fra1`), next to the
API. Vercel's default is Washington, D.C., which sent every API call across
the Atlantic.

## 6. Optional: keep the API awake

Render's free tier stops the API after about 15 idle minutes, and the
next visitor waits while it starts (often around a minute). Nothing is
lost while it sleeps: on start it writes the minutes it missed and
replays the alert evaluator over any incident in that gap.

`.github/workflows/keep-demo-awake.yml` pings the API to make that wait
rarer, then opens the site to renew the saved copy. It uses this project's own Render URL; for another deployment, set
the repository variables `DEMO_API_URL` and `DEMO_SITE_URL` and change the repository name in the
workflow. GitHub runs scheduled workflows late or skips them, so this does
not guarantee an awake API. An external uptime monitor that requests
`/api/ping` every 10 minutes is more dependable. Check Render's current
free-tier terms before relying on either.

## What visitors will see

Times are UTC. Every 3 hours (00:00, 03:00, 06:00, ...) one service, in
rotation, has an incident:

| Minute into the period | What happens |
| --- | --- |
| -0:20 | the new release reaches staging, which stays healthy |
| 0:40 | the release ships to production |
| 0:44 | error rate and p95 latency spike |
| about 0:47 and 0:49 | the error-rate and latency alerts fire (180 s and 300 s rules) |
| 0:57 | rollback to the previous release |
| 0:59 | metrics recover; both alerts resolve on the next evaluation |
| 1:50 | a different service ships a healthy release |

Outside those windows the fleet overview shows no active alerts. The
**Alerts** page always has the recent incidents: open one and use
**Open the metric chart**.

## Troubleshooting

- **The page says it could not load data, with a Retry button.** The API
  was probably asleep. Retry after a minute.
- **Browser console shows CORS errors.** `WEB_ORIGIN` on Render does not
  exactly match the address in the browser bar (scheme, no trailing
  slash). Preview deployments have different URLs and are not allowed.
- **Requests go to `localhost:4000`.** `NEXT_PUBLIC_OPSLENS_API_URL` was
  missing when Vercel built the app. Set it and redeploy.
