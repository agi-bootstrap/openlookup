import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, test, expect, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import ApiKeysPage from "../../src/pages/ApiKeysPage";

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>;
}

describe("ApiKeysPage", () => {
  test("shows keys list and reveals plaintext on create exactly once", async () => {
    let getCount = 0;
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === "/web/api-keys" && (!init || init.method === undefined)) {
        getCount++;
        const keys = getCount === 1 ? [] : [{ id: "h1", label: "dev", created_at: 0, revoked: false, request_count: 0, last_used_at: null, prefix_hint: "lk_abcdef" }];
        return { ok: true, json: async () => ({ success: true, data: { keys } }) };
      }
      if (init?.method === "POST") {
        return { ok: true, json: async () => ({ success: true, data: { id: "h1", label: "dev", plaintext: "lk_" + "a".repeat(48), prefix_hint: "lk_abcdef" } }) };
      }
      return { ok: true, json: async () => ({ success: true }) };
    }));
    const user = userEvent.setup();
    render(wrap(<ApiKeysPage />));
    await user.click(await screen.findByRole("button", { name: /create new key/i }));
    await user.type(screen.getByLabelText(/label/i), "dev");
    await user.click(screen.getByRole("button", { name: /^create$/i }));
    expect(await screen.findByText(/lk_a{48}/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/lk_abcdef/)).toBeInTheDocument());
  });
});
