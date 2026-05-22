import { describe, test, expect, vi, beforeEach } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, screen, waitFor } from "../helpers/render";
import { Topbar } from "../../src/components/Topbar";

const ME_OK = {
  user: { id: "u1", email: "alice@example.com" },
  org: { org_id: "o1", plan: "pro", credits_included: 1000, credits_remaining: 750, cycle_anchor: 0 },
};

function makeFetch(meData: object, logoutOk = true) {
  return vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
    if (String(url).includes("/web/me")) {
      return { ok: true, json: async () => ({ success: true, data: meData }) };
    }
    if (String(url).includes("/web/logout")) {
      return { ok: logoutOk, json: async () => ({ success: logoutOk, data: {} }) };
    }
    return { ok: true, json: async () => ({ success: true, data: {} }) };
  });
}

describe("Topbar", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  test("displays credits_remaining from authenticated user's org", async () => {
    vi.stubGlobal("fetch", makeFetch(ME_OK));
    renderWithProviders(<Topbar />);
    await waitFor(() => expect(screen.getByText("750")).toBeInTheDocument());
    expect(screen.getByText(/available credits/i)).toBeInTheDocument();
  });

  test("displays the authenticated user's email", async () => {
    vi.stubGlobal("fetch", makeFetch(ME_OK));
    renderWithProviders(<Topbar />);
    await waitFor(() => expect(screen.getByText("alice@example.com")).toBeInTheDocument());
  });

  test("renders a Sign out button", async () => {
    vi.stubGlobal("fetch", makeFetch(ME_OK));
    renderWithProviders(<Topbar />);
    await waitFor(() => expect(screen.getByRole("button", { name: /sign out/i })).toBeInTheDocument());
  });

  test("Sign out button has ghost variant styling", async () => {
    vi.stubGlobal("fetch", makeFetch(ME_OK));
    renderWithProviders(<Topbar />);
    const btn = await screen.findByRole("button", { name: /sign out/i });
    // Ghost variant applies hover:bg-gray-100 — no bg class by default, small size
    expect(btn).toHaveClass("h-8");
  });

  test("clicking Sign out calls /web/logout POST", async () => {
    const mockFetch = makeFetch(ME_OK);
    vi.stubGlobal("fetch", mockFetch);
    renderWithProviders(<Topbar />);

    const user = userEvent.setup();
    const signOutBtn = await screen.findByRole("button", { name: /sign out/i });
    await user.click(signOutBtn);

    await waitFor(() => {
      const calls = (mockFetch as ReturnType<typeof vi.fn>).mock.calls;
      const logoutCall = calls.find(([url]: [string]) => String(url).includes("/web/logout"));
      expect(logoutCall).toBeDefined();
      expect(logoutCall[1]).toMatchObject({ method: "POST" });
    });
  });

  test("shows 0 credits while /web/me is loading", () => {
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => {})));
    renderWithProviders(<Topbar />);
    // credits default is 0 when me.data is undefined
    expect(screen.getByText("0")).toBeInTheDocument();
    expect(screen.getByText(/available credits/i)).toBeInTheDocument();
  });

  test("shows 0 credits when org is null", async () => {
    vi.stubGlobal("fetch", makeFetch({ user: { id: "u1", email: "user@test.com" }, org: null }));
    renderWithProviders(<Topbar />);
    await waitFor(() => expect(screen.getByText("user@test.com")).toBeInTheDocument());
    expect(screen.getByText("0")).toBeInTheDocument();
  });
});
