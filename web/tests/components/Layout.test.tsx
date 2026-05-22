import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { Routes, Route } from "react-router-dom";
import { renderWithProviders } from "../helpers/render";
import { AuthedLayout } from "../../src/components/Layout";

const ME_OK = {
  user: { id: "u1", email: "alice@example.com" },
  org: { org_id: "o1", plan: "pro", credits_included: 1000, credits_remaining: 500, cycle_anchor: 0 },
};

function makeFetch(meResponse: object | null) {
  return vi.fn().mockImplementation(async (url: string) => {
    if (String(url).includes("/web/me")) {
      if (meResponse === null) {
        return { ok: false, status: 401, json: async () => ({ success: false, error: { message: "Unauthorized", code: "UNAUTHORIZED", type: "auth" } }) };
      }
      return { ok: true, json: async () => ({ success: true, data: meResponse }) };
    }
    return { ok: true, json: async () => ({ success: true, data: {} }) };
  });
}

describe("AuthedLayout", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  test("renders Sidebar and Topbar when authenticated", async () => {
    vi.stubGlobal("fetch", makeFetch(ME_OK));
    renderWithProviders(<AuthedLayout />, { route: "/dashboard" });

    // Sidebar brand name
    await waitFor(() => expect(screen.getByText("openlookup")).toBeInTheDocument());

    // Sidebar nav links
    expect(screen.getByRole("link", { name: /dashboard/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /api keys/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /lookups history/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /account/i })).toBeInTheDocument();

    // Topbar credit display
    expect(screen.getByText(/available credits/i)).toBeInTheDocument();
  });

  test("shows loading indicator while /web/me is in-flight", () => {
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => {})));
    renderWithProviders(<AuthedLayout />);
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  test("redirects to /login when /web/me returns 401", async () => {
    vi.stubGlobal("fetch", makeFetch(null));
    const { container } = renderWithProviders(<AuthedLayout />, { route: "/dashboard" });
    // On error AuthedLayout renders <Navigate to="/login" replace />, which navigates
    // the MemoryRouter — so the layout content should be gone and no sidebar present
    await waitFor(() => expect(screen.queryByText("openlookup")).not.toBeInTheDocument());
    // The container should not have the full layout
    expect(container.querySelector("aside")).toBeNull();
  });

  test("Topbar shows authenticated user email", async () => {
    vi.stubGlobal("fetch", makeFetch(ME_OK));
    renderWithProviders(<AuthedLayout />);
    await waitFor(() => expect(screen.getByText("alice@example.com")).toBeInTheDocument());
  });

  test("Topbar credits display shows formatted credits_remaining from org", async () => {
    vi.stubGlobal("fetch", makeFetch(ME_OK));
    renderWithProviders(<AuthedLayout />);
    await waitFor(() => expect(screen.getByText("500")).toBeInTheDocument());
  });

  test("renders the matched child route content through <Outlet />", async () => {
    vi.stubGlobal("fetch", makeFetch(ME_OK));
    // AuthedLayout is a parent route; its <Outlet /> should render the child route.
    renderWithProviders(
      <Routes>
        <Route element={<AuthedLayout />}>
          <Route path="/dashboard" element={<div>Child route content here</div>} />
        </Route>
      </Routes>,
      { route: "/dashboard" },
    );
    // The Outlet-rendered child content appears alongside the layout chrome.
    await waitFor(() => expect(screen.getByText("Child route content here")).toBeInTheDocument());
    // And it sits inside the layout's <main>, not standalone.
    const child = screen.getByText("Child route content here");
    expect(child.closest("main")).not.toBeNull();
  });
});
