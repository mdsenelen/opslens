"use client";

import { useContext, useEffect, useState } from "react";
import { getLatestIncident, type Incident } from "@/lib/alerts-client";
import { isApiError } from "@/lib/api-client";
import { RefreshSignal } from "@/lib/refresh-signal";
import { IncidentStory } from "./incident-story";

/** The newest incident, kept current. A failed refresh keeps the one on screen. */
export function LatestIncident({ initial }: { initial: Incident | null }) {
  const [incident, setIncident] = useState(initial);
  const signal = useContext(RefreshSignal);

  useEffect(() => {
    if (signal === 0) return;
    let cancelled = false;
    void getLatestIncident().then((result) => {
      if (!cancelled && result && !isApiError(result)) setIncident(result);
    });
    return () => {
      cancelled = true;
    };
  }, [signal]);

  return incident && <IncidentStory key={incident.alert.id} incident={incident} showAlertLink />;
}
