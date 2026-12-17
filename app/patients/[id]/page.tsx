"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { listOf } from "../../../lib/rows";

type Patient = {
  id: string;
  full_name: string;
  age: number;
  gender: string;
  created_at: string;
};

type Appointment = {
  id: string;
  appointment_at: string;
  reason: string;
  status: string;
  patient_name?: string;
};

type ClinicalRecord = {
  id: string;
  title: string;
  status: string;
  source: string;
  created_at: string;
};

export default function PatientProfile() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;

  const [patient, setPatient] =
    useState<Patient | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [records, setRecords] = useState<ClinicalRecord[]>([]);

  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [gender, setGender] = useState("Not specified");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [appointmentNote, setAppointmentNote] = useState("");
  const [recordNote, setRecordNote] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [linkAvailable, setLinkAvailable] = useState(false);
  const [linkedEmail, setLinkedEmail] = useState<string | null>(null);
  const [linkInput, setLinkInput] = useState("");
  const [linking, setLinking] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadPatient() {
      setLoading(true);
      setError("");
      setAppointmentNote("");
      setRecordNote("");
      setAppointments([]);
      setRecords([]);
      setEditing(false);
      setConfirmDelete(false);

      try {
        const [patientResponse, appointmentResponse, recordResponse, linkResponse] = await Promise.all([
          fetch(`/api/patients/${id}`, { cache: "no-store" }),
          fetch(`/api/appointments?patient_id=${id}`, { cache: "no-store" }),
          fetch(`/api/records?patient_id=${id}`, { cache: "no-store" }),
          fetch(`/api/patients/${id}/account`, { cache: "no-store" }),
        ]);

        const data = await patientResponse.json();

        if (!patientResponse.ok) {
          throw new Error(data.error || "Unable to load patient");
        }

        if (!cancelled) {
          setPatient(data.patient);
          setName(data.patient.full_name);
          setAge(String(data.patient.age));
          setGender(data.patient.gender);
        }

        if (linkResponse.ok) {
          const linkData = await linkResponse.json().catch(() => null);
          if (!cancelled && linkData) {
            setLinkAvailable(Boolean(linkData.available));
            setLinkedEmail(typeof linkData.linked_email === "string" ? linkData.linked_email : null);
            setLinkInput(typeof linkData.linked_email === "string" ? linkData.linked_email : "");
          }
        }

        const appointmentData = await appointmentResponse.json().catch(() => null);
        const recordData = await recordResponse.json().catch(() => null);

        if (!cancelled) {
          if (appointmentResponse.ok) {
            setAppointments(listOf<Appointment>(appointmentData?.appointments));
            setAppointmentNote("");
          } else {
            setAppointments([]);
            setAppointmentNote("Appointments could not be loaded.");
          }

          if (recordResponse.ok) {
            setRecords(listOf<ClinicalRecord>(recordData?.records));
            setRecordNote("");
          } else {
            setRecords([]);
            setRecordNote("Notes could not be loaded.");
          }
        }

      } catch (err) {
        if (!cancelled) {
          setPatient(null);
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load patient"
          );
        }

      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadPatient();

    return () => {
      cancelled = true;
    };
  }, [id]);

  async function savePatient(
    e: FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `/api/patients/${id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            full_name: name.trim(),
            age: Number(age),
            gender,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Update failed");
      }

      setPatient(data.patient);
      setName(data.patient.full_name);
      setAge(String(data.patient.age));
      setGender(data.patient.gender);
      setEditing(false);
      setMessage("Patient updated successfully.");

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Update failed"
      );
    } finally {
      setSaving(false);
    }
  }

  async function deletePatient() {
    setDeleting(true);
    setError("");

    try {
      const response = await fetch(`/api/patients/${id}`, { method: "DELETE" });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || "Unable to delete patient");
      }

      router.replace("/patients");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete patient");
      setDeleting(false);
    }
  }

  function cancelEditing() {
    if (!patient) return;

    setName(patient.full_name);
    setAge(String(patient.age));
    setGender(patient.gender);
    setEditing(false);
    setError("");
  }

  if (loading) {
    return (
      <section className="p-6">
        Loading patient profile...
      </section>
    );
  }

  if (!patient) {
    return (
      <section className="p-6">
        <Link href="/patients" className="text-emerald-700">
          ← Back to Patients
        </Link>

        <p className="mt-6 text-red-600">
          {error || "Patient not found"}
        </p>
      </section>
    );
  }

  const workspaceLinks = [
    { href: `/appointments?patient=${patient.id}`, label: "Schedule appointment" },
    { href: `/records?patient=${patient.id}`, label: "New clinical note" },
    { href: `/scribe?patient=${patient.id}`, label: "Open AI scribe" },
  ];

  return (
    <section className="p-6">

      <Link
        href="/patients"
        className="text-emerald-700"
      >
        ← Back to Patients
      </Link>

      <h1 className="text-3xl font-bold mt-6">
        Patient Profile
      </h1>

      <p className="mt-3 text-sm text-amber-800 bg-amber-50 p-3 rounded-lg">
        Development environment — fictional data only.
      </p>

      <div className="bg-white rounded-xl p-6 mt-6 shadow-sm">

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="break-words text-2xl font-bold">
              {patient.full_name}
            </h2>

            <p className="text-sm text-slate-500 mt-2 break-all">
              Patient ID: {patient.id}
            </p>
          </div>

          {!editing && (
            <button
              type="button"
              onClick={() => {
                setEditing(true);
                setMessage("");
              }}
              className="bg-emerald-700 text-white px-5 py-3 rounded-lg"
            >
              Edit Patient
            </button>
          )}
        </div>

        {message && (
          <p role="status" className="mt-4 bg-green-50 text-green-700 p-3 rounded-lg">
            {message}
          </p>
        )}

        {error && (
          <p role="alert" className="mt-4 bg-red-50 text-red-700 p-3 rounded-lg">
            {error}
          </p>
        )}

        {editing ? (
          <form
            onSubmit={savePatient}
            className="mt-6 space-y-5"
          >

            <div>
              <label htmlFor="name" className="block mb-2">
                Full Name
              </label>

              <input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                minLength={2}
                maxLength={100}
                required
                className="w-full border border-slate-300 rounded-lg p-3"
              />
            </div>

            <div>
              <label htmlFor="age" className="block mb-2">
                Age
              </label>

              <input
                id="age"
                type="number"
                min="0"
                max="130"
                step="1"
                required
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="w-full border border-slate-300 rounded-lg p-3"
              />
            </div>

            <div>
              <label htmlFor="gender" className="block mb-2">
                Gender
              </label>

              <select
                id="gender"
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="w-full border border-slate-300 rounded-lg p-3"
              >
                <option>Not specified</option>
                <option>Male</option>
                <option>Female</option>
                <option>Other</option>
              </select>
            </div>

            <div className="flex gap-3">
              <button
                type="submit"
                disabled={saving}
                className="bg-emerald-700 text-white px-6 py-3 rounded-lg disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save Changes"}
              </button>

              <button
                type="button"
                onClick={cancelEditing}
                disabled={saving}
                className="bg-slate-100 px-6 py-3 rounded-lg"
              >
                Cancel
              </button>
            </div>

          </form>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mt-8">

            <div>
              <p className="text-slate-500">Age</p>
              <p className="font-semibold mt-2">
                {patient.age} years
              </p>
            </div>

            <div>
              <p className="text-slate-500">Gender</p>
              <p className="font-semibold mt-2">
                {patient.gender}
              </p>
            </div>

            <div>
              <p className="text-slate-500">Registered</p>
              <p className="font-semibold mt-2">
                {new Date(
                  patient.created_at
                ).toLocaleDateString()}
              </p>
            </div>

          </div>
        )}

      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        {workspaceLinks.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="rounded-lg bg-white px-4 py-3 text-sm font-semibold text-emerald-800 shadow-sm"
          >
            {link.label}
          </Link>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="rounded-xl bg-white p-6 shadow-sm">
          <h3 className="text-lg font-semibold">Appointments</h3>
          {appointmentNote ? (
            <p role="alert" className="mt-3 text-red-700">{appointmentNote}</p>
          ) : appointments.length === 0 ? (
            <p className="mt-3 text-slate-600">No appointments yet.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {appointments.map((appointment) => (
                <li key={appointment.id} className="rounded-lg border border-slate-200 p-3">
                  <p className="font-medium">{new Date(appointment.appointment_at).toLocaleString()}</p>
                  <p className="mt-1 text-sm text-slate-600">{appointment.reason}</p>
                  <p className="mt-2 text-sm text-slate-500">{appointment.status}</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl bg-white p-6 shadow-sm">
          <h3 className="text-lg font-semibold">Clinical notes</h3>
          {recordNote ? (
            <p role="alert" className="mt-3 text-red-700">{recordNote}</p>
          ) : records.length === 0 ? (
            <p className="mt-3 text-slate-600">No clinical notes yet.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {records.map((record) => (
                <li key={record.id} className="rounded-lg border border-slate-200 p-3">
                  <Link
                    href={`/records?record=${record.id}#record-${record.id}`}
                    className="font-medium text-emerald-800 hover:underline"
                  >
                    {record.title}
                  </Link>
                  <p className="mt-1 text-sm text-slate-600">
                    {record.status} · {record.source} · {new Date(record.created_at).toLocaleDateString()}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <p className="mt-4 text-sm text-slate-600">
        Prescriptions and a separate medical history are not part of this workspace.
      </p>

      {linkAvailable && (
        <div className="mt-8 rounded-xl bg-white p-6">
          <h3 className="text-lg font-semibold">Patient login</h3>
          <p className="mt-2 text-sm text-slate-600">
            {linkedEmail
              ? `Linked to ${linkedEmail}. They can see visits and finalized notes.`
              : "Link the email they use to sign in. They will see visits and finalized notes, not drafts."}
          </p>
          <form
            className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={async (event) => {
              event.preventDefault();
              setLinking(true);
              setError("");
              setMessage("");
              try {
                const response = await fetch(`/api/patients/${id}/account`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ email: linkInput.trim() }),
                });
                const body = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(body.error || "Unable to link the account");
                setLinkedEmail(body.linked_email ?? linkInput.trim());
                setMessage("Patient login linked.");
              } catch (err) {
                setError(err instanceof Error ? err.message : "Unable to link the account");
              } finally {
                setLinking(false);
              }
            }}
          >
            <div className="min-w-0 flex-1">
              <label htmlFor="patient-login" className="mb-2 block text-sm font-medium">Account email</label>
              <input
                id="patient-login"
                type="email"
                required
                value={linkInput}
                onChange={(event) => setLinkInput(event.target.value)}
                className="w-full rounded-lg border border-slate-300 p-3"
              />
            </div>
            <button type="submit" disabled={linking} className="min-h-11 rounded-lg bg-emerald-700 px-4 text-white disabled:opacity-50">
              {linking ? "Linking..." : "Link account"}
            </button>
            {linkedEmail && (
              <button
                type="button"
                disabled={linking}
                onClick={async () => {
                  setLinking(true);
                  setError("");
                  setMessage("");
                  try {
                    const response = await fetch(`/api/patients/${id}/account`, { method: "DELETE" });
                    const body = await response.json().catch(() => ({}));
                    if (!response.ok) throw new Error(body.error || "Unable to remove the link");
                    setLinkedEmail(null);
                    setLinkInput("");
                    setMessage("Patient login removed.");
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Unable to remove the link");
                  } finally {
                    setLinking(false);
                  }
                }}
                className="min-h-11 rounded-lg border border-slate-300 px-4 disabled:opacity-50"
              >
                Remove link
              </button>
            )}
          </form>
        </div>
      )}

      <div className="mt-8 rounded-xl border border-red-100 bg-white p-6">
        <h3 className="font-semibold">Delete patient</h3>
        <p className="mt-2 text-sm text-slate-600">
          This deletes the patient, their appointments, and their notes. It cannot be undone.
        </p>
        {confirmDelete ? (
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={deletePatient}
              disabled={deleting}
              className="rounded-lg bg-red-700 px-4 py-3 text-white disabled:opacity-50"
            >
              {deleting ? "Deleting..." : "Delete patient and related records"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              disabled={deleting}
              className="rounded-lg bg-slate-100 px-4 py-3"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="mt-4 rounded-lg border border-red-200 px-4 py-3 text-red-800"
          >
            Delete patient
          </button>
        )}
      </div>

    </section>
  );
}
