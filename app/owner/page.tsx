"use client";

import { useEffect, useState } from "react";
import { asCount } from "../../lib/rows";

type HospitalRow = {
  id: string;
  name: string;
  city: string | null;
  status: string;
  created_at: string;
  owner_name: string;
  owner_email: string;
};

type PersonRow = {
  id: string;
  full_name: string;
  email: string;
  role: string;
  status: string;
  created_at: string;
};

type Platform = {
  summary: Record<string, unknown>;
  hospitals: HospitalRow[];
  people: PersonRow[];
};

function count(summary: Record<string, unknown> | null, key: string) {
  const value = asCount(summary?.[key]);
  return value === null ? "—" : value;
}

function when(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString();
}

export default function OwnerHome() {
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/owner", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.error || "Unable to load the platform.");
        if (!controller.signal.aborted) {
          setPlatform({
            summary: body.summary ?? {},
            hospitals: body.hospitals ?? [],
            people: body.people ?? [],
          });
          setError("");
        }
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setPlatform(null);
        setError(reason instanceof Error ? reason.message : "Unable to load the platform.");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
          setSaving("");
        }
      });
    return () => controller.abort();
  }, [refresh]);

  async function review(id: string, decision: "active" | "pending") {
    setSaving(id);
    setError("");
    try {
      const response = await fetch("/api/owner/hospitals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, decision }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to update the hospital.");
      setLoading(true);
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update the hospital.");
      setSaving("");
    }
  }

  const summary = platform?.summary ?? null;
  const hospitals = [...(platform?.hospitals ?? [])].sort((a, b) => {
    if (a.status === b.status) return 0;
    return a.status === "pending" ? -1 : 1;
  });

  const cards = [
    ["Doctors", "doctors"],
    ["Hospitals waiting", "pending_hospitals"],
    ["Patient logins", "patients"],
    ["Charts", "charts"],
    ["Appointments", "appointments"],
    ["Finalized notes", "finalized_notes"],
  ] as const;

  return (
    <section className="p-4 sm:p-6">
      <h1 className="text-3xl font-bold">Platform</h1>
      <p className="mt-2 max-w-2xl text-slate-600">
        Account counts and hospitals waiting for review. Clinical notes stay with the doctor who wrote them.
      </p>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-700">{error}</p>
      )}

      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map(([label, key]) => (
          <div key={key} className="rounded-xl bg-white p-6">
            <p className="text-slate-500">{label}</p>
            <p className="mt-3 text-4xl font-bold text-emerald-700">
              {loading ? "..." : count(summary, key)}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-8 rounded-xl bg-white p-6">
        <h2 className="text-xl font-semibold">Hospitals</h2>
        <p className="mt-2 text-sm text-slate-600">
          Approve a hospital before its doctors appear on the shared schedule.
        </p>
        {loading ? (
          <p role="status" className="mt-4 text-slate-500">Loading hospitals...</p>
        ) : hospitals.length === 0 ? (
          <p className="mt-4 text-slate-600">No hospital accounts yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {hospitals.map((hospital) => (
              <li key={hospital.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div className="min-w-0">
                  <p className="font-semibold">{hospital.name}</p>
                  <p className="mt-1 text-sm text-slate-600">
                    {hospital.owner_name}
                    {hospital.city ? ` · ${hospital.city}` : ""}
                    {hospital.owner_email ? ` · ${hospital.owner_email}` : ""}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">Joined {when(hospital.created_at)}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-1 text-xs font-medium ${
                    hospital.status === "pending" ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-800"
                  }`}>
                    {hospital.status === "pending" ? "Waiting" : "Active"}
                  </span>
                  {hospital.status === "pending" ? (
                    <button
                      type="button"
                      disabled={saving === hospital.id}
                      onClick={() => review(hospital.id, "active")}
                      className="min-h-11 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {saving === hospital.id ? "Saving..." : "Approve"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={saving === hospital.id}
                      onClick={() => review(hospital.id, "pending")}
                      className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm disabled:opacity-50"
                    >
                      {saving === hospital.id ? "Saving..." : "Pause access"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-8 rounded-xl bg-white p-6">
        <h2 className="text-xl font-semibold">Recent accounts</h2>
        <p className="mt-2 text-sm text-slate-600">Names, emails, and roles. No chart text.</p>
        {loading ? (
          <p role="status" className="mt-4 text-slate-500">Loading accounts...</p>
        ) : (platform?.people.length ?? 0) === 0 ? (
          <p className="mt-4 text-slate-600">No accounts yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {platform?.people.map((person) => (
              <li key={person.id} className="flex flex-wrap items-baseline justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{person.full_name}</p>
                  <p className="truncate text-sm text-slate-600">{person.email}</p>
                </div>
                <p className="text-sm text-slate-600">
                  <span className="capitalize">{person.role}</span>
                  {person.status === "pending" ? " · waiting" : ""}
                  <span className="ml-2 text-slate-500">{when(person.created_at)}</span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
