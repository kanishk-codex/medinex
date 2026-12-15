import { enforceDoctor } from "../../../../lib/guard";
import { createServerSupabase } from "../../../../lib/server";
import { databaseFailure, jsonError, jsonResult, readJson } from "../../../../lib/http";
import { isUuid, sameOrigin } from "../../../../lib/ids";
import { parsePatient } from "../../../../lib/patients";

type Context = {
  params: Promise<{ id: string }>;
};

const fields = "id, full_name, age, gender, created_at";
const JSON_LIMIT = 8_000;

// Retrieve individual patient
export async function GET(
  request: Request,
  { params }: Context
) {
  try {
    const { id } = await params;
    const supabase = await createServerSupabase();

    const { data: { user }, error: authError } =
      await supabase.auth.getUser();

    if (authError || !user) {
      return jsonError("Unauthorized", 401);
    }

    const denied = await enforceDoctor(supabase, user);
    if (denied) return denied;

    if (!isUuid(id)) {
      return jsonError("Invalid patient ID", 400);
    }

    const { data, error } = await supabase
      .from("patients")
      .select(fields)
      .eq("id", id)
      .eq("created_by", user.id)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (!data) {
      return jsonError("Patient not found", 404);
    }

    return jsonResult({ patient: data });

  } catch (error) {
    return databaseFailure(error, "Unable to retrieve patient");
  }
}

// Update patient information
export async function PATCH(
  request: Request,
  { params }: Context
) {
  try {
    const { id } = await params;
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

    if (!isUuid(id)) {
      return jsonError("Invalid patient ID", 400);
    }

    const payload = await readJson(request, JSON_LIMIT);
    if (!payload.ok) return payload.response;

    const patientInput = parsePatient(payload.body);

    if (!patientInput) {
      return jsonError("Invalid patient information", 400);
    }

    const { data, error } = await supabase
      .from("patients")
      .update(patientInput)
      .eq("id", id)
      .eq("created_by", user.id)
      .select(fields)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (!data) {
      return jsonError("Patient not found", 404);
    }

    return jsonResult({
      message: "Patient updated successfully",
      patient: data,
    });

  } catch (error) {
    return databaseFailure(error, "Unable to update patient");
  }
}

export async function DELETE(
  request: Request,
  { params }: Context
) {
  try {
    const { id } = await params;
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

    if (!isUuid(id)) {
      return jsonError("Invalid patient ID", 400);
    }

    const { data, error } = await supabase
      .from("patients")
      .delete()
      .eq("id", id)
      .eq("created_by", user.id)
      .select("id")
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return jsonError("Patient not found", 404);
    }

    return jsonResult({ message: "Patient deleted." });

  } catch (error) {
    return databaseFailure(error, "Unable to delete patient");
  }
}
