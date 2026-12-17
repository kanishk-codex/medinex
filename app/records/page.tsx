
"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { matchesSearch } from "../../lib/notes";
import { listOf } from "../../lib/rows";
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
  patient_name?: string;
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

  const [patientChoice, setPatientChoice] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState(emptyNote);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [patientError, setPatientError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editNote, setEditNote] = useState(emptyNote);
  const [confirm, setConfirm] = useState<{ id: string; action: "finalize" | "delete" } | null>(null);
  const [actionId, setActionId] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const searchParams = useSearchParams();
  const requestedPatient = searchParams.get("patient") ?? "";
  const patientId = patientChoice ?? (
    patients.some((patient) => patient.id === requestedPatient) ? requestedPatient : ""
  );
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

        const patientData = await patientResponse.json().catch(() => null);
        const recordData = await recordResponse.json().catch(() => null);

        if (!cancelled) {
          if (patientResponse.ok) {
            setPatients(listOf<Patient>(patientData?.patients));
            setPatientError("");
          } else {
            setPatients([]);
            setPatientError("Unable to load patients.");
          }

          if (recordResponse.ok) {
            setRecords(listOf<ClinicalRecord>(recordData?.records));
            setLoadError("");
          } else {
            setRecords([]);
            setLoadError("Unable to load clinical notes.");
          }
        }

      } catch {
        if (!cancelled) {
          setPatientError("Unable to load patients.");
          setLoadError("Unable to load clinical notes.");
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

      setPatientChoice("");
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

  function patientLabel(record: ClinicalRecord) {
    return record.patient_name
      || patients.find((patient) => patient.id === record.patient_id)?.full_name
      || "Registered patient";
  }

  function beginEdit(record: ClinicalRecord) {
    setEditingId(record.id);
    setEditTitle(record.title);
    setEditNote({
      subjective: record.subjective,
      objective: record.objective,
      assessment: record.assessment,
      plan: record.plan,
    });
    setConfirm(null);
    setActionError("");
    setActionMessage("");
  }

  async function saveEdit(event: FormEvent<HTMLFormElement> | null, finalize: boolean) {
    event?.preventDefault();
    if (!Object.values(editNote).some((value) => value.trim())) {
      setActionError("Enter at least one SOAP section.");
      return;
    }

    setActionId(editingId);
    setActionError("");
    setActionMessage("");

    try {
      const response = await fetch(`/api/records/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle.trim(),
          ...editNote,
          ...(finalize ? { status: "Finalized" } : {}),
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.record?.id) throw new Error(data?.error || "Unable to update the note");
      setRecords((previous) => previous.map((record) => record.id === data.record.id ? data.record : record));
      setEditingId("");
      setActionMessage(finalize ? "Clinical note finalized." : "Clinical note updated.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to update the note");
    } finally {
      setActionId("");
    }
  }

  async function runConfirmedAction() {
    if (!confirm) return;
    const { id, action } = confirm;
    setActionId(id);
    setActionError("");
    setActionMessage("");

    try {
      const response = await fetch(`/api/records/${id}`, {
        method: action === "delete" ? "DELETE" : "PATCH",
        headers: action === "delete" ? undefined : { "Content-Type": "application/json" },
        body: action === "delete" ? undefined : JSON.stringify({ status: "Finalized" }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Unable to update the note");

      if (action === "delete") {
        setRecords((previous) => previous.filter((record) => record.id !== id));
        if (expanded === id) setOverride({ query: recordQuery, value: "" });
        setActionMessage("Draft deleted.");
      } else {
        if (!data?.record?.id) throw new Error("Unable to update the note");
        setRecords((previous) => previous.map((record) => record.id === data.record.id ? data.record : record));
        setActionMessage("Clinical note finalized.");
      }

      setConfirm(null);
      setEditingId("");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to update the note");
    } finally {
      setActionId("");
    }
  }

  const filteredRecords = records.filter((record) =>
    matchesSearch(
      [
        record.title,
        patientLabel(record),
        record.subjective,
        record.objective,
        record.assessment,
        record.plan,
      ],
      search,
    )
  );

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
                setPatientChoice(e.target.value)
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

          {!loading && !patientError && requestedPatient && !patients.some((patient) => patient.id === requestedPatient) && (
            <p className="text-sm text-slate-600">That patient is not in this workspace.</p>
          )}

          {!loading && !patientError && patients.length === 0 && (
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

        {actionMessage && <p role="status" className="mt-4 rounded-lg bg-green-50 p-3 text-green-700">{actionMessage}</p>}
        {actionError && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-700">{actionError}</p>}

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
            {search.trim() ? "No clinical records match that search." : "No clinical records yet."}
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

                    <p className="mt-2 text-slate-500">
                      <Link href={`/patients/${record.patient_id}`} className="text-emerald-800 hover:underline">
                        {patientLabel(record)}
                      </Link>
                    </p>

                    <p className="text-sm text-slate-500 mt-2">
                      {new Date(
                        record.created_at
                      ).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex items-start gap-2">

                    <span className={`rounded-lg px-3 py-2 text-sm ${
                      record.status === "Finalized"
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-amber-50 text-amber-700"
                    }`}>
                      {record.status}
                    </span>

                    <span className="bg-slate-100 text-slate-600 px-3 py-2 rounded-lg text-sm">
                      {record.source}
                    </span>

                  </div>

                </div>

                <button
                  type="button"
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

                {expanded === record.id && editingId === record.id ? (
                  <form onSubmit={(event) => saveEdit(event, false)} className="mt-6 space-y-4 border-t pt-5">
                    <div>
                      <label htmlFor="edit-title" className="mb-2 block text-sm font-medium">Consultation title</label>
                      <input id="edit-title" required minLength={2} maxLength={150} value={editTitle} onChange={(event) => setEditTitle(event.target.value)} className="w-full rounded-lg border border-slate-300 p-3" />
                    </div>
                    {soapFields.map((field) => (
                      <div key={field.key}>
                        <label htmlFor={`edit-${field.key}`} className="mb-2 block font-semibold text-emerald-800">
                          {field.letter} — {field.label}
                        </label>
                        <textarea id={`edit-${field.key}`} rows={4} maxLength={10000} value={editNote[field.key]} onChange={(event) => setEditNote((previous) => ({ ...previous, [field.key]: event.target.value }))} className="w-full rounded-lg border border-slate-300 p-3" />
                      </div>
                    ))}
                    <div className="flex flex-wrap gap-3">
                      <button type="submit" disabled={actionId !== ""} className="rounded-lg bg-emerald-700 px-4 py-3 text-white disabled:opacity-50">
                        {actionId === record.id ? "Saving..." : "Save draft"}
                      </button>
                      <button type="button" disabled={actionId !== ""} onClick={() => saveEdit(null, true)} className="rounded-lg border border-emerald-700 px-4 py-3 text-emerald-800 disabled:opacity-50">
                        Save and finalize
                      </button>
                      <button type="button" onClick={() => setEditingId("")} className="rounded-lg bg-slate-100 px-4 py-3">
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : expanded === record.id ? (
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

                    {record.status === "Draft" ? (
                      <div className="flex flex-wrap gap-3">
                        <button type="button" onClick={() => beginEdit(record)} className="rounded-lg bg-emerald-700 px-4 py-3 text-white">
                          Edit draft
                        </button>
                        <button type="button" onClick={() => { setConfirm({ id: record.id, action: "finalize" }); setActionError(""); }} className="rounded-lg border border-emerald-700 px-4 py-3 text-emerald-800">
                          Finalize note
                        </button>
                        <button type="button" onClick={() => { setConfirm({ id: record.id, action: "delete" }); setActionError(""); }} className="rounded-lg border border-red-200 px-4 py-3 text-red-800">
                          Delete draft
                        </button>
                      </div>
                    ) : (
                      <p className="text-sm text-slate-600">Finalized notes stay as written.</p>
                    )}

                    {confirm?.id === record.id && (
                      <div className="rounded-lg bg-slate-50 p-4">
                        <p className="text-sm text-slate-700">
                          {confirm.action === "delete"
                            ? "Delete this draft? This cannot be undone."
                            : "Finalize this note? It stays as written."}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-3">
                          <button type="button" onClick={runConfirmedAction} disabled={actionId !== ""} className={`rounded-lg px-4 py-3 text-white disabled:opacity-50 ${confirm.action === "delete" ? "bg-red-700" : "bg-emerald-700"}`}>
                            {actionId === record.id ? "Working..." : confirm.action === "delete" ? "Delete draft" : "Finalize note"}
                          </button>
                          <button type="button" onClick={() => setConfirm(null)} className="rounded-lg bg-white px-4 py-3">
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                  </div>
                ) : null}

              </article>
            ))}

          </div>
        )}

      </div>

    </section>
  );
}
