import { requireAccount } from "../../../lib/guard";
import { jsonError, jsonResult } from "../../../lib/http";

export async function GET() {
  try {
    const session = await requireAccount(["patient"]);
    if (!session.ok) return session.response;

    const { data, error } = await session.supabase.rpc("patient_portal");
    if (error || !data || typeof data !== "object") {
      return jsonError("Unable to load your care", 500);
    }

    return jsonResult(data);
  } catch {
    return jsonError("Unable to load your care", 500);
  }
}
