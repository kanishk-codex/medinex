"use client";

import { useState } from "react";
import { createAuthClient } from "../lib/auth";

export default function LogoutButton({ compact = false }: { compact?: boolean }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogout() {
    setLoading(true);
    setError("");

    try {
      const supabase = createAuthClient();
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) throw signOutError;
      window.location.replace("/login");
    } catch {
      setError("Sign out failed. Try again.");
      setLoading(false);
    }
  }

  return (
    <div className={compact ? "md:text-center" : ""}>
      <button
        type="button"
        onClick={handleLogout}
        disabled={loading}
        className="mt-3 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 hover:bg-slate-50 disabled:opacity-50"
      >
        <span className={compact ? "md:sr-only" : ""}>
          {loading ? "Signing out..." : "Sign out"}
        </span>
        {compact && (
          <span className="hidden md:inline" aria-hidden="true">
            {loading ? "..." : "Out"}
          </span>
        )}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
