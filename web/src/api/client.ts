export interface ApiError { message: string; code: string; type: string }
export interface ApiEnvelope<T> { success: boolean; data?: T; error?: ApiError }

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    credentials: "include",
    ...init,
    headers: { "content-type": "application/json", ...(init.headers ?? {}) },
  });
  const env = (await res.json()) as ApiEnvelope<T>;
  if (!res.ok || !env.success) {
    throw new Error(env.error?.message ?? `HTTP ${res.status}`);
  }
  return env.data as T;
}
