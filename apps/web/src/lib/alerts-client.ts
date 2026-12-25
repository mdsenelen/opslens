import {
  alertDetailSchema,
  alertImpactSchema,
  alertListItemSchema,
  alertListQuerySchema,
  paginatedSchema,
} from "@opslens/shared-types";
import type { z } from "zod";
import { fetchApi, isApiError, toQueryString, type ApiError } from "./api-client";

export type AlertListItem = z.infer<typeof alertListItemSchema>;
export type AlertDetail = z.infer<typeof alertDetailSchema>;

export type AlertImpact = z.infer<typeof alertImpactSchema>;

// Derived from the API's own query schema (output side, so defaults are
// optional here and numbers stay numbers), not hand-copied: a new filter or
// sort key there reaches this type without a second edit.
export type AlertListQuery = Partial<z.output<typeof alertListQuerySchema>>;

const alertListResponseSchema = paginatedSchema(alertListItemSchema);
export type AlertListResponse = z.infer<typeof alertListResponseSchema>;

export async function getAlerts(query: AlertListQuery = {}, init?: RequestInit): Promise<AlertListResponse | ApiError> {
  return fetchApi(`/api/alerts${toQueryString(query)}`, alertListResponseSchema, init);
}

export async function getAlert(alertId: string, init?: RequestInit): Promise<AlertDetail | ApiError> {
  return fetchApi(`/api/alerts/${alertId}`, alertDetailSchema, init);
}

export async function getAlertImpact(alertId: string, init?: RequestInit): Promise<AlertImpact | ApiError> {
  return fetchApi(`/api/alerts/${alertId}/impact`, alertImpactSchema, init);
}

export type Incident = { alert: AlertDetail; impact: AlertImpact };

/** An alert with what it lines up with: both halves, or the first error. */
export async function getIncident(alertId: string, init?: RequestInit): Promise<Incident | ApiError> {
  const [alert, impact] = await Promise.all([getAlert(alertId, init), getAlertImpact(alertId, init)]);
  if (isApiError(alert)) return alert;
  if (isApiError(impact)) return impact;
  return { alert, impact };
}

/** The newest critical production alert, or null if there has never been one. */
export async function getLatestIncident(init?: RequestInit): Promise<Incident | ApiError | null> {
  const alerts = await getAlerts({ environment: "production", severity: "critical", limit: 1 }, init);
  if (isApiError(alerts)) return alerts;
  const newest = alerts.items[0];
  return newest ? getIncident(newest.id, init) : null;
}
