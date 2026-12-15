import { databaseFailure, jsonError, jsonResult, readJson } from "../../../lib/http";
import { optionalPatientId, sameOrigin } from "../../../lib/ids";
import { AI_NOTE_SOURCE, soapFields } from "../../../lib/soap";
import { parseNoteCreate, RECORD_FIELDS, RECORD_JSON_LIMIT } from "../../../lib/notes";
import { withPatientName } from "../../../lib/rows";
import { enforceDoctor } from "../../../lib/guard";
import { createServerSupabase } from "../../../lib/server";

// Retrieve clinical records
export async function GET(request: Request) {
  try {
    const supabase = await createServerSupabase();

    const { data: { user }, error: authError } =
      await supabase.auth.getUser();

    if (authError || !user) {
      return jsonError("Unauthorized", 401);
    }

    const denied = await enforceDoctor(supabase, user);
    if (denied) return denied;

    const patient = optionalPatientId(new URL(request.url).searchParams.get("patient_id"));
    if (!patient.ok) return jsonError(patient.error, 400);

    let query = supabase
      .from("clinical_notes")
      .select(RECORD_FIELDS)
      .eq("created_by", user.id)
      .order("created_at", { ascending: false });

    if (patient.id) query = query.eq("patient_id", patient.id);

    const { data, error } = await query;

    if (error) throw error;

    return jsonResult({
      records: (data ?? []).map((row) => withPatientName(row)),
    });

  } catch (error) {
    return databaseFailure(error, "Unable to retrieve clinical records");
  }
}

// Create clinical note
export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabase();

    const { data: { user }, error: authError } =
      await supabase.auth.getUser();

    if (authError || !user) {
      return jsonError("Unauthorized", 401);
    }

    const denied = await enforceDoctor(supabase, user);
    if (denied) return denied;

    if (!sameOrigin(request)) {
      return jsonError("Invalid request origin", 403);
    }

    const payload = await readJson(request, RECORD_JSON_LIMIT);
    if (!payload.ok) return payload.response;

    const parsed = parseNoteCreate(payload.body);
    if (!parsed.ok) return jsonError(parsed.error, 400);

    const note = parsed.value;

    const { data: patient, error: patientError } =
      await supabase
        .from("patients")
        .select("id")
        .eq("id", note.patient_id)
        .eq("created_by", user.id)
        .maybeSingle();

    if (patientError) throw patientError;

    if (!patient) {
      return jsonError("Patient not found", 404);
    }

    const { data, error } = await supabase
      .from("clinical_notes")
      .insert({
        ...(note.aiDraft ? { id: note.id } : {}),
        patient_id: note.patient_id,
        title: note.title,
        subjective: note.subjective,
        objective: note.objective,
        assessment: note.assessment,
        plan: note.plan,
        source: note.aiDraft ? AI_NOTE_SOURCE : "Manual",
        status: "Draft",
      })
      .select(RECORD_FIELDS)
      .single();

    // A connection can drop after the insert commits. A retry must not create a second note.
    if (note.aiDraft && error?.code === "23505") {
      const { data: existing, error: readError } = await supabase
        .from("clinical_notes")
        .select(RECORD_FIELDS)
        .eq("id", note.id)
        .eq("created_by", user.id)
        .eq("patient_id", note.patient_id)
        .eq("source", AI_NOTE_SOURCE)
        .maybeSingle();

      if (readError) throw readError;

      if (!existing) {
        return jsonError("Unable to save clinical note", 409);
      }

      const sameText = existing.title === note.title
        && soapFields.every((field) => existing[field.key] === note[field.key]);

      if (sameText) {
        return jsonResult({ record: withPatientName(existing) });
      }

      return jsonError("A different version was already saved. Check Medical Records.", 409);
    }

    if (error) throw error;

    return jsonResult(
      {
        message: "Clinical note saved successfully",
        record: withPatientName(data),
      },
      201,
    );

  } catch (error) {
    return databaseFailure(error, "Unable to save clinical note");
  }
}
