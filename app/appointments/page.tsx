
"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { listOf } from "../../lib/rows";
import { isUpcomingSlot, isWithinHorizon, toDateTimeLocalValue, MAX_SLOT_HORIZON_MS } from "../../lib/schedule";

type Patient = {
  id: string;
  full_name: string;
};

type Appointment = {
  id: string;
  patient_id: string;
  appointment_at: string;
  reason: string;
  status: string;
  patient_name?: string;
};

const statuses = [
  "Scheduled",
  "Checked In",
  "In Progress",
  "Completed",
  "Cancelled",
  "No Show",
];

export default function Appointments() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] =
    useState<Appointment[]>([]);

  const [patientChoice, setPatientChoice] = useState<string | null>(null);
  const [slotWindow, setSlotWindow] = useState({ min: "", max: "" });
  const [dateTime, setDateTime] = useState("");
  const [reason, setReason] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updating, setUpdating] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [patientError, setPatientError] = useState("");
  const [filter, setFilter] = useState("All");
  const [rescheduleId, setRescheduleId] = useState("");
  const [rescheduleAt, setRescheduleAt] = useState("");
  const [rescheduleReason, setRescheduleReason] = useState("");
  const searchParams = useSearchParams();
  const requestedPatient = searchParams.get("patient") ?? "";
  const patientId = patientChoice ?? (
    patients.some((patient) => patient.id === requestedPatient) ? requestedPatient : ""
  );

  function rememberSlotWindow() {
    if (slotWindow.min) return;
    const start = Date.now();
    setSlotWindow({
      min: toDateTimeLocalValue(new Date(start)),
      max: toDateTimeLocalValue(new Date(start + MAX_SLOT_HORIZON_MS)),
    });
  }

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      try {
        const [patientResponse, appointmentResponse] =
          await Promise.all([
            fetch("/api/patients", {
              cache: "no-store",
            }),
            fetch("/api/appointments", {
              cache: "no-store",
            }),
          ]);

        const patientData = await patientResponse.json().catch(() => null);
        const appointmentData = await appointmentResponse.json().catch(() => null);

        if (!cancelled) {
          if (patientResponse.ok) {
            setPatients(listOf<Patient>(patientData?.patients));
            setPatientError("");
          } else {
            setPatients([]);
            setPatientError("Unable to load patients.");
          }

          if (appointmentResponse.ok) {
            setAppointments(listOf<Appointment>(appointmentData?.appointments));
            setLoadError("");
          } else {
            setAppointments([]);
            setLoadError("Unable to load appointments.");
          }
        }

      } catch {
        if (!cancelled) {
          setPatientError("Unable to load patients.");
          setLoadError("Unable to load appointments.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadData();
    return () => {
      cancelled = true;
    };
  }, []);

  async function scheduleAppointment(
    e: FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    const selected = new Date(dateTime);
    if (!Number.isFinite(selected.getTime())) {
      setError("Choose a valid date and time.");
      return;
    }
    if (!isUpcomingSlot(selected, Date.now())) {
      setError("Choose a future date and time.");
      return;
    }
    if (!isWithinHorizon(selected, Date.now())) {
      setError("Choose a time within the next two years.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/appointments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          patient_id: patientId,
          appointment_at: selected.toISOString(),
          reason: reason.trim(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error);
      }

      setAppointments((previous) =>
        [...previous, data.appointment].sort(
          (a, b) =>
            new Date(a.appointment_at).getTime() -
            new Date(b.appointment_at).getTime()
        )
      );

      setMessage("Appointment scheduled successfully.");
      setPatientChoice("");
      setDateTime("");
      setReason("");
      setFilter("All");

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Scheduling failed"
      );
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(
    id: string,
    status: string
  ) {
    setUpdating(id);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `/api/appointments/${id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error);
      }

      setAppointments((previous) =>
        previous.map((appointment) =>
          appointment.id === id
            ? data.appointment
            : appointment
        )
      );

      setMessage("Appointment status updated.");

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Update failed"
      );
    } finally {
      setUpdating("");
    }
  }

  async function rescheduleAppointment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selected = new Date(rescheduleAt);
    if (!Number.isFinite(selected.getTime()) || !isUpcomingSlot(selected, Date.now())) {
      setError("Choose a future date and time.");
      return;
    }
    if (!isWithinHorizon(selected, Date.now())) {
      setError("Choose a time within the next two years.");
      return;
    }
    if (rescheduleReason.trim().length < 2) {
      setError("Enter a reason for the consultation.");
      return;
    }

    setUpdating(rescheduleId);
    setError("");
    setMessage("");

    try {
      const response = await fetch(`/api/appointments/${rescheduleId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointment_at: selected.toISOString(),
          reason: rescheduleReason.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to reschedule");

      setAppointments((previous) =>
        previous
          .map((appointment) => appointment.id === rescheduleId ? data.appointment : appointment)
          .sort((a, b) => new Date(a.appointment_at).getTime() - new Date(b.appointment_at).getTime())
      );
      setRescheduleId("");
      setMessage("Appointment rescheduled.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to reschedule");
    } finally {
      setUpdating("");
    }
  }

  function appointmentName(appointment: Appointment) {
    return appointment.patient_name
      || patients.find((patient) => patient.id === appointment.patient_id)?.full_name
      || "Registered patient";
  }

  const filteredAppointments = appointments.filter(
    (appointment) =>
      filter === "All" || appointment.status === filter
  );

  return (
    <section className="p-6">

      <h1 className="text-3xl font-bold">
        Appointment Management
      </h1>

      <p className="text-slate-500 mt-2">
        Schedule and manage patient consultations.
      </p>

      <p className="mt-4 text-sm bg-amber-50 text-amber-800 rounded-lg p-3">
        Development environment — fictional data only.
      </p>

      {patientError && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-700">
          {patientError}
        </p>
      )}

      {loadError && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-700">
          {loadError}
        </p>
      )}

      {/* Statistics */}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6">

        {["Scheduled", "Completed", "Cancelled"].map(
          (status) => (
            <div
              key={status}
              className="bg-white rounded-xl p-6 shadow-sm"
            >
              <p className="text-slate-500">
                {status}
              </p>

              <h2 className="text-3xl text-emerald-700 font-bold mt-3">
                {loading ? "..." : loadError ? "—" : appointments.filter(
                  (a) => a.status === status
                ).length}
              </h2>
            </div>
          )
        )}

      </div>

      {/* Appointment form */}

      <div className="bg-white rounded-xl p-6 mt-6 shadow-sm">

        <h2 className="text-xl font-semibold">
          Schedule Appointment
        </h2>

        <form
          onSubmit={scheduleAppointment}
          className="mt-6 space-y-5"
        >

          <div>
            <label htmlFor="patient" className="block mb-2">
              Select Patient
            </label>

            <select
              id="patient"
              value={patientId}
              onChange={(e) => setPatientChoice(e.target.value)}
              required
              className="w-full border border-slate-300 rounded-lg p-3"
            >
              <option value="">
                Choose registered patient
              </option>

              {patients.map((patient) => (
                <option
                  key={patient.id}
                  value={patient.id}
                >
                  {patient.full_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="datetime" className="block mb-2">
              Appointment Date and Time
            </label>

            <input
              id="datetime"
              type="datetime-local"
              value={dateTime}
              min={slotWindow.min}
              max={slotWindow.max}
              onFocus={rememberSlotWindow}
              onChange={(e) => setDateTime(e.target.value)}
              required
              className="w-full border border-slate-300 rounded-lg p-3"
            />

            <p className="text-xs text-slate-500 mt-2">
              Time is based on your device timezone.
            </p>
          </div>

          <div>
            <label htmlFor="reason" className="block mb-2">
              Reason for Consultation
            </label>

            <textarea
              id="reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              minLength={2}
              maxLength={500}
              rows={3}
              placeholder="Enter fictional consultation reason..."
              className="w-full border border-slate-300 rounded-lg p-3"
            />
          </div>

          {message && (
            <p role="status" className="bg-green-50 text-green-700 p-3 rounded-lg">
              {message}
            </p>
          )}

          {error && (
            <p role="alert" className="bg-red-50 text-red-700 p-3 rounded-lg">
              {error}
            </p>
          )}

          {!loading && !patientError && requestedPatient && !patients.some((patient) => patient.id === requestedPatient) && (
            <p className="text-sm text-slate-600">That patient is not in this workspace.</p>
          )}

          {!loading && !patientError && patients.length === 0 && (
            <p className="text-sm text-slate-600">
              <Link href="/patients" className="text-emerald-800 underline">
                Register a patient
              </Link>{" "}
              before scheduling.
            </p>
          )}

          <button
            type="submit"
            disabled={saving || loading || patients.length === 0}
            className="bg-emerald-700 text-white px-6 py-3 rounded-lg disabled:opacity-50"
          >
            {saving
              ? "Scheduling..."
              : "+ Schedule Appointment"}
          </button>

        </form>
      </div>

      {/* Appointment list */}

      <div className="bg-white rounded-xl p-6 mt-6 shadow-sm">

        <div className="flex flex-wrap items-center justify-between gap-4">

          <h2 className="text-xl font-semibold">
            Appointment Schedule
          </h2>

          <select
            aria-label="Filter appointments"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="min-h-11 border border-slate-300 rounded-lg px-3"
          >
            <option>All</option>

            {statuses.map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>

        </div>

        {loading ? (
          <p role="status" className="mt-6">Loading appointments...</p>
        ) : loadError ? (
          <p className="mt-6 text-slate-500">Appointment list unavailable.</p>
        ) : filteredAppointments.length === 0 ? (
          <p className="mt-6 text-slate-500">
            No appointments found.
          </p>
        ) : (
          <div className="space-y-4 mt-6">

            {filteredAppointments.map((appointment) => (
              <div
                key={appointment.id}
                className="border border-slate-200 rounded-xl p-5"
              >

                <div className="flex flex-wrap justify-between gap-4">

                  <div className="min-w-0">
                    <h3 className="text-lg font-bold">
                      <Link href={`/patients/${appointment.patient_id}`} className="text-emerald-800 hover:underline">
                        {appointmentName(appointment)}
                      </Link>
                    </h3>

                    <p className="text-slate-500 mt-2">
                      {new Date(
                        appointment.appointment_at
                      ).toLocaleString()}
                    </p>

                    <p className="mt-3 break-words">
                      {appointment.reason}
                    </p>
                    <button
                      type="button"
                      className="mt-3 min-h-11 text-sm font-semibold text-emerald-800"
                      onClick={() => {
                        rememberSlotWindow();
                        setRescheduleId(appointment.id);
                        setRescheduleAt(toDateTimeLocalValue(new Date(appointment.appointment_at)));
                        setRescheduleReason(appointment.reason);
                        setError("");
                        setMessage("");
                      }}
                    >
                      Reschedule
                    </button>
                  </div>

                  <div>
                    <label htmlFor={`status-${appointment.id}`} className="block text-sm text-slate-500 mb-2">
                      Appointment Status
                    </label>

                    <select
                      id={`status-${appointment.id}`}
                      value={appointment.status}
                      disabled={updating !== ""}
                      onChange={(e) =>
                        updateStatus(
                          appointment.id,
                          e.target.value
                        )
                      }
                      className="min-h-11 border border-emerald-200 bg-emerald-50 rounded-lg px-3"
                    >
                      {statuses.map((status) => (
                        <option key={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </div>

                </div>

                {rescheduleId === appointment.id && (
                  <form onSubmit={rescheduleAppointment} className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor={`reschedule-${appointment.id}`} className="mb-2 block text-sm">New date and time</label>
                      <input
                        id={`reschedule-${appointment.id}`}
                        type="datetime-local"
                        required
                        min={slotWindow.min}
                        max={slotWindow.max}
                        onFocus={rememberSlotWindow}
                        value={rescheduleAt}
                        onChange={(event) => setRescheduleAt(event.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-3"
                      />
                    </div>
                    <div>
                      <label htmlFor={`reason-${appointment.id}`} className="mb-2 block text-sm">Reason</label>
                      <input
                        id={`reason-${appointment.id}`}
                        required
                        minLength={2}
                        maxLength={500}
                        value={rescheduleReason}
                        onChange={(event) => setRescheduleReason(event.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-3"
                      />
                    </div>
                    <div className="flex flex-wrap gap-3 sm:col-span-2">
                      <button type="submit" disabled={updating !== ""} className="rounded-lg bg-emerald-700 px-4 py-3 text-white disabled:opacity-50">
                        {updating === appointment.id ? "Saving..." : "Save time"}
                      </button>
                      <button type="button" onClick={() => setRescheduleId("")} className="rounded-lg bg-slate-100 px-4 py-3">
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ))}

          </div>
        )}

      </div>

    </section>
  );
}
