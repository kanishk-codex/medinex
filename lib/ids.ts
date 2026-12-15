const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export function optionalPatientId(value: string | null) {
  if (!value) return { ok: true as const, id: null };
  if (!isUuid(value)) return { ok: false as const, error: "Invalid patient ID" };
  return { ok: true as const, id: value };
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    return origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}
