"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Lock, ShieldCheck, Sparkles } from "lucide-react";
import { Badge, Button, Card, CardContent, Input } from "@/components/ui/primitives";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("founder@agencyos.local");
  const [password, setPassword] = useState("agencyos-demo-2026");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "login"
          ? { mode: "credentials", email, password }
          : { email, password, fullName };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Authentication failed.");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoEnter() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "demo" }),
      });
      if (!res.ok) {
        setError("Could not start demo session.");
        return;
      }
      router.push("/");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0B0D11] px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/20 text-blue-400 ring-1 ring-blue-500/30">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-[#F3F5F8]">
                AgencyOS
              </h1>
              <p className="text-xs text-[#94A3B8]">
                Lead Generation, AI SDR &amp; Appointment CRM
              </p>
            </div>
          </div>
          <Badge variant="emerald">Free-First Local + Cloud</Badge>
        </div>

        <Card>
          <CardContent className="space-y-5 pt-6">
            <div className="flex rounded-lg border border-[#232836] bg-[#0E1117] p-1">
              <button
                type="button"
                onClick={() => setMode("login")}
                className={`flex-1 cursor-pointer rounded-md py-1.5 text-xs font-medium transition-colors ${
                  mode === "login"
                    ? "bg-[#171B24] text-[#F3F5F8]"
                    : "text-[#94A3B8] hover:text-white"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => setMode("register")}
                className={`flex-1 cursor-pointer rounded-md py-1.5 text-xs font-medium transition-colors ${
                  mode === "register"
                    ? "bg-[#171B24] text-[#F3F5F8]"
                    : "text-[#94A3B8] hover:text-white"
                }`}
              >
                Create account
              </button>
            </div>

            {error ? (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
              >
                {error}
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "register" ? (
                <div>
                  <label htmlFor="fullName" className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                    Full name
                  </label>
                  <Input
                    id="fullName"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Rivera"
                    required
                  />
                </div>
              ) : null}
              <div>
                <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                  Work email
                </label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div>
                <label htmlFor="password" className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                  Password
                </label>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              <Button type="submit" className="w-full" disabled={loading}>
                <Lock className="h-4 w-4" aria-hidden="true" />
                {loading
                  ? "Signing in..."
                  : mode === "login"
                    ? "Sign in to AgencyOS"
                    : "Create workspace admin"}
              </Button>
            </form>

            <div className="relative flex items-center py-1">
              <div className="grow border-t border-[#232836]" />
              <span className="mx-3 text-[11px] text-[#64748B]">or explore right away</span>
              <div className="grow border-t border-[#232836]" />
            </div>

            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={handleDemoEnter}
              disabled={loading}
            >
              <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              Enter Demo Admin Workspace (India + Global)
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>

            <p className="text-center text-[11px] text-[#64748B]">
              Demo credentials pre-filled: founder@agencyos.local / agencyos-demo-2026. Connect Supabase Auth in Integrations whenever ready for production multi-user access.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
