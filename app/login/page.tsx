"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createAuthClient } from "../../lib/auth";
import {
  authMode,
  authPanels,
  isAccountRole,
  signInDecision,
  signupRole,
  type AccountRole,
  type AuthMode,
} from "../../lib/roles";

const fieldClass = "mt-2 w-full rounded-lg border border-slate-300 bg-white p-3";

function authErrorMessage(message: string, kind: "signin" | "signup" | "reset") {
  const lower = message.toLowerCase();
  if (lower.includes("confirm")) {
    return "Confirm your email first. The link is in your inbox.";
  }
  if (lower.includes("rate") || lower.includes("too many")) {
    return "Too many attempts. Wait a minute and try again.";
  }
  if (kind === "signup" && (lower.includes("already") || lower.includes("registered"))) {
    return "An account with that email already exists. Sign in instead.";
  }
  if (kind === "signup" && lower.includes("password")) {
    return "Choose a password with at least 8 characters.";
  }
  if (kind === "signup" && lower.includes("owner")) {
    return "Owner accounts are issued separately.";
  }
  if (kind === "signin") return "Unable to sign in. Check your email and password.";
  if (kind === "signup") return "Unable to create the account. Check the email and password and try again.";
  return "Unable to send a reset email right now. Try again in a few minutes.";
}

