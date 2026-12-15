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
