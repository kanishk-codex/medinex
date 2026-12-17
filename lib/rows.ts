export function embeddedName(value: unknown) {
  const row = Array.isArray(value) ? value[0] : value;

  if (!row || typeof row !== "object" || !("full_name" in row)) return "";

  const name = (row as { full_name?: unknown }).full_name;
  return typeof name === "string" ? name.trim() : "";
}

export function withPatientName<T extends { patients?: unknown }>(row: T) {
  return {
    ...row,
    patient_name: embeddedName(row.patients),
  };
}

export function postgresCode(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error)) return "";
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : "";
}

export function listOf<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : [];
}

export function asCount(value: unknown): number | null {
  const number = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim() !== ""
      ? Number(value.trim())
      : Number.NaN;

  if (!Number.isFinite(number) || !Number.isInteger(number) || number < 0) return null;
  return number;
}
