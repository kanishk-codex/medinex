
import { NextResponse } from "next/server";
import { createServerSupabase } from "../../../../lib/server";

type Context = {
  params: Promise<{ id: string }>;
};

const headers = {
  "Cache-Control": "no-store",
};

const statuses = [
  "Scheduled",
  "Checked In",
  "In Progress",
  "Completed",
  "Cancelled",
  "No Show",
];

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
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers }
      );
    }

    if (
      request.headers.get("origin") !==
      new URL(request.url).origin
    ) {
      return NextResponse.json(
        { error: "Invalid request origin" },
        { status: 403, headers }
      );
    }

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    ) {
      return NextResponse.json(
        { error: "Invalid appointment ID" },
        { status: 400, headers }
      );
    }

    const body = await request.json().catch(() => null);
    const status = body?.status;

    if (!statuses.includes(status)) {
      return NextResponse.json(
        { error: "Invalid appointment status" },
        { status: 400, headers }
      );
    }

    const { data, error } = await supabase
      .from("appointments")
      .update({ status })
      .eq("id", id)
      .eq("created_by", user.id)
      .select(`
        id,
        patient_id,
        appointment_at,
        reason,
        status,
        created_at,
        patients(full_name)
      `)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return NextResponse.json(
        { error: "Appointment not found" },
        { status: 404, headers }
      );
    }

    return NextResponse.json(
      {
        message: "Appointment updated successfully",
        appointment: data,
      },
      { headers }
    );

  } catch {
    return NextResponse.json(
      { error: "Unable to update appointment" },
      { status: 500, headers }
    );
  }
}
