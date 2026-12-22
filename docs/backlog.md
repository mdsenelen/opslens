# Backlog

What would make the demo clearer or stronger next, in order. The
`/visitor-review` skill (`.claude/skills/visitor-review`) works from this
list, and `/loop /visitor-review` repeats it.

1. **Let visitors break it themselves.** A "Ship a bad release" button that
   starts an incident and lets the visitor watch the alert open. It needs
   the first write endpoint, a rate limit and a way to keep one visitor's
   incident from confusing another. The simulation is a pure function of
   time today, so this needs a design decision first.
2. **Plain names on the inner screens.** The landing page says "Error rate";
   the service, alert and chart screens still say `error_rate_pct` and
   `gt 5 for 180s`.
3. **Point out the matched release on the deployments list.** The API can
   already match an alert to a release, but the list does not show which
   releases were followed by one.
4. **A short recording in the README** of the incident replay.
