import { describe, test, expect, vi, beforeEach } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, screen, waitFor } from "../helpers/render";
import SignupPage from "../../src/pages/SignupPage";

describe("SignupPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  test("renders form with email, password fields and submit button", () => {
    vi.stubGlobal("fetch", vi.fn());
    renderWithProviders(<SignupPage />);
    expect(screen.getByRole("heading", { name: /create account/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create account/i })).toBeInTheDocument();
  });

  test("renders sign-in link that points to /login", () => {
    vi.stubGlobal("fetch", vi.fn());
    renderWithProviders(<SignupPage />);
    const link = screen.getByRole("link", { name: /sign in/i });
    expect(link).toBeInTheDocument();
    expect(link).toHaveAttribute("href", "/login");
  });

  test("submits email and password to /web/signup on form submit", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: { user: { id: "u1", email: "new@example.com" } },
      }),
    });
    vi.stubGlobal("fetch", mockFetch);
    const user = userEvent.setup();
    renderWithProviders(<SignupPage />);

    await user.type(screen.getByLabelText(/email/i), "new@example.com");
    await user.type(screen.getByLabelText(/password/i), "hunter2233");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith(
        "/web/signup",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  test("shows server error message when signup fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({
          success: false,
          error: { message: "email already registered", code: "CONFLICT", type: "error" },
        }),
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<SignupPage />);

    await user.type(screen.getByLabelText(/email/i), "taken@example.com");
    await user.type(screen.getByLabelText(/password/i), "hunter2233");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(await screen.findByText(/email already registered/i)).toBeInTheDocument();
  });

  test("shows 'Creating…' label while submission is pending", async () => {
    // Never resolves so button stays in pending state
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => {})));
    const user = userEvent.setup();
    renderWithProviders(<SignupPage />);

    await user.type(screen.getByLabelText(/email/i), "new@example.com");
    await user.type(screen.getByLabelText(/password/i), "hunter2233");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /creating…/i })).toBeDisabled(),
    );
  });

  test("password field has minLength 8 attribute enforcing minimum", () => {
    vi.stubGlobal("fetch", vi.fn());
    renderWithProviders(<SignupPage />);
    const passwordInput = screen.getByLabelText(/password/i);
    expect(passwordInput).toHaveAttribute("minLength", "8");
  });

  test("does not send request when fields are empty (required validation)", async () => {
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
    const user = userEvent.setup();
    renderWithProviders(<SignupPage />);

    // Click submit without filling in fields
    await user.click(screen.getByRole("button", { name: /create account/i }));

    // fetch should not be called because HTML5 required validation prevents submission
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
