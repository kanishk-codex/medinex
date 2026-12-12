
import { NextResponse } from "next/server";
import { createServerSupabase } from "../../../lib/server";

const headers = {
  "Cache-Control": "no-store",
};

// Retrieve registered patients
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

    const { data, error } = await supabase
      .from("patients")
      .select("id, full_name, age, gender, created_at")
      .eq("created_by", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json(
        { error: "Unable to retrieve patients" },
        { status: 500, headers }
      );
    }

    return NextResponse.json(
      { patients: data },
      { headers }
    );

  } catch {
    return NextResponse.json(
      { error: "Server error" },
      { status: 500, headers }
    );
  }
}

// Register a new patient
export async function POST(request: Request) {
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

    if (
      request.headers.get("origin") !==
      new URL(request.url).origin
    ) {
      return NextResponse.json(
        { error: "Invalid request origin" },
        { status: 403, headers }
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
      .insert({
        full_name,
        age,
        gender,
      })
      .select("id, full_name, age, gender, created_at")
      .single();

    if (error) {
      return NextResponse.json(
        { error: "Unable to register patient" },
        { status: 500, headers }
      );
    }

    return NextResponse.json(
      {
        message: "Patient registered successfully",
        patient: data,
      },
      { status: 201, headers }
    );

  } catch {
    return NextResponse.json(
      { error: "Server error" },
      { status: 500, headers }
    );
  }
}
