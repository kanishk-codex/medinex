
import { NextResponse } from "next/server";
import { createServerSupabase } from "../../../../lib/server";

type Context = {
  params: Promise<{ id: string }>;
};

const headers = {
  "Cache-Control": "no-store",
};

export async function GET(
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
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    ) {
      return NextResponse.json(
        { error: "Invalid record ID" },
        { status: 400, headers }
      );
    }

    const { data, error } = await supabase
      .from("clinical_notes")
      .select(`
        id,
        patient_id,
        title,
        subjective,
        objective,
        assessment,
        plan,
        source,
        status,
        created_at,
        patients(full_name)
      `)
      .eq("id", id)
      .eq("created_by", user.id)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return NextResponse.json(
        { error: "Clinical record not found" },
        { status: 404, headers }
      );
    }

    return NextResponse.json(
      { record: data },
      { headers }
    );

  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve clinical record" },
      { status: 500, headers }
    );
  }
}
