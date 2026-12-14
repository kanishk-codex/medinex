export const genders = ["Male", "Female", "Other", "Not specified"] as const;

export type Gender = (typeof genders)[number];

export type PatientInput = {
  full_name: string;
  age: number;
  gender: Gender;
};

export function parsePatient(body: unknown): PatientInput | null {
  if (!body || typeof body !== "object") return null;

  const record = body as Record<string, unknown>;
  const full_name = typeof record.full_name === "string" ? record.full_name.trim() : "";
  const age = record.age;
  const gender = record.gender;

  if (
    full_name.length < 2 ||
    full_name.length > 100 ||
    typeof age !== "number" ||
    !Number.isInteger(age) ||
    age < 0 ||
    age > 130 ||
    typeof gender !== "string" ||
    !genders.includes(gender as Gender)
  ) {
    return null;
  }

  return { full_name, age, gender: gender as Gender };
}
