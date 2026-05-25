import { describe, test, expect, vi, beforeEach } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, screen, waitFor } from "../helpers/render";
import PhoneValidatorPage from "../../src/tools/PhoneValidatorPage";

const okResponse = {
  ok: true,
  json: async () => ({
    success: true,
    data: {
      classification: { line_type: "MOBILE", number_status: "VALID" },
      insights: {
        e164: "+14155552671",
        location: { country: "US" },
      },
      metadata: { data_sources: ["libphonenumber"] },
      risk_assessment: { risk_level: "LOW" },
    },
  }),
};

describe("PhoneValidatorPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  test("renders H1 with target keyword and the form fields", () => {
    renderWithProviders(<PhoneValidatorPage />);
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /free phone number validator/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/country/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/phone number/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /validate/i })).toBeInTheDocument();
  });

  test("prepends the selected country dial code and POSTs to /api/v1/demo/phone", async () => {
    const mockFetch = vi.fn().mockResolvedValue(okResponse);
    vi.stubGlobal("fetch", mockFetch);
    const user = userEvent.setup();
    renderWithProviders(<PhoneValidatorPage />);

    await user.type(screen.getByLabelText(/phone number/i), "4155552671");
    await user.click(screen.getByRole("button", { name: /validate/i }));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/v1/demo/phone",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ phone_number: "+14155552671" }),
        }),
      );
    });
  });

  test("passes E.164 input through unchanged when user already typed +", async () => {
    const mockFetch = vi.fn().mockResolvedValue(okResponse);
    vi.stubGlobal("fetch", mockFetch);
    const user = userEvent.setup();
    renderWithProviders(<PhoneValidatorPage />);

    await user.type(screen.getByLabelText(/phone number/i), "+442079460958");
    await user.click(screen.getByRole("button", { name: /validate/i }));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/v1/demo/phone",
        expect.objectContaining({
          body: JSON.stringify({ phone_number: "+442079460958" }),
        }),
      );
    });
  });

  test("renders line type, country, and E.164 on success", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse));
    const user = userEvent.setup();
    renderWithProviders(<PhoneValidatorPage />);

    await user.type(screen.getByLabelText(/phone number/i), "4155552671");
    await user.click(screen.getByRole("button", { name: /validate/i }));

    await waitFor(() => {
      expect(screen.getByText("MOBILE")).toBeInTheDocument();
    });
    expect(screen.getByText("+14155552671")).toBeInTheDocument();
    expect(screen.getByText("US")).toBeInTheDocument();
  });

  test("renders an error message when the API returns a 400", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({
          success: false,
          error: { message: "invalid phone", code: "VALIDATION_FAILED", type: "validation_error" },
        }),
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<PhoneValidatorPage />);

    await user.type(screen.getByLabelText(/phone number/i), "abc");
    await user.click(screen.getByRole("button", { name: /validate/i }));

    await waitFor(() => {
      expect(screen.getByText(/invalid phone|doesn't look like a valid/i)).toBeInTheDocument();
    });
  });

  test("links to the other two tool pages and to /signup", () => {
    renderWithProviders(<PhoneValidatorPage />);
    expect(screen.getByRole("link", { name: /email checker/i })).toHaveAttribute(
      "href",
      "/tools/check-email",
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
