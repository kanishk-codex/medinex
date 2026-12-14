import { AI_NOTE_SOURCE, soapFields, type SoapNote } from "./soap.ts";
import { isUuid } from "./ids.ts";

export const DRAFT_STATUS = "Draft";
export const FINAL_STATUS = "Finalized";

export const RECORD_FIELDS = `
  id,
  patient_id,
  title,
  subjective,
  objective,
  assessment,
  plan,
  source,
  status,
  created_at,
  patients(full_name)
`;

export const RECORD_JSON_LIMIT = 80_000;

export type NoteDraft = {
  patient_id: string;
  title: string;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  aiDraft: boolean;
  id?: string;
};

export type NoteEdit = {
  title: string;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  finalize: boolean;
};

function clean(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function sectionsOf(note: Pick<SoapNote, "subjective" | "objective" | "assessment" | "plan">) {
  return soapFields.map((field) => note[field.key]);
}

export function parseNoteCreate(body: unknown): { ok: true; value: NoteDraft } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Invalid clinical note information" };
  }

  const record = body as Record<string, unknown>;
  const title = clean(record.title);
  const note = {
    subjective: clean(record.subjective),
    objective: clean(record.objective),
    assessment: clean(record.assessment),
    plan: clean(record.plan),
  };
  const patient_id = record.patient_id;
  const aiDraft = record.source === AI_NOTE_SOURCE;

  if (record.source !== undefined && record.source !== "Manual" && !aiDraft) {
    return { ok: false, error: "Unknown note source." };
  }

  const sections = sectionsOf(note);

  if (
    typeof patient_id !== "string" ||
    !isUuid(patient_id) ||
    title.length < 2 ||
    title.length > 150 ||
    sections.some((value) => value.length > 10000)
  ) {
    return { ok: false, error: "Invalid clinical note information" };
  }

  if (!sections.some((value) => value.length > 0)) {
    return { ok: false, error: "Enter at least one SOAP section." };
  }

  if (aiDraft) {
    if (record.reviewed !== true) {
      return { ok: false, error: "Review confirmation is missing." };
    }

    if (!isUuid(record.id)) {
      return { ok: false, error: "AI note ID is missing or invalid." };
    }

    if (soapFields.some((field) => !note[field.key])) {
      return { ok: false, error: "One or more SOAP fields are empty." };
    }
  }

  return {
    ok: true,
    value: {
      patient_id,
      title,
      ...note,
      aiDraft,
      id: aiDraft && isUuid(record.id) ? record.id : undefined,
    },
  };
}

export function parseNotePatch(body: unknown): { ok: true; value: NoteEdit | "finalize" } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Invalid clinical note information" };
  }

  const record = body as Record<string, unknown>;
  const status = record.status;
  const contentKeys = ["title", "subjective", "objective", "assessment", "plan"] as const;
  const hasContent = contentKeys.some((key) => record[key] !== undefined);

  if (status !== undefined && status !== DRAFT_STATUS && status !== FINAL_STATUS) {
    return { ok: false, error: "Invalid note status." };
  }

  if (status === DRAFT_STATUS) {
    return { ok: false, error: "A draft is already editable." };
  }

  if (!hasContent) {
    if (status === FINAL_STATUS) return { ok: true, value: "finalize" };
    return { ok: false, error: "Invalid clinical note information" };
  }

  const title = clean(record.title);
  const note = {
    subjective: clean(record.subjective),
    objective: clean(record.objective),
    assessment: clean(record.assessment),
    plan: clean(record.plan),
  };
  const sections = sectionsOf(note);

  if (
    title.length < 2 ||
    title.length > 150 ||
    sections.some((value) => value.length > 10000)
  ) {
    return { ok: false, error: "Invalid clinical note information" };
  }

  if (!sections.some((value) => value.length > 0)) {
    return { ok: false, error: "Enter at least one SOAP section." };
  }

  return {
    ok: true,
    value: {
      title,
      ...note,
      finalize: status === FINAL_STATUS,
    },
  };
}

export function matchesSearch(parts: Array<string | undefined>, query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return parts.join(" ").toLowerCase().includes(needle);
}
