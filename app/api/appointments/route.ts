
import { NextResponse } from "next/server";
import { isUpcomingSlot } from "../../../lib/schedule";
import { createServerSupabase } from "../../../lib/server";

const headers = {
  "Cache-Control": "no-store",
};

const fields = `
  id,
  patient_id,
  appointment_at,
  reason,
  status,
  created_at,
  patients(full_name)
`;

// Retrieve appointments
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
      .from("appointments")
      .select(fields)
      .eq("created_by", user.id)
      .order("appointment_at", { ascending: true });

    if (error) throw error;

    return NextResponse.json(
      { appointments: data },
      { headers }
    );

  } catch {
    return NextResponse.json(
      { error: "Unable to load appointments" },
      { status: 500, headers }
    );
  }
}

// Create appointment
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

    const reason =
      typeof body?.reason === "string"
        ? body.reason.trim()
        : "";

    const date =
      typeof body?.appointment_at === "string"
        ? new Date(body.appointment_at)
        : new Date(NaN);

    const validId =
      typeof patient_id === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(patient_id);

    if (
      !validId ||
      reason.length < 2 ||
      reason.length > 500 ||
      !Number.isFinite(date.getTime())
    ) {
      return NextResponse.json(
        { error: "Invalid appointment information" },
        { status: 400, headers }
      );
    }

    if (!isUpcomingSlot(date, Date.now())) {
      return NextResponse.json(
        { error: "Choose a future date and time." },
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
      .from("appointments")
      .insert({
        patient_id,
        appointment_at: date.toISOString(),
        reason,
      })
      .select(fields)
      .single();

    if (error) throw error;

    return NextResponse.json(
      {
        message: "Appointment scheduled successfully",
        appointment: data,
      },
      { status: 201, headers }
    );

  } catch {
    return NextResponse.json(
      { error: "Unable to schedule appointment" },
      { status: 500, headers }
    );
  }
}
