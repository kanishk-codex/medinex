import { isMissingColumn, isMissingRelation, isMissingRpc } from "../../../../../lib/account";
import { enforceDoctor } from "../../../../../lib/guard";
import { databaseFailure, jsonError, jsonResult, readJson, rpcFailure } from "../../../../../lib/http";
import { isUuid, sameOrigin } from "../../../../../lib/ids";
import { createServerSupabase } from "../../../../../lib/server";

type Context = {
  params: Promise<{ id: string }>;
};

const JSON_LIMIT = 2_000;

async function doctorContext() {
  const supabase = await createServerSupabase();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { supabase, user: null, denied: jsonError("Unauthorized", 401) };
  const denied = await enforceDoctor(supabase, user);
  return { supabase, user, denied };
}

export async function GET(_request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const { supabase, user, denied } = await doctorContext();
    if (!user || denied) return denied ?? jsonError("Unauthorized", 401);
    if (!isUuid(id)) return jsonError("Invalid patient ID", 400);

    const { data, error } = await supabase
      .from("patients")
      .select("linked_email")
      .eq("id", id)
      .eq("created_by", user.id)
      .maybeSingle();

    if (error) {
      if (isMissingColumn(error) || isMissingRelation(error)) {
        return jsonResult({ available: false, linked_email: null });
      }
      throw error;
    }

    if (!data) return jsonError("Patient not found", 404);
    return jsonResult({ available: true, linked_email: data.linked_email ?? null });
  } catch (error) {
    return databaseFailure(error, "Unable to load the patient account");
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const { supabase, user, denied } = await doctorContext();
    if (!user || denied) return denied ?? jsonError("Unauthorized", 401);
    if (!sameOrigin(request)) return jsonError("Invalid request origin", 403);
    if (!isUuid(id)) return jsonError("Invalid patient ID", 400);

    const payload = await readJson(request, JSON_LIMIT);
    if (!payload.ok) return payload.response;

    const email = payload.body
      && typeof payload.body === "object"
      && "email" in payload.body
      && typeof payload.body.email === "string"
      ? payload.body.email.trim()
      : "";

    if (!email.includes("@")) return jsonError("Enter the patient account email.", 400);

    const { data, error } = await supabase.rpc("link_patient_account", {
      target_patient: id,
      target_email: email,
    });

    if (error) {
      if (isMissingRpc(error)) {
        return jsonError("Apply the latest database migration before linking accounts.", 503);
      }
      return rpcFailure(error, "Unable to link the account");
    }

    return jsonResult({ linked_email: data });
  } catch (error) {
    return databaseFailure(error, "Unable to link the account");
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const { supabase, user, denied } = await doctorContext();
    if (!user || denied) return denied ?? jsonError("Unauthorized", 401);
    if (!sameOrigin(request)) return jsonError("Invalid request origin", 403);
    if (!isUuid(id)) return jsonError("Invalid patient ID", 400);

    const { error } = await supabase.rpc("unlink_patient_account", { target_patient: id });
    if (error) {
      if (isMissingRpc(error)) {
        return jsonError("Apply the latest database migration before linking accounts.", 503);
      }
      return rpcFailure(error, "Unable to remove the link");
    }

    return jsonResult({ linked_email: null });
  } catch (error) {
    return databaseFailure(error, "Unable to remove the link");
  }
}
