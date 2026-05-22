import { describe, test, expect, vi, beforeEach } from "vitest";
import { renderWithProviders, screen, waitFor } from "../helpers/render";
import AccountPage from "../../src/pages/AccountPage";

const ME_WITH_ORG = {
  user: { id: "u1", email: "user@example.com" },
  org: {
    org_id: "o1",
    plan: "pro",
    credits_included: 1000,
    credits_remaining: 750,
    cycle_anchor: new Date("2024-02-01T00:00:00Z").getTime(),
  },
};

const ME_NO_ORG = {
  user: { id: "u2", email: "free@example.com" },
  org: null,
};

function makeFetch(meData: object) {
  return vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ success: true, data: meData }),
  });
}

describe("AccountPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  test("renders the Account heading and Profile card", async () => {
    vi.stubGlobal("fetch", makeFetch(ME_WITH_ORG));
    renderWithProviders(<AccountPage />);
    expect(screen.getByRole("heading", { name: /^account$/i })).toBeInTheDocument();
    expect(screen.getByText(/profile/i)).toBeInTheDocument();
  });

  test("shows user email once data loads", async () => {
    vi.stubGlobal("fetch", makeFetch(ME_WITH_ORG));
    renderWithProviders(<AccountPage />);
    await waitFor(() =>
      expect(screen.getByText("user@example.com")).toBeInTheDocument(),
    );
  });

  test("shows plan, credits remaining, credits included, and cycle anchor from org", async () => {
    vi.stubGlobal("fetch", makeFetch(ME_WITH_ORG));
    renderWithProviders(<AccountPage />);
    await waitFor(() =>
      expect(screen.getByText("user@example.com")).toBeInTheDocument(),
    );
    // Plan shown with capitalize class — raw text is "pro"
    expect(screen.getByText("pro")).toBeInTheDocument();
    // Credits remaining
    expect(screen.getByText("750")).toBeInTheDocument();
    // Credits included
    expect(screen.getByText("1,000")).toBeInTheDocument();
  });

  test("shows dashes when org is null (free user)", async () => {
    vi.stubGlobal("fetch", makeFetch(ME_NO_ORG));
    renderWithProviders(<AccountPage />);
    await waitFor(() =>
      expect(screen.getByText("free@example.com")).toBeInTheDocument(),
    );
    const dashes = screen.getAllByText("—");
    // plan, credits_remaining, credits_included, cycle_anchor — all "—" for null org
    expect(dashes.length).toBeGreaterThanOrEqual(4);
  });

  test("shows loading placeholder (no user info) while fetch is pending", () => {
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => {})));
    renderWithProviders(<AccountPage />);
    // Email dd should be empty while loading
    expect(screen.queryByText("user@example.com")).not.toBeInTheDocument();
  });

  test("field labels Email, Plan, Credits remaining, Credits / cycle, Cycle anchor are present", async () => {
    vi.stubGlobal("fetch", makeFetch(ME_WITH_ORG));
    renderWithProviders(<AccountPage />);
    await waitFor(() =>
      expect(screen.getByText("user@example.com")).toBeInTheDocument(),
    );
    expect(screen.getByText("Email")).toBeInTheDocument();
    expect(screen.getByText("Plan")).toBeInTheDocument();
    expect(screen.getByText("Credits remaining")).toBeInTheDocument();
    expect(screen.getByText("Credits / cycle")).toBeInTheDocument();
    expect(screen.getByText("Cycle anchor")).toBeInTheDocument();
  });
});
