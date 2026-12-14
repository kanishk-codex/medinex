
"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";

type Patient = {
  id: string;
  full_name: string;
  age: number;
  gender: string;
  created_at: string;
};

export default function PatientProfile() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [patient, setPatient] =
    useState<Patient | null>(null);

  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [gender, setGender] = useState("Not specified");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadPatient() {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(
          `/api/patients/${id}`,
          { cache: "no-store" }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error);
        }

        if (!cancelled) {
          setPatient(data.patient);
          setName(data.patient.full_name);
          setAge(String(data.patient.age));
          setGender(data.patient.gender);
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
        throw new Error(data.error);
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

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6">

        {[
          "Medical History",
          "Appointments",
          "Clinical Notes",
          "Prescriptions",
        ].map((module) => (
          <div
            key={module}
            className="bg-white rounded-xl p-6 shadow-sm"
          >
            <h3 className="font-semibold text-lg">
              {module}
            </h3>

            <p className="text-slate-500 mt-3">
              Integration pending
            </p>
          </div>
        ))}

      </div>

    </section>
  );
}
