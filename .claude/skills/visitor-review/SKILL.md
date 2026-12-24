---
name: visitor-review
description: One round of improving the OpsLens demo as a first-time visitor sees it. Opens the running app, finds the one thing that confuses most, fixes it, proves it and commits. Use for "review the demo", "polish the site", or on repeat with /loop /visitor-review.
---

# One visitor-review round

Fix one thing per round. A round that finds nothing worth fixing is a valid result.

1. **Look.** Start the API and web app against a seeded database (README, "Running it locally"). With Playwright, screenshot `/`, `/alerts`, one alert, `/deployments`, one metric chart and `/about` at 1360 px and 390 px wide, in light and dark. Look at every image.
2. **Judge as a stranger.** Give each screen five seconds:
   - What is this, and who is it for?
   - What just happened, and is it still happening?
   - What should I click next?
   - Is any word, number or name unexplained?
   - Is anything cut off, overlapping, empty or slow?
3. **Pick one.** The problem that would lose the most visitors, not the easiest. Check `docs/backlog.md` first; if a listed item is worse than what you saw, take that. Anything needing a new dependency, a new screen or a change to a decision in `docs/case-study.md` goes to the backlog as a proposal instead.
4. **Fix it** within the layer rules, with a test that would have caught it.
5. **Prove it.** Lint, typecheck, unit tests, the Playwright suite (in a cloud session, set `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium`), and a new screenshot of the same screen. Report only what ran.
6. **Record it.** One commit on a feature branch, never `main`. Update `docs/backlog.md`: remove what is done, add what you saw and left. Do not push unless asked.

Stop the loop when two rounds in a row find nothing worth fixing. Never invent numbers, users or testimonials to make a screen look fuller.
