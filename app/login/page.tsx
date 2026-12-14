
"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createAuthClient } from "../../lib/auth";

export default function Login() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const supabase = createAuthClient();

      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        setError("Unable to sign in. Check your email and password.");
        return;
      }

      router.replace("/");
      router.refresh();

    } catch {
      setError("Unable to connect. Please try again.");

    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="flex min-h-screen items-center justify-center p-6">

      <div className="w-full max-w-md rounded-2xl bg-white p-8">

        <h1 className="text-2xl font-semibold tracking-tight text-emerald-800">
          Medinex
        </h1>

        <h2 className="mt-4 text-xl font-semibold">
          Sign in to your workspace
        </h2>

        <p className="mt-2 text-sm text-slate-600">
          Use the email and password for this environment.
        </p>

        <form onSubmit={handleLogin} className="mt-8 space-y-5">

          <div>
            <label htmlFor="email" className="block text-sm font-medium mb-2">
              Email address
            </label>

            <input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full border border-slate-300 rounded-lg p-3"
              placeholder="Enter your email"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium mb-2">
              Password
            </label>

            <input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full border border-slate-300 rounded-lg p-3"
              placeholder="Enter your password"
            />
          </div>

          {error && (
            <p role="alert" className="text-red-600 text-sm">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-lg p-3 font-semibold"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>

        </form>

        <p className="text-xs text-slate-400 text-center mt-6">
          Medinex Development Environment
        </p>

      </div>
    </section>
  );
}
