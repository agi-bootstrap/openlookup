import { describe, test, expect } from "vitest";
import { renderWithProviders, screen, within } from "../helpers/render";
import { Sidebar } from "../../src/components/Sidebar";

describe("Sidebar", () => {
  test("renders brand name 'openlookup' as a bold heading element", () => {
    renderWithProviders(<Sidebar />);
    // getByText throws if absent, so the lookup itself proves the brand renders;
    // the class assertion confirms it is the styled brand element, not stray text.
    expect(screen.getByText("openlookup")).toHaveClass("font-bold");
  });

  test("renders all four nav items with correct labels", () => {
    renderWithProviders(<Sidebar />);
    const nav = screen.getByRole("navigation");
    expect(within(nav).getByRole("link", { name: /dashboard/i })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: /api keys/i })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: /lookups history/i })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: /account/i })).toBeInTheDocument();
  });

  test("nav links point to correct hrefs", () => {
    renderWithProviders(<Sidebar />);
    expect(screen.getByRole("link", { name: /dashboard/i })).toHaveAttribute("href", "/dashboard");
    expect(screen.getByRole("link", { name: /api keys/i })).toHaveAttribute("href", "/api-keys");
    expect(screen.getByRole("link", { name: /lookups history/i })).toHaveAttribute("href", "/lookups-history");
    expect(screen.getByRole("link", { name: /account/i })).toHaveAttribute("href", "/account");
  });

  test("active route gets dark background styling (bg-gray-900 text-white)", () => {
    renderWithProviders(<Sidebar />, { route: "/dashboard" });
    const dashboardLink = screen.getByRole("link", { name: /dashboard/i });
    expect(dashboardLink).toHaveClass("bg-gray-900");
    expect(dashboardLink).toHaveClass("text-white");
  });

  test("inactive routes get default text styling (text-gray-700)", () => {
    renderWithProviders(<Sidebar />, { route: "/dashboard" });
    const apiKeysLink = screen.getByRole("link", { name: /api keys/i });
    expect(apiKeysLink).toHaveClass("text-gray-700");
    expect(apiKeysLink).not.toHaveClass("bg-gray-900");
  });

  test("active route changes when rendered at /api-keys", () => {
    renderWithProviders(<Sidebar />, { route: "/api-keys" });
    const apiKeysLink = screen.getByRole("link", { name: /api keys/i });
    expect(apiKeysLink).toHaveClass("bg-gray-900");
    expect(apiKeysLink).toHaveClass("text-white");

    const dashboardLink = screen.getByRole("link", { name: /dashboard/i });
    expect(dashboardLink).not.toHaveClass("bg-gray-900");
  });

  test("active route changes when rendered at /lookups-history", () => {
    renderWithProviders(<Sidebar />, { route: "/lookups-history" });
    const link = screen.getByRole("link", { name: /lookups history/i });
    expect(link).toHaveClass("bg-gray-900");
    expect(link).toHaveClass("text-white");
  });

  test("active route changes when rendered at /account", () => {
    renderWithProviders(<Sidebar />, { route: "/account" });
    const link = screen.getByRole("link", { name: /account/i });
    expect(link).toHaveClass("bg-gray-900");
    expect(link).toHaveClass("text-white");
  });

  test("sidebar renders as an aside element", () => {
    const { container } = renderWithProviders(<Sidebar />);
    expect(container.querySelector("aside")).toBeInTheDocument();
  });
});
