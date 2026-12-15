import { databaseFailure, jsonError, jsonResult, readJson } from "../../../../lib/http";
import { isUuid, sameOrigin } from "../../../../lib/ids";
import { DRAFT_STATUS, FINAL_STATUS, parseNotePatch, RECORD_FIELDS, RECORD_JSON_LIMIT } from "../../../../lib/notes";
import { withPatientName } from "../../../../lib/rows";
import { enforceDoctor } from "../../../../lib/guard";
import { createServerSupabase } from "../../../../lib/server";

type Context = {
  params: Promise<{ id: string }>;
};

async function requireUser() {
  const supabase = await createServerSupabase();
  const { data: { user }, error } = await supabase.auth.getUser();
  const denied = user ? await enforceDoctor(supabase, user) : null;
  return { supabase, user, error, denied };
}

export async function GET(
  request: Request,
  { params }: Context
) {
  try {
    const { id } = await params;
    const { supabase, user, error: authError, denied } = await requireUser();

    if (authError || !user) {
      return jsonError("Unauthorized", 401);
    }

    if (denied) return denied;

    if (!isUuid(id)) {
      return jsonError("Invalid record ID", 400);
    }

    const { data, error } = await supabase
      .from("clinical_notes")
      .select(RECORD_FIELDS)
      .eq("id", id)
      .eq("created_by", user.id)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return jsonError("Clinical record not found", 404);
    }

    return jsonResult({ record: withPatientName(data) });

  } catch (error) {
    return databaseFailure(error, "Unable to retrieve clinical record");
  }
}

export async function PATCH(
  request: Request,
  { params }: Context
) {
  try {
    const { id } = await params;
    const { supabase, user, error: authError, denied } = await requireUser();

    if (authError || !user) {
      return jsonError("Unauthorized", 401);
    }

    if (denied) return denied;

    if (!sameOrigin(request)) {
      return jsonError("Invalid request origin", 403);
    }

    if (!isUuid(id)) {
      return jsonError("Invalid record ID", 400);
    }

    const payload = await readJson(request, RECORD_JSON_LIMIT);
    if (!payload.ok) return payload.response;

    const parsed = parseNotePatch(payload.body);
    if (!parsed.ok) return jsonError(parsed.error, 400);

    const update = parsed.value === "finalize"
      ? { status: FINAL_STATUS }
      : {
          title: parsed.value.title,
          subjective: parsed.value.subjective,
          objective: parsed.value.objective,
          assessment: parsed.value.assessment,
          plan: parsed.value.plan,
          ...(parsed.value.finalize ? { status: FINAL_STATUS } : {}),
        };

    const { data, error } = await supabase
      .from("clinical_notes")
      .update(update)
      .eq("id", id)
      .eq("created_by", user.id)
      .eq("status", DRAFT_STATUS)
      .select(RECORD_FIELDS)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      const { data: existing, error: readError } = await supabase
        .from("clinical_notes")
        .select("status")
        .eq("id", id)
        .eq("created_by", user.id)
        .maybeSingle();

      if (readError) throw readError;

      if (!existing) return jsonError("Clinical record not found", 404);

      return jsonError(
        existing.status === FINAL_STATUS
          ? "Finalized notes cannot be changed."
          : "That change is not allowed.",
        409,
      );
    }

    return jsonResult({
      message: data.status === FINAL_STATUS ? "Clinical note finalized." : "Clinical note updated.",
      record: withPatientName(data),
    });

  } catch (error) {
    return databaseFailure(error, "Unable to update clinical note");
  }
}

export async function DELETE(
  request: Request,
  { params }: Context
) {
  try {
    const { id } = await params;
    const { supabase, user, error: authError, denied } = await requireUser();

    if (authError || !user) {
      return jsonError("Unauthorized", 401);
    }

    if (denied) return denied;

    if (!sameOrigin(request)) {
      return jsonError("Invalid request origin", 403);
    }

    if (!isUuid(id)) {
      return jsonError("Invalid record ID", 400);
    }

    const { data, error } = await supabase
      .from("clinical_notes")
      .delete()
      .eq("id", id)
      .eq("created_by", user.id)
      .eq("status", DRAFT_STATUS)
      .select("id")
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      const { data: existing, error: readError } = await supabase
        .from("clinical_notes")
        .select("status")
        .eq("id", id)
        .eq("created_by", user.id)
        .maybeSingle();

      if (readError) throw readError;
      if (!existing) return jsonError("Clinical record not found", 404);
      return jsonError("Finalized notes cannot be deleted.", 409);
    }

    return jsonResult({ message: "Draft deleted." });

  } catch (error) {
    return databaseFailure(error, "Unable to delete clinical note");
  }
}
