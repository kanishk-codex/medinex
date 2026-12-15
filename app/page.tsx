
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type UpcomingAppointment = {
  id: string;
  appointment_at: string;
  reason: string;
  status: string;
  patient_name: string;
};

type DashboardStats = {
  totalPatients: number;
  appointments: number;
  clinicalNotes: number;
  aiConsultations: number;
  database: string;
  upcoming?: UpcomingAppointment[];
};

export default function Home() {
  const [stats, setStats] =
    useState<DashboardStats | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/dashboard", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Dashboard request failed.");
        return response.json() as Promise<DashboardStats>;
      })
      .then(data => {
        if (!controller.signal.aborted) setStats(data);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setStats(null);
        setError("Unable to load dashboard statistics.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [refresh]);

  const statistics = [
    {
      name: "Total Patients",
      value: loading ? "..." : stats?.totalPatients ?? "—",
      status: loading
        ? "Loading..."
        : stats
          ? "Registered here"
          : "Unable to retrieve count",
      path: "/patients",
    },
    {
      name: "Appointments",
      value: loading ? "..." : stats?.appointments ?? "—",
      status: loading
        ? "Loading..."
        : stats
          ? "On the schedule"
          : "Unable to retrieve count",
      path: "/appointments",
    },
    {
      name: "Clinical Notes",
      value: loading ? "..." : stats?.clinicalNotes ?? "—",
      status: loading
        ? "Loading..."
        : stats
          ? "Saved notes"
          : "Unable to retrieve count",
      path: "/records",
    },
    {
      name: "AI Scribe Notes",
      value: loading ? "..." : stats?.aiConsultations ?? "—",
      status: stats ? "Saved from the scribe" : loading ? "Loading..." : "Unable to retrieve count",
      path: "/scribe",
    },
  ];

  return (
    <section className="p-6">

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">
            Clinical Dashboard
          </h1>

          <p className="text-slate-500 mt-2">
            Welcome to your Medinex workspace.
          </p>
        </div>

        <button
          onClick={() => {
            setLoading(true);
            setError("");
            setRefresh(value => value + 1);
          }}
          disabled={loading}
          className="bg-white border border-slate-200 px-4 py-2 rounded-lg disabled:opacity-50"
        >
          {loading ? "Refreshing..." : "Refresh Data"}
        </button>
      </div>

      <div className="mt-6">
        <span
          className={`inline-block rounded-full px-4 py-2 text-sm ${
            stats
              ? "bg-green-100 text-green-800"
              : "bg-amber-100 text-amber-800"
          }`}
        >
          {loading
            ? "Checking database..."
            : stats
              ? "Database Online"
              : "Database status unavailable"}
        </span>
      </div>

      {error && (
        <p role="alert" className="mt-4 p-3 rounded-lg bg-red-50 text-red-700">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mt-8">
        {statistics.map((stat) => (
          <Link
            key={stat.name}
            href={stat.path}
            className="bg-white p-6 rounded-xl shadow-sm hover:shadow-md transition-shadow"
          >
            <p className="text-slate-500">
              {stat.name}
            </p>

            <h3 className="text-4xl font-bold mt-3 text-emerald-700">
              {stat.value}
            </h3>

            <p className="text-sm text-slate-500 mt-2">
              {stat.status}
            </p>
          </Link>
        ))}
      </div>

      <div className="mt-8 rounded-xl bg-white p-6 shadow-sm">
        <h2 className="text-xl font-semibold">Next appointments</h2>
        <p className="mt-2 text-sm text-slate-600">
          Scheduled, checked in, or in progress.
        </p>
        {loading ? (
          <p role="status" className="mt-4 text-slate-500">Loading appointments...</p>
        ) : !stats ? null : (stats.upcoming ?? []).length === 0 ? (
          <p className="mt-4 text-slate-600">No open appointments.</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {(stats.upcoming ?? []).map((appointment) => (
              <li key={appointment.id} className="flex flex-wrap items-baseline justify-between gap-3 py-3">
                <div className="min-w-0">
                  <Link href="/appointments" className="font-semibold text-emerald-800 hover:underline">
                    {appointment.patient_name || "Registered patient"}
                  </Link>
                  <p className="mt-1 text-sm text-slate-600">{appointment.reason}</p>
                </div>
                <p className="text-sm text-slate-600">
                  {new Date(appointment.appointment_at).toLocaleString()}
                  <span className="ml-2 rounded-lg bg-slate-100 px-2 py-1 text-slate-700">{appointment.status}</span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-8 rounded-xl border-l-4 border-l-emerald-700 bg-white p-6">
        <h2 className="text-xl font-semibold">
          AI scribe
        </h2>

        <p className="mt-2 max-w-xl text-slate-600">
          Transcribe a visit, check the wording, and save a SOAP draft.
        </p>

        <Link
          href="/scribe"
          className="mt-4 inline-block rounded-lg bg-emerald-700 px-5 py-3 text-white"
        >
          Open AI scribe
        </Link>
      </div>

      <div className="bg-white p-6 rounded-xl mt-8 shadow-sm">
        <h2 className="text-xl font-bold">
          Quick Actions
        </h2>

        <div className="flex flex-wrap gap-3 mt-5">

          <Link
            href="/patients"
            className="bg-emerald-700 text-white px-5 py-3 rounded-lg"
          >
            + Register Patient
          </Link>

          <Link
            href="/appointments"
            className="bg-slate-100 px-5 py-3 rounded-lg"
          >
            View Appointments
          </Link>

        </div>
      </div>

    </section>
  );
}
