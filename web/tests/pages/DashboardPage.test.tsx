import { describe, test, expect, vi, beforeEach } from "vitest";
import { renderWithProviders, screen, waitFor } from "../helpers/render";
import DashboardPage from "../../src/pages/DashboardPage";

function makeOkFetch(meData: object, lookupsData: object) {
  return vi.fn().mockImplementation(async (url: string) => {
    if (String(url).includes("/web/me")) {
      return { ok: true, json: async () => ({ success: true, data: meData }) };
    }
    if (String(url).includes("/web/lookups")) {
      return { ok: true, json: async () => ({ success: true, data: lookupsData }) };
    }
    return { ok: true, json: async () => ({ success: true, data: {} }) };
  });
}

describe("DashboardPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  test("renders page heading and action buttons", async () => {
    vi.stubGlobal(
      "fetch",
      makeOkFetch(
        { user: { id: "u1", email: "a@b.co" }, org: { org_id: "o1", plan: "pro", credits_included: 1000, credits_remaining: 750, cycle_anchor: 0 } },
        { requests: [], total_today: 0 },
      ),
    );
    renderWithProviders(<DashboardPage />);
    expect(screen.getByRole("heading", { name: /dashboard/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /batch upload/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /manage keys/i })).toBeInTheDocument();
  });

  test("shows stat cards with data from API", async () => {
    vi.stubGlobal(
      "fetch",
      makeOkFetch(
        { user: { id: "u1", email: "a@b.co" }, org: { org_id: "o1", plan: "pro", credits_included: 1000, credits_remaining: 750, cycle_anchor: 0 } },
        { requests: [], total_today: 42 },
      ),
    );
    renderWithProviders(<DashboardPage />);
    await waitFor(() => expect(screen.getByText("750")).toBeInTheDocument());
    expect(screen.getByText("42")).toBeInTheDocument();
    expect(screen.getByText(/pro/i)).toBeInTheDocument();
  });

  test("shows zero credits and dash plan while loading (before data resolves)", () => {
    // Hang fetch so data never arrives — checks the 0/— defaults
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => {})));
    renderWithProviders(<DashboardPage />);
    // Each stat card heading sits above its value; both Available Credits and
    // Lookups Today render "0" as their value while loading.
    const creditsValue = screen.getByText("Available Credits").closest("div")
      ?.parentElement?.querySelector(".text-3xl");
    const todayValue = screen.getByText("Lookups Today").closest("div")
      ?.parentElement?.querySelector(".text-3xl");
    expect(creditsValue).toHaveTextContent("0");
    expect(todayValue).toHaveTextContent("0");
    // Plan defaults to the em-dash placeholder while loading.
    const planValue = screen.getByText("Plan").closest("div")
      ?.parentElement?.querySelector(".text-3xl");
    expect(planValue).toHaveTextContent("—");
  });

  test("shows 0 lookups today when org has no usage yet", async () => {
    vi.stubGlobal(
      "fetch",
      makeOkFetch(
        { user: { id: "u1", email: "a@b.co" }, org: null },
        { requests: [], total_today: 0 },
      ),
    );
    renderWithProviders(<DashboardPage />);
    await waitFor(() =>
      expect(screen.getAllByText("0")).not.toHaveLength(0),
    );
  });

  test("Batch Upload button is disabled (coming soon)", async () => {
    vi.stubGlobal(
      "fetch",
      makeOkFetch(
        { user: { id: "u1", email: "a@b.co" }, org: null },
        { requests: [], total_today: 0 },
      ),
    );
    renderWithProviders(<DashboardPage />);
    const btn = screen.getByRole("button", { name: /batch upload/i });
    expect(btn).toBeDisabled();
  });
});
