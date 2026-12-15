import { APPOINTMENT_FIELDS, APPOINTMENT_JSON_LIMIT, parseAppointmentCreate } from "../../../lib/appointments";
import { databaseFailure, jsonError, jsonResult, readJson } from "../../../lib/http";
import { optionalPatientId, sameOrigin } from "../../../lib/ids";
import { withPatientName } from "../../../lib/rows";
import { enforceDoctor } from "../../../lib/guard";
import { createServerSupabase } from "../../../lib/server";

// Retrieve appointments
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
      .from("appointments")
      .select(APPOINTMENT_FIELDS)
      .eq("created_by", user.id)
      .order("appointment_at", { ascending: true });

    if (patient.id) query = query.eq("patient_id", patient.id);

    const { data, error } = await query;

    if (error) throw error;

    return jsonResult({
      appointments: (data ?? []).map((row) => withPatientName(row)),
    });

  } catch (error) {
    return databaseFailure(error, "Unable to load appointments");
  }
}

// Create appointment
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

    const payload = await readJson(request, APPOINTMENT_JSON_LIMIT);
    if (!payload.ok) return payload.response;

    const appointment = parseAppointmentCreate(payload.body, Date.now());
    if (!appointment.ok) return jsonError(appointment.error, 400);

    const { data: patient, error: patientError } =
      await supabase
        .from("patients")
        .select("id")
        .eq("id", appointment.value.patient_id)
        .eq("created_by", user.id)
        .maybeSingle();

    if (patientError) throw patientError;

    if (!patient) {
      return jsonError("Patient not found", 404);
    }

    const { data, error } = await supabase
      .from("appointments")
      .insert(appointment.value)
      .select(APPOINTMENT_FIELDS)
      .single();

    if (error) throw error;

    return jsonResult(
      {
        message: "Appointment scheduled successfully",
        appointment: withPatientName(data),
      },
      201,
    );

  } catch (error) {
    return databaseFailure(error, "Unable to schedule appointment");
  }
}
