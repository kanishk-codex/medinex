import { requireAccount } from "../../../lib/guard";
import { jsonError, jsonResult } from "../../../lib/http";

type ProfileRow = {
  id: string;
  full_name: string;
  email: string;
  role: string;
  status: string;
  created_at: string;
};

type HospitalRow = {
  id: string;
  name: string;
  city: string | null;
  status: string;
  created_at: string;
  owner_id: string;
};

export async function GET() {
  try {
    const session = await requireAccount(["owner"]);
    if (!session.ok) return session.response;

    const [summary, people, hospitals] = await Promise.all([
      session.supabase.rpc("platform_summary"),
      session.supabase
        .from("profiles")
        .select("id, full_name, email, role, status, created_at")
        .order("created_at", { ascending: false })
        .limit(80),
      session.supabase
        .from("hospitals")
        .select("id, name, city, status, created_at, owner_id")
        .order("created_at", { ascending: false })
        .limit(100),
    ]);

    if (summary.error || people.error || hospitals.error || !summary.data || typeof summary.data !== "object") {
      return jsonError("Unable to load the platform", 500);
    }

    const directory = new Map(
      ((people.data ?? []) as ProfileRow[]).map((person) => [person.id, person]),
    );
    const missingOwners = ((hospitals.data ?? []) as HospitalRow[])
      .map((hospital) => hospital.owner_id)
      .filter((id) => !directory.has(id));

    if (missingOwners.length > 0) {
      const extra = await session.supabase
        .from("profiles")
        .select("id, full_name, email, role, status, created_at")
        .in("id", missingOwners);
      if (!extra.error) {
        for (const person of (extra.data ?? []) as ProfileRow[]) directory.set(person.id, person);
      }
    }

    return jsonResult({
      summary: summary.data,
      people: people.data ?? [],
      hospitals: ((hospitals.data ?? []) as HospitalRow[]).map((hospital) => ({
        id: hospital.id,
        name: hospital.name,
        city: hospital.city,
        status: hospital.status,
        created_at: hospital.created_at,
        owner_name: directory.get(hospital.owner_id)?.full_name ?? "Hospital account",
        owner_email: directory.get(hospital.owner_id)?.email ?? "",
      })),
    });
  } catch {
    return jsonError("Unable to load the platform", 500);
  }
}
