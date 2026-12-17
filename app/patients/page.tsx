
"use client";
import Link from "next/link";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { listOf } from "../../lib/rows";

type Patient = {
  id: string;
  full_name: string;
  age: number;
  gender: string;
  created_at: string;
};

export default function Patients() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [gender, setGender] = useState("Not specified");

  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadPatients() {
      try {
        const response = await fetch("/api/patients", {
          cache: "no-store",
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error);
        }

        if (!cancelled) {
          setPatients(listOf<Patient>(data.patients));
          setLoadError("");
        }

      } catch {
        if (!cancelled) setLoadError("Unable to load patients.");
      } finally {
        if (!cancelled) setFetching(false);
      }
    }

    loadPatients();
    return () => {
      cancelled = true;
    };
  }, []);

  async function registerPatient(
    e: FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    setLoading(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/patients", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          full_name: name.trim(),
          age: Number(age),
          gender,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error);
      }

      setPatients((previous) => [
        data.patient,
        ...previous,
      ]);

      setMessage("Patient registered successfully.");
      setSearch("");

      setName("");
      setAge("");
      setGender("Not specified");

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Registration failed."
      );

    } finally {
      setLoading(false);
    }
  }

  const filteredPatients = patients.filter((patient) =>
    patient.full_name
      ?.toLowerCase()
      .includes(search.toLowerCase())
  );

  return (
    <section className="p-6">

      <h1 className="text-3xl font-bold">
        Patient Management
      </h1>

      <p className="text-slate-500 mt-2">
        Register and manage patients.
      </p>

      <p className="mt-4 text-sm text-amber-800 bg-amber-50 p-3 rounded-lg">
        Development environment — fictional patient data only.
      </p>

      {/* Registration Form */}

      <div className="bg-white rounded-xl p-6 mt-6 shadow-sm">

        <h2 className="text-xl font-semibold">
          Register New Patient
        </h2>

        <form
          onSubmit={registerPatient}
          className="mt-6 space-y-4"
        >

          <div>
            <label htmlFor="name" className="block text-sm font-medium mb-2">
              Full Name
            </label>

            <input
              id="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              minLength={2}
              maxLength={100}
              required
              placeholder="Enter fictional patient name"
              className="w-full border border-slate-300 rounded-lg p-3"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

            <div>
              <label htmlFor="age" className="block text-sm font-medium mb-2">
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
              <label htmlFor="gender" className="block text-sm font-medium mb-2">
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

          <button
            type="submit"
            disabled={loading || fetching}
            className="bg-emerald-700 hover:bg-emerald-800 text-white px-6 py-3 rounded-lg disabled:opacity-50"
          >
            {loading ? "Registering..." : "Register Patient"}
          </button>

        </form>
      </div>

      {/* Patient Registry */}

      <div className="bg-white rounded-xl p-6 mt-8 shadow-sm">

        <h2 className="text-xl font-semibold">
          Patient Registry
        </h2>

        <p className="text-slate-500 mt-2">
          {loadError ? "Patient list unavailable." : `Loaded patients: ${patients.length}`}
        </p>

        <input
          aria-label="Search patients"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search patients..."
          className="border border-slate-300 rounded-lg p-3 mt-5 w-full"
        />

        {fetching ? (
          <p role="status" className="mt-5">Loading patients...</p>
        ) : loadError ? (
          <p role="alert" className="mt-5 rounded-lg bg-red-50 p-3 text-red-700">
            {loadError}
          </p>
        ) : filteredPatients.length === 0 ? (
          <p className="mt-5 text-slate-500">
            No patients found.
          </p>
        ) : (
          <div className="overflow-x-auto mt-6">
            <table className="w-full text-left">

              <thead>
                <tr className="bg-slate-100">
                  <th scope="col" className="p-3">Name</th>
                  <th scope="col" className="p-3">Age</th>
                  <th scope="col" className="p-3">Gender</th>
                  <th scope="col" className="p-3">Registered</th>
                </tr>
              </thead>

              <tbody>
                {filteredPatients.map((patient) => (
                  <tr
                    key={patient.id}
                    className="border-b border-slate-100"
                  >
                    <td className="p-3">
                     <Link
                        href={`/patients/${patient.id}`}
                        className="text-emerald-700 font-semibold hover:underline"
                     >
                         {patient.full_name}
                     </Link>
                    </td>

                    <td className="p-3">
                      {patient.age}
                    </td>

                    <td className="p-3">
                      {patient.gender}
                    </td>

                    <td className="p-3">
                      {new Date(
                        patient.created_at
                      ).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>

            </table>
          </div>
        )}

      </div>
    </section>
  );
}
