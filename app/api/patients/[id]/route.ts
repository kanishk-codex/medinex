
import { NextResponse } from "next/server";
import { createServerSupabase } from "../../../../lib/server";

type Context = {
  params: Promise<{ id: string }>;
};

const headers = {
  "Cache-Control": "no-store",
};

const fields = "id, full_name, age, gender, created_at";

function validId(id: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

// Retrieve individual patient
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

    if (!validId(id)) {
      return NextResponse.json(
        { error: "Invalid patient ID" },
        { status: 400, headers }
      );
    }

    const { data, error } = await supabase
      .from("patients")
      .select(fields)
      .eq("id", id)
      .eq("created_by", user.id)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (!data) {
      return NextResponse.json(
        { error: "Patient not found" },
        { status: 404, headers }
      );
    }

    return NextResponse.json(
      { patient: data },
      { headers }
    );

  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve patient" },
      { status: 500, headers }
    );
  }
}

// Update patient information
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

    if (!validId(id)) {
      return NextResponse.json(
        { error: "Invalid patient ID" },
        { status: 400, headers }
      );
    }

    const body = await request.json().catch(() => null);

    const full_name =
      typeof body?.full_name === "string"
        ? body.full_name.trim()
        : "";

    const age = body?.age;
    const gender = body?.gender;

    const allowedGenders = [
      "Male",
      "Female",
      "Other",
      "Not specified",
    ];

    if (
      full_name.length < 2 ||
      full_name.length > 100 ||
      !Number.isInteger(age) ||
      age < 0 ||
      age > 130 ||
      !allowedGenders.includes(gender)
    ) {
      return NextResponse.json(
        { error: "Invalid patient information" },
        { status: 400, headers }
      );
    }

    const { data, error } = await supabase
      .from("patients")
      .update({
        full_name,
        age,
        gender,
      })
      .eq("id", id)
      .eq("created_by", user.id)
      .select(fields)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (!data) {
      return NextResponse.json(
        { error: "Patient not found" },
        { status: 404, headers }
      );
    }

    return NextResponse.json(
      {
        message: "Patient updated successfully",
        patient: data,
      },
      { headers }
    );

  } catch {
    return NextResponse.json(
      { error: "Unable to update patient" },
      { status: 500, headers }
    );
  }
}
