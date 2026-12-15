import { requireAccount } from "../../../../lib/guard";
import { jsonError, jsonResult, readJson, rpcFailure } from "../../../../lib/http";
import { isUuid, sameOrigin } from "../../../../lib/ids";

const JSON_LIMIT = 2_000;

export async function POST(request: Request) {
  try {
    const session = await requireAccount(["owner"]);
    if (!session.ok) return session.response;
    if (!sameOrigin(request)) return jsonError("Invalid request origin", 403);

    const payload = await readJson(request, JSON_LIMIT);
    if (!payload.ok) return payload.response;

    const body = payload.body;
    const id = body && typeof body === "object" && "id" in body ? body.id : null;
    const decision = body && typeof body === "object" && "decision" in body ? body.decision : null;

    if (!isUuid(id) || (decision !== "active" && decision !== "pending")) {
      return jsonError("Choose a hospital and a review decision.", 400);
    }

    const { data, error } = await session.supabase.rpc("review_hospital", {
      target_hospital: id,
      decision,
    });

    if (error) return rpcFailure(error, "Unable to update the hospital");
    return jsonResult({ status: data });
  } catch {
    return jsonError("Unable to update the hospital", 500);
  }
}
