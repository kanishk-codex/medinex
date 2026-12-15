"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createAuthClient } from "../../../lib/auth";
import { isAccountRole } from "../../../lib/roles";

const fieldClass = "mt-2 w-full rounded-lg border border-slate-300 bg-white p-3";

export default function ResetPassword() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Choose a password with at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const { error: updateError } = await createAuthClient().auth.updateUser({ password });
      if (updateError) {
        setError("This reset link is no longer valid. Request a new one from sign in.");
        return;
      }
      const response = await fetch("/api/account", { cache: "no-store" });
      const body = await response.json().catch(() => null);
      router.replace(response.ok && body && isAccountRole(body.role) && typeof body.home === "string" ? body.home : "/");
      router.refresh();
    } catch {
      setError("Unable to update the password. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="flex min-h-screen flex-1 flex-col px-4 py-10">
      <div className="m-auto w-full max-w-md rounded-2xl bg-white p-6 sm:p-8">
        <p className="text-lg font-semibold tracking-tight text-emerald-800">Medinex</p>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">Choose a new password</h1>
        <p className="mt-2 text-sm text-slate-600">
          Use at least 8 characters. After this, you return to your own home.
        </p>
        <form onSubmit={save} className="mt-6 space-y-4">
          <div>
            <label htmlFor="new-password" className="block text-sm font-medium">New password</label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="confirm-password" className="block text-sm font-medium">Confirm new password</label>
            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className={fieldClass}
            />
          </div>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="min-h-11 w-full rounded-lg bg-emerald-700 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            {loading ? "Updating..." : "Update password"}
          </button>
        </form>
      </div>
    </section>
  );
}
