"use client";

import { useState } from "react";
import { createAuthClient } from "../lib/auth";

export default function LogoutButton() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogout() {
    setLoading(true);
    setError("");

    try {
      const supabase = createAuthClient();
      const { error } = await supabase.auth.signOut();

      if (error) {
        throw error;
      }

      window.location.replace("/login");
    } catch {
      setError("Logout failed. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div className="text-right">
      <button
        type="button"
        onClick={handleLogout}
        disabled={loading}
        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 hover:bg-slate-50 disabled:opacity-50"
      >
        {loading ? "Signing out..." : "Log out"}
      </button>

      {error && (
        <p role="alert" className="mt-1 max-w-48 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}