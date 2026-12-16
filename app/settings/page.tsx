"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createAuthClient } from "../../lib/auth";
import { isUuid } from "../../lib/ids";
import {
  homeForRole,
  isAccountRole,
  roleLabel,
  type AccountRole,
  type AccountStatus,
  type WorkspaceHospital,
  type WorkspaceMembership,
} from "../../lib/roles";

export default function Settings() {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AccountRole>("doctor");
  const [status, setStatus] = useState<AccountStatus>("active");
  const [home, setHome] = useState("/");
  const [memberships, setMemberships] = useState<WorkspaceMembership[]>([]);
  const [hospital, setHospital] = useState<WorkspaceHospital | null>(null);
  const [rolesReady, setRolesReady] = useState(false);
  const [hospitalCode, setHospitalCode] = useState("");
  const [accountError, setAccountError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [accountLoading, setAccountLoading] = useState(true);
  const [joined, setJoined] = useState(0);
  const [joinMessage, setJoinMessage] = useState("");
  const [joinError, setJoinError] = useState("");
  const [joining, setJoining] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/account", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!active) return;
        if (response.ok && typeof body?.email === "string") {
          const nextRole = isAccountRole(body.role) ? body.role : "doctor";
          setEmail(body.email);
          setRole(nextRole);
          setStatus(body.status === "pending" ? "pending" : "active");
          setHome(typeof body.home === "string" ? body.home : homeForRole(nextRole));
          setMemberships(Array.isArray(body.memberships) ? body.memberships : []);
          setHospital(body.hospital ?? null);
          setWarnings(Array.isArray(body.warnings) ? body.warnings.filter((item: unknown) => typeof item === "string") : []);
          setRolesReady(body.unavailable !== true);
          setAccountError("");
          return;
        }
        setWarnings([]);
        const { data, error: authError } = await createAuthClient().auth.getUser();
        if (!active) return;
        if (authError) {
          setAccountError("Unable to load the signed-in account.");
          return;
        }
        setEmail(data.user?.email ?? "");
      })
      .catch(() => {
        if (!active) return;
        setWarnings([]);
        setAccountError("Unable to load the signed-in account.");
      })
      .finally(() => {
        if (active) setAccountLoading(false);
      });
    return () => { active = false; };
  }, [joined]);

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

  async function requestJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setJoinError("");
    setJoinMessage("");
    if (!isUuid(hospitalCode.trim())) {
      setJoinError("Enter the hospital code from the hospital account.");
      return;
    }
    setJoining(true);
    try {
      const response = await fetch("/api/clinic/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hospital_id: hospitalCode.trim() }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to send the request.");
      setHospitalCode("");
      setJoinMessage(body?.status === "active"
        ? "You are already connected to this hospital."
        : "Request sent. The hospital accepts it before your schedule is included.");
      setJoined((value) => value + 1);
    } catch (reason) {
      setJoinError(reason instanceof Error ? reason.message : "Unable to send the request.");
    } finally {
      setJoining(false);
    }
  }

  const workspaceCopy = role === "hospital"
    ? "This account is for the hospital, not for writing notes. Charts stay with each doctor."
    : role === "patient"
      ? "You can read visits and finalized notes after a doctor links this email to your chart."
      : role === "owner"
        ? "Owner access covers counts and hospital review. It does not open clinical charts."
        : "Patients, appointments, and notes in this workspace belong to your account. A hospital sees your schedule only after you join and they accept.";

  return (
    <section className="p-4 text-slate-900 sm:p-6">
      <div className="mx-auto max-w-3xl">
        <Link href={home} className="text-emerald-700">← Back</Link>
        <h1 className="mt-6 text-3xl font-bold">Settings</h1>
        <p className="mt-2 text-slate-600">Sign-in details for this account.</p>

        <section className="mt-8 rounded-xl bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold">Account</h2>
          <p className="mt-3 text-sm text-slate-600">
            {accountLoading ? "Loading account..." : `${roleLabel(role)}${status === "pending" ? " · waiting for review" : ""}`}
          </p>
          <label className="mt-5 block text-sm font-medium" htmlFor="account-email">Signed-in email</label>
          <input id="account-email" value={accountLoading ? "" : email} readOnly placeholder={accountLoading ? "Loading account…" : ""} className="mt-2 w-full rounded-lg border border-slate-300 bg-slate-50 p-3 text-slate-700" />
          {accountError && <p role="alert" className="mt-2 text-sm text-red-700">{accountError}</p>}
          <p className="mt-2 text-sm text-slate-500">Changing the email address is handled in Supabase Auth and needs a confirmation link.</p>
        </section>

        {role === "doctor" && rolesReady && (
          <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
            <h2 className="text-xl font-semibold">Hospital</h2>
            <p className="mt-3 text-slate-600">
              Ask the hospital for its code, then request to join. They accept the request before your open appointments are included.
            </p>
            {warnings.map((warning) => (
              <p key={warning} role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{warning}</p>
            ))}
            {memberships.length > 0 && (
              <ul className="mt-4 divide-y divide-slate-100">
                {memberships.map((membership) => (
                  <li key={membership.hospital_id} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
                    <span className="font-medium">{membership.hospital_name}</span>
                    <span className="text-sm capitalize text-slate-600">{membership.status}</span>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={requestJoin} className="mt-4 space-y-3">
              <div>
                <label htmlFor="hospital-code" className="block text-sm font-medium">Hospital code</label>
                <input
                  id="hospital-code"
                  value={hospitalCode}
                  onChange={(event) => setHospitalCode(event.target.value)}
                  required
                  spellCheck={false}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3 font-mono text-sm"
                />
              </div>
              {joinError && <p role="alert" className="text-sm text-red-700">{joinError}</p>}
              {joinMessage && <p role="status" className="text-sm text-emerald-800">{joinMessage}</p>}
              <button type="submit" disabled={joining} className="min-h-11 rounded-lg bg-emerald-700 px-5 font-medium text-white disabled:opacity-60">
                {joining ? "Sending..." : "Request to join"}
              </button>
            </form>
          </section>
        )}

        {role === "hospital" && (
          <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
            <h2 className="text-xl font-semibold">Hospital</h2>
            {warnings.map((warning) => (
              <p key={warning} role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{warning}</p>
            ))}
            {hospital ? (
              <p className="mt-3 text-slate-600">
                {`${hospital.name}${hospital.city ? `, ${hospital.city}` : ""}. ${status === "pending" ? "Waiting for an owner to approve this account." : "The join code is on the hospital page."}`}
              </p>
            ) : warnings.length === 0 ? (
              <p className="mt-3 text-slate-600">Hospital details appear here after the account is created.</p>
            ) : null}
          </section>
        )}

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
          <h2 className="text-xl font-semibold">Access</h2>
          <p className="mt-3 text-slate-600">{workspaceCopy}</p>
        </section>
      </div>
    </section>
  );
}
