
import { NextResponse } from "next/server";
import { noStore } from "../../../lib/http";
import { createHealthClient } from "../../../lib/supabase";

export async function GET() {
  try {
    const supabase = createHealthClient();

    const { data, error } = await supabase
      .from("system_health")
      .select("message")
      .eq("id", 1)
      .single();

    if (error || !data) {
      throw new Error("Database query failed");
    }

    return NextResponse.json({
      application: "Medinex",
      status: "online",
      backend: "running",
      database: "connected",
      message: data.message,
      timestamp: new Date().toISOString(),
    }, { headers: noStore });

  } catch {
    return NextResponse.json(
      {
        application: "Medinex",
        backend: "running",
        database: "connection_failed",
      },
      { status: 503, headers: noStore }
    );
  }
}
