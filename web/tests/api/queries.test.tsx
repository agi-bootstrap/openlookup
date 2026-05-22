import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, test, expect, vi, beforeEach } from "vitest";
import { useMe } from "../../src/api/queries";

function Probe() {
  const q = useMe();
  if (q.isLoading) return <div>loading</div>;
  if (q.error) return <div>error: {String((q.error as Error).message)}</div>;
  return <div>email: {q.data?.user.email}</div>;
}

describe("useMe", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: { user: { id: "u1", email: "a@b.co" }, org: null } }),
    }));
  });

  test("fetches /web/me and returns user", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>);
    await waitFor(() => expect(screen.getByText(/email: a@b.co/)).toBeInTheDocument());
  });
});