export default function Login() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedRole = searchParams.get("role");
  const role: AccountRole = isAccountRole(requestedRole) ? requestedRole : "doctor";
  const mode = authMode(searchParams.get("mode"), role);
  const panel = authPanels.find((item) => item.id === role) ?? authPanels[0];
  const linkError = searchParams.get("error") === "link"
    ? "That link expired. Request a new one."
    : searchParams.get("error") === "role"
      ? "The account role could not be read, so you were not placed in the doctor workspace."
      : "";

  const [fullName, setFullName] = useState("");
  const [hospitalName, setHospitalName] = useState("");
  const [hospitalCity, setHospitalCity] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  function writeAuth(nextRole: AccountRole, nextMode: AuthMode) {
    const params = new URLSearchParams();
    params.set("role", nextRole);
    if (nextMode !== "signin") params.set("mode", nextMode);
    const next = `/login?${params.toString()}`;
    const current = `/login?${searchParams.toString()}`;
    if (current !== next) router.replace(next, { scroll: false });
  }

  function selectRole(nextRole: AccountRole) {
    setError("");
    setNotice("");
    const nextMode = nextRole === "owner" && mode === "signup" ? "signin" : mode;
    writeAuth(nextRole, nextMode);
  }

  function selectMode(nextMode: AuthMode) {
    setError("");
    setNotice("");
    writeAuth(role, nextMode);
  }

  async function finishSignedIn(expected: AccountRole, fromSignUp: boolean) {
    const response = await fetch("/api/account", { cache: "no-store" });
    const body = await response.json().catch(() => null);
    const decision = signInDecision(expected, {
      role: isAccountRole(body?.role) ? body.role : null,
      unresolved: !response.ok || body?.unresolved === true || !isAccountRole(body?.role),
    }, { fromSignUp, email: email.trim() });

    if (decision.type === "enter") {
      router.replace(decision.home);
      router.refresh();
      return;
    }

    await createAuthClient().auth.signOut();
    if (decision.type === "wrong-panel") writeAuth(decision.role, "signin");
    setError(decision.message);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);

    try {
      const supabase = createAuthClient();
      const address = email.trim();

      if (mode === "forgot") {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(address, {
          redirectTo: `${window.location.origin}/auth/callback?next=/auth/reset`,
        });
        if (resetError && !resetError.message.toLowerCase().includes("not found")) {
          setError(authErrorMessage(resetError.message, "reset"));
          return;
        }
        setNotice("If an account exists for that email, a reset link is on the way.");
        return;
      }

      if (mode === "signup") {
        const chosen = signupRole(role);
        if (!chosen) {
          setError("Owner accounts are issued separately.");
          return;
        }
        if (fullName.trim().length < 2) {
          setError("Enter the name people should see on the account.");
          return;
        }
        if (chosen === "hospital" && hospitalName.trim().length < 2) {
          setError("Enter the hospital or clinic name.");
          return;
        }
        if (password.length < 8) {
          setError("Choose a password with at least 8 characters.");
          return;
        }
        if (password !== confirmPassword) {
          setError("The passwords do not match.");
          return;
        }

        const { data, error: signUpError } = await supabase.auth.signUp({
          email: address,
          password,
          options: {
            data: {
              role: chosen,
              full_name: fullName.trim(),
              hospital_name: hospitalName.trim(),
              hospital_city: hospitalCity.trim(),
            },
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });

        if (signUpError) {
          setError(authErrorMessage(signUpError.message, "signup"));
          return;
        }

        if (!data.session) {
          setNotice("Check your email for a confirmation link, then sign in.");
          return;
        }

        await finishSignedIn(chosen, true);
        return;
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: address,
        password,
      });

      if (signInError) {
        setError(authErrorMessage(signInError.message, "signin"));
        return;
      }

      await finishSignedIn(role, false);
    } catch {
      setError("Unable to connect. Try again.");
    } finally {
      setLoading(false);
    }
  }

  const visibleError = error || (linkError && !notice ? linkError : "");
  const heading = mode === "forgot" ? "Reset password" : mode === "signup" ? "Create account" : "Sign in";
  const copy = mode === "forgot"
    ? "Enter the email on the account. If it matches, a reset link is sent."
    : mode === "signup"
      ? panel.signUp
      : panel.signIn;

  return (
    <section className="grid min-h-screen flex-1 lg:grid-cols-[18.5rem_minmax(0,1fr)]">
      <div className="hidden border-r border-slate-200 px-8 py-10 lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-auto">
        <p className="text-lg font-semibold tracking-tight text-emerald-800">Medinex</p>
        <p className="mt-1 text-sm text-slate-600">Clinical workspace</p>
        <div role="group" aria-label="Account type" className="mt-10 space-y-2">
          {authPanels.map((item) => {
            const selected = item.id === role;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={selected}
                onClick={() => selectRole(item.id)}
                className={`block w-full rounded-lg border-l-2 px-3 py-3 text-left ${
                  selected
                    ? "border-emerald-700 bg-white"
                    : "border-transparent hover:bg-white/70"
                }`}
              >
                <span className="block text-sm font-semibold text-slate-900">{item.label}</span>
                <span className="mt-0.5 block text-sm text-slate-600">{item.detail}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex min-h-screen flex-col px-4 py-8 sm:px-6">
        <div className="m-auto w-full max-w-md rounded-2xl bg-white p-6 sm:p-8">
          <p className="text-lg font-semibold tracking-tight text-emerald-800 lg:hidden">Medinex</p>
          <div role="group" aria-label="Account type" className="mt-4 grid grid-cols-4 gap-1 lg:hidden">
            {authPanels.map((item) => {
              const selected = item.id === role;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => selectRole(item.id)}
                  className={`min-h-11 rounded-lg px-1 text-sm ${
                    selected ? "bg-emerald-800 font-semibold text-white" : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <h1 className="mt-6 text-2xl font-semibold tracking-tight">{heading}</h1>
          <p className="mt-2 text-sm text-slate-600">{copy}</p>

          {panel.allowSignup && mode !== "forgot" && (
            <div className="mt-6 grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1">
              {(["signin", "signup"] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={mode === item}
                  onClick={() => selectMode(item)}
                  className={`min-h-11 rounded-md text-sm ${
                    mode === item ? "bg-white font-semibold text-slate-900" : "text-slate-600"
                  }`}
                >
                  {item === "signin" ? "Sign in" : "Create account"}
                </button>
              ))}
            </div>
          )}

          {role === "owner" && (
            <p className="mt-4 text-sm text-slate-600">
              There is no public registration for an owner. An existing account is granted from the database.
            </p>
          )}

          {notice ? (
            <div className="mt-6">
              <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
                {notice}
              </p>
              <button
                type="button"
                onClick={() => {
                  setNotice("");
                  selectMode("signin");
                }}
                className="mt-4 min-h-11 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white"
              >
                Back to sign in
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {mode === "signup" && (
                <div>
                  <label htmlFor="full-name" className="block text-sm font-medium">Full name</label>
                  <input
                    id="full-name"
                    name="name"
                    autoComplete="name"
                    required
                    minLength={2}
                    maxLength={100}
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    className={fieldClass}
                  />
                </div>
              )}

              {mode === "signup" && role === "hospital" && (
                <>
                  <div>
                    <label htmlFor="hospital-name" className="block text-sm font-medium">Hospital or clinic name</label>
                    <input
                      id="hospital-name"
                      name="organization"
                      autoComplete="organization"
                      required
                      minLength={2}
                      maxLength={120}
                      value={hospitalName}
                      onChange={(event) => setHospitalName(event.target.value)}
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="hospital-city" className="block text-sm font-medium">City <span className="font-normal text-slate-500">(optional)</span></label>
                    <input
                      id="hospital-city"
                      name="city"
                      autoComplete="address-level2"
                      maxLength={80}
                      value={hospitalCity}
                      onChange={(event) => setHospitalCity(event.target.value)}
                      className={fieldClass}
                    />
                  </div>
                </>
              )}

              <div>
                <label htmlFor="email" className="block text-sm font-medium">Email address</label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className={fieldClass}
                />
              </div>

              {mode !== "forgot" && (
                <div>
                  <label htmlFor="password" className="block text-sm font-medium">Password</label>
                  <input
                    id="password"
                    type="password"
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    required
                    minLength={mode === "signup" ? 8 : undefined}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className={fieldClass}
                  />
                </div>
              )}

              {mode === "signup" && (
                <div>
                  <label htmlFor="confirm-password" className="block text-sm font-medium">Confirm password</label>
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
              )}

              {visibleError && (
                <p role="alert" className="text-sm text-red-700">{visibleError}</p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="min-h-11 w-full rounded-lg bg-emerald-700 px-4 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {loading
                  ? mode === "signup"
                    ? "Creating account..."
                    : mode === "forgot"
                      ? "Sending..."
                      : "Signing in..."
                  : heading}
              </button>

              {mode === "signin" && (
                <button
                  type="button"
                  onClick={() => selectMode("forgot")}
                  className="min-h-11 w-full text-sm text-emerald-800"
                >
                  Forgot password?
                </button>
              )}

              {mode === "forgot" && (
                <button
                  type="button"
                  onClick={() => selectMode("signin")}
                  className="min-h-11 w-full text-sm text-emerald-800"
                >
                  Back to sign in
                </button>
              )}
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
