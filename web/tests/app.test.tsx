/**
 * App.tsx routing tests.
 *
 * App renders <Routes> without its own Router, so renderWithProviders
 * (which wraps in MemoryRouter) is the correct wrapper.
 *
 * AuthedLayout redirects to /login when useMe() errors (unauthenticated).
 * For authed routes we stub fetch to return a valid /web/me response.
 */
import { describe, test, expect, vi, afterEach } from "vitest";
import { renderWithProviders, screen, waitFor } from "./helpers/render";
import App from "../src/App";

// ---- fetch stubs --------------------------------------------------------

function makeAuthenticatedFetch() {
  return vi.fn().mockImplementation(async (url: string) => {
    const u = String(url);
    if (u.includes("/web/me")) {
      return {
        ok: true,
        json: async () => ({
          success: true,
          data: {
            user: { id: "u1", email: "test@example.com" },
            org: { org_id: "o1", plan: "free", credits_included: 100, credits_remaining: 50, cycle_anchor: 0 },
          },
        }),
      };
    }
    if (u.includes("/web/lookups")) {
      return { ok: true, json: async () => ({ success: true, data: { requests: [], total_today: 0 } }) };
    }
    if (u.includes("/web/api-keys")) {
      return { ok: true, json: async () => ({ success: true, data: { keys: [] } }) };
    }
    return { ok: true, json: async () => ({ success: true, data: {} }) };
  });
}

function makeUnauthenticatedFetch() {
  return vi.fn().mockImplementation(async (url: string) => {
    if (String(url).includes("/web/me")) {
      return {
        ok: false,
        status: 401,
        json: async () => ({ success: false, error: { message: "unauthenticated", code: "AUTH", type: "auth" } }),
      };
    }
    return { ok: true, json: async () => ({ success: true, data: {} }) };
  });
}

afterEach(() => vi.restoreAllMocks());

// ---- public routes (no auth required) ----------------------------------

describe("App routing — public routes", () => {
  test("/login renders LoginPage with 'Sign in' heading", () => {
    vi.stubGlobal("fetch", makeUnauthenticatedFetch());
    renderWithProviders(<App />, { route: "/login" });
    expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument();
  });

  test("/signup renders SignupPage with 'Create account' heading", () => {
    vi.stubGlobal("fetch", makeUnauthenticatedFetch());
    renderWithProviders(<App />, { route: "/signup" });
    expect(screen.getByRole("heading", { name: /create account/i })).toBeInTheDocument();
  });

  test("unknown route renders NotFoundPage with '404' text", () => {
    vi.stubGlobal("fetch", makeUnauthenticatedFetch());
    renderWithProviders(<App />, { route: "/does-not-exist" });
    expect(screen.getByText("404")).toBeInTheDocument();
  });
});

// ---- authed routes with authenticated session --------------------------

describe("App routing — authed routes (session present)", () => {
  test("/ redirects to /dashboard, which renders Dashboard heading", async () => {
    vi.stubGlobal("fetch", makeAuthenticatedFetch());
    renderWithProviders(<App />, { route: "/" });
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /dashboard/i })).toBeInTheDocument(),
    );
  });

  test("/dashboard renders DashboardPage with 'Dashboard' heading", async () => {
    vi.stubGlobal("fetch", makeAuthenticatedFetch());
    renderWithProviders(<App />, { route: "/dashboard" });
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /dashboard/i })).toBeInTheDocument(),
    );
  });

  test("/api-keys renders ApiKeysPage with 'API Keys' heading", async () => {
    vi.stubGlobal("fetch", makeAuthenticatedFetch());
    renderWithProviders(<App />, { route: "/api-keys" });
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /api keys/i })).toBeInTheDocument(),
    );
  });

  test("/lookups-history renders LookupsHistoryPage with 'Lookups History' heading", async () => {
    vi.stubGlobal("fetch", makeAuthenticatedFetch());
    renderWithProviders(<App />, { route: "/lookups-history" });
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /lookups history/i })).toBeInTheDocument(),
    );
  });

  test("/account renders AccountPage with 'Account' heading", async () => {
    vi.stubGlobal("fetch", makeAuthenticatedFetch());
    renderWithProviders(<App />, { route: "/account" });
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /^account$/i })).toBeInTheDocument(),
    );
  });
});

// ---- authed routes when unauthenticated --------------------------------

describe("App routing — authed routes redirect to /login when unauthenticated", () => {
  test("/dashboard redirects to /login when session is absent", async () => {
    vi.stubGlobal("fetch", makeUnauthenticatedFetch());
    renderWithProviders(<App />, { route: "/dashboard" });
    // AuthedLayout redirects to /login on useMe() error;
    // LoginPage renders the "Sign in" heading
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument(),
    );
  });

  test("/api-keys redirects to /login when unauthenticated", async () => {
    vi.stubGlobal("fetch", makeUnauthenticatedFetch());
    renderWithProviders(<App />, { route: "/api-keys" });
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument(),
    );
  });

  test("/account redirects to /login when unauthenticated", async () => {
    vi.stubGlobal("fetch", makeUnauthenticatedFetch());
    renderWithProviders(<App />, { route: "/account" });
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument(),
    );
  });

  test("/lookups-history redirects to /login when unauthenticated", async () => {
    vi.stubGlobal("fetch", makeUnauthenticatedFetch());
    renderWithProviders(<App />, { route: "/lookups-history" });
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument(),
    );
  });

  test("/ (root) redirects to /login when unauthenticated", async () => {
    // / first hits AuthedLayout (Navigate to /dashboard lives inside it);
    // an unauthenticated useMe() makes the layout redirect to /login.
    vi.stubGlobal("fetch", makeUnauthenticatedFetch());
    renderWithProviders(<App />, { route: "/" });
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument(),
    );
  });
});
