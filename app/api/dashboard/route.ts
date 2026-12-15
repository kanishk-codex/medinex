import { isOpenStatus } from "../../../lib/appointments";
import { enforceDoctor } from "../../../lib/guard";
import { jsonError, jsonResult } from "../../../lib/http";
import { embeddedName } from "../../../lib/rows";
import { createServerSupabase } from "../../../lib/server";
import { AI_NOTE_SOURCE } from "../../../lib/soap";

const RECENT_OPEN_MS = 12 * 60 * 60 * 1000;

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

    const [patients, appointments, clinicalNotes, aiNotes, openAppointments] =
      await Promise.all([

        supabase
          .from("patients")
          .select("id", {
            count: "exact",
            head: true,
          })
          .eq("created_by", user.id),

        supabase
          .from("appointments")
          .select("id", {
            count: "exact",
            head: true,
          })
          .eq("created_by", user.id),

        supabase
          .from("clinical_notes")
          .select("id", {
            count: "exact",
            head: true,
          })
          .eq("created_by", user.id),

        supabase
          .from("clinical_notes")
          .select("id", { count: "exact", head: true })
          .eq("created_by", user.id)
          .eq("source", AI_NOTE_SOURCE),

        supabase
          .from("appointments")
          .select("id, appointment_at, reason, status, patients(full_name)")
          .eq("created_by", user.id)
          .gte("appointment_at", new Date(Date.now() - RECENT_OPEN_MS).toISOString())
          .in("status", ["Scheduled", "Checked In", "In Progress"])
          .order("appointment_at", { ascending: true })
          .limit(5),
      ]);

    if (
      patients.error ||
      appointments.error ||
      clinicalNotes.error ||
      aiNotes.error ||
      openAppointments.error ||
      aiNotes.count === null ||
      patients.count === null ||
      appointments.count === null ||
      clinicalNotes.count === null
    ) {
      throw new Error("Unable to retrieve statistics");
    }

    return jsonResult({
      totalPatients: patients.count,
      appointments: appointments.count,
      clinicalNotes: clinicalNotes.count,
      aiConsultations: aiNotes.count,
      database: "connected",
      upcoming: (openAppointments.data ?? [])
        .filter((row) => isOpenStatus(row.status))
        .map((row) => ({
          id: row.id,
          appointment_at: row.appointment_at,
          reason: row.reason,
          status: row.status,
          patient_name: embeddedName(row.patients),
        })),
    });

  } catch {
    return jsonError("Unable to load dashboard statistics", 500);
  }
}
