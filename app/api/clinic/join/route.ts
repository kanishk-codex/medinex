import { requireAccount } from "../../../../lib/guard";
import { jsonError, jsonResult, readJson, rpcFailure } from "../../../../lib/http";
import { isUuid, sameOrigin } from "../../../../lib/ids";

const JSON_LIMIT = 2_000;

export async function POST(request: Request) {
  try {
    const session = await requireAccount(["doctor"]);
    if (!session.ok) return session.response;
    if (!sameOrigin(request)) return jsonError("Invalid request origin", 403);

    const payload = await readJson(request, JSON_LIMIT);
    if (!payload.ok) return payload.response;

    const hospitalId = payload.body
      && typeof payload.body === "object"
      && "hospital_id" in payload.body
      ? payload.body.hospital_id
      : null;

    if (!isUuid(hospitalId)) return jsonError("Enter the hospital code.", 400);

    const { data, error } = await session.supabase.rpc("request_hospital_membership", {
      target_hospital: hospitalId,
    });

    if (error) return rpcFailure(error, "Unable to send the request");
    return jsonResult({ status: data });
  } catch {
    return jsonError("Unable to send the request", 500);
  }
}
