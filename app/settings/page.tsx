"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createAuthClient } from "../../lib/auth";

export default function Settings() {
  const [email, setEmail] = useState("");
  const [accountError, setAccountError] = useState("");
  const [accountLoading, setAccountLoading] = useState(true);
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    createAuthClient().auth.getUser().then(({ data, error: authError }) => {
      if (!active) return;
      if (authError) {
        setAccountError("Unable to load the signed-in account.");
        return;
      }
      setEmail(data.user?.email ?? "");
    }).catch(() => {
      if (active) setAccountError("Unable to load the signed-in account.");
    }).finally(() => {
      if (active) setAccountLoading(false);
    });
    return () => { active = false; };
  }, []);

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");
    if (password.length < 8) {
      setError("Choose a password with at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    if (!email) {
      setError("Sign in again before changing the password.");
      return;
    }
    setLoading(true);
    try {
      const supabase = createAuthClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password: currentPassword,
      });
      if (signInError) {
        setError("The current password is incorrect.");
        return;
      }
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setCurrentPassword("");
      setPassword("");
      setConfirmPassword("");
      setMessage("Password updated.");
    } catch {
      setError("Unable to update the password. Please sign in again and retry.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="p-4 text-slate-900 sm:p-6">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="text-emerald-700">← Back to Dashboard</Link>
        <h1 className="mt-6 text-3xl font-bold">Settings</h1>
        <p className="mt-2 text-slate-600">Manage your Medinex sign-in account.</p>

        <section className="mt-8 rounded-xl bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold">Account</h2>
          <label className="mt-5 block text-sm font-medium" htmlFor="account-email">Signed-in email</label>
          <input id="account-email" value={accountLoading ? "" : email} readOnly placeholder={accountLoading ? "Loading account…" : ""} className="mt-2 w-full rounded-lg border border-slate-300 bg-slate-50 p-3 text-slate-700" />
          {accountError && <p role="alert" className="mt-2 text-sm text-red-700">{accountError}</p>}
          <p className="mt-2 text-sm text-slate-500">Email changes are managed through Supabase Auth and require email confirmation.</p>
        </section>

        <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold">Change password</h2>
          <form onSubmit={changePassword} className="mt-5 space-y-4">
            <div>
              <label className="block text-sm font-medium" htmlFor="current-password">Current password</label>
              <input id="current-password" type="password" autoComplete="current-password" required value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 p-3" />
            </div>
            <div>
              <label className="block text-sm font-medium" htmlFor="new-password">New password</label>
              <input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={event => setPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 p-3" />
            </div>
            <div>
              <label className="block text-sm font-medium" htmlFor="confirm-password">Confirm new password</label>
              <input id="confirm-password" type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 p-3" />
            </div>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
            <button type="submit" disabled={loading || accountLoading || !email} className="rounded-lg bg-emerald-700 px-5 py-3 font-medium text-white disabled:opacity-60">
              {loading ? "Updating…" : "Update password"}
            </button>
          </form>
        </section>

        <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold">Workspace</h2>
          <p className="mt-3 text-slate-600">This version has a personal workspace: patients, appointments, and notes are isolated to the account that created them. Organization and staff management need an organization membership model before they can be configured here.</p>
        </section>
      </div>
    </section>
  );
}
