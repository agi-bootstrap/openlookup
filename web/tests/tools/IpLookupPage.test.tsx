import { describe, test, expect, vi, beforeEach } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, screen, waitFor } from "../helpers/render";
import IpLookupPage from "../../src/tools/IpLookupPage";

const publicResponse = {
  ok: true,
  json: async () => ({
    success: true,
    data: {
      classification: {
        service_type: "PUBLIC",
        connection_type: "RESIDENTIAL",
        anonymity_level: "NONE",
      },
      insights: {
        network: { asn: 15169, isp: "Google LLC", org: "Google Public DNS" },
        location: {
          country: "United States",
          country_code: "US",
          city: "Mountain View",
          region: "California",
        },
      },
      metadata: { data_sources: ["ipaddr.js", "maxmind_geolite2"] },
      risk_assessment: { risk_level: "LOW" },
    },
  }),
};

const privateResponse = {
  ok: true,
  json: async () => ({
    success: true,
    data: {
      classification: {
        service_type: "PRIVATE_NETWORK",
        connection_type: "PRIVATE",
        anonymity_level: "NONE",
      },
      insights: {
        network: { asn: null, isp: "Private Network", org: "Private Network" },
        location: { country: "Private Network", country_code: "XX", city: null },
      },
      metadata: { data_sources: ["ipaddr.js"] },
      risk_assessment: { risk_level: "LOW" },
    },
  }),
};

describe("IpLookupPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  test("renders H1 with target keyword and the form", () => {
    renderWithProviders(<IpLookupPage />);
    expect(
      screen.getByRole("heading", { level: 1, name: /free ip address lookup/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/ip address/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^lookup$/i })).toBeInTheDocument();
  });

  test("POSTs to /api/v1/demo/ip with the typed IP", async () => {
    const mockFetch = vi.fn().mockResolvedValue(publicResponse);
    vi.stubGlobal("fetch", mockFetch);
    const user = userEvent.setup();
    renderWithProviders(<IpLookupPage />);

    await user.type(screen.getByLabelText(/ip address/i), "8.8.8.8");
    await user.click(screen.getByRole("button", { name: /^lookup$/i }));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/v1/demo/ip",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ ip: "8.8.8.8" }),
        }),
      );
    });
  });

  test("renders country, city, ASN, and ISP on a public-IP response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(publicResponse));
    const user = userEvent.setup();
    renderWithProviders(<IpLookupPage />);

    await user.type(screen.getByLabelText(/ip address/i), "8.8.8.8");
    await user.click(screen.getByRole("button", { name: /^lookup$/i }));

    await waitFor(() => {
      expect(screen.getByText(/United States/)).toBeInTheDocument();
    });
    expect(screen.getByText(/Mountain View/)).toBeInTheDocument();
    expect(screen.getByText(/AS15169|15169/)).toBeInTheDocument();
    expect(screen.getByText(/Google LLC/)).toBeInTheDocument();
  });

  test("labels a private-network IP correctly", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(privateResponse));
    const user = userEvent.setup();
    renderWithProviders(<IpLookupPage />);

    await user.type(screen.getByLabelText(/ip address/i), "10.0.0.1");
    await user.click(screen.getByRole("button", { name: /^lookup$/i }));

    await waitFor(() => {
      expect(screen.getByText("PRIVATE_NETWORK")).toBeInTheDocument();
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
          error: { message: "invalid ip", code: "VALIDATION_FAILED", type: "validation_error" },
        }),
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<IpLookupPage />);

    await user.type(screen.getByLabelText(/ip address/i), "999.999.999.999");
    await user.click(screen.getByRole("button", { name: /^lookup$/i }));

    await waitFor(() => {
      expect(screen.getByText(/invalid ip|doesn't look like a valid/i)).toBeInTheDocument();
    });
  });

  test("links to the other two tool pages and to /signup", () => {
    renderWithProviders(<IpLookupPage />);
    expect(screen.getByRole("link", { name: /phone number validator/i })).toHaveAttribute(
      "href",
      "/tools/validate-phone",
    );
    expect(screen.getByRole("link", { name: /email checker/i })).toHaveAttribute(
      "href",
      "/tools/check-email",
    );
    expect(screen.getByRole("link", { name: /free api key/i })).toHaveAttribute(
      "href",
      "/signup",
    );
  });
});
