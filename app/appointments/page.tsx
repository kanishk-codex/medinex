
"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { isUpcomingSlot } from "../../lib/schedule";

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

  const [patientId, setPatientId] = useState("");
  const [dateTime, setDateTime] = useState("");
  const [reason, setReason] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updating, setUpdating] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [filter, setFilter] = useState("All");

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

        const patientData = await patientResponse.json();
        const appointmentData =
          await appointmentResponse.json();

        if (
          !patientResponse.ok ||
          !appointmentResponse.ok
        ) {
          throw new Error("Unable to load information");
        }

        if (!cancelled) {
          setPatients(patientData.patients);
          setAppointments(appointmentData.appointments);
          setLoadError("");
        }

      } catch {
        if (!cancelled) setLoadError("Unable to load appointment information.");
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
      setPatientId("");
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
              onChange={(e) => setPatientId(e.target.value)}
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

          {!loading && !loadError && patients.length === 0 && (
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
            className="border border-slate-300 rounded-lg p-2"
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

                  <div>
                    <h3 className="font-bold text-lg">
                      {patients.find(
                        (p) => p.id === appointment.patient_id
                      )?.full_name || "Registered Patient"}
                    </h3>

                    <p className="text-slate-500 mt-2">
                      {new Date(
                        appointment.appointment_at
                      ).toLocaleString()}
                    </p>

                    <p className="mt-3">
                      {appointment.reason}
                    </p>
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
                      className="border border-emerald-200 bg-emerald-50 rounded-lg p-2"
                    >
                      {statuses.map((status) => (
                        <option key={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </div>

                </div>
              </div>
            ))}

          </div>
        )}

      </div>

    </section>
  );
}
