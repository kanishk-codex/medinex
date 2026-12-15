import { NextResponse } from "next/server";
import { readLimitedText } from "./body.ts";
import { postgresCode } from "./rows.ts";

export const noStore = {
  "Cache-Control": "no-store",
};

export function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: noStore });
}

export function jsonResult(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: noStore });
}

export async function readJson(request: Request, maxBytes: number) {
  const limited = await readLimitedText(request, maxBytes);

  if (!limited.ok) {
    const tooLarge = limited.reason === "too_large";
    return {
      ok: false as const,
      response: jsonError(tooLarge ? "Invalid request size" : "Invalid request", tooLarge ? 413 : 400),
    };
  }

  try {
    return { ok: true as const, body: JSON.parse(limited.text) as unknown };
  } catch {
    return { ok: false as const, response: jsonError("Invalid request", 400) };
  }
}

export function databaseFailure(error: unknown, fallback: string) {
  const code = postgresCode(error);

  if (code === "23514" || code === "23503") {
    return jsonError("Some of that information is too long or not allowed.", 400);
  }

  if (code === "23505") {
    return jsonError("That record already exists.", 409);
  }

  if (code === "42501") {
    return jsonError("That change is not allowed.", 403);
  }

  return jsonError(fallback, 500);
}

const knownRpcMessages = [
  "No patient account uses that email",
  "No hospital uses that code",
  "Enter the patient account email",
  "Clinic is still under review",
  "That membership is not in this hospital",
  "Patient not found",
  "Hospital not found",
];

export function rpcFailure(error: unknown, fallback: string) {
  const message = error
    && typeof error === "object"
    && "message" in error
    && typeof error.message === "string"
    ? error.message
    : "";
  const known = knownRpcMessages.find((item) => message.includes(item));
  if (known) return jsonError(known, 400);
  return databaseFailure(error, fallback);
}
