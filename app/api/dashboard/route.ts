
import { NextResponse } from "next/server";
import { createServerSupabase } from "../../../lib/server";

import { AI_NOTE_SOURCE } from "../../../lib/soap";

const headers = {
  "Cache-Control": "no-store",
};

export async function GET() {
  try {
    const supabase = await createServerSupabase();

    const { data: { user }, error: authError } =
      await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers }
      );
    }

    const [patients, appointments, clinicalNotes, aiNotes] =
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
      ]);

    if (
      patients.error ||
      appointments.error ||
      clinicalNotes.error ||
      aiNotes.error ||
      aiNotes.count === null ||
      patients.count === null ||
      appointments.count === null ||
      clinicalNotes.count === null
    ) {
      throw new Error("Unable to retrieve statistics");
    }

    return NextResponse.json(
      {
        totalPatients: patients.count,
        appointments: appointments.count,
        clinicalNotes: clinicalNotes.count,
        aiConsultations: aiNotes.count,
        database: "connected",
      },
      { headers }
    );

  } catch {
    return NextResponse.json(
      { error: "Unable to load dashboard statistics" },
      { status: 500, headers }
    );
  }
}
