import { describe, test, expect, vi, beforeEach } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, screen, waitFor } from "../helpers/render";
import LookupsHistoryPage from "../../src/pages/LookupsHistoryPage";

const ROW1 = {
  id: 1,
  endpoint: "/api/v1/phone",
  status: 200,
  cost: 1,
  duration_ms: 55,
  ts: new Date("2024-01-15T10:00:00Z").getTime(),
  key_hash: "kh1",
};

const ROW2 = {
  id: 2,
  endpoint: "/api/v1/email",
  status: 404,
  cost: 0,
  duration_ms: 12,
  ts: new Date("2024-01-15T11:00:00Z").getTime(),
  key_hash: "kh2",
};

function makeFetch(requests: typeof ROW1[], total_today = requests.length) {
  return vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ success: true, data: { requests, total_today } }),
  });
}

describe("LookupsHistoryPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  test("renders page heading and endpoint filter input", () => {
    vi.stubGlobal("fetch", makeFetch([]));
    renderWithProviders(<LookupsHistoryPage />);
    expect(screen.getByRole("heading", { name: /lookups history/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/endpoint filter/i)).toBeInTheDocument();
  });

  test("shows empty state when no requests exist", async () => {
    vi.stubGlobal("fetch", makeFetch([]));
    renderWithProviders(<LookupsHistoryPage />);
    await waitFor(() =>
      expect(screen.getByText(/no requests yet/i)).toBeInTheDocument(),
    );
  });

  test("renders table rows with endpoint, status, cost, duration", async () => {
    vi.stubGlobal("fetch", makeFetch([ROW1, ROW2]));
    renderWithProviders(<LookupsHistoryPage />);
    await waitFor(() =>
      expect(screen.getByText("/api/v1/phone")).toBeInTheDocument(),
    );
    expect(screen.getByText("/api/v1/email")).toBeInTheDocument();
    expect(screen.getByText("200")).toBeInTheDocument();
    expect(screen.getByText("404")).toBeInTheDocument();
    expect(screen.getByText("55ms")).toBeInTheDocument();
    expect(screen.getByText("12ms")).toBeInTheDocument();
  });

  test("error state — shows no rows and no empty-state message when fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({ success: false, error: { message: "server error" } }),
      }),
    );
    renderWithProviders(<LookupsHistoryPage />);
    // With an error the query fails; neither rows nor "No requests yet" should appear
    // (lk.data is undefined on error so neither branch renders).
    await waitFor(() => {
      expect(screen.queryByText("/api/v1/phone")).not.toBeInTheDocument();
      expect(screen.queryByText(/no requests yet/i)).not.toBeInTheDocument();
    });
  });

  test("endpoint filter input changes value", async () => {
    vi.stubGlobal("fetch", makeFetch([ROW1, ROW2]));
    const user = userEvent.setup();
    renderWithProviders(<LookupsHistoryPage />);
    const input = screen.getByLabelText(/endpoint filter/i);
    await user.type(input, "/api/v1/phone");
    expect(input).toHaveValue("/api/v1/phone");
  });

  test("filtering by endpoint narrows the rows shown to the user", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        // The endpoint=... query param is set once the filter input has a value;
        // a filtered request returns only the matching phone row.
        const rows = String(url).includes("endpoint=") ? [ROW1] : [ROW1, ROW2];
        return { ok: true, json: async () => ({ success: true, data: { requests: rows, total_today: rows.length } }) };
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<LookupsHistoryPage />);

    // Initially both the phone and email rows are visible.
    await waitFor(() =>
      expect(screen.getByText("/api/v1/email")).toBeInTheDocument(),
    );
    expect(screen.getByText("/api/v1/phone")).toBeInTheDocument();

    const input = screen.getByLabelText(/endpoint filter/i);
    await user.type(input, "/api/v1/phone");

    // After filtering, the email row is gone from the DOM and the phone row remains.
    await waitFor(() =>
      expect(screen.queryByText("/api/v1/email")).not.toBeInTheDocument(),
    );
    expect(screen.getByText("/api/v1/phone")).toBeInTheDocument();
  });

  test("table column headers are present", async () => {
    vi.stubGlobal("fetch", makeFetch([]));
    renderWithProviders(<LookupsHistoryPage />);
    await waitFor(() =>
      expect(screen.getByText(/no requests yet/i)).toBeInTheDocument(),
    );
    expect(screen.getByRole("columnheader", { name: /time/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /endpoint/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /status/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /cost/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /duration/i })).toBeInTheDocument();
  });
});
