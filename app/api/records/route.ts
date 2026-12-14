
import { NextResponse } from "next/server";
import { createServerSupabase } from "../../../lib/server";

import { AI_NOTE_SOURCE, soapFields } from "../../../lib/soap";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const headers = {
  "Cache-Control": "no-store",
};

const fields = `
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

// Retrieve clinical records
export async function GET() {
  try {
    const supabase = await createServerSupabase();

    const { data: { user }, error: authError } =
      await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers }
      );
    }

    const { data, error } = await supabase
      .from("clinical_notes")
      .select(fields)
      .eq("created_by", user.id)
      .order("created_at", { ascending: false });

    if (error) throw error;

    return NextResponse.json(
      { records: data },
      { headers }
    );

  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve clinical records" },
      { status: 500, headers }
    );
  }
}

// Create clinical note
export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabase();

    const { data: { user }, error: authError } =
      await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers }
      );
    }

    if (
      request.headers.get("origin") !==
      new URL(request.url).origin
    ) {
      return NextResponse.json(
        { error: "Invalid request origin" },
        { status: 403, headers }
      );
    }

    const body = await request.json().catch(() => null);

    const patient_id = body?.patient_id;

    function clean(value: unknown) {
      return typeof value === "string"
        ? value.trim()
        : "";
    }

    const title = clean(body?.title);
    const subjective = clean(body?.subjective);
    const objective = clean(body?.objective);
    const assessment = clean(body?.assessment);
    const plan = clean(body?.plan);

    const aiDraft = body?.source === AI_NOTE_SOURCE;
    const note = { subjective, objective, assessment, plan };
    if (body?.source !== undefined && body.source !== "Manual" && !aiDraft) {
      return NextResponse.json({ error: "Unknown note source." }, { status: 400, headers });
    }

if (aiDraft) {
  if (body.reviewed !== true) {
    return NextResponse.json(
      { error: "Review confirmation is missing." },
      { status: 400, headers }
    );
  }

  if (
    typeof body.id !== "string" ||
    !uuid.test(body.id)
  ) {
    return NextResponse.json(
      { error: "AI note ID is missing or invalid." },
      { status: 400, headers }
    );
  }

  if (soapFields.some(field => !note[field.key])) {
    return NextResponse.json(
      { error: "One or more SOAP fields are empty." },
      { status: 400, headers }
    );
  }
}


    const sections = [subjective, objective, assessment, plan];

    if (
      typeof patient_id !== "string" || !uuid.test(patient_id) ||
      title.length < 2 ||
      title.length > 150 ||
      sections.some((value) => value.length > 10000)
    ) {
      return NextResponse.json(
        { error: "Invalid clinical note information" },
        { status: 400, headers }
      );
    }

    if (!sections.some((value) => value.length > 0)) {
      return NextResponse.json(
        { error: "Enter at least one SOAP section." },
        { status: 400, headers }
      );
    }

    const { data: patient, error: patientError } =
      await supabase
        .from("patients")
        .select("id")
        .eq("id", patient_id)
        .eq("created_by", user.id)
        .maybeSingle();

    if (patientError) throw patientError;

    if (!patient) {
      return NextResponse.json(
        { error: "Patient not found" },
        { status: 404, headers }
      );
    }

    const { data, error } = await supabase
      .from("clinical_notes")
      .insert({
        ...(aiDraft ? { id: body.id } : {}),
        patient_id,
        title,
        ...note,
        source: aiDraft ? AI_NOTE_SOURCE : "Manual",
        status: "Draft",
      })
      .select(fields)
      .single();

    // A connection can drop after the insert commits. A retry must not create a second note.
    if (aiDraft && error?.code === "23505") {
      const { data: existing, error: readError } = await supabase
        .from("clinical_notes")
        .select(fields)
        .eq("id", body.id)
        .eq("created_by", user.id)
        .eq("patient_id", patient_id)
        .eq("source", AI_NOTE_SOURCE)
        .maybeSingle();
      if (readError) throw readError;
      if (!existing) {
        return NextResponse.json(
          { error: "Unable to save clinical note" },
          { status: 409, headers }
        );
      }
      if (existing.title === title && soapFields.every(field => existing[field.key] === note[field.key])) {
        return NextResponse.json({ record: existing }, { headers });
      }
      return NextResponse.json({ error: "A different version was already saved. Check Medical Records." }, { status: 409, headers });
    }

    if (error) throw error;

    return NextResponse.json(
      {
        message: "Clinical note saved successfully",
        record: data,
      },
      { status: 201, headers }
    );

  } catch {
    return NextResponse.json(
      { error: "Unable to save clinical note" },
      { status: 500, headers }
    );
  }
}
