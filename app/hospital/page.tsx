"use client";

import { useEffect, useState } from "react";

type DoctorRow = {
  membership_id: string;
  full_name: string;
  email: string;
  status: string;
};

type Visit = {
  id: string;
  appointment_at: string;
  reason: string;
  status: string;
  patient_name: string;
  doctor_name: string;
};

type Workspace = {
  hospital: { id: string; name: string; city: string | null; status: string };
  doctors: DoctorRow[];
  upcoming: Visit[];
  counts: { doctors: number; pending_doctors: number; open_appointments: number };
};

function asList<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : [];
}

export default function HospitalHome() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/hospital", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok || !body?.hospital) {
          throw new Error(body?.error || "Unable to load the hospital.");
        }
        if (controller.signal.aborted) return;
        setWorkspace({
          hospital: body.hospital,
          doctors: asList(body.doctors),
          upcoming: asList(body.upcoming),
          counts: {
            doctors: Number(body.counts?.doctors ?? 0),
            pending_doctors: Number(body.counts?.pending_doctors ?? 0),
            open_appointments: Number(body.counts?.open_appointments ?? 0),
          },
        });
        setError("");
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setWorkspace(null);
        setError(reason instanceof Error ? reason.message : "Unable to load the hospital.");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
          setSaving("");
        }
      });
    return () => controller.abort();
  }, [refresh]);

  async function review(id: string, decision: "active" | "declined") {
    setSaving(id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/hospital/memberships", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, decision }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to update the doctor.");
      setLoading(true);
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update the doctor.");
      setSaving("");
    }
  }

  async function copyCode() {
    if (!workspace) return;
    setNotice("");
    try {
      await navigator.clipboard.writeText(workspace.hospital.id);
      setNotice("Hospital code copied.");
    } catch {
      setNotice("Select the code and copy it from the field.");
    }
  }

  const pending = workspace?.hospital.status === "pending";
  const cards = [
    ["Doctors", workspace?.counts.doctors],
    ["Requests waiting", workspace?.counts.pending_doctors],
    ["Open appointments", workspace?.counts.open_appointments],
  ] as const;

  return (
    <section className="p-4 sm:p-6">
      <h1 className="text-3xl font-bold">{workspace?.hospital.name ?? "Hospital"}</h1>
      <p className="mt-2 max-w-2xl text-slate-600">
        {workspace?.hospital.city ? `${workspace.hospital.city}. ` : ""}
        Doctors on this account, and the appointments they still have open.
      </p>

      {pending && (
        <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          This hospital is waiting for review. You can see requests, but the shared schedule stays hidden until an owner approves the account.
        </p>
      )}

      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}

      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded-xl bg-white p-6">
            <p className="text-slate-500">{label}</p>
            <p className="mt-3 text-4xl font-bold text-emerald-700">{loading ? "..." : value ?? "—"}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 rounded-xl bg-white p-6">
        <h2 className="text-xl font-semibold">Hospital code</h2>
        <p className="mt-2 text-sm text-slate-600">
          A doctor enters this code in Settings to ask to join.
        </p>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <label className="sr-only" htmlFor="hospital-code">Hospital code</label>
          <input
            id="hospital-code"
            readOnly
            value={loading ? "" : workspace?.hospital.id ?? ""}
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-sm"
          />
          <button
            type="button"
            onClick={copyCode}
            disabled={!workspace}
            className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm disabled:opacity-50"
          >
            Copy code
          </button>
        </div>
      </div>

      <div className="mt-8 rounded-xl bg-white p-6">
        <h2 className="text-xl font-semibold">Doctors</h2>
        {loading ? (
          <p role="status" className="mt-4 text-slate-500">Loading doctors...</p>
        ) : (workspace?.doctors.length ?? 0) === 0 ? (
          <p className="mt-4 text-slate-600">No doctors have asked to join yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {workspace?.doctors.map((doctor) => (
              <li key={doctor.membership_id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div className="min-w-0">
                  <p className="font-semibold">{doctor.full_name}</p>
                  <p className="truncate text-sm text-slate-600">{doctor.email}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium capitalize text-slate-700">
                    {doctor.status}
                  </span>
                  {doctor.status !== "active" && (
                    <button
                      type="button"
                      disabled={pending || saving === doctor.membership_id}
                      onClick={() => review(doctor.membership_id, "active")}
                      className="min-h-11 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Accept
                    </button>
                  )}
                  {doctor.status !== "declined" && (
                    <button
                      type="button"
                      disabled={pending || saving === doctor.membership_id}
                      onClick={() => review(doctor.membership_id, "declined")}
                      className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm disabled:opacity-50"
                    >
                      {doctor.status === "active" ? "Remove" : "Decline"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-8 rounded-xl bg-white p-6">
        <h2 className="text-xl font-semibold">Open schedule</h2>
        <p className="mt-2 text-sm text-slate-600">
          Scheduled, checked in, or in progress across accepted doctors.
        </p>
        {loading ? (
          <p role="status" className="mt-4 text-slate-500">Loading schedule...</p>
        ) : pending ? (
          <p className="mt-4 text-slate-600">The schedule opens after this hospital is approved.</p>
        ) : (workspace?.upcoming.length ?? 0) === 0 ? (
          <p className="mt-4 text-slate-600">No open appointments.</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {workspace?.upcoming.map((visit) => (
              <li key={visit.id} className="flex flex-wrap items-baseline justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold">{visit.patient_name || "Patient"}</p>
                  <p className="mt-1 text-sm text-slate-600">{visit.reason}</p>
                  <p className="mt-1 text-sm text-slate-500">{visit.doctor_name}</p>
                </div>
                <p className="text-sm text-slate-600">
                  {new Date(visit.appointment_at).toLocaleString()}
                  <span className="ml-2 rounded-lg bg-slate-100 px-2 py-1 text-slate-700">{visit.status}</span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
