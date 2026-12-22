import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiError } from "@/lib/api-client";
import { useRealtimeAlerts } from "@/lib/realtime-client";
import { getServices, type ServiceListItem, type ServiceListResponse } from "@/lib/services-client";
import { renderWithNavigation } from "@/test/mock-navigation";
import { FleetOverview } from "./fleet-overview";

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(),
  usePathname: vi.fn(),
  useSearchParams: vi.fn(),
}));

vi.mock("@/lib/services-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/services-client")>();
  return { ...actual, getServices: vi.fn(), getServiceHealth: vi.fn(async () => ({ items: [] })) };
});

vi.mock("@/lib/realtime-client", () => ({ useRealtimeAlerts: vi.fn(() => "open"), useConnectionAnnouncements: vi.fn() }));

const mockedGetServices = vi.mocked(getServices);
const mockedUseRealtimeAlerts = vi.mocked(useRealtimeAlerts);

function service(overrides: Partial<ServiceListItem> = {}): ServiceListItem {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    name: "payments-api",
    slug: "payments-api",
    description: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    activeAlertCount: 0,
    ...overrides,
  };
}

function response(items: ServiceListItem[]): ServiceListResponse {
  return { items, page: 1, limit: 25, total: items.length };
}

const networkError: ApiError = { kind: "network", message: "fetch failed" };

// Priority 1 from docs/spec/09-testing.md: the loading/error/empty/ready
// state machine every fetch-backed screen shares — this is the screen most
// likely to silently regress, per that doc's own risk ranking.
describe("FleetOverview", () => {
  beforeEach(() => {
    mockedGetServices.mockReset();
  });

  it("renders the ready state as a linked table row when data is present", () => {
    renderWithNavigation(<FleetOverview initialData={response([service({ activeAlertCount: 2 })])} />);

    expect(screen.getByRole("cell", { name: "payments-api" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "payments-api" })).toHaveAttribute("href", "/services/11111111-1111-1111-1111-111111111111");
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("pairs a nonzero alert count with an aria-hidden icon, not color alone (docs/spec/11-accessibility.md)", () => {
    renderWithNavigation(<FleetOverview initialData={response([service({ activeAlertCount: 3 })])} />);
    const cell = screen.getByRole("cell", { name: "3" });
    expect(cell.querySelector('[aria-hidden="true"]')).toBeInTheDocument();
  });

  it("renders a zero alert count as plain text with no icon badge", () => {
    renderWithNavigation(<FleetOverview initialData={response([service({ activeAlertCount: 0 })])} />);
    const cell = screen.getByRole("cell", { name: "0" });
    expect(cell.querySelector('[aria-hidden="true"]')).not.toBeInTheDocument();
  });

  it("shows each service's latest values and last release, and says so when there are none", () => {
    const health = {
      items: [
        {
          serviceId: service().id,
          metrics: [{ metricId: "m1", name: "error_rate_pct", unit: "percent", threshold: 5, latest: 0.42, buckets: [0.4, 9, 0.4] }],
          lastDeployment: { id: "d1", version: "v2.14.0", deployedAt: "2026-01-01T09:40:00.000Z" },
        },
      ],
    };
    renderWithNavigation(<FleetOverview initialData={response([service()])} initialHealth={health} />);
    expect(screen.getByRole("cell", { name: "0.4%" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "v2.14.0 1 Jan, 09:40 UTC" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "No data" })).toBeInTheDocument(); // latency was not reported
  });

  it("renders the empty state when the filtered list has no items", () => {
    renderWithNavigation(<FleetOverview initialData={response([])} />);
    expect(screen.getByText("No services match these filters.")).toBeInTheDocument();
  });

  it("renders the error state from the initial fetch, and recovers on retry", async () => {
    const user = userEvent.setup();
    mockedGetServices.mockResolvedValueOnce(response([service()]));

    renderWithNavigation(<FleetOverview initialData={networkError} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Can't reach the API — fetch failed.");

    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(screen.getByRole("cell", { name: "payments-api" })).toBeInTheDocument());
  });

  it("shows a loading state while a filter-triggered refetch is in flight", async () => {
    const user = userEvent.setup();
    let resolveFetch!: (value: ServiceListResponse) => void;
    mockedGetServices.mockReturnValueOnce(new Promise((resolve) => (resolveFetch = resolve)));

    renderWithNavigation(<FleetOverview initialData={response([service()])} />);
    await user.type(screen.getByLabelText("Search"), "x");

    expect(await screen.findByRole("status")).toHaveTextContent("Loading services…");

    resolveFetch(response([service({ name: "other-service" })]));
    await waitFor(() => expect(screen.getByRole("cell", { name: "other-service" })).toBeInTheDocument());
  });

  it("wires the environment filter to URL state (docs/spec/04-frontend-architecture.md)", async () => {
    const user = userEvent.setup();
    mockedGetServices.mockResolvedValue(response([service()]));

    const { push } = renderWithNavigation(<FleetOverview initialData={response([service()])} />);
    await user.selectOptions(screen.getByLabelText("Environment"), "production");

    expect(push).toHaveBeenCalledWith("/?environment=production");
  });

  it("refreshes the alert counts in place when a live alert-status event arrives", async () => {
    mockedGetServices.mockResolvedValue(response([service({ activeAlertCount: 1 })]));
    renderWithNavigation(<FleetOverview initialData={response([service({ activeAlertCount: 0 })])} />);
    expect(screen.getByText("Live")).toBeInTheDocument();

    const onAlertChange = mockedUseRealtimeAlerts.mock.lastCall![1];
    act(() =>
      onAlertChange({
        id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        alertRuleId: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
        serviceId: "11111111-1111-1111-1111-111111111111",
        environmentId: "dddddddd-dddd-dddd-dddd-dddddddddddd",
        status: "firing",
        firedAt: "2026-01-01T00:00:00.000Z",
        acknowledgedAt: null,
        resolvedAt: null,
      }),
    );

    // Background refresh: the table never drops to the loading state.
    expect(screen.queryByText(/Loading/)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("cell", { name: "1" })).toBeInTheDocument());
  });
});
