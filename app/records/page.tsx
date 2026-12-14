
"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { soapFields } from "../../lib/soap";

type Patient = {
  id: string;
  full_name: string;
};

type ClinicalRecord = {
  id: string;
  patient_id: string;
  title: string;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  source: string;
  status: string;
  created_at: string;
};

const emptyNote = {
  subjective: "",
  objective: "",
  assessment: "",
  plan: "",
};

export default function MedicalRecords() {
  const [patients, setPatients] =
    useState<Patient[]>([]);

  const [records, setRecords] =
    useState<ClinicalRecord[]>([]);

  const [patientId, setPatientId] = useState("");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState(emptyNote);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const searchParams = useSearchParams();
  const recordQuery = searchParams.get("record") ?? "";
  const [override, setOverride] = useState<{ query: string; value: string } | null>(null);
  const expanded = override?.query === recordQuery ? override.value : recordQuery;

  useEffect(() => {
    if (loading || !recordQuery) return;
    const node = document.getElementById(`record-${recordQuery}`);
    if (!node) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollIntoView({
      block: "start",
      behavior: reduce ? "auto" : "smooth",
    });
  }, [loading, recordQuery]);

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      try {
        const [patientResponse, recordResponse] =
          await Promise.all([
            fetch("/api/patients", {
              cache: "no-store",
            }),
            fetch("/api/records", {
              cache: "no-store",
            }),
          ]);

        const patientData =
          await patientResponse.json();

        const recordData =
          await recordResponse.json();

        if (
          !patientResponse.ok ||
          !recordResponse.ok
        ) {
          throw new Error("Unable to load records");
        }

        if (!cancelled) {
          setPatients(patientData.patients);
          setRecords(recordData.records);
          setLoadError("");
        }

      } catch {
        if (!cancelled) setLoadError("Unable to load clinical information.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadData();
    return () => {
      cancelled = true;
    };
  }, []);

  async function saveRecord(
    e: FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    if (!Object.values(note).some((value) => value.trim())) {
      setError("Enter at least one SOAP section.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/records", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          patient_id: patientId,
          title: title.trim(),
          ...note,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error);
      }

      setRecords((previous) => [
        data.record,
        ...previous,
      ]);

      setMessage("Clinical note saved successfully.");

      setPatientId("");
      setTitle("");
      setNote(emptyNote);

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save record"
      );

    } finally {
      setSaving(false);
    }
  }

  const filteredRecords = records.filter((record) => {
    const patientName =
      patients.find(
        (p) => p.id === record.patient_id
      )?.full_name || "";

    return `${record.title} ${patientName}`
      .toLowerCase()
      .includes(search.toLowerCase());
  });

  return (
    <section className="p-6">

      <h1 className="text-3xl font-bold">
        Electronic Medical Records
      </h1>

      <p className="text-slate-500 mt-2">
        Create and manage clinical documentation.
      </p>

      <p className="mt-4 bg-amber-50 text-amber-800 text-sm rounded-lg p-3">
        Development environment — fictional clinical data only.
      </p>

      {loadError && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-700">
          {loadError}
        </p>
      )}

      {/* Record Statistics */}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6">

        {[
          {
            name: "Clinical Notes",
            value: records.length,
          },
          {
            name: "Draft Notes",
            value: records.filter(
              (r) => r.status === "Draft"
            ).length,
          },
          {
            name: "Finalized Notes",
            value: records.filter(
              (r) => r.status === "Finalized"
            ).length,
          },
        ].map((stat) => (
          <div
            key={stat.name}
            className="bg-white rounded-xl p-6 shadow-sm"
          >
            <p className="text-slate-500">
              {stat.name}
            </p>

            <h2 className="text-3xl font-bold text-emerald-700 mt-3">
              {loading ? "..." : loadError ? "—" : stat.value}
            </h2>
          </div>
        ))}

      </div>

      {/* SOAP Form */}

      <div className="bg-white rounded-xl p-6 mt-6 shadow-sm">

        <h2 className="text-xl font-semibold">
          New Clinical Note
        </h2>

        <p className="text-slate-500 mt-2">
          Manual SOAP documentation
        </p>

        <form
          onSubmit={saveRecord}
          className="mt-6 space-y-6"
        >

          <div>
            <label
              htmlFor="patient"
              className="block font-medium mb-2"
            >
              Select Patient
            </label>

            <select
              id="patient"
              required
              value={patientId}
              onChange={(e) =>
                setPatientId(e.target.value)
              }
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
            <label
              htmlFor="title"
              className="block font-medium mb-2"
            >
              Consultation Title
            </label>

            <input
              id="title"
              required
              minLength={2}
              maxLength={150}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Enter consultation title"
              className="w-full border border-slate-300 rounded-lg p-3"
            />
          </div>

          {soapFields.map((field) => (
            <div key={field.key}>

              <label
                htmlFor={field.key}
                className="flex items-center gap-3 font-semibold"
              >
                <span className="bg-emerald-100 text-emerald-800 rounded-lg px-3 py-2">
                  {field.letter}
                </span>

                {field.label}
              </label>

              <p className="text-sm text-slate-500 mt-2 mb-3">
                {field.description}
              </p>

              <textarea
                id={field.key}
                rows={4}
                maxLength={10000}
                value={note[field.key]}
                onChange={(e) =>
                  setNote((previous) => ({
                    ...previous,
                    [field.key]: e.target.value,
                  }))
                }
                placeholder="Enter fictional clinical information..."
                className="w-full border border-slate-300 rounded-lg p-3"
              />

            </div>
          ))}

          {message && (
            <p
              role="status"
              className="bg-green-50 text-green-700 p-3 rounded-lg"
            >
              {message}
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="bg-red-50 text-red-700 p-3 rounded-lg"
            >
              {error}
            </p>
          )}

          {!loading && !loadError && patients.length === 0 && (
            <p className="text-sm text-slate-600">
              <Link href="/patients" className="text-emerald-800 underline">
                Register a patient
              </Link>{" "}
              before writing a note.
            </p>
          )}

          <button
            type="submit"
            disabled={
              saving ||
              loading ||
              patients.length === 0
            }
            className="bg-emerald-700 text-white px-6 py-3 rounded-lg disabled:opacity-50"
          >
            {saving
              ? "Saving..."
              : "Save Clinical Note"}
          </button>

        </form>
      </div>

      {/* Saved Records */}

      <div className="bg-white rounded-xl p-6 mt-8 shadow-sm">

        <h2 className="text-xl font-semibold">
          Clinical Records
        </h2>

        <input
          type="search"
          aria-label="Search clinical records"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by patient or consultation..."
          className="w-full border border-slate-300 rounded-lg p-3 mt-5"
        />

        {loading ? (
          <p role="status" className="mt-6">Loading records...</p>
        ) : loadError ? (
          <p className="mt-6 text-slate-500">Clinical records unavailable.</p>
        ) : filteredRecords.length === 0 ? (
          <p className="mt-6 text-slate-500">
            No clinical records found.
          </p>
        ) : (
          <div className="space-y-4 mt-6">

            {filteredRecords.map((record) => (
              <article
                id={`record-${record.id}`}
                key={record.id}
                className="border border-slate-200 rounded-xl p-5"
              >

                <div className="flex flex-wrap justify-between gap-4">

                  <div>
                    <h3 className="text-lg font-bold">
                      {record.title}
                    </h3>

                    <p className="text-slate-500 mt-2">
                      {patients.find(
                        (p) => p.id === record.patient_id
                      )?.full_name || "Registered Patient"}
                    </p>

                    <p className="text-sm text-slate-500 mt-2">
                      {new Date(
                        record.created_at
                      ).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex items-start gap-2">

                    <span className="bg-amber-50 text-amber-700 px-3 py-2 rounded-lg text-sm">
                      {record.status}
                    </span>

                    <span className="bg-slate-100 text-slate-600 px-3 py-2 rounded-lg text-sm">
                      {record.source}
                    </span>

                  </div>

                </div>

                <button
                  onClick={() =>
                    setOverride({
                      query: recordQuery,
                      value: expanded === record.id ? "" : record.id,
                    })
                  }
                  aria-expanded={expanded === record.id}
                  className="text-emerald-700 font-semibold mt-5"
                >
                  {expanded === record.id
                    ? "Hide Clinical Note"
                    : "View Clinical Note"}
                </button>

                {expanded === record.id && (
                  <div className="mt-6 space-y-5 border-t pt-5">

                    {soapFields.map((field) => (
                      <div key={field.key}>

                        <h4 className="font-semibold text-emerald-800">
                          {field.letter} — {field.label}
                        </h4>

                        <p className="text-slate-600 mt-2 whitespace-pre-wrap break-words">
                          {record[field.key] ||
                            "Not documented"}
                        </p>

                      </div>
                    ))}

                  </div>
                )}

              </article>
            ))}

          </div>
        )}

      </div>

    </section>
  );
}
