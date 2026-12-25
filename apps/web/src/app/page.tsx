import type { EnvironmentName } from "@opslens/shared-types";
import type { Metadata } from "next";
import { FleetOverview } from "@/features/fleet-overview/fleet-overview";
import { LatestIncident } from "@/features/incident-story/latest-incident";
import { ReleaseDrill } from "@/features/incident-story/release-drill";
import { getLatestIncident } from "@/lib/alerts-client";
import { isApiError, savedCopy } from "@/lib/api-client";
import { getServiceHealth, getServices } from "@/lib/services-client";

// A per-route title (docs/spec/11-accessibility.md's focus-management-on-
// navigation requirement) so Next's built-in route announcer has a real
// page name to announce instead of every route sharing the root "OpsLens"
// title. Absolute, because the layout's "· OpsLens" template does not apply
// to the page in its own segment, and this is the title people see in search
// results and shared links.
export const metadata: Metadata = { title: { absolute: "OpsLens: did a release just break something?" } };

export default async function Home({ searchParams }: { searchParams: Promise<{ q?: string; environment?: string }> }) {
  const params = await searchParams;
  const [initialData, initialHealth, incident] = await Promise.all([
    getServices({ q: params.q, environment: params.environment as EnvironmentName | undefined }, savedCopy()),
    getServiceHealth(savedCopy()),
    getLatestIncident(savedCopy()),
  ]);
  // Composed here because one feature may not import another. If the story
  // cannot load, the fleet table below reports the API error on its own.
  const story = (
    <>
      <LatestIncident initial={isApiError(incident) ? null : incident} />
      <ReleaseDrill />
    </>
  );
  return <FleetOverview initialData={initialData} initialHealth={initialHealth} story={story} />;
}
