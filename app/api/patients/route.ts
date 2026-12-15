import { enforceDoctor } from "../../../lib/guard";
import { createServerSupabase } from "../../../lib/server";
import { databaseFailure, jsonError, jsonResult, readJson } from "../../../lib/http";
import { sameOrigin } from "../../../lib/ids";
import { parsePatient } from "../../../lib/patients";

const JSON_LIMIT = 8_000;

// Retrieve registered patients
export async function GET() {
  try {
    const supabase = await createServerSupabase();

    const { data: { user }, error: authError } =
      await supabase.auth.getUser();

    if (authError || !user) {
      return jsonError("Unauthorized", 401);
    }

    const denied = await enforceDoctor(supabase, user);
    if (denied) return denied;

    const { data, error } = await supabase
      .from("patients")
      .select("id, full_name, age, gender, created_at")
      .eq("created_by", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      return jsonError("Unable to retrieve patients", 500);
    }

    return jsonResult({ patients: data });

  } catch (error) {
    return databaseFailure(error, "Server error");
  }
}

// Register a new patient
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

    const payload = await readJson(request, JSON_LIMIT);
    if (!payload.ok) return payload.response;

    const patientInput = parsePatient(payload.body);

    if (!patientInput) {
      return jsonError("Invalid patient information", 400);
    }

    const { data, error } = await supabase
      .from("patients")
      .insert(patientInput)
      .select("id, full_name, age, gender, created_at")
      .single();

    if (error) {
      return databaseFailure(error, "Unable to register patient");
    }

    return jsonResult(
      {
        message: "Patient registered successfully",
        patient: data,
      },
      201,
    );

  } catch (error) {
    return databaseFailure(error, "Server error");
  }
}
