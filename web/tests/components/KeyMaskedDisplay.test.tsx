import { render, screen } from "@testing-library/react";
import { describe, test, expect } from "vitest";
import { KeyMaskedDisplay } from "../../src/components/KeyMaskedDisplay";

describe("KeyMaskedDisplay", () => {
  test("renders the prefix followed by masked suffix", () => {
    render(<KeyMaskedDisplay prefix="lk_abc123" />);
    const el = screen.getByText(/lk_abc123/);
    expect(el).toHaveTextContent("lk_abc123…****");
  });

  test("renders default placeholder when prefix is null", () => {
    render(<KeyMaskedDisplay prefix={null} />);
    const el = screen.getByText(/lk_…/);
    expect(el).toHaveTextContent("lk_……****");
  });

  test("applies font-mono class for monospace display", () => {
    render(<KeyMaskedDisplay prefix="lk_test" />);
    const span = screen.getByText(/lk_test/).closest("span");
    expect(span).toHaveClass("font-mono");
  });

  test("the masked suffix is visually de-emphasized (text-gray-400)", () => {
    const { container } = render(<KeyMaskedDisplay prefix="lk_xyz" />);
    const maskedSpan = container.querySelector("span.text-gray-400");
    expect(maskedSpan).toHaveTextContent("…****");
  });

  test("renders with empty string prefix — masked suffix still renders", () => {
    const { container } = render(<KeyMaskedDisplay prefix="" />);
    // Empty string passes the ?? operator, so prefix is empty and only the masked suffix span renders
    const outer = container.querySelector("span.font-mono") as HTMLElement;
    expect(outer).toHaveTextContent("…****");
    const maskedSpan = container.querySelector("span.text-gray-400");
    expect(maskedSpan).toHaveTextContent("…****");
  });
});
