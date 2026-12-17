import { accountWarnings, isMissingRelation, readProfile } from "../../../lib/account";
import { jsonError, jsonResult } from "../../../lib/http";
import type { WorkspaceHospital, WorkspaceMembership } from "../../../lib/roles";
import { createServerSupabase } from "../../../lib/server";

type HospitalEmbed = { name?: string | null; city?: string | null } | { name?: string | null; city?: string | null }[] | null;

function embeddedHospital(value: HospitalEmbed) {
  const row = Array.isArray(value) ? value[0] : value;
  return {
    name: row?.name?.trim() || "Hospital",
    city: row?.city?.trim() || null,
  };
}

export async function GET() {
  try {
    const supabase = await createServerSupabase();
    const { data: { user }, error } = await supabase.auth.getUser();

    if (error || !user) return jsonError("Unauthorized", 401);

    const account = await readProfile(supabase, user);
    if (account.unresolved || !account.role || !account.home) {
      return jsonError("The account role could not be read. You were not signed in as a doctor.", 409);
    }
    let memberships: WorkspaceMembership[] = [];
    let hospital: WorkspaceHospital | null = null;
    let membershipFailed = false;
    let hospitalFailed = false;

    if (!account.unavailable && account.role === "doctor") {
      const membershipQuery = await supabase
        .from("hospital_memberships")
        .select("hospital_id, status, hospitals(name, city)")
        .eq("doctor_id", user.id);

      membershipFailed = Boolean(membershipQuery.error);
      if (!membershipQuery.error && membershipQuery.data) {
        memberships = membershipQuery.data.flatMap((row) => {
          if (typeof row.hospital_id !== "string" || typeof row.status !== "string") return [];
          const place = embeddedHospital(row.hospitals as HospitalEmbed);
          return [{
            hospital_id: row.hospital_id,
            hospital_name: place.name,
            city: place.city,
            status: row.status,
          }];
        });
      }
    }

    if (!account.unavailable && account.role === "hospital") {
      const hospitalQuery = await supabase
        .from("hospitals")
        .select("id, name, city, status")
        .eq("owner_id", user.id)
        .maybeSingle();

      hospitalFailed = Boolean(hospitalQuery.error);
      if (!hospitalQuery.error && hospitalQuery.data) {
        hospital = {
          id: hospitalQuery.data.id,
          name: hospitalQuery.data.name,
          city: hospitalQuery.data.city,
          status: hospitalQuery.data.status === "pending" ? "pending" : "active",
        };
      }
    }

    return jsonResult({
      role: account.role,
      status: account.status,
      full_name: account.fullName,
      email: account.email || user.email || "",
      home: account.home,
      blocked: account.blocked,
      unavailable: account.unavailable,
      memberships,
      hospital,
      warnings: accountWarnings({ membershipFailed, hospitalFailed }),
    });
  } catch (error) {
    if (isMissingRelation(error as { code?: string; message?: string })) {
      return jsonError("Account profiles are unavailable. Apply the latest database migration.", 503);
    }
    return jsonError("Unable to load the account", 500);
  }
}
