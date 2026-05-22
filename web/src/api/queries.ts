import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";

export interface User { id: string; email: string }
export interface Org { org_id: string; plan: string; credits_included: number; credits_remaining: number; cycle_anchor: number }
export interface MeResponse { user: User; org: Org | null }

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => api<MeResponse>("/web/me"),
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { email: string; password: string }) =>
      api<{ user: User }>("/web/login", { method: "POST", body: JSON.stringify(vars) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
}

export function useSignup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { email: string; password: string }) =>
      api<{ user: User }>("/web/signup", { method: "POST", body: JSON.stringify(vars) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api("/web/logout", { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
}

export interface ApiKey { id: string; label: string; created_at: number; revoked: boolean; last_used_at: number | null; request_count: number; prefix_hint: string | null }
export function useApiKeys() {
  return useQuery({ queryKey: ["api-keys"], queryFn: () => api<{ keys: ApiKey[] }>("/web/api-keys") });
}

export function useCreateApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { label: string }) =>
      api<{ id: string; label: string; plaintext: string; prefix_hint: string }>("/web/api-keys", { method: "POST", body: JSON.stringify(vars) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["api-keys"] }),
  });
}

export function useRevokeApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/web/api-keys/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["api-keys"] }),
  });
}

export interface LogRow { id: number; endpoint: string; status: number; cost: number; duration_ms: number; ts: number; key_hash: string | null }
export function useLookups(filters: { endpoint?: string; limit?: number } = {}) {
  const qs = new URLSearchParams();
  if (filters.endpoint) qs.set("endpoint", filters.endpoint);
  if (filters.limit) qs.set("limit", String(filters.limit));
  return useQuery({
    queryKey: ["lookups", filters],
    queryFn: () => api<{ requests: LogRow[]; total_today: number }>(`/web/lookups${qs.toString() ? "?" + qs : ""}`),
  });
}
