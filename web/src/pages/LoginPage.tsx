import { useState } from "react";
import type { FormEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useLogin } from "@/api/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const login = useLogin();
  const nav = useNavigate();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    try { await login.mutateAsync({ email, password }); nav("/dashboard"); } catch { /* error state set by mutation */ }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <form onSubmit={onSubmit} className="w-full max-w-sm space-y-4 rounded-lg border border-gray-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold text-gray-900">Sign in</h1>
        <div className="space-y-1">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="password">Password</Label>
          <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
        </div>
        {login.error ? <p className="text-sm text-red-600">{(login.error as Error).message}</p> : null}
        <Button type="submit" disabled={login.isPending} className="w-full">{login.isPending ? "Signing in…" : "Sign in"}</Button>
        <p className="text-sm text-gray-600">No account? <Link to="/signup" className="text-gray-900 underline">Sign up</Link></p>
      </form>
    </div>
  );
}
