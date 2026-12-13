
"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import {
  AI_NOTE_SOURCE,
  soapFields,
  type SoapNote,
} from "../lib/soap";

type Props = {
  patientId: string;
  patientName: string;
  initialNote: SoapNote;
  onSavingChange: (saving: boolean) => void;
  onSaved: () => void;
};

export default function ScribeDraft({
  patientId,
  patientName,
  initialNote,
  onSavingChange,
  onSaved,
}: Props) {
  const [note, setNote] = useState<SoapNote>({
    subjective: initialNote.subjective,
    objective: initialNote.objective,
    assessment: initialNote.assessment,
    plan: initialNote.plan,
  });

  const [title, setTitle] = useState(
    "Consultation SOAP note"
  );

  const recordIdRef = useRef<string | null>(null);

  const [reviewed, setReviewed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedRecordId, setSavedRecordId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const saved = savedRecordId !== null;

  async function saveDraft(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (saving || saved) return;

    setError("");

    if (!reviewed) {
      setError("Please confirm your review before saving.");
      return;
    }

    if (title.trim().length < 2) {
      setError("Enter a valid note title.");
      return;
    }

    if (
      soapFields.some(
        (field) => !note[field.key].trim()
      )
    ) {
      setError("All four SOAP sections are required.");
      return;
    }

    setSaving(true);
    onSavingChange(true);

    try {
      if (!recordIdRef.current) {
        recordIdRef.current = crypto.randomUUID();
      }

      const recordId = recordIdRef.current;

      const payload = {
        id: recordId,
        patient_id: patientId,
        title: title.trim(),
        source: AI_NOTE_SOURCE,
        reviewed: reviewed,
        subjective: note.subjective.trim(),
        objective: note.objective.trim(),
        assessment: note.assessment.trim(),
        plan: note.plan.trim(),
      };

      const response = await fetch("/api/records", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || "Unable to save clinical note."
        );
      }

      if (data.record?.id !== recordId) {
        throw new Error(
          "Unable to verify the saved record. Check Medical Records."
        );
      }

      setSavedRecordId(recordId);
      onSaved();

    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to save the draft."
      );
    } finally {
      setSaving(false);
      onSavingChange(false);
    }
  }

  return (
    <form
      onSubmit={saveDraft}
      className="mt-5 space-y-5"
    >
      <div className="flex flex-wrap items-center gap-3">

        <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-900">
          Draft
        </span>

        <span className="text-sm text-slate-600">
          For {patientName}
        </span>

      </div>

      <fieldset
        disabled={saving || saved}
        className="space-y-4"
      >
        <div>
          <label
            htmlFor="note-title"
            className="mb-1 block text-sm font-semibold"
          >
            Note title
          </label>

          <input
            id="note-title"
            value={title}
            required
            minLength={2}
            maxLength={150}
            onChange={(event) => {
              setTitle(event.target.value);
              setReviewed(false);
              setError("");
            }}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </div>

        {soapFields.map((field) => (
          <div key={field.key}>

            <label
              htmlFor={`draft-${field.key}`}
              className="mb-2 flex items-center gap-2 font-semibold"
            >
              <span
                aria-hidden="true"
                className="grid h-7 w-7 place-items-center rounded-md bg-emerald-50 text-sm text-emerald-800"
              >
                {field.letter}
              </span>

              {field.label}

            </label>

            <textarea
              id={`draft-${field.key}`}
              rows={3}
              required
              maxLength={10000}
              value={note[field.key]}
              onChange={(event) => {
                const value = event.target.value;

                setNote((previous) => ({
                  ...previous,
                  [field.key]: value,
                }));

                setReviewed(false);
                setError("");
              }}
              className="w-full rounded-lg border border-slate-300 p-3 text-sm leading-relaxed"
            />

          </div>
        ))}

        <label className="flex items-start gap-3 rounded-lg bg-slate-50 p-3 text-sm">

          <input
            type="checkbox"
            className="mt-1"
            checked={reviewed}
            onChange={(event) => {
              setReviewed(event.target.checked);
              setError("");
            }}
          />

          I have checked all four sections against
          the fictional consultation transcript.

        </label>

      </fieldset>

      {error && (
        <p
          role="alert"
          className="text-sm text-red-700"
        >
          {error}
        </p>
      )}

      {saved ? (
        <div
          role="status"
          className="rounded-lg bg-emerald-50 p-4 text-emerald-900"
        >
          Draft saved for {patientName}.{" "}

          <Link
            href={`/records?record=${savedRecordId}#record-${savedRecordId}`}
            className="font-semibold underline"
          >
            View saved note
          </Link>
        </div>
      ) : (
        <button
          type="submit"
          disabled={
            !reviewed ||
            saving ||
            title.trim().length < 2 ||
            soapFields.some(
              (field) => !note[field.key].trim()
            )
          }
          className="rounded-lg bg-emerald-700 px-5 py-3 font-semibold text-white disabled:opacity-50"
        >
          {saving
            ? "Saving draft…"
            : "Save reviewed draft"}
        </button>
      )}
    </form>
  );
}
