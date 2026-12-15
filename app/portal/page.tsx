"use client";

import { useEffect, useState } from "react";

type Chart = { id: string; full_name: string; age: number; gender: string };
type Visit = {
  id: string;
  appointment_at: string;
  reason: string;
  status: string;
  chart_name: string;
};
type Note = {
  id: string;
  title: string;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  finalized_at: string | null;
  created_at: string;
  chart_name: string;
};

const sections = [
  ["Subjective", "subjective"],
  ["Objective", "objective"],
  ["Assessment", "assessment"],
  ["Plan", "plan"],
] as const;

export default function PortalHome() {
  const [charts, setCharts] = useState<Chart[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/portal", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.error || "Unable to load your care.");
        if (controller.signal.aborted) return;
        setCharts(Array.isArray(body.charts) ? body.charts : []);
        setVisits(Array.isArray(body.appointments) ? body.appointments : []);
        setNotes(Array.isArray(body.notes) ? body.notes : []);
        setError("");
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : "Unable to load your care.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  return (
    <section className="p-4 sm:p-6">
      <h1 className="text-3xl font-bold">My care</h1>
      <p className="mt-2 max-w-2xl text-slate-600">
        Visits and notes a doctor has finalized. Draft notes stay with the clinic.
      </p>

      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}

      {loading ? (
        <p role="status" className="mt-6 text-slate-500">Loading your care...</p>
      ) : charts.length === 0 ? (
        <div className="mt-8 rounded-xl bg-white p-6">
          <h2 className="text-xl font-semibold">No chart linked</h2>
          <p className="mt-2 max-w-xl text-slate-600">
            When a doctor links this email to your chart, visits and finalized notes show up here.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {charts.map((chart) => (
              <div key={chart.id} className="rounded-xl bg-white p-6">
                <p className="text-sm text-slate-500">Chart</p>
                <h2 className="mt-2 text-2xl font-semibold">{chart.full_name}</h2>
                <p className="mt-2 text-slate-600">{chart.age} years · {chart.gender}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 rounded-xl bg-white p-6">
            <h2 className="text-xl font-semibold">Visits</h2>
            {visits.length === 0 ? (
              <p className="mt-4 text-slate-600">No visits on the linked charts.</p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100">
                {visits.map((visit) => (
                  <li key={visit.id} className="flex flex-wrap items-baseline justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{visit.reason}</p>
                      <p className="mt-1 text-sm text-slate-600">{visit.chart_name}</p>
                    </div>
                    <p className="text-sm text-slate-600">
                      {new Date(visit.appointment_at).toLocaleString()}
                      <span className="ml-2 rounded-lg bg-slate-100 px-2 py-1">{visit.status}</span>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-8 rounded-xl bg-white p-6">
            <h2 className="text-xl font-semibold">Finalized notes</h2>
            {notes.length === 0 ? (
              <p className="mt-4 text-slate-600">No finalized notes yet.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {notes.map((note) => (
                  <details key={note.id} className="rounded-lg border border-slate-200 p-4">
                    <summary className="cursor-pointer font-medium text-emerald-900">
                      {note.title}
                      <span className="mt-1 block text-sm font-normal text-slate-600">
                        {note.chart_name}
                        {" · "}
                        {new Date(note.finalized_at || note.created_at).toLocaleDateString()}
                      </span>
                    </summary>
                    <div className="mt-4 space-y-4">
                      {sections.map(([label, key]) => (
                        <div key={key}>
                          <h3 className="text-sm font-semibold text-emerald-800">{label}</h3>
                          <p className="mt-1 whitespace-pre-wrap text-slate-800">{note[key] || "Not documented"}</p>
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
