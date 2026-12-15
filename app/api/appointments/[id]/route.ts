import { APPOINTMENT_FIELDS, APPOINTMENT_JSON_LIMIT, parseAppointmentPatch } from "../../../../lib/appointments";
import { databaseFailure, jsonError, jsonResult, readJson } from "../../../../lib/http";
import { isUuid, sameOrigin } from "../../../../lib/ids";
import { withPatientName } from "../../../../lib/rows";
import { enforceDoctor } from "../../../../lib/guard";
import { createServerSupabase } from "../../../../lib/server";

type Context = {
  params: Promise<{ id: string }>;
};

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
      return jsonError("Invalid appointment ID", 400);
    }

    const payload = await readJson(request, APPOINTMENT_JSON_LIMIT);
    if (!payload.ok) return payload.response;

    const parsed = parseAppointmentPatch(payload.body, Date.now());
    if (!parsed.ok) return jsonError(parsed.error, 400);

    const { data, error } = await supabase
      .from("appointments")
      .update(parsed.update)
      .eq("id", id)
      .eq("created_by", user.id)
      .select(APPOINTMENT_FIELDS)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return jsonError("Appointment not found", 404);
    }

    return jsonResult({
      message: "Appointment updated successfully",
      appointment: withPatientName(data),
    });

  } catch (error) {
    return databaseFailure(error, "Unable to update appointment");
  }
}
