import { describe, test, expect, vi, beforeEach } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, screen, waitFor } from "../helpers/render";
import EmailCheckerPage from "../../src/tools/EmailCheckerPage";

const okBusinessResponse = {
  ok: true,
  json: async () => ({
    success: true,
    data: {
      classification: {
        deliverability_status: "DELIVERABLE",
        provider_type: "BUSINESS",
        email_type: "INDIVIDUAL",
      },
      insights: {
        quality: { syntax_valid: true },
        deliverability: { factors: { mx_records: true } },
      },
      metadata: { data_sources: ["email_syntax", "dns_mx"] },
      risk_assessment: { risk_level: "LOW" },
    },
  }),
};

const disposableResponse = {
  ok: true,
  json: async () => ({
    success: true,
    data: {
      classification: {
        deliverability_status: "RISKY",
        provider_type: "DISPOSABLE",
        email_type: "INDIVIDUAL",
      },
      insights: {
        quality: { syntax_valid: true },
        deliverability: { factors: { mx_records: true } },
      },
      metadata: { data_sources: ["email_syntax", "dns_mx"] },
      risk_assessment: { risk_level: "HIGH" },
    },
  }),
};

describe("EmailCheckerPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  test("renders H1 with target keyword and the form", () => {
    renderWithProviders(<EmailCheckerPage />);
    expect(
      screen.getByRole("heading", { level: 1, name: /free email checker/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /check/i })).toBeInTheDocument();
  });

  test("POSTs to /api/v1/demo/email with the typed address", async () => {
    const mockFetch = vi.fn().mockResolvedValue(okBusinessResponse);
    vi.stubGlobal("fetch", mockFetch);
    const user = userEvent.setup();
    renderWithProviders(<EmailCheckerPage />);

    await user.type(screen.getByLabelText(/email address/i), "alice@example.com");
    await user.click(screen.getByRole("button", { name: /check/i }));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/v1/demo/email",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ email: "alice@example.com" }),
        }),
      );
    });
  });

  test("renders syntax-valid / MX / provider / role flags on success", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okBusinessResponse));
    const user = userEvent.setup();
    renderWithProviders(<EmailCheckerPage />);

    await user.type(screen.getByLabelText(/email address/i), "alice@example.com");
    await user.click(screen.getByRole("button", { name: /check/i }));

    await waitFor(() => {
      expect(screen.getByText("DELIVERABLE")).toBeInTheDocument();
    });
    expect(screen.getByText("syntax")).toBeInTheDocument();
    expect(screen.getByText("MX records")).toBeInTheDocument();
    expect(screen.getByText("BUSINESS")).toBeInTheDocument();
  });

  test("flags disposable provider distinctly", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(disposableResponse));
    const user = userEvent.setup();
    renderWithProviders(<EmailCheckerPage />);

    await user.type(screen.getByLabelText(/email address/i), "test@guerrillamail.com");
    await user.click(screen.getByRole("button", { name: /check/i }));

    await waitFor(() => {
      expect(screen.getByText("DISPOSABLE")).toBeInTheDocument();
    });
  });

  test("shows an error message when the API returns 400", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({
          success: false,
          error: { message: "invalid email", code: "VALIDATION_FAILED", type: "validation_error" },
        }),
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<EmailCheckerPage />);

    await user.type(screen.getByLabelText(/email address/i), "not-an-email");
    await user.click(screen.getByRole("button", { name: /check/i }));

    await waitFor(() => {
      expect(screen.getByText(/invalid email|doesn't look like a valid/i)).toBeInTheDocument();
    });
  });

  test("links to the other two tool pages and to /signup", () => {
    renderWithProviders(<EmailCheckerPage />);
    expect(screen.getByRole("link", { name: /phone number validator/i })).toHaveAttribute(
      "href",
      "/tools/validate-phone",
    );
    expect(screen.getByRole("link", { name: /ip address lookup/i })).toHaveAttribute(
      "href",
      "/tools/lookup-ip",
    );
    expect(screen.getByRole("link", { name: /free api key/i })).toHaveAttribute(
      "href",
      "/signup",
    );
  });
});
