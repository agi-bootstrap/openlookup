import { describe, test, expect, vi } from "vitest";
import { renderWithProviders, screen } from "../helpers/render";
import NotFoundPage from "../../src/pages/NotFoundPage";

describe("NotFoundPage", () => {
  test("renders 404 text", () => {
    renderWithProviders(<NotFoundPage />);
    expect(screen.getByText("404")).toBeInTheDocument();
  });
});
